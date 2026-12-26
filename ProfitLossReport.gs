
/**
 * E-MENU — PROFIT & LOSS REPORT
 *
 * รายงานกำไรและขาดทุน
 *
 * แหล่งข้อมูล:
 * - Payments: ยอดรับชำระที่สำเร็จ
 * - Refunds: ยอดคืนเงินที่สำเร็จ
 * - OrderItems: ต้นทุนอาหารจาก cost_snapshot
 * - Expenses: ค่าใช้จ่ายที่ยัง ACTIVE
 *
 * หมายเหตุ:
 * - รองรับการชำระเงินหลายครั้ง
 * - กระจายต้นทุนตามสัดส่วนยอดชำระของแต่ละออเดอร์
 * - ไม่ถือว่าต้นทุนที่ไม่มีข้อมูลเป็น 0
 * - ไม่แก้ไขข้อมูลในชีตต้นทาง
 */

const PROFIT_LOSS_CONFIG = Object.freeze({

  PERMISSION: 'REPORT_PROFIT_VIEW',

  TIMEZONE: 'Asia/Bangkok',

  SHEETS: {

    PAYMENTS: {
      name: 'Payments',
      headers: [
        'payment_id',
        'order_id',
        'amount',
        'payment_status',
        'paid_at'
      ]
    },

    ORDERS: {
      name: 'Orders',
      headers: [
        'order_id',
        'restaurant_id',
        'branch_id',
        'order_number',
        'grand_total',
        'order_status',
        'order_type'
      ]
    },

    ORDER_ITEMS: {
      name: 'OrderItems',
      headers: [
        'order_item_id',
        'order_id',
        'quantity',
        'line_total',
        'cost_snapshot',
        'item_status'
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

    EXPENSES: {
      name: 'Expenses',
      headers: [
        'expense_id',
        'restaurant_id',
        'branch_id',
        'expense_date',
        'category',
        'description',
        'amount',
        'expense_status'
      ]
    }

  }

});


/* =====================================================
   1. MAIN API
===================================================== */

function getProfitLossReportData(token, filters) {

  const auth = requireUserPermission(
    token,
    PROFIT_LOSS_CONFIG.PERMISSION
  );

  const restaurantId = String(
    auth.user.restaurantId || ''
  ).trim();

  const branchId = String(
    auth.user.branchId || ''
  ).trim();

  if (!restaurantId || !branchId) {
    throw new Error(
      'ไม่พบข้อมูลร้านอาหารหรือสาขาของผู้ใช้งาน'
    );
  }

  filters = filters && typeof filters === 'object'
    ? filters
    : {};

  const dateFrom = profitLossCleanDate_(
    filters.dateFrom || ''
  );

  const dateTo = profitLossCleanDate_(
    filters.dateTo || ''
  );

  if (
    dateFrom &&
    dateTo &&
    dateFrom > dateTo
  ) {
    throw new Error(
      'วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด'
    );
  }

  if (!dateFrom || !dateTo) {
    throw new Error(
      'กรุณาระบุวันที่เริ่มต้นและวันที่สิ้นสุด'
    );
  }

  const ss = getRestaurantSetupSpreadsheet_();

  // อ่านข้อมูลจากฐานข้อมูล
  const payments = profitLossReadSheet_(
    ss,
    PROFIT_LOSS_CONFIG.SHEETS.PAYMENTS
  );

  const orders = profitLossReadSheet_(
    ss,
    PROFIT_LOSS_CONFIG.SHEETS.ORDERS
  );

  const orderItems = profitLossReadSheet_(
    ss,
    PROFIT_LOSS_CONFIG.SHEETS.ORDER_ITEMS
  );

  const refunds = profitLossReadSheet_(
    ss,
    PROFIT_LOSS_CONFIG.SHEETS.REFUNDS
  );

  const expenses = profitLossReadSheet_(
    ss,
    PROFIT_LOSS_CONFIG.SHEETS.EXPENSES
  );


  /* ---------------------------------------------------
     1. FILTER ORDERS BY RESTAURANT AND BRANCH
  --------------------------------------------------- */

  const orderMap = {};

  orders.forEach(function(order) {

    if (
      String(order.restaurant_id || '') !== restaurantId ||
      String(order.branch_id || '') !== branchId
    ) {
      return;
    }

    const orderId = String(order.order_id || '');

    if (!orderId) return;

    orderMap[orderId] = order;

  });


  /* ---------------------------------------------------
     2. CALCULATE COST PER ORDER

     cost_snapshot เป็นต้นทุนรวมของ OrderItem
     ไม่ใช่ต้นทุนต่อหน่วย

     หากมีรายการใดไม่มี cost_snapshot
     จะถือว่าต้นทุนของออเดอร์นั้นยังไม่สมบูรณ์
  --------------------------------------------------- */

  const orderCostMap = {};

  orderItems.forEach(function(item) {

    const orderId = String(item.order_id || '');

    if (!orderMap[orderId]) return;

    const itemStatus = String(
      item.item_status || ''
    ).trim().toUpperCase();

    if (itemStatus === 'CANCELLED') return;

    if (!orderCostMap[orderId]) {
      orderCostMap[orderId] = {
        totalCost: 0,
        complete: true,
        itemCount: 0,
        missingCostCount: 0
      };
    }

    const costData = orderCostMap[orderId];

    costData.itemCount++;

    const rawCost = item.cost_snapshot;

    if (
      rawCost === '' ||
      rawCost === null ||
      rawCost === undefined
    ) {

      costData.complete = false;
      costData.missingCostCount++;

      return;
    }

    const cost = Number(rawCost);

    if (
      !Number.isFinite(cost) ||
      cost <= 0
    ) {

      costData.complete = false;
      costData.missingCostCount++;

      return;
    }

    costData.totalCost += cost;

  });


  /* ---------------------------------------------------
     3. PROCESS COMPLETED PAYMENTS

     ใช้ paid_at เป็นวันที่รับรู้ยอดขาย
     รองรับการชำระเงินหลายครั้ง

     ต้นทุนจะถูกกระจายตามสัดส่วน:
     payment amount / order grand_total
  --------------------------------------------------- */

  const dailyMap = {};

  let totalSales = 0;
  let totalFoodCost = 0;

  let uncostedSales = 0;
  let uncostedOrderCount = 0;

  let completedPaymentCount = 0;

  const processedUncostedOrders = {};

  payments.forEach(function(payment) {

    const status = String(
      payment.payment_status || ''
    ).trim().toUpperCase();

    if (status !== 'COMPLETED') return;

    const orderId = String(
      payment.order_id || ''
    );

    const order = orderMap[orderId];

    if (!order) return;

    const paidDate = profitLossCleanDate_(
      payment.paid_at
    );

    if (!paidDate) return;

    if (
      paidDate < dateFrom ||
      paidDate > dateTo
    ) {
      return;
    }

    const amount = Number(payment.amount);

    if (
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return;
    }

    const grandTotal = Number(
      order.grand_total || 0
    );

    if (
      !Number.isFinite(grandTotal) ||
      grandTotal <= 0
    ) {
      return;
    }

    completedPaymentCount++;

    totalSales += amount;

    const daily = profitLossGetDaily_(
      dailyMap,
      paidDate
    );

    daily.sales += amount;
    daily.paymentCount++;

    const orderCost = orderCostMap[orderId];

    if (
      !orderCost ||
      !orderCost.complete
    ) {

      uncostedSales += amount;

      if (!processedUncostedOrders[orderId]) {
        processedUncostedOrders[orderId] = true;
        uncostedOrderCount++;
      }

      daily.uncostedSales += amount;

      return;
    }

    // กระจายต้นทุนตามสัดส่วนยอดชำระ
    const costRatio = amount / grandTotal;

    const allocatedCost =
      orderCost.totalCost * costRatio;

    totalFoodCost += allocatedCost;

    daily.foodCost += allocatedCost;

  });


  /* ---------------------------------------------------
     4. PROCESS COMPLETED REFUNDS

     ใช้ completed_at เป็นวันที่คืนเงินจริง
     ไม่รวมรายการที่ยังรออนุมัติ
  --------------------------------------------------- */

  let totalRefunds = 0;
  let completedRefundCount = 0;

  refunds.forEach(function(refund) {

    const status = String(
      refund.refund_status || ''
    ).trim().toUpperCase();

    if (status !== 'COMPLETED') return;

    const orderId = String(
      refund.order_id || ''
    );

    if (!orderMap[orderId]) return;

    const refundDate = profitLossCleanDate_(
      refund.completed_at
    );

    if (!refundDate) return;

    if (
      refundDate < dateFrom ||
      refundDate > dateTo
    ) {
      return;
    }

    const amount = Number(refund.amount);

    if (
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return;
    }

    totalRefunds += amount;
    completedRefundCount++;

    const daily = profitLossGetDaily_(
      dailyMap,
      refundDate
    );

    daily.refunds += amount;

  });


  /* ---------------------------------------------------
     5. PROCESS ACTIVE EXPENSES

     นับเฉพาะ ACTIVE
     ใช้ expense_date
  --------------------------------------------------- */

  let totalExpenses = 0;
  let expenseCount = 0;

  const categoryMap = {};

  expenses.forEach(function(expense) {

    if (
      String(expense.restaurant_id || '') !== restaurantId ||
      String(expense.branch_id || '') !== branchId
    ) {
      return;
    }

    const status = String(
      expense.expense_status || ''
    ).trim().toUpperCase();

    if (status !== 'ACTIVE') return;

    const expenseDate = profitLossCleanDate_(
      expense.expense_date
    );

    if (!expenseDate) return;

    if (
      expenseDate < dateFrom ||
      expenseDate > dateTo
    ) {
      return;
    }

    const amount = Number(expense.amount);

    if (
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return;
    }

    totalExpenses += amount;
    expenseCount++;

    const category = String(
      expense.category || 'OTHER'
    ).toUpperCase();

    categoryMap[category] =
      (categoryMap[category] || 0) + amount;

    const daily = profitLossGetDaily_(
      dailyMap,
      expenseDate
    );

    daily.expenses += amount;

  });


  /* ---------------------------------------------------
     6. FINAL CALCULATIONS
  --------------------------------------------------- */

  totalSales = profitLossRound_(totalSales);

  totalRefunds = profitLossRound_(totalRefunds);

  totalFoodCost = profitLossRound_(totalFoodCost);

  uncostedSales = profitLossRound_(uncostedSales);

  totalExpenses = profitLossRound_(totalExpenses);

  const netSales = profitLossRound_(
    totalSales - totalRefunds
  );

  // กำไรที่แสดงเป็นยอดเบื้องต้น
  // หากมีรายการต้นทุนไม่ครบ จะระบุว่าไม่สมบูรณ์
  const grossProfit = profitLossRound_(
    netSales - totalFoodCost
  );

  const netProfit = profitLossRound_(
    grossProfit - totalExpenses
  );

  const grossMargin = netSales > 0
    ? profitLossRound_(
        (grossProfit / netSales) * 100
      )
    : 0;

  const netMargin = netSales > 0
    ? profitLossRound_(
        (netProfit / netSales) * 100
      )
    : 0;


  /* ---------------------------------------------------
     7. BUILD DAILY CHART DATA
  --------------------------------------------------- */

  const daily = [];

  const cursor = new Date(
    dateFrom + 'T00:00:00+07:00'
  );

  const end = new Date(
    dateTo + 'T00:00:00+07:00'
  );

  while (cursor <= end) {

    const dateKey = Utilities.formatDate(
      cursor,
      PROFIT_LOSS_CONFIG.TIMEZONE,
      'yyyy-MM-dd'
    );

    const item = dailyMap[dateKey] || {
      date: dateKey,
      sales: 0,
      refunds: 0,
      foodCost: 0,
      expenses: 0,
      uncostedSales: 0,
      paymentCount: 0
    };

    const dailyNetSales = profitLossRound_(
      item.sales - item.refunds
    );

    const dailyProfit = profitLossRound_(
      dailyNetSales -
      item.foodCost -
      item.expenses
    );

    daily.push({

      date: dateKey,

      sales: profitLossRound_(item.sales),

      refunds: profitLossRound_(item.refunds),

      netSales: dailyNetSales,

      foodCost: profitLossRound_(item.foodCost),

      expenses: profitLossRound_(item.expenses),

      uncostedSales: profitLossRound_(
        item.uncostedSales
      ),

      profit: dailyProfit,

      paymentCount: item.paymentCount

    });

    cursor.setDate(
      cursor.getDate() + 1
    );

  }


  /* ---------------------------------------------------
     8. CATEGORY SUMMARY
  --------------------------------------------------- */

  const categorySummary = Object.keys(
    categoryMap
  ).map(function(category) {

    return {
      category: category,
      amount: profitLossRound_(
        categoryMap[category]
      )
    };

  }).sort(function(a, b) {
    return b.amount - a.amount;
  });


  /* ---------------------------------------------------
     9. RETURN DATA
  --------------------------------------------------- */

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

      foodCost: totalFoodCost,

      grossProfit: grossProfit,

      expenses: totalExpenses,

      netProfit: netProfit,

      grossMargin: grossMargin,

      netMargin: netMargin,

      uncostedSales: uncostedSales,

      uncostedOrderCount: uncostedOrderCount,

      completedPaymentCount: completedPaymentCount,

      completedRefundCount: completedRefundCount,

      expenseCount: expenseCount,

      profitIsComplete: uncostedSales <= 0

    },

    daily: daily,

    expenseCategories: categorySummary,

    warnings: uncostedSales > 0
      ? [
          'มีรายการขายบางส่วนที่ยังไม่มี cost_snapshot',
          'กำไรที่แสดงยังไม่ใช่กำไรที่สมบูรณ์',
          'กรุณาตรวจสอบสูตรอาหารและต้นทุนของรายการเหล่านั้น'
        ]
      : [],

    currency: 'THB',

    generatedAt: new Date().toISOString()

  };

}


/* =====================================================
   2. READ SHEET
===================================================== */

function profitLossReadSheet_(ss, definition) {

  const sheet = ss.getSheetByName(
    definition.name
  );

  if (!sheet) {
    throw new Error(
      'ไม่พบชีต ' + definition.name
    );
  }

  const lastColumn = sheet.getLastColumn();

  if (lastColumn < 1) {
    throw new Error(
      'ชีต ' + definition.name + ' ไม่มีหัวตาราง'
    );
  }

  const headers = sheet.getRange(
    1,
    1,
    1,
    lastColumn
  ).getDisplayValues()[0].map(String);

  const missing = definition.headers.filter(
    function(header) {
      return headers.indexOf(header) < 0;
    }
  );

  if (missing.length > 0) {
    throw new Error(
      'ชีต ' + definition.name +
      ' ขาดคอลัมน์: ' +
      missing.join(', ')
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


/* =====================================================
   3. DAILY MAP
===================================================== */

function profitLossGetDaily_(map, date) {

  if (!map[date]) {

    map[date] = {

      date: date,

      sales: 0,

      refunds: 0,

      foodCost: 0,

      expenses: 0,

      uncostedSales: 0,

      paymentCount: 0

    };

  }

  return map[date];

}


/* =====================================================
   4. DATE HELPERS
===================================================== */

function profitLossCleanDate_(value) {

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
      PROFIT_LOSS_CONFIG.TIMEZONE,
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

  const check = new Date(
    Date.UTC(
      parts[0],
      parts[1] - 1,
      parts[2]
    )
  );

  if (
    check.getUTCFullYear() !== parts[0] ||
    check.getUTCMonth() !== parts[1] - 1 ||
    check.getUTCDate() !== parts[2]
  ) {
    return '';
  }

  return result;

}


/* =====================================================
   5. NUMBER HELPERS
===================================================== */

function profitLossRound_(value) {

  return Math.round(
    (Number(value || 0) + Number.EPSILON) * 100
  ) / 100;

}
