
/**
 * E-MENU RESTAURANT SYSTEM
 * CASHIER PAYMENT MANAGEMENT
 * Phase 5.2 — Payment Backend
 *
 * รองรับ:
 * - เงินสด (CASH)
 * - โอนเงิน (BANK_TRANSFER)
 * - แบ่งชำระหลายครั้ง
 * - ชำระหลายออเดอร์ใน Table Session เดียว
 * - ปิด Session เมื่อชำระครบเท่านั้น
 *
 * ใช้ชีตเดิม:
 * PaymentMethods
 * Payments
 * PaymentAllocations
 * Orders
 * OrderItems
 * TableSessions
 * TableSessionOrders
 * Tables
 */

const CASHIER_PAYMENT_CONFIG = Object.freeze({
  VIEW_PERMISSION: 'PAYMENT_VIEW',
  CREATE_PERMISSION: 'PAYMENT_CREATE',

  METHOD_HEADERS: [
    'payment_method_id',
    'branch_id',
    'method_code',
    'method_name',
    'is_active',
    'sort_order'
  ],

  PAYMENT_HEADERS: [
    'payment_id',
    'order_id',
    'payment_method_id',
    'amount',
    'reference_no',
    'payment_status',
    'paid_at',
    'received_by',
    'idempotency_key'
  ],

  ORDER_HEADERS: [
    'order_id',
    'restaurant_id',
    'branch_id',
    'table_session_id',
    'order_status',
    'grand_total',
    'paid_total',
    'balance_due',
    'closed_at'
  ],

  SESSION_HEADERS: [
    'table_session_id',
    'branch_id',
    'table_id',
    'session_status',
    'closed_at'
  ],

  TABLE_HEADERS: [
    'table_id',
    'branch_id',
    'table_status'
  ],

  SESSION_ORDER_HEADERS: [
    'id',
    'table_session_id',
    'order_id',
    'added_at'
  ]
});


/**
 * โหลดวิธีชำระเงิน
 * หากยังไม่มี CASH / BANK_TRANSFER
 * จะเพิ่มค่าเริ่มต้นให้สาขานั้น
 */
function getCashierPaymentMethods(token) {

  const auth = requireUserPermission(
    token,
    CASHIER_PAYMENT_CONFIG.VIEW_PERMISSION
  );

  const branchId = String(auth.user.branchId || '');

  if (!branchId) {
    throw new Error('ไม่พบข้อมูลสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const sheet = cashierPaymentGetSheet_(
    ss,
    'PaymentMethods',
    CASHIER_PAYMENT_CONFIG.METHOD_HEADERS
  );

  const headers = cashierPaymentHeaders_(sheet);
  let rows = cashierPaymentRows_(sheet, headers);

  const defaults = [
    {
      code: 'CASH',
      name: 'เงินสด',
      sort: 1
    },
    {
      code: 'BANK_TRANSFER',
      name: 'โอนเงิน',
      sort: 2
    }
  ];

  defaults.forEach(function(method) {

    const exists = rows.some(function(row) {
      return (
        String(row.branch_id) === branchId &&
        String(row.method_code).toUpperCase() === method.code
      );
    });

    if (!exists) {
      const record = {
        payment_method_id: cashierPaymentId_('PM'),
        branch_id: branchId,
        method_code: method.code,
        method_name: method.name,
        is_active: true,
        sort_order: method.sort
      };

      sheet.appendRow(
        headers.map(function(header) {
          return record[header] !== undefined
            ? record[header]
            : '';
        })
      );
    }
  });

  SpreadsheetApp.flush();

  rows = cashierPaymentRows_(sheet, headers);

  const methods = rows
    .filter(function(row) {
      return (
        String(row.branch_id) === branchId &&
        cashierPaymentIsActive_(row.is_active) &&
        ['CASH', 'BANK_TRANSFER'].includes(
          String(row.method_code).toUpperCase()
        )
      );
    })
    .sort(function(a, b) {
      return Number(a.sort_order || 0) -
        Number(b.sort_order || 0);
    })
    .map(function(row) {
      return {
        paymentMethodId: String(row.payment_method_id),
        code: String(row.method_code),
        name: String(row.method_name)
      };
    });

  return {
    success: true,
    methods: methods
  };
}


/**
 * รับชำระเงินสำหรับโต๊ะหนึ่ง Session
 *
 * amount คือจำนวนเงินที่ต้องการนำมาชำระจริง
 * ไม่อนุญาตให้จ่ายเกินยอดคงเหลือ
 */
function submitCashierPayment(token, data) {

  const auth = requireUserPermission(
    token,
    CASHIER_PAYMENT_CONFIG.CREATE_PERMISSION
  );

  if (!data || typeof data !== 'object') {
    throw new Error('ข้อมูลการชำระเงินไม่ถูกต้อง');
  }

  const userId = String(auth.user.userId || '');
  const restaurantId = String(auth.user.restaurantId || '');
  const branchId = String(auth.user.branchId || '');

  const sessionId = String(
    data.tableSessionId || ''
  ).trim();

  const methodCode = String(
    data.methodCode || ''
  ).trim().toUpperCase();

  const referenceNo = String(
    data.referenceNo || ''
  ).trim().substring(0, 150);

  const idempotencyKey = String(
    data.idempotencyKey || ''
  ).trim();

  const amount = cashierPaymentRound_(
    Number(data.amount)
  );

  if (!sessionId) {
    throw new Error('ไม่พบ Session ของโต๊ะ');
  }

  if (!['CASH', 'BANK_TRANSFER'].includes(methodCode)) {
    throw new Error('วิธีชำระเงินไม่ถูกต้อง');
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('จำนวนเงินต้องมากกว่า 0');
  }

  if (!idempotencyKey || idempotencyKey.length > 150) {
    throw new Error('รหัสรายการชำระเงินไม่ถูกต้อง');
  }

  if (!restaurantId || !branchId || !userId) {
    throw new Error('ข้อมูลบัญชีผู้ใช้ไม่ครบถ้วน');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const ss = getRestaurantSetupSpreadsheet_();

    const methodSheet = cashierPaymentGetSheet_(
      ss,
      'PaymentMethods',
      CASHIER_PAYMENT_CONFIG.METHOD_HEADERS
    );

    const paymentSheet = cashierPaymentGetSheet_(
      ss,
      'Payments',
      CASHIER_PAYMENT_CONFIG.PAYMENT_HEADERS
    );

    const orderSheet = cashierPaymentGetSheet_(
      ss,
      'Orders',
      CASHIER_PAYMENT_CONFIG.ORDER_HEADERS
    );

    const sessionSheet = cashierPaymentGetSheet_(
      ss,
      'TableSessions',
      CASHIER_PAYMENT_CONFIG.SESSION_HEADERS
    );

    const tableSheet = cashierPaymentGetSheet_(
      ss,
      'Tables',
      CASHIER_PAYMENT_CONFIG.TABLE_HEADERS
    );

    const linkSheet = cashierPaymentGetSheet_(
      ss,
      'TableSessionOrders',
      CASHIER_PAYMENT_CONFIG.SESSION_ORDER_HEADERS
    );

    const methodHeaders = cashierPaymentHeaders_(methodSheet);
    const paymentHeaders = cashierPaymentHeaders_(paymentSheet);
    const orderHeaders = cashierPaymentHeaders_(orderSheet);
    const sessionHeaders = cashierPaymentHeaders_(sessionSheet);
    const tableHeaders = cashierPaymentHeaders_(tableSheet);
    const linkHeaders = cashierPaymentHeaders_(linkSheet);

    const methods = cashierPaymentRows_(
      methodSheet,
      methodHeaders
    );

    const method = methods.find(function(row) {
      return (
        String(row.branch_id) === branchId &&
        String(row.method_code).toUpperCase() === methodCode &&
        cashierPaymentIsActive_(row.is_active)
      );
    });

    if (!method) {
      throw new Error('ไม่พบวิธีชำระเงินนี้ หรือถูกปิดใช้งาน');
    }

    const payments = cashierPaymentRows_(
      paymentSheet,
      paymentHeaders
    );

    // ป้องกันการบันทึกรายการเดิมซ้ำ
    const duplicate = payments.some(function(row) {
      return String(row.idempotency_key || '') === idempotencyKey;
    });

    if (duplicate) {
      return {
        success: true,
        duplicate: true,
        message: 'รายการนี้ถูกบันทึกไปแล้ว กรุณารีเฟรชข้อมูล'
      };
    }

    const sessions = cashierPaymentRows_(
      sessionSheet,
      sessionHeaders
    );

    const tableSession = sessions.find(function(row) {
      return (
        String(row.table_session_id) === sessionId &&
        String(row.branch_id) === branchId &&
        String(row.session_status).toUpperCase() === 'OPEN'
      );
    });

    if (!tableSession) {
      throw new Error('Session นี้ถูกปิดแล้ว หรือไม่พบข้อมูลโต๊ะ');
    }

    const orders = cashierPaymentRows_(
      orderSheet,
      orderHeaders
    );

    const links = cashierPaymentRows_(
      linkSheet,
      linkHeaders
    );

    const linkedIds = links
      .filter(function(row) {
        return String(row.table_session_id) === sessionId;
      })
      .map(function(row) {
        return String(row.order_id);
      });

    const sessionOrders = orders
      .filter(function(order) {

        const direct =
          String(order.table_session_id || '') === sessionId;

        const linked =
          linkedIds.indexOf(String(order.order_id)) >= 0;

        const status = String(
          order.order_status || ''
        ).toUpperCase();

        return (
          String(order.restaurant_id) === restaurantId &&
          String(order.branch_id) === branchId &&
          (direct || linked) &&
          !['CANCELLED', 'CLOSED', 'PAID'].includes(status)
        );

      })
      .map(function(order) {

        const grand = cashierPaymentRound_(
          Number(order.grand_total || 0)
        );

        const paid = cashierPaymentRound_(
          Number(order.paid_total || 0)
        );

        const balance = order.balance_due !== '' &&
          order.balance_due !== null &&
          order.balance_due !== undefined
          ? cashierPaymentRound_(Number(order.balance_due))
          : cashierPaymentRound_(grand - paid);

        return {
          order: order,
          balance: Math.max(0, balance),
          createdAt: order.created_at || ''
        };

      })
      .filter(function(item) {
        return item.balance > 0;
      })
      .sort(function(a, b) {
        return new Date(a.createdAt) - new Date(b.createdAt);
      });

    const totalBalance = cashierPaymentRound_(
      sessionOrders.reduce(function(sum, item) {
        return sum + item.balance;
      }, 0)
    );

    if (totalBalance <= 0) {
      throw new Error('ไม่มียอดค้างชำระในโต๊ะนี้');
    }

    if (amount > totalBalance) {
      throw new Error(
        'จำนวนเงินเกินยอดค้างชำระ ' +
        totalBalance.toFixed(2) +
        ' บาท'
      );
    }

    let remainingPayment = amount;
    const now = new Date();
    const paymentRecords = [];
    const updatedOrders = [];

    // กระจายยอดชำระไปยังออเดอร์เก่าก่อน
    sessionOrders.forEach(function(item) {

      if (remainingPayment <= 0) return;

      const applied = cashierPaymentRound_(
        Math.min(item.balance, remainingPayment)
      );

      if (applied <= 0) return;

      const order = item.order;
      const orderId = String(order.order_id);

      const paymentRecord = {
        payment_id: cashierPaymentId_('PAY'),
        order_id: orderId,
        payment_method_id: String(method.payment_method_id),
        amount: applied,
        reference_no: referenceNo,
        payment_status: 'COMPLETED',
        paid_at: now,
        received_by: userId,
        idempotency_key: idempotencyKey
      };

      paymentRecords.push(
        paymentHeaders.map(function(header) {
          return paymentRecord[header] !== undefined
            ? paymentRecord[header]
            : '';
        })
      );

      const oldPaid = cashierPaymentRound_(
        Number(order.paid_total || 0)
      );

      const newPaid = cashierPaymentRound_(
        oldPaid + applied
      );

      const grand = cashierPaymentRound_(
        Number(order.grand_total || 0)
      );

      const newBalance = Math.max(
        0,
        cashierPaymentRound_(grand - newPaid)
      );

      updatedOrders.push({
        orderId: orderId,
        paidTotal: newPaid,
        balanceDue: newBalance,
        isPaid: newBalance <= 0
      });

      remainingPayment = cashierPaymentRound_(
        remainingPayment - applied
      );

    });

    if (paymentRecords.length === 0) {
      throw new Error('ไม่สามารถกระจายยอดชำระไปยังออเดอร์ได้');
    }

    // บันทึก Payments
    const firstPaymentRow = paymentSheet.getLastRow() + 1;

    paymentSheet.getRange(
      firstPaymentRow,
      1,
      paymentRecords.length,
      paymentHeaders.length
    ).setValues(paymentRecords);

    // อัปเดต Orders
    const orderRows = orderSheet.getDataRange().getValues();
    const orderIndex = {};

    orderHeaders.forEach(function(header, index) {
      orderIndex[header] = index;
    });

    updatedOrders.forEach(function(update) {

      for (let i = 1; i < orderRows.length; i++) {

        if (
          String(orderRows[i][orderIndex.order_id]) !==
          update.orderId
        ) {
          continue;
        }

        const rowNumber = i + 1;

        orderSheet.getRange(
          rowNumber,
          orderIndex.paid_total + 1
        ).setValue(update.paidTotal);

        orderSheet.getRange(
          rowNumber,
          orderIndex.balance_due + 1
        ).setValue(update.balanceDue);

        if (update.isPaid) {
          orderSheet.getRange(
            rowNumber,
            orderIndex.order_status + 1
          ).setValue('PAID');

          orderSheet.getRange(
            rowNumber,
            orderIndex.closed_at + 1
          ).setValue(now);
        }

        break;
      }

    });

    const newTotalBalance = cashierPaymentRound_(
      totalBalance - amount
    );

    let sessionClosed = false;

    // ปิด Session และคืนโต๊ะเมื่อชำระครบเท่านั้น
    if (newTotalBalance <= 0) {

      const sessionIndex = {};
      sessionHeaders.forEach(function(header, index) {
        sessionIndex[header] = index;
      });

      const sessionRows = sessionSheet.getDataRange().getValues();

      for (let i = 1; i < sessionRows.length; i++) {

        if (
          String(sessionRows[i][sessionIndex.table_session_id]) ===
          sessionId
        ) {
          const rowNumber = i + 1;

          sessionSheet.getRange(
            rowNumber,
            sessionIndex.session_status + 1
          ).setValue('CLOSED');

          sessionSheet.getRange(
            rowNumber,
            sessionIndex.closed_at + 1
          ).setValue(now);

          break;
        }
      }

      // คืนสถานะโต๊ะให้พร้อมรับลูกค้ารอบใหม่
      const tableId = String(tableSession.table_id || '');
      const tableIndex = {};

      tableHeaders.forEach(function(header, index) {
        tableIndex[header] = index;
      });

      const tableRows = tableSheet.getDataRange().getValues();

      for (let i = 1; i < tableRows.length; i++) {

        if (
          String(tableRows[i][tableIndex.table_id]) === tableId &&
          String(tableRows[i][tableIndex.branch_id]) === branchId
        ) {
          tableSheet.getRange(
            i + 1,
            tableIndex.table_status + 1
          ).setValue('AVAILABLE');

          break;
        }
      }

      sessionClosed = true;
    }

    SpreadsheetApp.flush();

    return {
      success: true,
      duplicate: false,
      appliedAmount: amount,
      remainingBalance: newTotalBalance,
      paymentMethod: methodCode,
      sessionClosed: sessionClosed,
      message: sessionClosed
        ? 'ชำระเงินครบแล้ว ปิดบิลและเคลียร์โต๊ะเรียบร้อย'
        : 'บันทึกการชำระเงินแล้ว ยังมียอดค้างชำระ'
    };

  } finally {
    lock.releaseLock();
  }
}


/* =====================================================
   INTERNAL HELPERS
===================================================== */

function cashierPaymentGetSheet_(ss, name, requiredHeaders) {

  const sheet = ss.getSheetByName(name);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + name);
  }

  const headers = cashierPaymentHeaders_(sheet);

  const missing = requiredHeaders.filter(function(header) {
    return headers.indexOf(header) < 0;
  });

  if (missing.length) {
    throw new Error(
      'ชีต ' + name + ' ขาดคอลัมน์: ' + missing.join(', ')
    );
  }

  return sheet;
}


function cashierPaymentHeaders_(sheet) {

  if (sheet.getLastColumn() < 1) {
    throw new Error('ชีต ' + sheet.getName() + ' ไม่มีหัวตาราง');
  }

  return sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0].map(String);
}


function cashierPaymentRows_(sheet, headers) {

  if (sheet.getLastRow() < 2) return [];

  const values = sheet.getRange(
    2,
    1,
    sheet.getLastRow() - 1,
    headers.length
  ).getValues();

  return values.map(function(row) {

    const result = {};

    headers.forEach(function(header, index) {
      result[header] = row[index];
    });

    return result;
  });
}


function cashierPaymentIsActive_(value) {

  const text = String(
    value == null ? '' : value
  ).trim().toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE'
  );
}


function cashierPaymentRound_(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}


function cashierPaymentId_(prefix) {

  return prefix + '_' +
    Utilities.getUuid()
      .replace(/-/g, '')
      .substring(0, 16)
      .toUpperCase();
}
