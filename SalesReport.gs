/**
 * E-MENU — SALES REPORT
 * รายงานยอดขาย
 *
 * อ่านข้อมูลจากชีตเดิมเท่านั้น
 * - Orders
 * - OrderItems
 * - Payments
 * - PaymentMethods
 * - Refunds
 * - Menus
 *
 * ยอดขายรับรู้ตามวันที่ชำระเงินจริง (paid_at)
 * ยอดคืนเงินรับรู้ตามวันที่คืนเงินจริง (completed_at)
 */

const SALES_REPORT_CONFIG = Object.freeze({
  PERMISSION: 'REPORT_SALES_VIEW',
  TIMEZONE: 'Asia/Bangkok',

  SHEETS: {
    ORDERS: {
      name: 'Orders',
      headers: [
        'order_id',
        'order_number',
        'restaurant_id',
        'branch_id',
        'order_type',
        'order_status',
        'subtotal',
        'discount_total',
        'grand_total',
        'created_at'
      ]
    },

    ITEMS: {
      name: 'OrderItems',
      headers: [
        'order_item_id',
        'order_id',
        'menu_id',
        'menu_name_snapshot',
        'quantity',
        'line_total',
        'discount_amount',
        'item_status',
        'created_at'
      ]
    },

    PAYMENTS: {
      name: 'Payments',
      headers: [
        'payment_id',
        'order_id',
        'payment_method_id',
        'amount',
        'payment_status',
        'paid_at'
      ]
    },

    METHODS: {
      name: 'PaymentMethods',
      headers: [
        'payment_method_id',
        'branch_id',
        'method_code',
        'method_name'
      ]
    },

    REFUNDS: {
      name: 'Refunds',
      headers: [
        'refund_id',
        'order_id',
        'payment_id',
        'amount',
        'refund_status',
        'completed_at'
      ]
    },

    MENUS: {
      name: 'Menus',
      headers: [
        'menu_id',
        'restaurant_id',
        'menu_name',
        'is_active'
      ]
    }
  }
});


/**
 * API หลักสำหรับหน้า Sales Report
 */
function getSalesReportData(token, filters) {

  const auth = requireUserPermission(
    token,
    SALES_REPORT_CONFIG.PERMISSION
  );

  const restaurantId = String(
    auth.user.restaurantId || ''
  ).trim();

  const branchId = String(
    auth.user.branchId || ''
  ).trim();

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านอาหารหรือสาขา');
  }

  filters = filters && typeof filters === 'object'
    ? filters
    : {};

  const dateFrom = salesReportCleanDate_(
    filters.dateFrom
  );

  const dateTo = salesReportCleanDate_(
    filters.dateTo
  );

  const orderType = String(
    filters.orderType || 'ALL'
  ).trim().toUpperCase();

  if (!dateFrom || !dateTo) {
    throw new Error('กรุณาระบุวันที่เริ่มต้นและวันที่สิ้นสุด');
  }

  if (dateFrom > dateTo) {
    throw new Error('วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด');
  }

  if (!['ALL', 'DINE_IN', 'TAKEAWAY'].includes(orderType)) {
    throw new Error('ประเภทออเดอร์ไม่ถูกต้อง');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const orders = salesReportReadSheet_(
    ss,
    SALES_REPORT_CONFIG.SHEETS.ORDERS
  );

  const items = salesReportReadSheet_(
    ss,
    SALES_REPORT_CONFIG.SHEETS.ITEMS
  );

  const payments = salesReportReadSheet_(
    ss,
    SALES_REPORT_CONFIG.SHEETS.PAYMENTS
  );

  const methods = salesReportReadSheet_(
    ss,
    SALES_REPORT_CONFIG.SHEETS.METHODS
  );

  const refunds = salesReportReadSheet_(
    ss,
    SALES_REPORT_CONFIG.SHEETS.REFUNDS
  );

  const menus = salesReportReadSheet_(
    ss,
    SALES_REPORT_CONFIG.SHEETS.MENUS
  );


  /* -----------------------------------------------
     1. ORDERS ของร้านและสาขาปัจจุบัน
  ----------------------------------------------- */

  const orderMap = {};
  const orderList = [];

  orders.forEach(function(order) {

    if (
      String(order.restaurant_id || '') !== restaurantId ||
      String(order.branch_id || '') !== branchId
    ) {
      return;
    }

    const id = String(order.order_id || '');

    if (!id) return;

    const type = salesReportOrderType_(
      order.order_type
    );

    if (
      orderType !== 'ALL' &&
      type !== orderType
    ) {
      return;
    }

    orderMap[id] = order;
    orderList.push(order);
  });


  /* -----------------------------------------------
     2. ORDER SUMMARY
     ใช้ created_at สำหรับจำนวนออเดอร์
  ----------------------------------------------- */

  let totalOrders = 0;
  let cancelledOrders = 0;
  let discountTotal = 0;

  const dailyMap = {};
  const hourMap = {};

  const orderTypeMap = {
    DINE_IN: {
      type: 'DINE_IN',
      name: 'ทานที่ร้าน',
      sales: 0,
      refunds: 0,
      orderIds: {}
    },
    TAKEAWAY: {
      type: 'TAKEAWAY',
      name: 'ซื้อกลับบ้าน',
      sales: 0,
      refunds: 0,
      orderIds: {}
    }
  };

  orderList.forEach(function(order) {

    const status = String(
      order.order_status || ''
    ).toUpperCase();

    const createdDate = salesReportCleanDate_(
      order.created_at
    );

    if (!createdDate) return;

    if (
      createdDate < dateFrom ||
      createdDate > dateTo
    ) {
      return;
    }

    if (status === 'CANCELLED') {
      cancelledOrders++;
      return;
    }

    totalOrders++;

    discountTotal += Math.max(
      0,
      Number(order.discount_total || 0)
    );

    const daily = salesReportGetDaily_(
      dailyMap,
      createdDate
    );

    daily.orders++;

    const hour = salesReportGetHour_(
      order.created_at
    );

    if (hour !== null) {
      hourMap[hour] = (hourMap[hour] || 0) + 1;
    }
  });


  /* -----------------------------------------------
     3. PAYMENT METHODS
  ----------------------------------------------- */

  const methodMap = {};

  methods.forEach(function(method) {

    if (
      String(method.branch_id || '') !== branchId
    ) {
      return;
    }

    methodMap[String(method.payment_method_id)] = {
      code: String(method.method_code || ''),
      name: String(method.method_name || 'ไม่ระบุ')
    };
  });


  /* -----------------------------------------------
     4. COMPLETED PAYMENTS
     ยอดขายอิงวันที่รับเงินจริง
  ----------------------------------------------- */

  let totalSales = 0;
  let paymentCount = 0;

  const paidOrderMap = {};
  const paymentMethodMap = {};

  payments.forEach(function(payment) {

    if (
      String(payment.payment_status || '')
        .trim().toUpperCase() !== 'COMPLETED'
    ) {
      return;
    }

    const orderId = String(payment.order_id || '');
    const order = orderMap[orderId];

    if (!order) return;

    if (
      String(order.order_status || '').toUpperCase() ===
      'CANCELLED'
    ) {
      return;
    }

    const paidDate = salesReportCleanDate_(
      payment.paid_at
    );

    if (
      !paidDate ||
      paidDate < dateFrom ||
      paidDate > dateTo
    ) {
      return;
    }

    const amount = Number(payment.amount || 0);

    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }

    const type = salesReportOrderType_(
      order.order_type
    );

    totalSales += amount;
    paymentCount++;

    paidOrderMap[orderId] = true;

    orderTypeMap[type].sales += amount;
    orderTypeMap[type].orderIds[orderId] = true;

    const daily = salesReportGetDaily_(
      dailyMap,
      paidDate
    );

    daily.sales += amount;
    daily.payments++;

    const method = methodMap[
      String(payment.payment_method_id || '')
    ] || {
      code: 'OTHER',
      name: 'ไม่ระบุ'
    };

    const methodKey = method.code || 'OTHER';

    if (!paymentMethodMap[methodKey]) {
      paymentMethodMap[methodKey] = {
        code: methodKey,
        name: method.name,
        amount: 0,
        count: 0
      };
    }

    paymentMethodMap[methodKey].amount += amount;
    paymentMethodMap[methodKey].count++;
  });


  /* -----------------------------------------------
     5. COMPLETED REFUNDS
  ----------------------------------------------- */

  let totalRefunds = 0;
  let refundCount = 0;

  refunds.forEach(function(refund) {

    if (
      String(refund.refund_status || '')
        .trim().toUpperCase() !== 'COMPLETED'
    ) {
      return;
    }

    const order = orderMap[
      String(refund.order_id || '')
    ];

    if (!order) return;

    const refundDate = salesReportCleanDate_(
      refund.completed_at
    );

    if (
      !refundDate ||
      refundDate < dateFrom ||
      refundDate > dateTo
    ) {
      return;
    }

    const amount = Number(refund.amount || 0);

    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }

    const type = salesReportOrderType_(
      order.order_type
    );

    totalRefunds += amount;
    refundCount++;

    orderTypeMap[type].refunds += amount;

    const daily = salesReportGetDaily_(
      dailyMap,
      refundDate
    );

    daily.refunds += amount;
  });


  /* -----------------------------------------------
     6. MENU SALES
     ตัดรายการที่ถูกยกเลิกออก
  ----------------------------------------------- */

  const menuMap = {};

  menus.forEach(function(menu) {

    if (
      String(menu.restaurant_id || '') !== restaurantId ||
      !salesReportIsActive_(menu.is_active)
    ) {
      return;
    }

    const id = String(menu.menu_id || '');

    if (!id) return;

    menuMap[id] = {
      menuId: id,
      menuName: String(menu.menu_name || 'ไม่ระบุชื่อ'),
      quantity: 0,
      sales: 0
    };
  });

  let totalItemsSold = 0;

  items.forEach(function(item) {

    const order = orderMap[
      String(item.order_id || '')
    ];

    if (!order) return;

    if (
      String(order.order_status || '').toUpperCase() ===
      'CANCELLED'
    ) {
      return;
    }

    if (
      String(item.item_status || '').toUpperCase() ===
      'CANCELLED'
    ) {
      return;
    }

    const itemDate = salesReportCleanDate_(
      item.created_at
    );

    if (
      !itemDate ||
      itemDate < dateFrom ||
      itemDate > dateTo
    ) {
      return;
    }

    const quantity = Number(item.quantity || 0);

    if (!Number.isFinite(quantity) || quantity <= 0) {
      return;
    }

    const menuId = String(item.menu_id || '');

    const menuName = String(
      item.menu_name_snapshot || 'ไม่ระบุชื่อ'
    );

    if (!menuMap[menuId]) {
      menuMap[menuId] = {
        menuId: menuId,
        menuName: menuName,
        quantity: 0,
        sales: 0
      };
    }

    const lineTotal = Number(item.line_total || 0);
    const lineDiscount = Number(
      item.discount_amount || 0
    );

    const netLine = Math.max(
      0,
      lineTotal - lineDiscount
    );

    menuMap[menuId].quantity += quantity;
    menuMap[menuId].sales += netLine;

    totalItemsSold += quantity;
  });


  /* -----------------------------------------------
     7. BUILD DAILY DATA
  ----------------------------------------------- */

  const daily = [];

  const cursor = new Date(
    dateFrom + 'T00:00:00+07:00'
  );

  const end = new Date(
    dateTo + 'T00:00:00+07:00'
  );

  while (cursor <= end) {

    const date = Utilities.formatDate(
      cursor,
      SALES_REPORT_CONFIG.TIMEZONE,
      'yyyy-MM-dd'
    );

    const row = dailyMap[date] || {
      date: date,
      sales: 0,
      refunds: 0,
      orders: 0,
      payments: 0
    };

    daily.push({
      date: date,
      sales: salesReportRound_(row.sales),
      refunds: salesReportRound_(row.refunds),
      netSales: salesReportRound_(
        row.sales - row.refunds
      ),
      orders: row.orders,
      payments: row.payments
    });

    cursor.setDate(cursor.getDate() + 1);
  }


  /* -----------------------------------------------
     8. BUILD MENU RANKINGS
  ----------------------------------------------- */

  const menuList = Object.keys(menuMap).map(function(id) {

    const item = menuMap[id];

    return {
      menuId: item.menuId,
      menuName: item.menuName,
      quantity: salesReportRound_(item.quantity),
      sales: salesReportRound_(item.sales)
    };

  });

  const topMenus = menuList
    .slice()
    .sort(function(a, b) {
      return b.quantity - a.quantity ||
        b.sales - a.sales;
    })
    .filter(function(item) {
      return item.quantity > 0;
    })
    .slice(0, 10);

  const leastMenus = menuList
    .slice()
    .sort(function(a, b) {
      return a.quantity - b.quantity ||
        a.sales - b.sales;
    })
    .slice(0, 10);

  const unsoldMenuCount = menuList.filter(
    function(item) {
      return item.quantity <= 0;
    }
  ).length;


  /* -----------------------------------------------
     9. BUILD BUSIEST HOURS
  ----------------------------------------------- */

  const busiestHours = [];

  for (let hour = 0; hour < 24; hour++) {

    busiestHours.push({
      hour: String(hour).padStart(2, '0') + ':00',
      orders: hourMap[hour] || 0
    });

  }

  busiestHours.sort(function(a, b) {
    return b.orders - a.orders;
  });


  /* -----------------------------------------------
     10. FINAL SUMMARY
  ----------------------------------------------- */

  totalSales = salesReportRound_(totalSales);
  totalRefunds = salesReportRound_(totalRefunds);

  const netSales = salesReportRound_(
    totalSales - totalRefunds
  );

  const paidOrderCount = Object.keys(
    paidOrderMap
  ).length;

  const averageBill = paidOrderCount > 0
    ? salesReportRound_(netSales / paidOrderCount)
    : 0;

  const orderTypes = Object.keys(orderTypeMap).map(
    function(key) {

      const item = orderTypeMap[key];

      return {
        type: item.type,
        name: item.name,
        sales: salesReportRound_(item.sales),
        refunds: salesReportRound_(item.refunds),
        netSales: salesReportRound_(
          item.sales - item.refunds
        ),
        orderCount: Object.keys(item.orderIds).length
      };

    }
  );

  const paymentMethods = Object.keys(
    paymentMethodMap
  ).map(function(key) {

    const item = paymentMethodMap[key];

    return {
      code: item.code,
      name: item.name,
      amount: salesReportRound_(item.amount),
      count: item.count
    };

  }).sort(function(a, b) {
    return b.amount - a.amount;
  });

  return {
    success: true,

    period: {
      dateFrom: dateFrom,
      dateTo: dateTo
    },

    summary: {
      totalSales: totalSales,
      totalRefunds: totalRefunds,
      netSales: netSales,
      discountTotal: salesReportRound_(discountTotal),
      totalOrders: totalOrders,
      cancelledOrders: cancelledOrders,
      paidOrderCount: paidOrderCount,
      paymentCount: paymentCount,
      refundCount: refundCount,
      totalItemsSold: salesReportRound_(totalItemsSold),
      averageBill: averageBill,
      unsoldMenuCount: unsoldMenuCount
    },

    daily: daily,
    orderTypes: orderTypes,
    paymentMethods: paymentMethods,
    topMenus: topMenus,
    leastMenus: leastMenus,
    busiestHours: busiestHours.slice(0, 10),

    currency: 'THB',
    generatedAt: new Date().toISOString()
  };
}


/* =====================================================
   HELPERS
===================================================== */

function salesReportReadSheet_(ss, definition) {

  const sheet = ss.getSheetByName(definition.name);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + definition.name);
  }

  const lastColumn = sheet.getLastColumn();

  if (lastColumn < 1) {
    throw new Error('ชีต ' + definition.name + ' ไม่มีหัวตาราง');
  }

  const headers = sheet.getRange(
    1, 1, 1, lastColumn
  ).getDisplayValues()[0].map(String);

  const missing = definition.headers.filter(
    function(header) {
      return headers.indexOf(header) < 0;
    }
  );

  if (missing.length) {
    throw new Error(
      'ชีต ' + definition.name +
      ' ขาดคอลัมน์: ' + missing.join(', ')
    );
  }

  if (sheet.getLastRow() < 2) {
    return [];
  }

  const values = sheet.getRange(
    2,
    1,
    sheet.getLastRow() - 1,
    lastColumn
  ).getValues();

  return values.map(function(row) {

    const result = {};

    headers.forEach(function(header, index) {
      result[header] = row[index];
    });

    return result;
  });
}


function salesReportCleanDate_(value) {

  if (
    value === '' ||
    value === null ||
    value === undefined
  ) {
    return '';
  }

  let result = '';

  if (value instanceof Date) {

    result = Utilities.formatDate(
      value,
      SALES_REPORT_CONFIG.TIMEZONE,
      'yyyy-MM-dd'
    );

  } else {

    result = String(value).trim();

    if (
      result.indexOf('T') >= 0 ||
      result.indexOf(' ') >= 0
    ) {
      result = result.substring(0, 10);
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) {
    return '';
  }

  const parts = result.split('-').map(Number);

  const check = new Date(Date.UTC(
    parts[0],
    parts[1] - 1,
    parts[2]
  ));

  if (
    check.getUTCFullYear() !== parts[0] ||
    check.getUTCMonth() !== parts[1] - 1 ||
    check.getUTCDate() !== parts[2]
  ) {
    return '';
  }

  return result;
}


function salesReportGetDaily_(map, date) {

  if (!map[date]) {
    map[date] = {
      date: date,
      sales: 0,
      refunds: 0,
      orders: 0,
      payments: 0
    };
  }

  return map[date];
}


function salesReportOrderType_(value) {

  return String(value || '').toUpperCase() === 'TAKEAWAY'
    ? 'TAKEAWAY'
    : 'DINE_IN';
}


function salesReportGetHour_(value) {

  let date = value;

  if (!(date instanceof Date)) {
    date = new Date(value);
  }

  if (isNaN(date.getTime())) {
    return null;
  }

  return Number(
    Utilities.formatDate(
      date,
      SALES_REPORT_CONFIG.TIMEZONE,
      'H'
    )
  );
}


function salesReportIsActive_(value) {

  const text = String(value).trim().toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'YES'
  );
}


function salesReportRound_(value) {

  return Math.round(
    (Number(value || 0) + Number.EPSILON) * 100
  ) / 100;
}


/**
 * EXPORT SALES REPORT TO EXCEL (.xlsx)
 * ใช้ข้อมูลจาก getSalesReportData เดิม
 * และใช้ตัวกรองเดียวกับหน้ารายงาน
 */
function exportSalesReportExcel(token, filters) {

  // ตรวจสิทธิ์และดึงข้อมูลผ่าน API รายงานเดิม
  const report = getSalesReportData(token, filters);

  if (!report || report.success !== true) {
    throw new Error('ไม่สามารถสร้างรายงาน Excel ได้');
  }

  const temp = SpreadsheetApp.create(
    'TEMP_SALES_REPORT_' +
    Utilities.formatDate(
      new Date(),
      'Asia/Bangkok',
      'yyyyMMdd_HHmmss'
    )
  );

  try {

    const summary = report.summary || {};

    // Sheet 1: Summary
    const summarySheet = temp.getSheets()[0];
    summarySheet.setName('สรุปยอดขาย');

    const summaryRows = [
      ['รายงานยอดขาย E-MENU'],
      ['วันที่เริ่มต้น', report.period.dateFrom],
      ['วันที่สิ้นสุด', report.period.dateTo],
      ['ประเภทออเดอร์', filters.orderType || 'ALL'],
      [],
      ['รายการ', 'จำนวนเงิน / จำนวน'],
      ['ยอดรับชำระ', summary.totalSales],
      ['ยอดคืนเงิน', summary.totalRefunds],
      ['ยอดขายสุทธิ', summary.netSales],
      ['ส่วนลดรวม', summary.discountTotal],
      ['จำนวนออเดอร์', summary.totalOrders],
      ['ออเดอร์ยกเลิก', summary.cancelledOrders],
      ['จำนวนบิลที่ชำระ', summary.paidOrderCount],
      ['จำนวนครั้งที่ชำระ', summary.paymentCount],
      ['จำนวนครั้งคืนเงิน', summary.refundCount],
      ['จำนวนอาหารที่ขาย', summary.totalItemsSold],
      ['ยอดเฉลี่ยต่อบิล', summary.averageBill],
      ['เมนูไม่มียอดขาย', summary.unsoldMenuCount]
    ];

    salesExportWriteSheet_(
      summarySheet,
      summaryRows,
      [280, 180]
    );

    // Sheet 2: Daily Sales
    const dailySheet = temp.insertSheet('ยอดขายรายวัน');

    salesExportWriteSheet_(
      dailySheet,
      [
        ['วันที่', 'จำนวนออเดอร์', 'ยอดรับชำระ', 'คืนเงิน', 'ยอดสุทธิ']
      ].concat(
        (report.daily || []).map(function(row) {
          return [
            row.date,
            row.orders,
            row.sales,
            row.refunds,
            row.netSales
          ];
        })
      ),
      [120, 130, 150, 150, 150]
    );

    // Sheet 3: Order Types
    const typeSheet = temp.insertSheet('ประเภทออเดอร์');

    salesExportWriteSheet_(
      typeSheet,
      [
        ['ประเภทออเดอร์', 'จำนวนบิล', 'ยอดขาย', 'คืนเงิน', 'ยอดสุทธิ']
      ].concat(
        (report.orderTypes || []).map(function(row) {
          return [
            row.name,
            row.orderCount,
            row.sales,
            row.refunds,
            row.netSales
          ];
        })
      ),
      [180, 120, 150, 150, 150]
    );

    // Sheet 4: Payment Methods
    const paymentSheet = temp.insertSheet('วิธีชำระเงิน');

    salesExportWriteSheet_(
      paymentSheet,
      [
        ['วิธีชำระเงิน', 'จำนวนครั้ง', 'ยอดเงิน']
      ].concat(
        (report.paymentMethods || []).map(function(row) {
          return [
            row.name,
            row.count,
            row.amount
          ];
        })
      ),
      [200, 120, 160]
    );

    // Sheet 5: Top Menus
    const topSheet = temp.insertSheet('เมนูขายดี');

    salesExportWriteSheet_(
      topSheet,
      [
        ['ชื่อเมนู', 'จำนวนที่ขาย', 'ยอดขาย']
      ].concat(
        (report.topMenus || []).map(function(row) {
          return [
            row.menuName,
            row.quantity,
            row.sales
          ];
        })
      ),
      [250, 130, 150]
    );

    // Sheet 6: Least Menus
    const leastSheet = temp.insertSheet('เมนูขายน้อย');

    salesExportWriteSheet_(
      leastSheet,
      [
        ['ชื่อเมนู', 'จำนวนที่ขาย', 'ยอดขาย']
      ].concat(
        (report.leastMenus || []).map(function(row) {
          return [
            row.menuName,
            row.quantity,
            row.sales
          ];
        })
      ),
      [250, 130, 150]
    );

    // Sheet 7: Busiest Hours
    const hourSheet = temp.insertSheet('ช่วงเวลาขาย');

    salesExportWriteSheet_(
      hourSheet,
      [
        ['ช่วงเวลา', 'จำนวนออเดอร์']
      ].concat(
        (report.busiestHours || []).map(function(row) {
          return [
            row.hour,
            row.orders
          ];
        })
      ),
      [150, 150]
    );

    SpreadsheetApp.flush();

    // Export as XLSX
    const url =
      'https://docs.google.com/spreadsheets/d/' +
      temp.getId() +
      '/export?format=xlsx';

    const response = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: {
        Authorization: 'Bearer ' + ScriptApp.getOAuthToken()
      },
      muteHttpExceptions: true
    });

    if (response.getResponseCode() !== 200) {
      throw new Error(
        'ไม่สามารถสร้างไฟล์ Excel ได้ HTTP ' +
        response.getResponseCode()
      );
    }

    const fileName =
      'Sales_Report_' +
      report.period.dateFrom +
      '_to_' +
      report.period.dateTo +
      '.xlsx';

    const blob = response.getBlob()
      .setName(fileName);

    return {
      success: true,
      fileName: fileName,
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64: Utilities.base64Encode(blob.getBytes())
    };

  } finally {

    // ลบไฟล์ชั่วคราวหลัง Export
    DriveApp.getFileById(temp.getId()).setTrashed(true);

  }
}


/**
 * Format Excel Sheet
 */
function salesExportWriteSheet_(sheet, rows, widths) {

  if (!rows || !rows.length) return;

  const columns = rows.reduce(function(max, row) {
    return Math.max(max, row.length);
  }, 1);

  sheet.getRange(
    1,
    1,
    rows.length,
    columns
  ).setValues(
    rows.map(function(row) {
      const result = row.slice();

      while (result.length < columns) {
        result.push('');
      }

      return result;
    })
  );

  sheet.setFrozenRows(1);

  sheet.getRange(
    1,
    1,
    1,
    columns
  )
  .setFontWeight('bold')
  .setBackground('#183153')
  .setFontColor('#ffffff');

  widths.forEach(function(width, index) {
    sheet.setColumnWidth(index + 1, width);
  });

  sheet.getDataRange()
    .setVerticalAlignment('middle');

}
