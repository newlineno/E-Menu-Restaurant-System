
/**
 * E-MENU — KITCHEN ORDER CANCELLATION
 *
 * ยกเลิกเฉพาะรายการอาหารที่เลือกด้วย ticket_id
 *
 * NEW      : ยกเลิกได้
 * RECEIVED : ยกเลิกได้ และคืนวัตถุดิบ
 * PREPARING: ยกเลิกไม่ได้
 * READY    : ยกเลิกไม่ได้
 * SERVED   : ยกเลิกไม่ได้
 */

const KITCHEN_CANCEL_CONFIG = Object.freeze({

  REQUEST_HEADERS: [
    'request_id',
    'restaurant_id',
    'branch_id',
    'order_id',
    'order_number',
    'requested_by',
    'reason',
    'request_status',
    'created_at',
    'reviewed_by',
    'review_reason',
    'reviewed_at'
  ],

  LOG_HEADERS: [
    'log_id',
    'restaurant_id',
    'branch_id',
    'order_id',
    'order_number',
    'ticket_id',
    'ticket_status_before_cancel',
    'stock_action',
    'requested_by',
    'reviewed_by',
    'reason',
    'created_at'
  ],

  MOVEMENT_HEADERS: [
    'movement_id',
    'branch_id',
    'ingredient_id',
    'lot_id',
    'movement_type',
    'quantity_in',
    'quantity_out',
    'unit_cost',
    'reference_type',
    'reference_id',
    'reason',
    'created_at',
    'created_by',
    'idempotency_key'
  ]

});


/* =========================================================
   1. CANCEL ONE KITCHEN TICKET
========================================================= */

function requestKitchenOrderCancellation(
  token,
  selectedId,
  reason
) {

  const session = requireUserPermission(
    token,
    'KITCHEN_UPDATE'
  );

  selectedId = String(selectedId || '').trim();
  reason = kitchenCancelCleanText_(reason, 500);

  if (!selectedId) {
    throw new Error('ไม่พบรหัสรายการอาหารที่ต้องการยกเลิก');
  }

  if (!reason) {
    throw new Error('กรุณาระบุเหตุผลที่ต้องการยกเลิก');
  }

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  const userId = kitchenCancelUserId_(session);

  if (!restaurantId || !branchId || !userId) {
    throw new Error('ไม่พบข้อมูลร้าน สาขา หรือผู้ใช้งาน');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const allTickets = kitchenCancelReadRows_(
      ss,
      'KitchenTickets'
    );

    // ค้นหาด้วย ticket_id ก่อน
    let ticket = allTickets.find(function(row) {

      return String(row.ticket_id || '') === selectedId &&
        String(row.branch_id || '') === branchId;

    });

    // รองรับ order_item_id
    if (!ticket) {

      const matches = allTickets.filter(function(row) {

        return String(row.order_item_id || '') === selectedId &&
          String(row.branch_id || '') === branchId &&
          String(row.ticket_status || '').toUpperCase() !== 'CANCELLED';

      });

      if (matches.length === 1) {
        ticket = matches[0];
      } else if (matches.length > 1) {
        throw new Error(
          'พบหลาย Ticket ของรายการนี้ กรุณาส่ง ticket_id โดยตรง'
        );
      }

    }

    // รองรับโค้ดหน้าจอเก่าที่ส่ง order_id
    if (!ticket) {

      const matches = allTickets.filter(function(row) {

        const status = String(
          row.ticket_status || 'NEW'
        ).toUpperCase();

        return String(row.order_id || '') === selectedId &&
          String(row.branch_id || '') === branchId &&
          ['NEW', 'RECEIVED'].indexOf(status) >= 0;

      });

      if (matches.length === 1) {
        ticket = matches[0];
      } else if (matches.length > 1) {
        throw new Error(
          'ออเดอร์นี้มีหลายรายการอาหาร กรุณาเลือกยกเลิกทีละเมนู'
        );
      }

    }

    if (!ticket) {
      throw new Error(
        'ไม่พบ Ticket ของรายการอาหารนี้ กรุณาตรวจสอบรหัสที่ส่งจากหน้าครัว'
      );
    }

    const orderId = String(ticket.order_id || '');

    const order = kitchenCancelFindOrder_(
      ss,
      restaurantId,
      branchId,
      orderId
    );

    if (!order) {
      throw new Error('ไม่พบออเดอร์ที่เชื่อมกับรายการอาหารนี้');
    }

    kitchenCancelValidateOrder_(order);

    const ticketStatus = String(
      ticket.ticket_status || 'NEW'
    ).toUpperCase();

    kitchenCancelValidateCancellableStatuses_([
      ticketStatus
    ]);

    const requestSheet = kitchenCancelEnsureSheet_(
      ss,
      'KitchenCancellationRequests',
      KITCHEN_CANCEL_CONFIG.REQUEST_HEADERS
    );

    const requestId = kitchenCancelCreateId_('KCR');
    const now = new Date();

    // ยกเลิกเฉพาะ Ticket ที่เลือก
    kitchenCancelApplyOrder_(
      ss,
      order,
      [ticket],
      {
        requestId: requestId,
        restaurantId: restaurantId,
        branchId: branchId,
        orderId: orderId,
        orderNumber: String(order.order_number || ''),
        requestedBy: userId,
        reviewedBy: userId,
        reason: reason,
        now: now,
        direct: true
      }
    );

    kitchenCancelAppendObject_(
      requestSheet,
      {
        request_id: requestId,
        restaurant_id: restaurantId,
        branch_id: branchId,
        order_id: orderId,
        order_number: String(order.order_number || ''),
        requested_by: userId,
        reason: reason,
        request_status: 'CANCELLED_DIRECT',
        created_at: now,
        reviewed_by: userId,
        review_reason: 'ยกเลิกเฉพาะรายการอาหารโดยครัว',
        reviewed_at: now
      }
    );

    SpreadsheetApp.flush();

    return {
      success: true,
      status: 'CANCELLED',
      ticketId: String(ticket.ticket_id || ''),
      orderItemId: String(ticket.order_item_id || ''),
      message: 'ยกเลิกรายการอาหารนี้เรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }

}


/* =========================================================
   2. STAFF APPROVE / REJECT
========================================================= */

function reviewKitchenOrderCancellation(
  token,
  requestId,
  decision,
  reviewReason
) {

  const session = requireUserPermission(
    token,
    'ORDER_CANCEL'
  );

  requestId = String(requestId || '').trim();
  decision = String(decision || '').trim().toUpperCase();

  reviewReason = kitchenCancelCleanText_(
    reviewReason,
    500
  );

  if (!requestId) {
    throw new Error('ไม่พบรหัสคำขอยกเลิก');
  }

  if (['APPROVE', 'REJECT'].indexOf(decision) < 0) {
    throw new Error('คำสั่งอนุมัติไม่ถูกต้อง');
  }

  if (decision === 'REJECT' && !reviewReason) {
    throw new Error('กรุณาระบุเหตุผลที่ไม่อนุมัติ');
  }

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  const userId = kitchenCancelUserId_(session);

  if (!restaurantId || !branchId || !userId) {
    throw new Error('ไม่พบข้อมูลร้าน สาขา หรือผู้ใช้งาน');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const requestSheet = kitchenCancelEnsureSheet_(
      ss,
      'KitchenCancellationRequests',
      KITCHEN_CANCEL_CONFIG.REQUEST_HEADERS
    );

    const requests = kitchenCancelReadRows_(
      ss,
      'KitchenCancellationRequests'
    );

    const request = requests.find(function(row) {

      return String(row.request_id) === requestId &&
        String(row.restaurant_id) === restaurantId &&
        String(row.branch_id) === branchId;

    });

    if (!request) {
      throw new Error('ไม่พบคำขอยกเลิก');
    }

    if (
      String(request.request_status).toUpperCase() !== 'PENDING'
    ) {
      throw new Error('คำขอนี้ได้รับการจัดการไปแล้ว');
    }

    const now = new Date();

    if (decision === 'REJECT') {

      kitchenCancelUpdateRow_(
        requestSheet,
        request._row,
        {
          request_status: 'REJECTED',
          reviewed_by: userId,
          review_reason: reviewReason,
          reviewed_at: now
        }
      );

      SpreadsheetApp.flush();

      return {
        success: true,
        status: 'REJECTED',
        message: 'ปฏิเสธคำขอยกเลิกแล้ว'
      };

    }

    const order = kitchenCancelFindOrder_(
      ss,
      restaurantId,
      branchId,
      String(request.order_id)
    );

    if (!order) {
      throw new Error('ไม่พบออเดอร์ที่เกี่ยวข้อง');
    }

    kitchenCancelValidateOrder_(order);

    const tickets = kitchenCancelGetTickets_(
      ss,
      String(request.order_id),
      branchId
    ).filter(function(ticket) {

      return String(ticket.ticket_status || '').toUpperCase() !== 'CANCELLED';

    });

    if (!tickets.length) {
      throw new Error('ไม่พบรายการครัวที่ยังยกเลิกได้');
    }

    const statuses = tickets.map(function(ticket) {
      return String(ticket.ticket_status || 'NEW').toUpperCase();
    });

    kitchenCancelValidateCancellableStatuses_(statuses);

    kitchenCancelApplyOrder_(
      ss,
      order,
      tickets,
      {
        requestId: requestId,
        restaurantId: restaurantId,
        branchId: branchId,
        orderId: String(request.order_id),
        orderNumber: String(request.order_number || ''),
        requestedBy: String(request.requested_by || ''),
        reviewedBy: userId,
        reason: String(request.reason || ''),
        now: now,
        direct: false
      }
    );

    kitchenCancelUpdateRow_(
      requestSheet,
      request._row,
      {
        request_status: 'APPROVED',
        reviewed_by: userId,
        review_reason: reviewReason,
        reviewed_at: now
      }
    );

    SpreadsheetApp.flush();

    return {
      success: true,
      status: 'APPROVED',
      message: 'อนุมัติยกเลิกรายการเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }

}


/* =========================================================
   3. VALIDATE CANCELLABLE STATUSES
========================================================= */

function kitchenCancelValidateCancellableStatuses_(statuses) {

  const blockedStatuses = statuses.filter(function(status) {

    return [
      'PREPARING',
      'READY',
      'SERVED'
    ].indexOf(status) >= 0;

  });

  if (blockedStatuses.length) {
    throw new Error(
      'ไม่สามารถยกเลิกได้ เนื่องจากรายการเข้าสู่ขั้นตอนกำลังทำอาหารหรือพร้อมเสิร์ฟแล้ว'
    );
  }

  const invalidStatuses = statuses.filter(function(status) {

    return [
      'NEW',
      'RECEIVED'
    ].indexOf(status) < 0;

  });

  if (invalidStatuses.length) {
    throw new Error(
      'พบสถานะรายการครัวที่ไม่รองรับ: ' +
      invalidStatuses.join(', ')
    );
  }

}


/* =========================================================
   4. APPLY CANCELLATION
   ยกเลิกเฉพาะรายการที่เลือก
   และคำนวณยอดเงินใหม่หลังยกเลิก
========================================================= */

function kitchenCancelApplyOrder_(
  ss,
  order,
  tickets,
  options
) {

  const itemSheet = kitchenCancelRequireSheet_(
    ss,
    'OrderItems',
    [
      'order_item_id',
      'order_id',
      'item_status'
    ]
  );

  const ticketSheet = kitchenCancelRequireSheet_(
    ss,
    'KitchenTickets',
    [
      'ticket_id',
      'branch_id',
      'order_id',
      'order_item_id',
      'ticket_status'
    ]
  );

  const orderSheet = kitchenCancelRequireSheet_(
    ss,
    'Orders',
    [
      'order_id',
      'branch_id',
      'order_status',
      'subtotal',
      'discount_total',
      'tax_total',
      'service_charge_total',
      'grand_total',
      'paid_total',
      'balance_due'
    ]
  );

  const itemRows = kitchenCancelReadRows_(
    ss,
    'OrderItems'
  );

  // เก็บเฉพาะ order_item_id ของ Ticket ที่เลือก
  const targetItemIds = {};

  tickets.forEach(function(ticket) {

    const itemId = String(ticket.order_item_id || '');

    if (itemId) {
      targetItemIds[itemId] = true;
    }

  });

  const targetItems = itemRows.filter(function(item) {

    return String(item.order_id || '') === options.orderId &&
      !!targetItemIds[String(item.order_item_id || '')] &&
      String(item.item_status || '').toUpperCase() !== 'CANCELLED';

  });

  if (!targetItems.length) {
    throw new Error(
      'ไม่พบรายการอาหารที่ยังไม่ถูกยกเลิกใน Ticket นี้'
    );
  }

  // อัปเดตเฉพาะ Ticket ที่เลือก
  tickets.forEach(function(ticket) {

    const status = String(
      ticket.ticket_status || 'NEW'
    ).toUpperCase();

    // คืนวัตถุดิบเฉพาะ Ticket ที่เคยรับเข้าครัวและตัดสต็อกแล้ว
    if (status === 'RECEIVED') {

      kitchenCancelReturnTicketStock_(
        ss,
        ticket,
        options
      );

    }

    kitchenCancelUpdateByKey_(
      ticketSheet,
      'ticket_id',
      String(ticket.ticket_id),
      'ticket_status',
      'CANCELLED'
    );

    kitchenCancelAppendLog_(
      ss,
      {
        restaurant_id: options.restaurantId,
        branch_id: options.branchId,
        order_id: options.orderId,
        order_number: options.orderNumber,
        ticket_id: String(ticket.ticket_id),
        ticket_status_before_cancel: status,
        stock_action: status === 'RECEIVED'
          ? 'RETURNED_TO_STOCK'
          : 'NO_STOCK_DEDUCTION',
        requested_by: options.requestedBy,
        reviewed_by: options.reviewedBy,
        reason: options.reason,
        created_at: options.now
      }
    );

  });

  // เปลี่ยนสถานะเฉพาะ OrderItems ที่เชื่อมกับ Ticket
  targetItems.forEach(function(item) {

    kitchenCancelUpdateByKey_(
      itemSheet,
      'order_item_id',
      String(item.order_item_id),
      'item_status',
      'CANCELLED'
    );

    const headers = kitchenCancelGetHeaders_(itemSheet);

    const updatedAtColumn =
      headers.indexOf('updated_at') + 1;

    if (updatedAtColumn > 0) {

      itemSheet.getRange(
        item._row,
        updatedAtColumn
      ).setValue(options.now);

    }

  });

  // อ่านรายการทั้งหมดใหม่หลังเปลี่ยนสถานะ
  const refreshedItems = kitchenCancelReadRows_(
    ss,
    'OrderItems'
  ).filter(function(item) {

    return String(item.order_id || '') === options.orderId;

  });

  const activeItems = refreshedItems.filter(function(item) {

    return String(item.item_status || '').toUpperCase() !== 'CANCELLED';

  });

  const allCancelled =
    refreshedItems.length > 0 &&
    activeItems.length === 0;

  /*
   * คำนวณยอดใหม่จากรายการที่ยังไม่ถูกยกเลิก
   *
   * line_total เป็นยอดสุทธิของรายการอาหารแต่ละรายการ
   * หากไม่มี line_total จะคำนวณจาก quantity * unit_price
   * หัก discount_amount ของรายการนั้น
   *
   * ไม่หัก discount_amount ซ้ำอีกครั้ง
   */

  let activeSubtotal = 0;

  activeItems.forEach(function(item) {

    const quantity = Number(item.quantity || 0);
    const unitPrice = Number(item.unit_price || 0);
    const itemDiscount = Number(item.discount_amount || 0);

    let lineTotal;

    if (
      item.line_total !== '' &&
      item.line_total !== null &&
      item.line_total !== undefined
    ) {

      lineTotal = Number(item.line_total);

    } else {

      lineTotal = (quantity * unitPrice) - itemDiscount;

    }

    if (!Number.isFinite(lineTotal)) {
      lineTotal = 0;
    }

    activeSubtotal += lineTotal;

  });

  const oldSubtotal = Number(order.subtotal || 0);
  const oldTax = Number(order.tax_total || 0);
  const oldServiceCharge = Number(
    order.service_charge_total || 0
  );

  const orderDiscount = Number(
    order.discount_total || 0
  );

  const paidTotal = Number(
    order.paid_total || 0
  );

  const newSubtotal = allCancelled
    ? 0
    : Math.max(0, activeSubtotal);

  /*
   * ปรับภาษีและ Service Charge ตามสัดส่วนยอดอาหารที่เหลือ
   * เพื่อไม่คงยอดภาษี/ค่าบริการของอาหารที่ถูกยกเลิกไว้เต็มจำนวน
   */

  let newTax = 0;
  let newServiceCharge = 0;

  if (!allCancelled && oldSubtotal > 0) {

    const remainingRatio = Math.min(
      1,
      Math.max(0, newSubtotal / oldSubtotal)
    );

    newTax = oldTax * remainingRatio;
    newServiceCharge = oldServiceCharge * remainingRatio;

  } else if (!allCancelled) {

    newTax = oldTax;
    newServiceCharge = oldServiceCharge;

  }

  newTax = Math.round(newTax * 100) / 100;
  newServiceCharge = Math.round(newServiceCharge * 100) / 100;

  const newGrandTotal = allCancelled
    ? 0
    : Math.max(
        0,
        Math.round(
          (
            newSubtotal -
            orderDiscount +
            newTax +
            newServiceCharge
          ) * 100
        ) / 100
      );

  const newBalanceDue = Math.max(
    0,
    Math.round(
      (newGrandTotal - paidTotal) * 100
    ) / 100
  );

  // อัปเดตยอดเงินใน Orders โดยตรง
  kitchenCancelUpdateRow_(
    orderSheet,
    order._row,
    {
      subtotal: newSubtotal,
      tax_total: newTax,
      service_charge_total: newServiceCharge,
      grand_total: newGrandTotal,
      balance_due: newBalanceDue,
      order_status: allCancelled
        ? 'CANCELLED'
        : String(order.order_status || 'OPEN')
    }
  );

  // บันทึกประวัติการยกเลิกลงหมายเหตุ
  const orderHeaders = kitchenCancelGetHeaders_(orderSheet);

  const noteColumn = orderHeaders.indexOf('note') + 1;

  if (noteColumn > 0) {

    const cancelledNames = targetItems.map(function(item) {

      return String(
        item.menu_name_snapshot ||
        item.order_item_id ||
        'รายการอาหาร'
      );

    }).join(', ');

    const note =
      '\n[ยกเลิกรายการอาหาร] ' +
      cancelledNames +
      ' | เหตุผล: ' +
      options.reason +
      ' | โดย: ' +
      options.reviewedBy +
      ' | เวลา: ' +
      Utilities.formatDate(
        options.now,
        'Asia/Bangkok',
        'yyyy-MM-dd HH:mm:ss'
      );

    orderSheet.getRange(
      order._row,
      noteColumn
    ).setValue(String(order.note || '') + note);

  }

}


/* =========================================================
   5. RETURN STOCK FOR RECEIVED TICKETS
========================================================= */

function kitchenCancelReturnTicketStock_(
  ss,
  ticket,
  options
) {

  const ticketId = String(ticket.ticket_id || '');

  const movementSheet = kitchenCancelRequireSheet_(
    ss,
    'StockMovements',
    KITCHEN_CANCEL_CONFIG.MOVEMENT_HEADERS
  );

  const lotSheet = kitchenCancelRequireSheet_(
    ss,
    'IngredientLots',
    [
      'lot_id',
      'branch_id',
      'ingredient_id',
      'quantity_remaining'
    ]
  );

  const movementRows = kitchenCancelReadRows_(
    ss,
    'StockMovements'
  );

  const originalMovements = movementRows.filter(function(row) {

    return String(row.reference_type) === 'KITCHEN_TICKET' &&
      String(row.reference_id) === ticketId &&
      String(row.movement_type) === 'RECIPE_OUT' &&
      Number(row.quantity_out || 0) > 0;

  });

  if (!originalMovements.length) {
    return;
  }

  const lotRows = kitchenCancelReadRows_(
    ss,
    'IngredientLots'
  );

  const lotHeaders = kitchenCancelGetHeaders_(lotSheet);

  const remainingColumn =
    lotHeaders.indexOf('quantity_remaining') + 1;

  originalMovements.forEach(function(original) {

    const idempotencyKey =
      'KITCHEN_CANCEL_RETURN|' +
      options.requestId + '|' +
      String(original.movement_id);

    const alreadyReturned = movementRows.some(function(row) {

      return String(row.idempotency_key) === idempotencyKey;

    });

    if (alreadyReturned) {
      return;
    }

    const lot = lotRows.find(function(row) {

      return String(row.lot_id) === String(original.lot_id) &&
        String(row.branch_id) === String(options.branchId) &&
        String(row.ingredient_id) === String(original.ingredient_id);

    });

    if (!lot) {
      throw new Error(
        'ไม่พบ Lot สำหรับคืนวัตถุดิบ: ' +
        String(original.lot_id)
      );
    }

    const quantity = Number(original.quantity_out || 0);

    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error('จำนวนวัตถุดิบที่ต้องคืนไม่ถูกต้อง');
    }

    const currentBalance = Number(
      lot.quantity_remaining || 0
    );

    const newBalance = currentBalance + quantity;

    lotSheet.getRange(
      lot._row,
      remainingColumn
    ).setValue(newBalance);

    try {

      kitchenCancelAppendObject_(
        movementSheet,
        {
          movement_id: kitchenCancelCreateId_('MOV'),
          branch_id: options.branchId,
          ingredient_id: String(original.ingredient_id),
          lot_id: String(original.lot_id),
          movement_type: 'CANCELLATION_RETURN',
          quantity_in: quantity,
          quantity_out: 0,
          unit_cost: Number(original.unit_cost || 0),
          reference_type: 'KITCHEN_CANCELLATION',
          reference_id: options.requestId,
          reason: 'คืนวัตถุดิบจากการยกเลิกรายการอาหารก่อนเริ่มทำอาหาร',
          created_at: options.now,
          created_by: options.reviewedBy,
          idempotency_key: idempotencyKey
        }
      );

    } catch (error) {

      lotSheet.getRange(
        lot._row,
        remainingColumn
      ).setValue(currentBalance);

      SpreadsheetApp.flush();
      throw error;

    }

    movementRows.push({
      idempotency_key: idempotencyKey
    });

    lot.quantity_remaining = newBalance;

  });

  SpreadsheetApp.flush();

}


/* =========================================================
   6. ORDER / TICKET HELPERS
========================================================= */

function kitchenCancelFindOrder_(
  ss,
  restaurantId,
  branchId,
  orderId
) {

  return kitchenCancelReadRows_(
    ss,
    'Orders'
  ).find(function(row) {

    return String(row.order_id) === String(orderId) &&
      String(row.restaurant_id) === String(restaurantId) &&
      String(row.branch_id) === String(branchId);

  }) || null;

}


function kitchenCancelGetTickets_(
  ss,
  orderId,
  branchId
) {

  return kitchenCancelReadRows_(
    ss,
    'KitchenTickets'
  ).filter(function(row) {

    return String(row.order_id) === String(orderId) &&
      String(row.branch_id) === String(branchId);

  });

}


function kitchenCancelValidateOrder_(order) {

  const status = String(
    order.order_status || ''
  ).toUpperCase();

  if ([
    'PAID',
    'CLOSED',
    'CANCELLED'
  ].indexOf(status) >= 0) {

    throw new Error(
      'ออเดอร์นี้ชำระเงิน ปิดบิล หรือถูกยกเลิกไปแล้ว'
    );

  }

}


/* =========================================================
   7. CANCELLATION LOG
========================================================= */

function kitchenCancelAppendLog_(
  ss,
  data
) {

  const sheet = kitchenCancelEnsureSheet_(
    ss,
    'KitchenCancellationLogs',
    KITCHEN_CANCEL_CONFIG.LOG_HEADERS
  );

  kitchenCancelAppendObject_(
    sheet,
    Object.assign(
      {
        log_id: kitchenCancelCreateId_('KCL')
      },
      data
    )
  );

}


/* =========================================================
   8. SHEET HELPERS
========================================================= */

function kitchenCancelEnsureSheet_(
  ss,
  sheetName,
  requiredHeaders
) {

  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {

    sheet = ss.insertSheet(sheetName);

    sheet.getRange(
      1,
      1,
      1,
      requiredHeaders.length
    ).setValues([requiredHeaders]);

    sheet.setFrozenRows(1);

    return sheet;

  }

  const headers = kitchenCancelGetHeaders_(sheet);

  const missing = requiredHeaders.filter(function(header) {

    return headers.indexOf(header) < 0;

  });

  if (missing.length) {
    throw new Error(
      'ชีต ' + sheetName +
      ' ขาดคอลัมน์: ' +
      missing.join(', ')
    );
  }

  return sheet;

}


function kitchenCancelRequireSheet_(
  ss,
  sheetName,
  requiredHeaders
) {

  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + sheetName);
  }

  const headers = kitchenCancelGetHeaders_(sheet);

  const missing = requiredHeaders.filter(function(header) {

    return headers.indexOf(header) < 0;

  });

  if (missing.length) {
    throw new Error(
      'ชีต ' + sheetName +
      ' ขาดคอลัมน์: ' +
      missing.join(', ')
    );
  }

  return sheet;

}


function kitchenCancelGetHeaders_(sheet) {

  if (sheet.getLastColumn() < 1) {
    return [];
  }

  return sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0].map(function(value) {

    return String(value || '').trim();

  });

}


function kitchenCancelReadRows_(
  ss,
  sheetName
) {

  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + sheetName);
  }

  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return [];
  }

  const headers = values[0].map(function(value) {

    return String(value || '').trim();

  });

  return values.slice(1).map(function(row, index) {

    const object = {
      _row: index + 2
    };

    headers.forEach(function(header, column) {

      object[header] = row[column];

    });

    return object;

  });

}


function kitchenCancelAppendObject_(
  sheet,
  data
) {

  const headers = kitchenCancelGetHeaders_(sheet);

  sheet.appendRow(
    headers.map(function(header) {

      return Object.prototype.hasOwnProperty.call(data, header)
        ? data[header]
        : '';

    })
  );

}


function kitchenCancelUpdateRow_(
  sheet,
  rowNumber,
  data
) {

  const headers = kitchenCancelGetHeaders_(sheet);

  Object.keys(data).forEach(function(key) {

    const column = headers.indexOf(key) + 1;

    if (column > 0) {

      sheet.getRange(
        rowNumber,
        column
      ).setValue(data[key]);

    }

  });

}


function kitchenCancelUpdateByKey_(
  sheet,
  keyHeader,
  keyValue,
  targetHeader,
  value
) {

  const headers = kitchenCancelGetHeaders_(sheet);

  const keyColumn = headers.indexOf(keyHeader) + 1;
  const targetColumn = headers.indexOf(targetHeader) + 1;

  if (!keyColumn || !targetColumn) {
    throw new Error('ไม่พบคอลัมน์สำหรับอัปเดตข้อมูล');
  }

  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    throw new Error('ไม่พบข้อมูลที่ต้องการแก้ไข');
  }

  const values = sheet.getRange(
    2,
    keyColumn,
    lastRow - 1,
    1
  ).getDisplayValues();

  for (let i = 0; i < values.length; i++) {

    if (String(values[i][0]) === String(keyValue)) {

      sheet.getRange(
        i + 2,
        targetColumn
      ).setValue(value);

      return;

    }

  }

  throw new Error('ไม่พบรายการที่ต้องการอัปเดต');

}


/* =========================================================
   9. COMMON HELPERS
========================================================= */

function kitchenCancelUserId_(session) {

  return String(
    session.user.userId ||
    session.user.username ||
    ''
  );

}


function kitchenCancelCleanText_(
  value,
  maxLength
) {

  const text = String(value || '').trim();

  if (text.length > maxLength) {
    throw new Error('ข้อความยาวเกินกำหนด');
  }

  return text;

}


function kitchenCancelCreateId_(prefix) {

  return prefix + '_' +
    Utilities.getUuid()
      .replace(/-/g, '')
      .toUpperCase();

}
