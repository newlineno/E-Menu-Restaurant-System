
/**
 * E-MENU — MONTHLY BUSINESS ARCHIVE
 * Version 1.1
 *
 * One restaurant-wide archive per month:
 * - One Excel workbook
 * - One PDF management report
 *
 * No individual bill-level data is exported.
 * No source data is deleted or modified.
 */

const MONTHLY_ARCHIVE_CONFIG = Object.freeze({
  TIMEZONE: 'Asia/Bangkok',
  PERMISSION: 'REPORT_EXPORT',
  FOLDER_NAME: 'E-Menu Monthly Archives',
  XLSX_MIME:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  PDF_MIME: 'application/pdf'
});


/**
 * MAIN API
 * filters = { year: 2026, month: 12 }
 */
function generateMonthlyBusinessArchive(token, filters) {
  const session = requireUserPermission(
    token,
    MONTHLY_ARCHIVE_CONFIG.PERMISSION
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหาร');
  }

  filters = filters || {};

  const year = Number(filters.year);
  const month = Number(filters.month);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    year < 2020 ||
    year > 2100
  ) {
    throw new Error('เดือนหรือปีที่ระบุไม่ถูกต้อง');
  }

  const dateFrom =
    year + '-' + String(month).padStart(2, '0') + '-01';

  const dateTo = Utilities.formatDate(
    new Date(Date.UTC(year, month, 0)),
    MONTHLY_ARCHIVE_CONFIG.TIMEZONE,
    'yyyy-MM-dd'
  );

  const ss = getRestaurantSetupSpreadsheet_();

  const data = monthlyArchiveCollectData_(
    ss,
    restaurantId,
    dateFrom,
    dateTo
  );

  // ตรวจสอบประวัติสำรองก่อนเริ่มสร้างไฟล์
  if (!ss.getSheetByName('BackupHistory')) {
    throw new Error('ไม่พบชีต BackupHistory ไม่สามารถยืนยันประวัติสำรองได้');
  }

  const timestamp = Utilities.formatDate(
    new Date(),
    MONTHLY_ARCHIVE_CONFIG.TIMEZONE,
    'yyyyMMdd_HHmmss'
  );

  const period =
    year + '-' + String(month).padStart(2, '0');

  const temp = SpreadsheetApp.create(
    'TEMP_EMENU_ARCHIVE_' + period + '_' + timestamp
  );

  let excelFile = null;
  let pdfFile = null;

  try {
    monthlyArchiveBuildWorkbook_(temp, data);

    SpreadsheetApp.flush();

    // Export Excel.
    const excelBlob = monthlyArchiveFetchExport_(
      temp.getId(),
      'xlsx'
    ).setName('EMENU_ARCHIVE_' + period + '.xlsx');

    // Export PDF.
    const pdfBlob = monthlyArchiveFetchExport_(
      temp.getId(),
      'pdf'
    ).setName('EMENU_ARCHIVE_' + period + '.pdf');

    if (!excelBlob.getBytes().length || !pdfBlob.getBytes().length) {
      throw new Error('ไฟล์สำรองมีขนาดเป็นศูนย์');
    }

    // Store both files in the restaurant archive folder.
    const folder = monthlyArchiveGetFolder_(restaurantId);

    excelFile = folder.createFile(excelBlob);
    pdfFile = folder.createFile(pdfBlob);

    // Verify saved files.
    const verified = monthlyArchiveVerifyFiles_(
      excelFile,
      pdfFile
    );

    if (!verified.success) {
      throw new Error(
        'ตรวจสอบไฟล์สำรองไม่ผ่าน: ' + verified.message
      );
    }

    // Record successful archive only after verification.
    monthlyArchiveWriteHistory_(
      ss,
      session,
      restaurantId,
      period,
      excelFile,
      pdfFile
    );

    return {
      success: true,
      status: 'VERIFIED',
      period: period,

      excel: {
        fileName: excelFile.getName(),
        fileId: excelFile.getId(),
        sizeBytes: excelFile.getSize(),
        url: excelFile.getUrl()
      },

      pdf: {
        fileName: pdfFile.getName(),
        fileId: pdfFile.getId(),
        sizeBytes: pdfFile.getSize(),
        url: pdfFile.getUrl()
      },

      verification: verified,

      cleanupEnabled: false,

      message:
        'สร้างและตรวจสอบไฟล์ Excel และ PDF สำเร็จแล้ว แต่ยังไม่มีการลบข้อมูลต้นทาง'
    };

  } catch (error) {

    // Keep failed files for diagnosis, if any were created.
    throw new Error(
      'สร้างไฟล์สำรองไม่สำเร็จ: ' + error.message
    );

  } finally {

    // Temporary workbook is not the archive.
    DriveApp.getFileById(temp.getId()).setTrashed(true);
  }
}


/**
 * READ SOURCE DATA
 */
function monthlyArchiveCollectData_(
  ss,
  restaurantId,
  dateFrom,
  dateTo
) {
  const missing = [];

  const read = function(name) {
    return monthlyArchiveReadSheet_(ss, name, missing);
  };

  const branches = read('Branches').filter(function(row) {
    return String(row.restaurant_id || '') === restaurantId;
  });

  if (!branches.length) {
    throw new Error('ไม่พบสาขาของร้านนี้');
  }

  const branchMap = {};

  branches.forEach(function(branch) {
    branchMap[String(branch.branch_id)] =
      String(branch.branch_name || branch.branch_code || branch.branch_id);
  });

  const branchIds = new Set(Object.keys(branchMap));

  const orders = read('Orders').filter(function(row) {
    return (
      String(row.restaurant_id || '') === restaurantId &&
      branchIds.has(String(row.branch_id || ''))
    );
  });

  const orderMap = {};

  orders.forEach(function(order) {
    orderMap[String(order.order_id)] = order;
  });

  const items = read('OrderItems').filter(function(item) {
    return !!orderMap[String(item.order_id || '')];
  });

  const payments = read('Payments');
  const refunds = read('Refunds');
  const methods = read('PaymentMethods');
  const expenses = read('Expenses');
  const movements = read('StockMovements');
  const ingredients = read('Ingredients');

  // Required sources must exist.
  // Empty sheets are allowed, missing sheets are not.
  const requiredSheets = [
    'Branches',
    'Orders',
    'OrderItems',
    'Payments',
    'Refunds',
    'PaymentMethods',
    'Expenses',
    'StockMovements',
    'Ingredients'
  ];

  const missingRequired = requiredSheets.filter(function(name) {
    return missing.indexOf(name) !== -1;
  });

  if (missingRequired.length) {
    throw new Error(
      'ไม่สามารถสร้างรายงานได้ เนื่องจากไม่พบชีตที่จำเป็น: ' +
      missingRequired.join(', ')
    );
  }

  const methodMap = {};

  methods.forEach(function(method) {
    methodMap[String(method.payment_method_id)] =
      String(method.method_name || method.method_code || 'ไม่ระบุ');
  });

  const ingredientMap = {};

  ingredients.forEach(function(item) {
    ingredientMap[String(item.ingredient_id)] =
      String(item.ingredient_name || 'ไม่ระบุ');
  });

  const result = {
    period: {
      dateFrom: dateFrom,
      dateTo: dateTo
    },

    branches: branchMap,

    summary: {
      sales: 0,
      refunds: 0,
      netSales: 0,
      foodCost: 0,
      expenses: 0,
      grossProfit: 0,
      netProfit: 0,
      totalOrders: 0,
      cancelledOrders: 0,
      cancellationRate: 0,
      completedPayments: 0,
      uncostedSales: 0
    },

    dailySales: {},
    branchSummary: {},
    bestSellers: {},
    paymentMethods: {},
    orderTypes: {},
    expenseCategories: {},
    stockMovements: {},

    refunds: {
      count: 0,
      amount: 0
    },

    notes: []
  };

  Object.keys(branchMap).forEach(function(branchId) {
    result.branchSummary[branchId] = {
      branchId: branchId,
      branchName: branchMap[branchId],
      sales: 0,
      refunds: 0,
      netSales: 0,
      expenses: 0,
      foodCost: 0,
      profit: 0,
      orders: 0,
      cancellations: 0
    };
  });


  // 1. ORDER COUNTS AND ORDER TYPE.
  orders.forEach(function(order) {
    const created = monthlyArchiveDate_(order.created_at);

    if (!monthlyArchiveInRange_(created, dateFrom, dateTo)) {
      return;
    }

    const branchId = String(order.branch_id);
    const status = String(order.order_status || '').toUpperCase();

    if (status === 'CANCELLED') {
      result.summary.cancelledOrders++;
      result.branchSummary[branchId].cancellations++;
      return;
    }

    result.summary.totalOrders++;
    result.branchSummary[branchId].orders++;

    const type = String(order.order_type || 'OTHER').toUpperCase();

    if (!result.orderTypes[type]) {
      result.orderTypes[type] = {
        count: 0,
        label: type
      };
    }

    result.orderTypes[type].count++;
  });


  // 2. COMPLETED PAYMENTS BY PAYMENT DATE.
  const paidOrders = {};

  payments.forEach(function(payment) {
    if (
      String(payment.payment_status || '').toUpperCase() !==
      'COMPLETED'
    ) {
      return;
    }

    const order = orderMap[String(payment.order_id || '')];

    if (!order) return;

    const paidDate = monthlyArchiveDate_(payment.paid_at);

    if (!monthlyArchiveInRange_(paidDate, dateFrom, dateTo)) {
      return;
    }

    const amount = Number(payment.amount || 0);

    if (!Number.isFinite(amount) || amount <= 0) return;

    const branchId = String(order.branch_id);

    result.summary.sales += amount;
    result.summary.completedPayments++;

    result.branchSummary[branchId].sales += amount;

    paidOrders[String(order.order_id)] = order;

    const dailyKey = paidDate;

    if (!result.dailySales[dailyKey]) {
      result.dailySales[dailyKey] = {
        date: dailyKey,
        sales: 0,
        refunds: 0,
        netSales: 0
      };
    }

    result.dailySales[dailyKey].sales += amount;

    const methodId = String(payment.payment_method_id || '');
    const methodName = methodMap[methodId] || 'ไม่ระบุ';

    if (!result.paymentMethods[methodName]) {
      result.paymentMethods[methodName] = {
        name: methodName,
        amount: 0,
        count: 0
      };
    }

    result.paymentMethods[methodName].amount += amount;
    result.paymentMethods[methodName].count++;
  });


  // 3. REFUNDS BY COMPLETION DATE.
  refunds.forEach(function(refund) {
    if (
      String(refund.refund_status || '').toUpperCase() !==
      'COMPLETED'
    ) {
      return;
    }

    const order = orderMap[String(refund.order_id || '')];

    if (!order) return;

    const refundDate = monthlyArchiveDate_(refund.completed_at);

    if (!monthlyArchiveInRange_(refundDate, dateFrom, dateTo)) {
      return;
    }

    const amount = Number(refund.amount || 0);

    if (!Number.isFinite(amount) || amount <= 0) return;

    const branchId = String(order.branch_id);

    result.summary.refunds += amount;
    result.refunds.amount += amount;
    result.refunds.count++;

    result.branchSummary[branchId].refunds += amount;

    if (!result.dailySales[refundDate]) {
      result.dailySales[refundDate] = {
        date: refundDate,
        sales: 0,
        refunds: 0,
        netSales: 0
      };
    }

    result.dailySales[refundDate].refunds += amount;
  });


  // 4. FOOD COST AND BEST SELLERS.
  // Cost is included only when the order has completed payment
  // within this reporting month.
  const costedOrderIds = new Set(Object.keys(paidOrders));

  items.forEach(function(item) {
    const orderId = String(item.order_id || '');

    if (!costedOrderIds.has(orderId)) return;

    if (String(item.item_status || '').toUpperCase() === 'CANCELLED') {
      return;
    }

    const order = orderMap[orderId];
    const branchId = String(order.branch_id);

    const quantity = Number(item.quantity || 0);
    const lineTotal = Number(item.line_total || 0);
    const cost = Number(item.cost_snapshot);

    const menuName = String(
      item.menu_name_snapshot || 'ไม่ระบุชื่อเมนู'
    );

    if (!result.bestSellers[menuName]) {
      result.bestSellers[menuName] = {
        menuName: menuName,
        quantity: 0,
        sales: 0
      };
    }

    result.bestSellers[menuName].quantity += quantity;
    result.bestSellers[menuName].sales += lineTotal;

    if (
      item.cost_snapshot !== '' &&
      item.cost_snapshot !== null &&
      item.cost_snapshot !== undefined &&
      Number.isFinite(cost) &&
      cost >= 0
    ) {
      result.summary.foodCost += cost;
      result.branchSummary[branchId].foodCost += cost;
    } else {
      result.summary.uncostedSales += lineTotal;
    }
  });


  // 5. EXPENSES.
  expenses.forEach(function(expense) {
    if (
      String(expense.restaurant_id || '') !== restaurantId ||
      !branchIds.has(String(expense.branch_id || ''))
    ) {
      return;
    }

    if (
      String(expense.expense_status || 'ACTIVE').toUpperCase() !==
      'ACTIVE'
    ) {
      return;
    }

    const expenseDate = monthlyArchiveDate_(expense.expense_date);

    if (!monthlyArchiveInRange_(expenseDate, dateFrom, dateTo)) {
      return;
    }

    const amount = Number(expense.amount || 0);

    if (!Number.isFinite(amount) || amount <= 0) return;

    const branchId = String(expense.branch_id);
    const category = String(expense.category || 'OTHER');

    result.summary.expenses += amount;
    result.branchSummary[branchId].expenses += amount;

    result.expenseCategories[category] =
      (result.expenseCategories[category] || 0) + amount;
  });


  // 6. STOCK MOVEMENTS.
  movements.forEach(function(movement) {
    const branchId = String(movement.branch_id || '');

    if (!branchIds.has(branchId)) return;

    const movementDate = monthlyArchiveDate_(movement.created_at);

    if (!monthlyArchiveInRange_(movementDate, dateFrom, dateTo)) {
      return;
    }

    const ingredientId = String(movement.ingredient_id || '');
    const ingredientName = ingredientMap[ingredientId] || 'ไม่ระบุ';

    const key = branchId + '|' + ingredientName;

    if (!result.stockMovements[key]) {
      result.stockMovements[key] = {
        branchName: branchMap[branchId],
        ingredientName: ingredientName,
        quantityIn: 0,
        quantityOut: 0,
        movementCount: 0
      };
    }

    result.stockMovements[key].quantityIn +=
      Number(movement.quantity_in || 0);

    result.stockMovements[key].quantityOut +=
      Number(movement.quantity_out || 0);

    result.stockMovements[key].movementCount++;
  });


  // 7. FINAL SUMMARY.
  result.summary.netSales =
    result.summary.sales - result.summary.refunds;

  result.summary.grossProfit =
    result.summary.netSales - result.summary.foodCost;

  result.summary.netProfit =
    result.summary.grossProfit - result.summary.expenses;

  result.summary.cancellationRate =
    result.summary.totalOrders + result.summary.cancelledOrders > 0
      ? result.summary.cancelledOrders /
        (result.summary.totalOrders + result.summary.cancelledOrders) *
        100
      : 0;

  Object.keys(result.branchSummary).forEach(function(branchId) {
    const branch = result.branchSummary[branchId];

    branch.netSales = branch.sales - branch.refunds;
    branch.profit =
      branch.netSales - branch.foodCost - branch.expenses;
  });

  Object.keys(result.dailySales).forEach(function(date) {
    const daily = result.dailySales[date];

    daily.netSales = daily.sales - daily.refunds;
  });

  result.dailySales = Object.values(result.dailySales)
    .sort(function(a, b) {
      return a.date.localeCompare(b.date);
    });

  result.bestSellers = Object.values(result.bestSellers)
    .sort(function(a, b) {
      return b.quantity - a.quantity;
    });

  result.paymentMethods = Object.values(result.paymentMethods);
  result.orderTypes = Object.values(result.orderTypes);

  result.expenseCategories = Object.keys(result.expenseCategories)
    .map(function(key) {
      return {
        category: key,
        amount: result.expenseCategories[key]
      };
    });

  result.stockMovements = Object.values(result.stockMovements);

  if (missing.length) {
    result.notes.push(
      'ไม่พบชีตบางรายการ: ' + missing.join(', ')
    );
  }

  if (result.summary.uncostedSales > 0) {
    result.notes.push(
      'มีรายการที่ไม่สามารถคำนวณต้นทุนได้ครบ ' +
      result.summary.uncostedSales +
      ' บาท ไม่ถือว่าต้นทุนส่วนนี้เป็นศูนย์'
    );
  }

  result.notes.push(
    'รายงานนี้เป็นสรุปสถิติ ไม่มีข้อมูลรายบิลหรือข้อมูลระบุตัวลูกค้า'
  );

  return result;
}


/**
 * BUILD WORKBOOK
 */
function monthlyArchiveBuildWorkbook_(ss, data) {
  const sheets = [
    {
      name: 'Executive Summary',
      rows: monthlyArchiveSummaryRows_(data)
    },
    {
      name: 'Daily Sales',
      rows: monthlyArchiveDailyRows_(data)
    },
    {
      name: 'Branch Comparison',
      rows: monthlyArchiveBranchRows_(data)
    },
    {
      name: 'Best Sellers',
      rows: monthlyArchiveBestSellerRows_(data)
    },
    {
      name: 'Payment Methods',
      rows: monthlyArchivePaymentRows_(data)
    },
    {
      name: 'Order Types',
      rows: monthlyArchiveOrderTypeRows_(data)
    },
    {
      name: 'Expenses',
      rows: monthlyArchiveExpenseRows_(data)
    },
    {
      name: 'Stock Movements',
      rows: monthlyArchiveStockRows_(data)
    },
    {
      name: 'Refunds',
      rows: monthlyArchiveRefundRows_(data)
    }
  ];

  const first = ss.getSheets()[0];
  first.setName(sheets[0].name);

  sheets.forEach(function(definition, index) {
    const sheet = index === 0
      ? first
      : ss.insertSheet(definition.name);

    if (index === 0) {
      sheet.clear();
    }

    monthlyArchiveWriteSheet_(sheet, definition.rows);
  });

  // Daily sales chart.
  const dailySheet = ss.getSheetByName('Daily Sales');

  if (data.dailySales.length > 0) {
    const chart = dailySheet.newChart()
      .setChartType(Charts.ChartType.LINE)
      .addRange(dailySheet.getRange(
        1, 1, data.dailySales.length + 1, 2
      ))
      .setPosition(2, 6, 0, 0)
      .setOption('title', 'ยอดขายรายวัน')
      .setOption('legend', { position: 'none' })
      .build();

    dailySheet.insertChart(chart);
  }

  // Branch comparison chart.
  const branchSheet = ss.getSheetByName('Branch Comparison');

  if (Object.keys(data.branchSummary).length > 0) {
    const chart = branchSheet.newChart()
      .setChartType(Charts.ChartType.COLUMN)
      .addRange(branchSheet.getRange(
        1, 1, Object.keys(data.branchSummary).length + 1, 2
      ))
      .setPosition(2, 8, 0, 0)
      .setOption('title', 'เปรียบเทียบยอดขายแต่ละสาขา')
      .setOption('legend', { position: 'none' })
      .build();

    branchSheet.insertChart(chart);
  }

  SpreadsheetApp.flush();
}


/**
 * WORKSHEET DATA
 */
function monthlyArchiveSummaryRows_(data) {
  const s = data.summary;

  return [
    ['E-MENU MONTHLY BUSINESS REPORT'],
    ['ช่วงเวลา', data.period.dateFrom + ' ถึง ' + data.period.dateTo],
    ['สกุลเงิน', 'THB'],
    [],
    ['ตัวชี้วัด', 'มูลค่า'],
    ['ยอดขายรวม', s.sales],
    ['ยอดคืนเงิน', s.refunds],
    ['ยอดขายสุทธิ', s.netSales],
    ['ต้นทุนอาหารที่มีข้อมูล', s.foodCost],
    ['กำไรขั้นต้น', s.grossProfit],
    ['ค่าใช้จ่าย', s.expenses],
    ['กำไรสุทธิประมาณการ', s.netProfit],
    ['จำนวนออเดอร์ที่ไม่ถูกยกเลิก', s.totalOrders],
    ['จำนวนออเดอร์ที่ยกเลิก', s.cancelledOrders],
    ['อัตราการยกเลิก (%)', s.cancellationRate],
    ['จำนวนการชำระเงินสำเร็จ', s.completedPayments],
    ['ยอดขายที่ยังไม่มีต้นทุนครบ', s.uncostedSales],
    [],
    ['หมายเหตุ'],
    ...data.notes.map(function(note) {
      return [note];
    })
  ];
}


function monthlyArchiveDailyRows_(data) {
  return [
    ['วันที่', 'ยอดขาย', 'คืนเงิน', 'ยอดขายสุทธิ'],
    ...data.dailySales.map(function(row) {
      return [
        row.date,
        row.sales,
        row.refunds,
        row.netSales
      ];
    })
  ];
}


function monthlyArchiveBranchRows_(data) {
  return [
    [
      'สาขา',
      'ยอดขาย',
      'คืนเงิน',
      'ยอดขายสุทธิ',
      'ต้นทุนอาหาร',
      'ค่าใช้จ่าย',
      'กำไรประมาณการ',
      'จำนวนออเดอร์',
      'ยกเลิก'
    ],
    ...Object.keys(data.branchSummary).map(function(id) {
      const b = data.branchSummary[id];

      return [
        b.branchName,
        b.sales,
        b.refunds,
        b.netSales,
        b.foodCost,
        b.expenses,
        b.profit,
        b.orders,
        b.cancellations
      ];
    })
  ];
}


function monthlyArchiveBestSellerRows_(data) {
  return [
    ['เมนู', 'จำนวนที่ขาย', 'ยอดขายตามรายการ'],
    ...data.bestSellers.map(function(item) {
      return [
        item.menuName,
        item.quantity,
        item.sales
      ];
    })
  ];
}


function monthlyArchivePaymentRows_(data) {
  return [
    ['วิธีชำระเงิน', 'จำนวนครั้ง', 'ยอดเงิน'],
    ...data.paymentMethods.map(function(item) {
      return [
        item.name,
        item.count,
        item.amount
      ];
    })
  ];
}


function monthlyArchiveOrderTypeRows_(data) {
  return [
    ['ประเภทออเดอร์', 'จำนวน'],
    ...data.orderTypes.map(function(item) {
      return [
        item.label,
        item.count
      ];
    })
  ];
}


function monthlyArchiveExpenseRows_(data) {
  return [
    ['หมวดค่าใช้จ่าย', 'จำนวนเงิน'],
    ...data.expenseCategories.map(function(item) {
      return [
        item.category,
        item.amount
      ];
    })
  ];
}


function monthlyArchiveStockRows_(data) {
  return [
    ['สาขา', 'วัตถุดิบ', 'รับเข้า', 'เบิกออก', 'จำนวนครั้ง'],
    ...data.stockMovements.map(function(item) {
      return [
        item.branchName,
        item.ingredientName,
        item.quantityIn,
        item.quantityOut,
        item.movementCount
      ];
    })
  ];
}


function monthlyArchiveRefundRows_(data) {
  return [
    ['ตัวชี้วัด', 'ข้อมูล'],
    ['จำนวนครั้งที่คืนเงินสำเร็จ', data.refunds.count],
    ['ยอดคืนเงินรวม', data.refunds.amount]
  ];
}


/**
 * WRITE WORKSHEET
 */
function monthlyArchiveWriteSheet_(sheet, rows) {
  const width = rows.reduce(function(max, row) {
    return Math.max(max, row.length);
  }, 1);

  const values = rows.map(function(row) {
    const copy = row.slice();

    while (copy.length < width) {
      copy.push('');
    }

    return copy;
  });

  if (!values.length) {
    values.push(['ไม่มีข้อมูล']);
  }

  sheet.getRange(
    1, 1, values.length, width
  ).setValues(values);

  sheet.setFrozenRows(1);

  sheet.getRange(1, 1, 1, width)
    .setBackground('#183153')
    .setFontColor('#ffffff')
    .setFontWeight('bold');

  sheet.getDataRange().setVerticalAlignment('middle');
  sheet.autoResizeColumns(1, width);

  for (let col = 1; col <= width; col++) {
    if (sheet.getColumnWidth(col) > 350) {
      sheet.setColumnWidth(col, 350);
    }
  }
}


/**
 * EXPORT XLSX OR PDF.
 */
function monthlyArchiveFetchExport_(spreadsheetId, format) {
  const params = format === 'pdf'
    ? 'format=pdf&size=A4&portrait=false&fitw=true' +
      '&sheetnames=true&printtitle=false&pagenumbers=true' +
      '&gridlines=false&fzr=false'
    : 'format=xlsx';

  const url =
    'https://docs.google.com/spreadsheets/d/' +
    spreadsheetId +
    '/export?' + params;

  const response = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken()
    },
    muteHttpExceptions: true
  });

  if (response.getResponseCode() !== 200) {
    throw new Error(
      'ส่งออก ' + format + ' ไม่สำเร็จ HTTP ' +
      response.getResponseCode()
    );
  }

  return response.getBlob();
}


/**
 * GET / CREATE DRIVE FOLDER.
 */
function monthlyArchiveGetFolder_(restaurantId) {
  const rootFolders = DriveApp.getFoldersByName(
    MONTHLY_ARCHIVE_CONFIG.FOLDER_NAME
  );

  const root = rootFolders.hasNext()
    ? rootFolders.next()
    : DriveApp.createFolder(
        MONTHLY_ARCHIVE_CONFIG.FOLDER_NAME
      );

  const folderName = 'RESTAURANT_' + restaurantId;
  const childFolders = root.getFoldersByName(folderName);

  return childFolders.hasNext()
    ? childFolders.next()
    : root.createFolder(folderName);
}


/**
 * VERIFY FILES AFTER SAVING.
 * ตรวจสอบไฟล์จาก Google Drive หลังบันทึกจริง
 */
function monthlyArchiveVerifyFiles_(excelFile, pdfFile) {
  try {
    if (!excelFile || !pdfFile) {
      throw new Error('ไม่พบไฟล์ Excel หรือ PDF');
    }

    const excel = DriveApp.getFileById(excelFile.getId());
    const pdf = DriveApp.getFileById(pdfFile.getId());

    if (excel.isTrashed() || pdf.isTrashed()) {
      throw new Error('พบไฟล์ที่อยู่ในถังขยะ');
    }

    const excelBlob = excel.getBlob();
    const pdfBlob = pdf.getBlob();

    const excelBytes = excelBlob.getBytes();
    const pdfBytes = pdfBlob.getBytes();

    if (excelBytes.length < 100 || pdfBytes.length < 100) {
      throw new Error('ไฟล์มีขนาดเล็กผิดปกติหรือไม่มีข้อมูล');
    }

    if (
      excel.getMimeType() !==
      MONTHLY_ARCHIVE_CONFIG.XLSX_MIME
    ) {
      throw new Error('ชนิดไฟล์ Excel ไม่ตรงกับ XLSX');
    }

    // XLSX ZIP signature.
    if (
      excelBytes[0] !== 80 ||
      excelBytes[1] !== 75
    ) {
      throw new Error('ไฟล์ Excel ไม่มี ZIP signature ที่ถูกต้อง');
    }

    // ตรวจโครงสร้าง XLSX ภายในด้วยการแตก ZIP
    const entries = Utilities.unzip(excelBlob);

    const entryNames = entries.map(function(entry) {
      return entry.getName();
    });

    const requiredParts = [
      '[Content_Types].xml',
      'xl/workbook.xml'
    ];

    const missingParts = requiredParts.filter(function(name) {
      return entryNames.indexOf(name) === -1;
    });

    if (missingParts.length) {
      throw new Error(
        'โครงสร้าง XLSX ไม่ครบ: ' + missingParts.join(', ')
      );
    }

    // PDF header.
    const pdfHeader = String.fromCharCode(
      pdfBytes[0],
      pdfBytes[1],
      pdfBytes[2],
      pdfBytes[3]
    );

    if (pdfHeader !== '%PDF') {
      throw new Error('ไฟล์ PDF ไม่มี PDF header ที่ถูกต้อง');
    }

    // PDF EOF marker.
    const pdfTail = String.fromCharCode.apply(
      null,
      pdfBytes.slice(-1024)
    );

    if (pdfTail.indexOf('%%EOF') === -1) {
      throw new Error('ไฟล์ PDF ไม่มี EOF marker');
    }

    // Read saved files back from Drive.
    const excelReadBack = DriveApp
      .getFileById(excel.getId())
      .getBlob()
      .getBytes();

    const pdfReadBack = DriveApp
      .getFileById(pdf.getId())
      .getBlob()
      .getBytes();

    if (
      excelReadBack.length !== excelBytes.length ||
      pdfReadBack.length !== pdfBytes.length
    ) {
      throw new Error(
        'ขนาดไฟล์หลังอ่านกลับไม่ตรงกับไฟล์ที่บันทึก'
      );
    }

    return {
      success: true,
      excelVerified: true,
      pdfVerified: true,
      excelSizeBytes: excelReadBack.length,
      pdfSizeBytes: pdfReadBack.length,
      workbookParts: entryNames.length,
      message:
        'ตรวจสอบไฟล์ที่บันทึกใน Drive และโครงสร้างไฟล์เบื้องต้นสำเร็จ'
    };

  } catch (error) {
    return {
      success: false,
      excelVerified: false,
      pdfVerified: false,
      message: error.message
    };
  }
}


/**
 * WRITE BACKUP HISTORY.
 */
function monthlyArchiveWriteHistory_(
  ss,
  session,
  restaurantId,
  period,
  excelFile,
  pdfFile
) {
  const sheet = ss.getSheetByName('BackupHistory');

  if (!sheet) {
    throw new Error('ไม่พบชีต BackupHistory');
  }

  if (sheet.getLastColumn() < 1) {
    throw new Error('ชีต BackupHistory ไม่มีหัวคอลัมน์');
  }

  const headers = sheet.getRange(
    1, 1, 1, sheet.getLastColumn()
  ).getValues()[0].map(function(value) {
    return String(value || '').trim();
  });

  const record = {
    backup_id: Utilities.getUuid(),
    file_id: excelFile.getId(),
    file_name: excelFile.getName(),
    backup_type: 'MONTHLY_ARCHIVE',
    backup_status: 'VERIFIED',
    created_at: new Date(),
    created_by: String(
      session.user.userId || session.user.username || ''
    ),
    notes:
      'Period=' + period +
      '; Restaurant=' + restaurantId +
      '; Excel=' + excelFile.getId() +
      '; PDF=' + pdfFile.getId()
  };

  const row = headers.map(function(header) {
    return Object.prototype.hasOwnProperty.call(record, header)
      ? record[header]
      : '';
  });

  sheet.appendRow(row);

  SpreadsheetApp.flush();
}


/**
 * GENERIC SHEET READER.
 */
function monthlyArchiveReadSheet_(ss, name, missing) {
  const sheet = ss.getSheetByName(name);

  if (!sheet) {
    missing.push(name);
    return [];
  }

  if (sheet.getLastColumn() < 1) {
    return [];
  }

  if (sheet.getLastRow() < 2) {
    return [];
  }

  const values = sheet.getDataRange().getValues();

  const headers = values[0].map(function(value) {
    return String(value || '').trim();
  });

  return values.slice(1).map(function(row) {
    const obj = {};

    headers.forEach(function(header, index) {
      if (header) {
        obj[header] = row[index];
      }
    });

    return obj;
  }).filter(function(obj) {
    return Object.keys(obj).some(function(key) {
      return obj[key] !== '' &&
        obj[key] !== null &&
        obj[key] !== undefined;
    });
  });
}


/**
 * DATE HELPERS.
 */
function monthlyArchiveDate_(value) {
  if (!value) return '';

  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(
      value,
      MONTHLY_ARCHIVE_CONFIG.TIMEZONE,
      'yyyy-MM-dd'
    );
  }

  const text = String(value).trim();

  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    return text.substring(0, 10);
  }

  const date = new Date(value);

  if (isNaN(date.getTime())) return '';

  return Utilities.formatDate(
    date,
    MONTHLY_ARCHIVE_CONFIG.TIMEZONE,
    'yyyy-MM-dd'
  );
}


function monthlyArchiveInRange_(date, from, to) {
  return !!date && date >= from && date <= to;
}
