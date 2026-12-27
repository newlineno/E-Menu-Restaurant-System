
/**
 * E-MENU — CUSTOMER TABLE ORDERS
 * ประวัติออเดอร์สะสมตาม Table Session
 *
 * รองรับชื่อ Field ทั้งแบบเดิมและแบบที่ CustomerPage.html ใช้งาน
 */

function getCustomerTableOrders(publicToken) {

  const page = getCustomerPageData(publicToken);

  if (!page || !page.success) {
    throw new Error('ไม่สามารถตรวจสอบโต๊ะได้');
  }

  const token = String(publicToken || '').trim().toLowerCase();
  const ss = getTableManagementSpreadsheet_();

  const tables = customerTableOrdersRead_(ss, 'Tables');

  const table = tables.find(function(row) {
    return String(row.public_token || '').toLowerCase() === token;
  });

  if (!table) {
    throw new Error('ไม่พบโต๊ะจาก QR Code นี้');
  }

  const branchId = String(table.branch_id || '');
  const tableId = String(table.table_id || '');

  const sessions = customerTableOrdersRead_(ss, 'TableSessions');

  const activeSession = sessions.find(function(row) {
    return String(row.table_id || '') === tableId &&
      String(row.branch_id || '') === branchId &&
      String(row.session_status || '').toUpperCase() === 'OPEN';
  });

  if (!activeSession) {
    return {
      success: true,
      active: false,
      sessionId: '',
      items: [],
      itemCount: 0,
      subtotal: 0,
      grandTotal: 0,
      paidTotal: 0,
      balanceDue: 0
    };
  }

  const sessionId = String(activeSession.table_session_id || '');

  // อ่านรายการ Order ที่เชื่อมกับ Session
  const links = customerTableOrdersRead_(
    ss,
    'TableSessionOrders'
  ).filter(function(row) {
    return String(row.table_session_id || '') === sessionId;
  });

  const linkedIds = new Set(
    links.map(function(row) {
      return String(row.order_id || '');
    })
  );

  // รองรับทั้งการเชื่อมผ่าน TableSessionOrders
  // และการเชื่อมโดยตรงผ่าน Orders.table_session_id
  const orders = customerTableOrdersRead_(
    ss,
    'Orders'
  ).filter(function(order) {

    const direct =
      String(order.table_session_id || '') === sessionId;

    const linked = linkedIds.has(
      String(order.order_id || '')
    );

    const status = String(
      order.order_status || ''
    ).toUpperCase();

    return String(order.branch_id || '') === branchId &&
      (direct || linked) &&
      !['CANCELLED', 'VOID'].includes(status);
  });

  const orderMap = {};
  const orderIds = new Set();

  orders.forEach(function(order) {
    const id = String(order.order_id || '');
    orderMap[id] = order;
    orderIds.add(id);
  });

  // อ่านรายการอาหาร
  const items = customerTableOrdersRead_(
    ss,
    'OrderItems'
  ).filter(function(item) {
    return orderIds.has(String(item.order_id || ''));
  });

  const itemIds = new Set(
    items.map(function(item) {
      return String(item.order_item_id || '');
    })
  );

  // อ่านตัวเลือกอาหาร
  const modifiers = customerTableOrdersRead_(
    ss,
    'OrderItemModifiers'
  ).filter(function(row) {
    return itemIds.has(String(row.order_item_id || ''));
  });

  // อ่านสถานะครัว
  const tickets = customerTableOrdersRead_(
    ss,
    'KitchenTickets'
  ).filter(function(row) {
    return itemIds.has(String(row.order_item_id || ''));
  });

  const modifierMap = {};
  const ticketMap = {};

  modifiers.forEach(function(row) {

    const id = String(row.order_item_id || '');

    if (!modifierMap[id]) {
      modifierMap[id] = [];
    }

    const optionName = String(
      row.option_name_snapshot || ''
    );

    const modifierName = String(
      row.modifier_name_snapshot || ''
    );

    const quantity = Number(row.quantity || 1);
    const price = Number(row.price_delta_snapshot || 0);

    modifierMap[id].push({
      name: optionName,
      group: modifierName,
      quantity: quantity,
      price: price,

      // รองรับ CustomerPage.html
      optionName: optionName,
      modifierName: modifierName
    });

  });

  tickets.forEach(function(row) {

    const id = String(row.order_item_id || '');

    const status = String(
      row.ticket_status || ''
    ).toUpperCase();

    if (
      !ticketMap[id] ||
      customerTableOrdersStatusRank_(status) >
      customerTableOrdersStatusRank_(ticketMap[id])
    ) {
      ticketMap[id] = status;
    }

  });

  // คำนวณยอดเงิน
  let subtotal = 0;
  let paidTotal = 0;
  let balanceDue = 0;

  orders.forEach(function(order) {

    subtotal += Number(order.grand_total || 0);
    paidTotal += Number(order.paid_total || 0);

    const balance = order.balance_due !== '' &&
      order.balance_due != null
      ? Number(order.balance_due)
      : Number(order.grand_total || 0) -
        Number(order.paid_total || 0);

    balanceDue += Math.max(0, balance);

  });

  // จัดรูปแบบข้อมูลให้ตรงกับ CustomerPage.html
  const resultItems = items.map(function(item) {

    const id = String(item.order_item_id || '');
    const order = orderMap[String(item.order_id || '')] || {};

    const itemStatus = String(
      item.item_status || ''
    ).toUpperCase();

    const ticketStatus = ticketMap[id] || '';

    const cancelled =
      itemStatus === 'CANCELLED' ||
      ticketStatus === 'CANCELLED';

    const status = cancelled
      ? 'CANCELLED'
      : (ticketStatus || itemStatus || 'PENDING');

    const menuName = String(
      item.menu_name_snapshot || 'รายการอาหาร'
    );

    const quantity = Number(item.quantity || 0);
    const unitPrice = Number(item.unit_price || 0);

    const lineTotal = Number(
      item.line_total != null
        ? item.line_total
        : unitPrice * quantity
    );

    const note = String(item.item_note || '');

    const menuId = String(item.menu_id || '');

    return {

      // Field หลัก
      id: id,
      orderItemId: id,
      orderId: String(item.order_id || ''),
      orderNumber: String(order.order_number || ''),
      menuId: menuId,
      menuName: menuName,
      quantity: quantity,
      unitPrice: unitPrice,
      lineTotal: lineTotal,
      total: lineTotal,
      note: note,
      status: status,
      cancelled: cancelled,

      // Field สำรองสำหรับโค้ดเดิม
      order_item_id: id,
      order_id: String(item.order_id || ''),
      order_number: String(order.order_number || ''),
      menu_id: menuId,
      menu_name_snapshot: menuName,
      item_note: note,
      item_status: itemStatus,
      ticketStatus: ticketStatus,
      itemStatus: itemStatus,
      line_total: lineTotal,

      modifiers: modifierMap[id] || []

    };

  });

  return {

    success: true,

    active: true,

    sessionId: sessionId,

    items: resultItems,

    itemCount: resultItems
      .filter(function(item) {
        return !item.cancelled;
      })
      .reduce(function(total, item) {
        return total + item.quantity;
      }, 0),

    subtotal: customerTableOrdersRound_(subtotal),

    grandTotal: customerTableOrdersRound_(subtotal),

    paidTotal: customerTableOrdersRound_(paidTotal),

    balanceDue: customerTableOrdersRound_(
      Math.max(0, balanceDue)
    ),

    updatedAt: new Date().toISOString()

  };

}


/* =========================================
   HELPERS
========================================= */

function customerTableOrdersRead_(ss, name) {

  const sheet = ss.getSheetByName(name);

  if (!sheet || sheet.getLastRow() < 2) {
    return [];
  }

  const values = sheet.getDataRange().getValues();

  const headers = values[0].map(function(value) {
    return String(value || '').trim();
  });

  return values.slice(1).map(function(row) {

    const result = {};

    headers.forEach(function(header, index) {
      result[header] = row[index];
    });

    return result;

  });

}


function customerTableOrdersStatusRank_(status) {

  return {
    NEW: 1,
    PENDING: 1,
    RECEIVED: 2,
    PREPARING: 3,
    READY: 4,
    SERVED: 5,
    COMPLETED: 5,
    CANCELLED: 6
  }[status] || 0;

}


function customerTableOrdersRound_(value) {

  return Math.round(
    (Number(value || 0) + Number.EPSILON) * 100
  ) / 100;

}
