
/**
 * E-MENU — KITCHEN ORDER CANCELLATION
 *
 * แก้ไข:
 * - ครัวยกเลิกทีละเมนูด้วย ticket_id
 * - เปลี่ยนสถานะเฉพาะ order_item_id ที่เกี่ยวข้อง
 * - คืนสต็อกเฉพาะ Ticket ที่ถูกยกเลิก
 * - ไม่ปิดออเดอร์หลักหากยังมีเมนูอื่นอยู่
 *
 * กติกา:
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
   1. KITCHEN DIRECT CANCELLATION — ONE MENU ONLY
========================================================= */

function requestKitchenOrderCancellation(
  token,
  ticketId,
  reason
) {

  const session = requireUserPermission(
    token,
    'KITCHEN_UPDATE'
  );

  ticketId = String(ticketId || '').trim();
  reason = kitchenCancelCleanText_(reason, 500);

  if (!ticketId) {
    throw new Error('ไม่พบรหัสรายการอาหาร');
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

    const ticket = kitchenCancelFindTicket_(
      ss,
      ticketId,
      branchId
    );

    if (!ticket) {
      throw new Error(
        'ไม่พบรายการอาหาร กรุณาตรวจสอบ ticket_id ที่ส่งมาจากหน้าครัว'
      );
    }

    const orderId = String(ticket.order_id || '');

    if (!orderId) {
      throw new Error('ไม่พบรหัสออเดอร์ของรายการอาหาร');
    }

    const order = kitchenCancelFindOrder_(
      ss,
      restaurantId,
      branchId,
      orderId
    );

    if (!order) {
      throw new Error('ไม่พบออเดอร์ในสาขานี้');
    }

    kitchenCancelValidateOrder_(order);

    const status = String(
      ticket.ticket_status || 'NEW'
    ).toUpperCase();

    // ตรวจสอบเฉพาะเมนูที่กำลังยกเลิก
    kitchenCancelValidateCancellableStatuses_([
      status
    ]);

    if (!String(ticket.order_item_id || '').trim()) {
      throw new Error(
        'Ticket นี้ไม่มี order_item_id จึงไม่สามารถระบุเมนูที่จะยกเลิกได้'
      );
    }

    const requestSheet = kitchenCancelEnsureSheet_(
      ss,
      'KitchenCancellationRequests',
      KITCHEN_CANCEL_CONFIG.REQUEST_HEADERS
    );

    const existingRequests = kitchenCancelReadRows_(
      ss,
      'KitchenCancellationRequests'
    );

    const pendingRequests = existingRequests.filter(function(row) {
      return String(row.order_id) === orderId &&
        String(row.branch_id) === branchId &&
        String(row.request_status).toUpperCase() === 'PENDING';
    });

    const now = new Date();
    const requestId = kitchenCancelCreateId_('KCR');

    // ส่งเฉพาะ Ticket ที่ผู้ใช้กด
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

    // ปิดคำขอเก่าที่ยังค้างอยู่ในออเดอร์นี้
    pendingRequests.forEach(function(row) {
      kitchenCancelUpdateRow_(
        requestSheet,
        row._row,
        {
          request_status: 'CANCELLED_DIRECT',
          reviewed_by: userId,
          review_reason: 'ยกเลิกทันทีโดยครัว',
          reviewed_at: now
        }
      );
    });

    // บันทึกประวัติ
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
        review_reason: 'ยกเลิกเฉพาะเมนูโดยครัว',
        reviewed_at: now
      }
    );

    SpreadsheetApp.flush();

    return {
      success: true,
      status: 'CANCELLED',
      ticketId: ticketId,
      orderItemId: String(ticket.order_item_id),
      message: 'ยกเลิกเฉพาะรายการอาหารนี้เรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }

}


/* =========================================================
   2. STAFF APPROVE / REJECT OLD REQUESTS
   ระบบอนุมัติเก่ายังคงยกเลิกทั้งออเดอร์ได้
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

    if (String(request.request_status).toUpperCase() !== 'PENDING') {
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
      return String(ticket.ticket_status).toUpperCase() !== 'CANCELLED';
    });

    if (!tickets.length) {
      throw new Error('ไม่พบรายการครัวที่ยังสามารถยกเลิกได้');
    }

    const statuses = tickets.map(function(ticket) {
      return String(
        ticket.ticket_status || 'NEW'
      ).toUpperCase();
    });

    kitchenCancelValidateCancellableStatuses_(statuses);

    // คำขออนุมัติเดิมยังคงจัดการ Ticket ทั้งออเดอร์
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
      message: 'อนุมัติยกเลิกเรียบร้อยแล้ว'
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
      'ไม่สามารถยกเลิกได้ เนื่องจากรายการนี้กำลังทำอาหารหรือพร้อมเสิร์ฟแล้ว'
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
   เปลี่ยนเฉพาะ OrderItem ที่เชื่อมกับ Ticket ที่เลือก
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
    ['order_item_id', 'order_id', 'item_status']
  );

  const ticketSheet = kitchenCancelRequireSheet_(
    ss,
    'KitchenTickets',
    ['ticket_id', 'branch_id', 'order_id', 'ticket_status']
  );

  const orderSheet = kitchenCancelRequireSheet_(
    ss,
    'Orders',
    ['order_id', 'branch_id', 'order_status']
  );

  if (!tickets || !tickets.length) {
    throw new Error('ไม่มีรายการ Ticket สำหรับยกเลิก');
  }

  const itemRows = kitchenCancelReadRows_(
    ss,
    'OrderItems'
  );

  const orderItems = itemRows.filter(function(row) {
    return String(row.order_id) === options.orderId;
  });

  if (!orderItems.length) {
    throw new Error('ไม่พบรายการอาหารของออเดอร์นี้');
  }

  // รวบรวมเฉพาะ order_item_id ที่อยู่ใน Ticket ที่เลือก
  const selectedItemIds = {};

  tickets.forEach(function(ticket) {

    const itemId = String(
      ticket.order_item_id || ''
    ).trim();

    if (!itemId) {
      throw new Error(
        'Ticket ' + String(ticket.ticket_id || '') +
        ' ไม่มี order_item_id จึงไม่สามารถยกเลิกได้'
      );
    }

    selectedItemIds[itemId] = true;

  });

  const selectedItems = orderItems.filter(function(item) {
    return selectedItemIds[String(item.order_item_id)];
  });

  if (selectedItems.length !== Object.keys(selectedItemIds).length) {
    throw new Error(
      'ไม่พบ OrderItem ที่ตรงกับ Ticket ที่ต้องการยกเลิก ระบบหยุดเพื่อป้องกันการยกเลิกผิดเมนู'
    );
  }

  const itemHeaders = kitchenCancelGetHeaders_(itemSheet);
  const updatedAtColumn = itemHeaders.indexOf('updated_at') + 1;

  // ตรวจสอบและยกเลิกเฉพาะ Ticket ที่ส่งเข้ามา
  tickets.forEach(function(ticket) {

    const status = String(
      ticket.ticket_status || 'NEW'
    ).toUpperCase();

    let stockAction = 'NO_STOCK_DEDUCTION';

    // คืนสต็อกเฉพาะรายการที่เคยรับเข้าครัวแล้ว
    if (status === 'RECEIVED') {

      kitchenCancelReturnTicketStock_(
        ss,
        ticket,
        options
      );

      stockAction = 'RETURNED_TO_STOCK';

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
        stock_action: stockAction,
        requested_by: options.requestedBy,
        reviewed_by: options.reviewedBy,
        reason: options.reason,
        created_at: options.now
      }
    );

  });

  // เปลี่ยนสถานะเฉพาะเมนูที่ตรงกับ Ticket ที่ถูกยกเลิก
  selectedItems.forEach(function(item) {

    kitchenCancelUpdateByKey_(
      itemSheet,
      'order_item_id',
      String(item.order_item_id),
      'item_status',
      'CANCELLED'
    );

    if (updatedAtColumn > 0) {
      itemSheet.getRange(
        item._row,
        updatedAtColumn
      ).setValue(options.now);
    }

  });

  // ตรวจสอบเมนูที่ยังไม่ถูกยกเลิกในออเดอร์
  const refreshedItems = kitchenCancelReadRows_(
    ss,
    'OrderItems'
  ).filter(function(item) {
    return String(item.order_id) === options.orderId;
  });

  const remainingItems = refreshedItems.filter(function(item) {
    const status = String(
      item.item_status || ''
    ).toUpperCase();

    return status !== 'CANCELLED' &&
      status !== 'VOID';
  });

  // ปิดออเดอร์หลักเฉพาะเมื่อไม่มีเมนูเหลือจริง ๆ
  if (remainingItems.length === 0) {

    kitchenCancelUpdateByKey_(
      orderSheet,
      'order_id',
      options.orderId,
      'order_status',
      'CANCELLED'
    );

  }

  // บันทึกเหตุผลการยกเลิกลง Note
  const orderHeaders = kitchenCancelGetHeaders_(orderSheet);
  const noteColumn = orderHeaders.indexOf('note') + 1;

  if (noteColumn > 0) {

    const currentNote = String(order.note || '');

    const cancelledNames = selectedItems.map(function(item) {
      return String(item.menu_name_snapshot || item.order_item_id);
    });

    const cancellationNote =
      '\n[ยกเลิกเมนู] ' +
      cancelledNames.join(', ') +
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
    ).setValue(currentNote + cancellationNote);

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
          reason: 'คืนวัตถุดิบจากการยกเลิกรายการอาหาร',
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


function kitchenCancelFindTicket_(
  ss,
  ticketId,
  branchId
) {

  return kitchenCancelReadRows_(
    ss,
    'KitchenTickets'
  ).find(function(row) {

    return String(row.ticket_id) === String(ticketId) &&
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

  if (['PAID', 'CLOSED', 'CANCELLED'].indexOf(status) >= 0) {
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
