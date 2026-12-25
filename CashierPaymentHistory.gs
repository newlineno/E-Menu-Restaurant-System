
/**
 * E-MENU — CASHIER PAYMENT HISTORY
 * อ่านประวัติจาก Payments เดิมเท่านั้น
 * ไม่สร้างรายการชำระเงินใหม่ และไม่แก้ไขข้อมูลเดิม
 */

const PAYMENT_HISTORY_CONFIG = Object.freeze({
  PERMISSION: 'PAYMENT_VIEW',

  PAYMENT_HEADERS: [
    'payment_id',
    'order_id',
    'payment_method_id',
    'amount',
    'reference_no',
    'payment_status',
    'paid_at',
    'received_by'
  ],

  ORDER_HEADERS: [
    'order_id',
    'order_number',
    'restaurant_id',
    'branch_id',
    'order_type'
  ],

  METHOD_HEADERS: [
    'payment_method_id',
    'branch_id',
    'method_code',
    'method_name'
  ],

  USER_HEADERS: [
    'user_id',
    'restaurant_id',
    'branch_id',
    'display_name'
  ],

  MAX_RESULTS: 500
});


/**
 * โหลดประวัติการชำระเงิน
 *
 * filters:
 * - dateFrom: YYYY-MM-DD
 * - dateTo: YYYY-MM-DD
 * - orderNumber: เลขออเดอร์
 * - orderType: ALL / DINE_IN / TAKEAWAY
 * - methodCode: ALL / CASH / BANK_TRANSFER
 */
function getCashierPaymentHistory(token, filters) {

  const auth = requireUserPermission(
    token,
    PAYMENT_HISTORY_CONFIG.PERMISSION
  );

  const restaurantId = String(auth.user.restaurantId || '');
  const branchId = String(auth.user.branchId || '');

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านหรือสาขาของผู้ใช้งาน');
  }

  filters = filters && typeof filters === 'object'
    ? filters
    : {};

  const dateFrom = paymentHistoryCleanDate_(filters.dateFrom);
  const dateTo = paymentHistoryCleanDate_(filters.dateTo);

  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new Error('วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด');
  }

  const orderNumberQuery = String(
    filters.orderNumber || ''
  ).trim().toLowerCase();

  const orderTypeFilter = String(
    filters.orderType || 'ALL'
  ).trim().toUpperCase();

  const methodCodeFilter = String(
    filters.methodCode || 'ALL'
  ).trim().toUpperCase();

  if (!['ALL', 'DINE_IN', 'TAKEAWAY'].includes(orderTypeFilter)) {
    throw new Error('ประเภทออเดอร์ไม่ถูกต้อง');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const paymentSheet = paymentHistoryGetSheet_(
    ss,
    'Payments',
    PAYMENT_HISTORY_CONFIG.PAYMENT_HEADERS
  );

  const orderSheet = paymentHistoryGetSheet_(
    ss,
    'Orders',
    PAYMENT_HISTORY_CONFIG.ORDER_HEADERS
  );

  const methodSheet = paymentHistoryGetSheet_(
    ss,
    'PaymentMethods',
    PAYMENT_HISTORY_CONFIG.METHOD_HEADERS
  );

  const userSheet = paymentHistoryGetSheet_(
    ss,
    'Users',
    PAYMENT_HISTORY_CONFIG.USER_HEADERS
  );

  const payments = paymentHistoryReadObjects_(paymentSheet);
  const orders = paymentHistoryReadObjects_(orderSheet);
  const methods = paymentHistoryReadObjects_(methodSheet);
  const users = paymentHistoryReadObjects_(userSheet);

  const orderMap = {};
  orders.forEach(function(order) {
    if (
      String(order.restaurant_id) === restaurantId &&
      String(order.branch_id) === branchId
    ) {
      orderMap[String(order.order_id)] = order;
    }
  });

  const methodMap = {};
  methods.forEach(function(method) {
    if (String(method.branch_id) === branchId) {
      methodMap[String(method.payment_method_id)] = method;
    }
  });

  const userMap = {};
  users.forEach(function(user) {
    if (
      String(user.restaurant_id) === restaurantId &&
      String(user.branch_id) === branchId
    ) {
      userMap[String(user.user_id)] =
        String(user.display_name || user.user_id);
    }
  });

  const timezone = Session.getScriptTimeZone() || 'Asia/Bangkok';

  const results = payments
    .map(function(payment) {

      const order = orderMap[String(payment.order_id)];

      // ไม่แสดงข้อมูลออเดอร์จากร้านหรือสาขาอื่น
      if (!order) return null;

      const paidAt = payment.paid_at;
      const paidDate = paymentHistoryFormatDate_(
        paidAt,
        timezone
      );

      const method = methodMap[
        String(payment.payment_method_id)
      ] || {};

      const methodCode = String(method.method_code || '');
      const orderType = String(
        order.order_type || ''
      ).toUpperCase();

      if (dateFrom && paidDate < dateFrom) return null;
      if (dateTo && paidDate > dateTo) return null;

      if (
        orderNumberQuery &&
        String(order.order_number || '')
          .toLowerCase()
          .indexOf(orderNumberQuery) < 0
      ) {
        return null;
      }

      if (
        orderTypeFilter === 'TAKEAWAY' &&
        orderType !== 'TAKEAWAY'
      ) {
        return null;
      }

      if (
        orderTypeFilter === 'DINE_IN' &&
        orderType === 'TAKEAWAY'
      ) {
        return null;
      }

      if (
        methodCodeFilter !== 'ALL' &&
        methodCode !== methodCodeFilter
      ) {
        return null;
      }

      return {
        paymentId: String(payment.payment_id || ''),
        orderId: String(payment.order_id || ''),
        orderNumber: String(order.order_number || '-'),
        orderType: orderType === 'TAKEAWAY'
          ? 'TAKEAWAY'
          : 'DINE_IN',
        orderTypeName: orderType === 'TAKEAWAY'
          ? 'กลับบ้าน'
          : 'ทานที่ร้าน',
        methodCode: methodCode,
        methodName: String(
          method.method_name || methodCode || 'ไม่ระบุ'
        ),
        amount: Number(payment.amount || 0),
        referenceNo: String(payment.reference_no || ''),
        status: String(payment.payment_status || ''),
        paidAt: paymentHistoryFormatDateTime_(
          paidAt,
          timezone
        ),
        paidDate: paidDate,
        receivedBy: userMap[
          String(payment.received_by || '')
        ] || String(payment.received_by || '-')
      };
    })
    .filter(function(item) {
      return item !== null;
    })
    .sort(function(a, b) {
      return b.paidDate.localeCompare(a.paidDate) ||
        b.paidAt.localeCompare(a.paidAt);
    });

  const totalRecords = results.length;
  const limitedResults = results.slice(
    0,
    PAYMENT_HISTORY_CONFIG.MAX_RESULTS
  );

  const completedTotal = results.reduce(function(sum, item) {
    return String(item.status).toUpperCase() === 'COMPLETED'
      ? sum + item.amount
      : sum;
  }, 0);

  return {
    success: true,
    records: limitedResults,
    totalRecords: totalRecords,
    displayedRecords: limitedResults.length,
    completedTotal: Math.round(
      (completedTotal + Number.EPSILON) * 100
    ) / 100,
    currency: 'THB',
    message: totalRecords > PAYMENT_HISTORY_CONFIG.MAX_RESULTS
      ? 'แสดงรายการล่าสุด 500 รายการ กรุณากำหนดตัวกรองเพื่อค้นหาเพิ่มเติม'
      : ''
  };
}


/* =========================
   INTERNAL HELPERS
========================= */

function paymentHistoryGetSheet_(ss, name, requiredHeaders) {

  const sheet = ss.getSheetByName(name);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + name);
  }

  const headers = paymentHistoryHeaders_(sheet);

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


function paymentHistoryHeaders_(sheet) {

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


function paymentHistoryReadObjects_(sheet) {

  if (sheet.getLastRow() < 2) return [];

  const headers = paymentHistoryHeaders_(sheet);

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


function paymentHistoryCleanDate_(value) {

  const text = String(value || '').trim();

  if (!text) return '';

  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new Error('รูปแบบวันที่ไม่ถูกต้อง');
  }

  const parts = text.split('-').map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);

  if (
    date.getFullYear() !== parts[0] ||
    date.getMonth() !== parts[1] - 1 ||
    date.getDate() !== parts[2]
  ) {
    throw new Error('วันที่ที่ระบุไม่มีอยู่จริง');
  }

  return text;
}


function paymentHistoryFormatDate_(value, timezone) {

  if (!value) return '';

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (isNaN(date.getTime())) return '';

  return Utilities.formatDate(
    date,
    timezone,
    'yyyy-MM-dd'
  );
}


function paymentHistoryFormatDateTime_(value, timezone) {

  if (!value) return '-';

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (isNaN(date.getTime())) return '-';

  return Utilities.formatDate(
    date,
    timezone,
    'dd/MM/yyyy HH:mm:ss'
  );
}
