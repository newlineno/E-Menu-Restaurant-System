
/**
 * E-MENU RESTAURANT SYSTEM
 * TAKEAWAY CASHIER
 *
 * แยกบิลกลับบ้านจาก Table Session
 * ชำระเงินโดยอ้างอิง order_id โดยตรง
 */

const TAKEAWAY_CASHIER_CONFIG = {
  PERMISSION_VIEW: 'PAYMENT_VIEW',
  PERMISSION_CREATE: 'PAYMENT_CREATE',

  ORDER_HEADERS: [
    'order_id',
    'order_number',
    'restaurant_id',
    'branch_id',
    'order_type',
    'table_session_id',
    'queue_id',
    'order_status',
    'subtotal',
    'discount_total',
    'tax_total',
    'service_charge_total',
    'grand_total',
    'paid_total',
    'balance_due',
    'note',
    'created_at',
    'created_by',
    'closed_at'
  ],

  ITEM_HEADERS: [
    'order_item_id',
    'order_id',
    'round_id',
    'menu_id',
    'menu_name_snapshot',
    'quantity',
    'unit_price',
    'discount_amount',
    'line_total',
    'cost_snapshot',
    'item_note',
    'item_status',
    'created_at',
    'updated_at'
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

  METHOD_HEADERS: [
    'payment_method_id',
    'branch_id',
    'method_code',
    'method_name',
    'is_active',
    'sort_order'
  ]
};


/**
 * โหลดออเดอร์กลับบ้านที่ยังมียอดค้าง
 */
function getCashierTakeawayOrders(token) {

  const auth = requireUserPermission(
    token,
    TAKEAWAY_CASHIER_CONFIG.PERMISSION_VIEW
  );

  const restaurantId = String(auth.user.restaurantId || '');
  const branchId = String(auth.user.branchId || '');

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านหรือสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const orders = cashierReadSheet_(
    ss,
    'Orders',
    TAKEAWAY_CASHIER_CONFIG.ORDER_HEADERS
  );

  const items = cashierReadSheet_(
    ss,
    'OrderItems',
    TAKEAWAY_CASHIER_CONFIG.ITEM_HEADERS
  );

  const result = orders
    .filter(function(order) {

      const status = String(
        order.order_status || ''
      ).toUpperCase();

      return (
        String(order.restaurant_id) === restaurantId &&
        String(order.branch_id) === branchId &&
        String(order.order_type).toUpperCase() === 'TAKEAWAY' &&
        !['CANCELLED', 'CLOSED', 'PAID'].includes(status) &&
        Number(order.balance_due || 0) > 0
      );

    })
    .map(function(order) {

      const orderId = String(order.order_id);

      const orderItems = items
        .filter(function(item) {
          return (
            String(item.order_id) === orderId &&
            String(item.item_status).toUpperCase() !== 'CANCELLED'
          );
        })
        .map(function(item) {
          return {
            menuName: String(item.menu_name_snapshot || ''),
            quantity: Number(item.quantity || 0),
            unitPrice: Number(item.unit_price || 0),
            lineTotal: Number(item.line_total || 0),
            note: String(item.item_note || ''),
            status: String(item.item_status || '')
          };
        });

      const grandTotal = Number(order.grand_total || 0);
      const paidTotal = Number(order.paid_total || 0);

      return {
        orderId: orderId,
        orderNumber: String(order.order_number || ''),
        orderType: 'TAKEAWAY',
        status: String(order.order_status || ''),
        createdAt: cashierFormatDate_(order.created_at),
        note: String(order.note || ''),
        grandTotal: grandTotal,
        paidTotal: paidTotal,
        balanceDue: Number(
          order.balance_due != null
            ? order.balance_due
            : grandTotal - paidTotal
        ),
        items: orderItems
      };

    })
    .sort(function(a, b) {
      return a.orderNumber.localeCompare(
        b.orderNumber,
        undefined,
        { numeric: true }
      );
    });

  return {
    success: true,
    orders: result,
    totalOrders: result.length,
    totalBalance: result.reduce(function(sum, order) {
      return sum + order.balanceDue;
    }, 0),
    currency: 'THB'
  };
}


/**
 * รับชำระเงินออเดอร์กลับบ้าน
 *
 * ไม่ใช้ TableSessions
 * ไม่แก้ไขสถานะโต๊ะ
 */
function submitCashierTakeawayPayment(token, data) {

  const auth = requireUserPermission(
    token,
    TAKEAWAY_CASHIER_CONFIG.PERMISSION_CREATE
  );

  if (!data || typeof data !== 'object') {
    throw new Error('ข้อมูลการชำระเงินไม่ถูกต้อง');
  }

  const restaurantId = String(auth.user.restaurantId || '');
  const branchId = String(auth.user.branchId || '');
  const userId = String(auth.user.userId || '');

  const orderId = String(data.orderId || '').trim();

  const methodCode = String(
    data.methodCode || ''
  ).trim().toUpperCase();

  const amount = Math.round(
    (Number(data.amount) + Number.EPSILON) * 100
  ) / 100;

  const referenceNo = String(
    data.referenceNo || ''
  ).trim().substring(0, 150);

  const idempotencyKey = String(
    data.idempotencyKey || ''
  ).trim();

  if (!orderId) {
    throw new Error('ไม่พบรหัสออเดอร์');
  }

  if (!['CASH', 'BANK_TRANSFER'].includes(methodCode)) {
    throw new Error('วิธีชำระเงินไม่ถูกต้อง');
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('จำนวนเงินไม่ถูกต้อง');
  }

  if (!idempotencyKey || idempotencyKey.length > 150) {
    throw new Error('รหัสรายการชำระเงินไม่ถูกต้อง');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const ss = getRestaurantSetupSpreadsheet_();

    const orderSheet = ss.getSheetByName('Orders');
    const paymentSheet = ss.getSheetByName('Payments');
    const methodSheet = ss.getSheetByName('PaymentMethods');

    if (!orderSheet || !paymentSheet || !methodSheet) {
      throw new Error('ไม่พบชีตที่จำเป็นสำหรับรับชำระเงิน');
    }

    const orderHeaders = cashierPaymentHeaders_(orderSheet);
    const paymentHeaders = cashierPaymentHeaders_(paymentSheet);
    const methodHeaders = cashierPaymentHeaders_(methodSheet);

    const required = {
      Orders: TAKEAWAY_CASHIER_CONFIG.ORDER_HEADERS,
      Payments: TAKEAWAY_CASHIER_CONFIG.PAYMENT_HEADERS,
      PaymentMethods: TAKEAWAY_CASHIER_CONFIG.METHOD_HEADERS
    };

    [
      [orderHeaders, required.Orders, 'Orders'],
      [paymentHeaders, required.Payments, 'Payments'],
      [methodHeaders, required.PaymentMethods, 'PaymentMethods']
    ].forEach(function(check) {
      check[1].forEach(function(header) {
        if (check[0].indexOf(header) < 0) {
          throw new Error(
            'ชีต ' + check[2] + ' ไม่มีคอลัมน์ ' + header
          );
        }
      });
    });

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
      throw new Error('ไม่พบวิธีชำระเงินที่เปิดใช้งาน');
    }

    const payments = cashierPaymentRows_(
      paymentSheet,
      paymentHeaders
    );

    const duplicate = payments.some(function(row) {
      return String(row.idempotency_key || '') === idempotencyKey;
    });

    if (duplicate) {
      return {
        success: true,
        duplicate: true,
        message: 'รายการชำระเงินนี้ถูกบันทึกแล้ว'
      };
    }

    const orders = cashierPaymentRows_(
      orderSheet,
      orderHeaders
    );

    const order = orders.find(function(row) {
      return (
        String(row.order_id) === orderId &&
        String(row.restaurant_id) === restaurantId &&
        String(row.branch_id) === branchId &&
        String(row.order_type).toUpperCase() === 'TAKEAWAY'
      );
    });

    if (!order) {
      throw new Error('ไม่พบออเดอร์กลับบ้านนี้');
    }

    const status = String(
      order.order_status || ''
    ).toUpperCase();

    if (['CANCELLED', 'CLOSED', 'PAID'].includes(status)) {
      throw new Error('ออเดอร์นี้ไม่สามารถรับชำระได้');
    }

    const grandTotal = Math.round(
      Number(order.grand_total || 0) * 100
    ) / 100;

    const paidTotal = Math.round(
      Number(order.paid_total || 0) * 100
    ) / 100;

    const balance = Math.round(
      Number(
        order.balance_due != null
          ? order.balance_due
          : grandTotal - paidTotal
      ) * 100
    ) / 100;

    if (balance <= 0) {
      throw new Error('ออเดอร์นี้ชำระครบแล้ว');
    }

    if (amount > balance) {
      throw new Error(
        'จำนวนเงินเกินยอดค้างชำระ ' +
        balance.toFixed(2) + ' บาท'
      );
    }

    const newPaid = Math.round(
      (paidTotal + amount) * 100
    ) / 100;

    const newBalance = Math.max(
      0,
      Math.round((grandTotal - newPaid) * 100) / 100
    );

    const now = new Date();

    const paymentRecord = {
      payment_id: cashierPaymentId_('PAY'),
      order_id: orderId,
      payment_method_id: String(method.payment_method_id),
      amount: amount,
      reference_no: referenceNo,
      payment_status: 'COMPLETED',
      paid_at: now,
      received_by: userId,
      idempotency_key: idempotencyKey
    };

    const paymentRow = paymentSheet.getLastRow() + 1;

    paymentSheet.getRange(
      paymentRow,
      1,
      1,
      paymentHeaders.length
    ).setValues([
      paymentHeaders.map(function(header) {
        return paymentRecord[header] !== undefined
          ? paymentRecord[header]
          : '';
      })
    ]);

    const orderIndex = {};
    orderHeaders.forEach(function(header, index) {
      orderIndex[header] = index;
    });

    const orderValues = orderSheet.getDataRange().getValues();

    let targetRow = -1;

    for (let i = 1; i < orderValues.length; i++) {
      if (String(orderValues[i][orderIndex.order_id]) === orderId) {
        targetRow = i + 1;
        break;
      }
    }

    if (targetRow < 0) {
      throw new Error('ไม่พบแถวข้อมูลออเดอร์');
    }

    orderSheet.getRange(
      targetRow,
      orderIndex.paid_total + 1
    ).setValue(newPaid);

    orderSheet.getRange(
      targetRow,
      orderIndex.balance_due + 1
    ).setValue(newBalance);

    let closed = false;

    if (newBalance <= 0) {

      orderSheet.getRange(
        targetRow,
        orderIndex.order_status + 1
      ).setValue('PAID');

      orderSheet.getRange(
        targetRow,
        orderIndex.closed_at + 1
      ).setValue(now);

      closed = true;
    }

    SpreadsheetApp.flush();

    return {
      success: true,
      duplicate: false,
      orderId: orderId,
      orderNumber: String(order.order_number || ''),
      appliedAmount: amount,
      paidTotal: newPaid,
      remainingBalance: newBalance,
      orderClosed: closed,
      message: closed
        ? 'รับชำระครบแล้ว ปิดบิลกลับบ้านเรียบร้อย'
        : 'บันทึกการชำระเงินแล้ว ยังมียอดค้าง'
    };

  } finally {
    lock.releaseLock();
  }
}
