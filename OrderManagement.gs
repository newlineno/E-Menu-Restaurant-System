
/**
 * E-MENU — ORDER MANAGEMENT
 * Stage 5.1
 *
 * ใช้ Sheets เดิม:
 * Orders
 * OrderRounds
 * OrderItems
 * OrderItemModifiers
 * TableSessions
 * TableSessionOrders
 * Menus
 * BranchMenuSettings
 *
 * IMPORTANT:
 * - สร้างออเดอร์แล้วไม่ตัด Stock
 * - ส่งเข้าครัวแยกเป็นรอบ
 * - ตรวจสิทธิ์ทุก API
 * - ตรวจร้านและสาขาทุกครั้ง
 */

const ORDER_MANAGEMENT_CONFIG = Object.freeze({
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

  ROUND_HEADERS: [
    'round_id',
    'order_id',
    'round_number',
    'sent_to_kitchen_at',
    'sent_by',
    'round_status'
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

  MODIFIER_HEADERS: [
    'id',
    'order_item_id',
    'modifier_id',
    'option_id',
    'modifier_name_snapshot',
    'option_name_snapshot',
    'price_delta_snapshot',
    'cost_delta_snapshot',
    'quantity'
  ]
});


/**
 * โหลดข้อมูลสำหรับหน้าจัดการออเดอร์
 */
function getOrderManagementData(token) {

  const session = requireUserPermission(
    token,
    'ORDER_VIEW'
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านหรือสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const menus = orderRead_(ss, 'Menus')
    .filter(function(r) {
      return (
        String(r.restaurant_id) === restaurantId &&
        orderActive_(r.is_active)
      );
    });

  const branchSettings = orderRead_(
    ss,
    'BranchMenuSettings'
  ).filter(function(r) {
    return String(r.branch_id) === branchId;
  });

  const branchMenuMap = {};

  branchSettings.forEach(function(r) {
    branchMenuMap[String(r.menu_id)] = r;
  });

  const menuList = menus.map(function(menu) {

    const setting = branchMenuMap[
      String(menu.menu_id)
    ];

    const price = setting &&
      setting.selling_price !== '' &&
      setting.selling_price != null
        ? Number(setting.selling_price)
        : Number(menu.base_price || 0);

    return {
      menuId: String(menu.menu_id),
      menuName: String(menu.menu_name || ''),
      description: String(menu.description || ''),
      imageUrl: String(menu.image_url || ''),
      price: price,
      isAvailable:
        !setting ||
        (
          orderActive_(setting.sale_status) &&
          String(setting.availability_status).toUpperCase()
            !== 'SOLD_OUT'
        )
    };

  }).filter(function(menu) {
    return menu.isAvailable;
  });

  const sessions = orderRead_(
    ss,
    'TableSessions'
  )
    .filter(function(r) {
      return (
        String(r.branch_id) === branchId &&
        String(r.session_status).toUpperCase() === 'OPEN'
      );
    })
    .map(function(r) {
      return {
        tableSessionId: String(r.table_session_id),
        tableId: String(r.table_id),
        guestCount: Number(r.guest_count || 0)
      };
    });

  const tables = orderRead_(ss, 'Tables');

  const tableMap = {};

  tables.forEach(function(r) {
    tableMap[String(r.table_id)] = r;
  });

  sessions.forEach(function(s) {
    const table = tableMap[s.tableId];

    s.tableName = table
      ? String(table.table_name || table.table_code || '')
      : s.tableId;
  });

  // แสดงเฉพาะออเดอร์ที่ยังอยู่ระหว่างดำเนินการ
  // ออเดอร์ที่เสิร์ฟครบแล้วจะไปอยู่ในขั้นตอนชำระเงิน
  const orders = orderRead_(ss, 'Orders')
    .filter(function(r) {
      const status = String(r.order_status || '').toUpperCase();

      return (
        String(r.restaurant_id) === restaurantId &&
        String(r.branch_id) === branchId &&
        ['READY_FOR_PAYMENT', 'PAID', 'CLOSED', 'CANCELLED']
          .indexOf(status) < 0
      );
    })
    .sort(function(a, b) {
      return orderDate_(b.created_at) -
        orderDate_(a.created_at);
    })
    .slice(0, 100)
    .map(function(r) {
      return {
        orderId: String(r.order_id),
        orderNumber: String(r.order_number),
        orderType: String(r.order_type),
        tableSessionId: String(r.table_session_id || ''),
        status: String(r.order_status),
        grandTotal: Number(r.grand_total || 0),
        createdAt: orderFormatDate_(r.created_at)
      };
    });

  return {
    success: true,
    menus: menuList,
    tableSessions: sessions,
    orders: orders,
    permissions: {
      canCreate: orderHasPermission_(
        session,
        'ORDER_CREATE'
      ),
      canEdit: orderHasPermission_(
        session,
        'ORDER_EDIT'
      ),
      canSendKitchen: orderHasPermission_(
        session,
        'ORDER_SEND_KITCHEN'
      ),
      canCancel: orderHasPermission_(
        session,
        'ORDER_CANCEL'
      )
    }
  };
}


/**
 * สร้างออเดอร์ใหม่
 *
 * data = {
 *   orderType: 'DINE_IN' หรือ 'TAKEAWAY',
 *   tableSessionId: '',
 *   note: '',
 *   items: [
 *     {
 *       menuId: '',
 *       quantity: 1,
 *       note: ''
 *     }
 *   ]
 * }
 *
 * ยังไม่ส่งเข้าครัวและไม่ตัดสต็อก
 */
function createOrderForSession(token, data) {

  const session = requireUserPermission(
    token,
    'ORDER_CREATE'
  );

  if (!data || !Array.isArray(data.items)) {
    throw new Error('ข้อมูลออเดอร์ไม่ถูกต้อง');
  }

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  const userId = String(
    session.user.userId ||
    session.user.username ||
    ''
  );

  const orderType = String(
    data.orderType || ''
  ).toUpperCase();

  if (!['DINE_IN', 'TAKEAWAY'].includes(orderType)) {
    throw new Error('ประเภทออเดอร์ไม่ถูกต้อง');
  }

  const tableSessionId = String(
    data.tableSessionId || ''
  );

  if (orderType === 'DINE_IN' && !tableSessionId) {
    throw new Error('กรุณาเลือกโต๊ะ');
  }

  if (data.items.length === 0) {
    throw new Error('กรุณาเพิ่มรายการอาหาร');
  }

  if (data.items.length > 100) {
    throw new Error('รายการอาหารมากเกินไป');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    if (orderType === 'DINE_IN') {

      const tableSession = orderRead_(
        ss,
        'TableSessions'
      ).find(function(r) {
        return (
          String(r.table_session_id) === tableSessionId &&
          String(r.branch_id) === branchId &&
          String(r.session_status).toUpperCase() === 'OPEN'
        );
      });

      if (!tableSession) {
        throw new Error('โต๊ะนี้ไม่มี Session ที่เปิดใช้งาน');
      }

    }

    const menus = orderRead_(ss, 'Menus');
    const settings = orderRead_(
      ss,
      'BranchMenuSettings'
    );

    const menuMap = {};

    menus.forEach(function(r) {
      if (
        String(r.restaurant_id) === restaurantId &&
        orderActive_(r.is_active)
      ) {
        menuMap[String(r.menu_id)] = r;
      }
    });

    const settingMap = {};

    settings.forEach(function(r) {
      if (String(r.branch_id) === branchId) {
        settingMap[String(r.menu_id)] = r;
      }
    });

    const preparedItems = [];

    let subtotal = 0;

    data.items.forEach(function(item) {

      const menuId = String(item.menuId || '');

      const quantity = Number(item.quantity);

      if (
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        quantity > 999
      ) {
        throw new Error('จำนวนอาหารไม่ถูกต้อง');
      }

      const menu = menuMap[menuId];

      if (!menu) {
        throw new Error('ไม่พบเมนูที่เลือก');
      }

      const setting = settingMap[menuId];

      if (
        setting &&
        (
          !orderActive_(setting.sale_status) ||
          String(setting.availability_status).toUpperCase()
            === 'SOLD_OUT'
        )
      ) {
        throw new Error(
          'เมนู ' + menu.menu_name + ' ไม่พร้อมขาย'
        );
      }

      const price = setting &&
        setting.selling_price !== '' &&
        setting.selling_price != null
          ? Number(setting.selling_price)
          : Number(menu.base_price || 0);

      if (!Number.isFinite(price) || price < 0) {
        throw new Error('ราคาเมนูไม่ถูกต้อง');
      }

      const lineTotal = price * quantity;

      subtotal += lineTotal;

      preparedItems.push({
        menuId: menuId,
        menuName: String(menu.menu_name),
        quantity: quantity,
        unitPrice: price,
        lineTotal: lineTotal,
        note: orderCleanText_(item.note, 500)
      });

    });

    const now = new Date();

    const orderId = orderId_('ORD');

    const orderNumber =
      Utilities.formatDate(
        now,
        'Asia/Bangkok',
        'yyyyMMdd'
      ) +
      '-' +
      Utilities.getUuid().substring(0, 6).toUpperCase();

    const orderSheet = orderSheet_(
      ss,
      'Orders',
      ORDER_MANAGEMENT_CONFIG.ORDER_HEADERS
    );

    const itemSheet = orderSheet_(
      ss,
      'OrderItems',
      ORDER_MANAGEMENT_CONFIG.ITEM_HEADERS
    );

    const sessionOrderSheet = orderSheet_(
      ss,
      'TableSessionOrders',
      [
        'id',
        'table_session_id',
        'order_id',
        'added_at'
      ]
    );

    orderAppend_(orderSheet, {
      order_id: orderId,
      order_number: orderNumber,
      restaurant_id: restaurantId,
      branch_id: branchId,
      order_type: orderType,
      table_session_id: tableSessionId,
      queue_id: '',
      order_status: 'OPEN',
      subtotal: subtotal,
      discount_total: 0,
      tax_total: 0,
      service_charge_total: 0,
      grand_total: subtotal,
      paid_total: 0,
      balance_due: subtotal,
      note: orderCleanText_(data.note, 1000),
      created_at: now,
      created_by: userId,
      closed_at: ''
    });

    preparedItems.forEach(function(item) {

      orderAppend_(itemSheet, {
        order_item_id: orderId_('ITEM'),
        order_id: orderId,
        round_id: '',
        menu_id: item.menuId,
        menu_name_snapshot: item.menuName,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        discount_amount: 0,
        line_total: item.lineTotal,
        cost_snapshot: 0,
        item_note: item.note,
        item_status: 'PENDING',
        created_at: now,
        updated_at: now
      });

    });

    if (orderType === 'DINE_IN') {

      orderAppend_(sessionOrderSheet, {
        id: orderId_('TSO'),
        table_session_id: tableSessionId,
        order_id: orderId,
        added_at: now
      });

    }

    SpreadsheetApp.flush();

    return {
      success: true,
      orderId: orderId,
      orderNumber: orderNumber,
      grandTotal: subtotal,
      message: 'สร้างออเดอร์เรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * ส่งออเดอร์เข้าครัว
 * สร้าง OrderRound และ KitchenTickets
 *
 * ยังไม่มีการตัด Stock ในฟังก์ชันนี้
 */
function sendOrderRoundToKitchen(token, orderId) {

  const session = requireUserPermission(
    token,
    'ORDER_SEND_KITCHEN'
  );

  orderId = String(orderId || '');

  if (!orderId) {
    throw new Error('ไม่พบรหัสออเดอร์');
  }

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  const userId = String(
    session.user.userId ||
    session.user.username ||
    ''
  );

  const ss = getRestaurantSetupSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const orders = orderRead_(ss, 'Orders');

    const order = orders.find(function(r) {
      return (
        String(r.order_id) === orderId &&
        String(r.restaurant_id) === restaurantId &&
        String(r.branch_id) === branchId
      );
    });

    if (!order) {
      throw new Error('ไม่พบออเดอร์');
    }

    if (
      ['CANCELLED', 'CLOSED'].includes(
        String(order.order_status).toUpperCase()
      )
    ) {
      throw new Error('ออเดอร์นี้ไม่สามารถส่งเข้าครัวได้');
    }

    const roundSheet = orderSheet_(
      ss,
      'OrderRounds',
      ORDER_MANAGEMENT_CONFIG.ROUND_HEADERS
    );

    const itemSheet = orderSheet_(
      ss,
      'OrderItems',
      ORDER_MANAGEMENT_CONFIG.ITEM_HEADERS
    );

    const ticketSheet = orderSheet_(
      ss,
      'KitchenTickets',
      [
        'ticket_id',
        'branch_id',
        'order_id',
        'order_item_id',
        'station_id',
        'ticket_status',
        'received_at',
        'started_at',
        'ready_at',
        'completed_at'
      ]
    );

    const rounds = orderRead_(ss, 'OrderRounds')
      .filter(function(r) {
        return String(r.order_id) === orderId;
      });

    const nextRound = rounds.reduce(function(max, r) {
      return Math.max(max, Number(r.round_number || 0));
    }, 0) + 1;

    const pendingItems = orderRead_(ss, 'OrderItems')
      .filter(function(r) {
        return (
          String(r.order_id) === orderId &&
          String(r.item_status).toUpperCase() === 'PENDING' &&
          !String(r.round_id || '')
        );
      });

    if (!pendingItems.length) {
      throw new Error('ไม่มีรายการใหม่ที่รอส่งเข้าครัว');
    }

    const roundId = orderId_('ROUND');
    const now = new Date();

    orderAppend_(roundSheet, {
      round_id: roundId,
      order_id: orderId,
      round_number: nextRound,
      sent_to_kitchen_at: now,
      sent_by: userId,
      round_status: 'SENT'
    });

    pendingItems.forEach(function(item) {

      const itemId = String(item.order_item_id);

      orderUpdateCell_(
        itemSheet,
        'order_item_id',
        itemId,
        'round_id',
        roundId
      );

      orderUpdateCell_(
        itemSheet,
        'order_item_id',
        itemId,
        'item_status',
        'SENT'
      );

      orderUpdateCell_(
        itemSheet,
        'order_item_id',
        itemId,
        'updated_at',
        now
      );

      orderAppend_(ticketSheet, {
        ticket_id: orderId_('TICKET'),
        branch_id: branchId,
        order_id: orderId,
        order_item_id: itemId,
        station_id: '',
        ticket_status: 'NEW',
        received_at: now,
        started_at: '',
        ready_at: '',
        completed_at: ''
      });

    });

    SpreadsheetApp.flush();

    return {
      success: true,
      roundId: roundId,
      roundNumber: nextRound,
      itemCount: pendingItems.length,
      message: 'ส่งรายการเข้าครัวเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * ยกเลิกออเดอร์
 *
 * ใช้ได้เฉพาะเมื่อยังไม่มีรายการที่ส่งเข้าครัว
 * ป้องกันการยกเลิกแล้วเกิดปัญหากับการคืนสต็อกในอนาคต
 */
function cancelOrderForSession(token, orderId, reason) {

  const session = requireUserPermission(
    token,
    'ORDER_CANCEL'
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  const ss = getRestaurantSetupSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const orderSheet = orderSheet_(
      ss,
      'Orders',
      ORDER_MANAGEMENT_CONFIG.ORDER_HEADERS
    );

    const order = orderRead_(ss, 'Orders').find(function(r) {
      return (
        String(r.order_id) === String(orderId) &&
        String(r.restaurant_id) === restaurantId &&
        String(r.branch_id) === branchId
      );
    });

    if (!order) {
      throw new Error('ไม่พบออเดอร์');
    }

    if (
      String(order.order_status).toUpperCase() === 'CANCELLED'
    ) {
      throw new Error('ออเดอร์นี้ถูกยกเลิกแล้ว');
    }

    const sentItems = orderRead_(ss, 'OrderItems')
      .filter(function(r) {
        return (
          String(r.order_id) === String(orderId) &&
          String(r.round_id || '')
        );
      });

    if (sentItems.length) {
      throw new Error(
        'ออเดอร์นี้ส่งเข้าครัวแล้ว กรุณาจัดการผ่านระบบครัว'
      );
    }

    orderUpdateCell_(
      orderSheet,
      'order_id',
      String(orderId),
      'order_status',
      'CANCELLED'
    );

    orderUpdateCell_(
      orderSheet,
      'order_id',
      String(orderId),
      'note',
      String(order.note || '') +
        '\nยกเลิก: ' +
        orderCleanText_(reason, 500)
    );

    SpreadsheetApp.flush();

    return {
      success: true,
      message: 'ยกเลิกออเดอร์เรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/* =========================================================
   HELPERS
========================================================= */

function orderRead_(ss, sheetName) {

  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + sheetName);
  }

  const values = sheet.getDataRange().getValues();

  if (values.length < 2) return [];

  const headers = values[0].map(String);

  return values.slice(1).map(function(row) {

    const obj = {};

    headers.forEach(function(header, index) {
      obj[header] = row[index];
    });

    return obj;

  });

}


function orderSheet_(ss, name, expectedHeaders) {

  const sheet = ss.getSheetByName(name);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + name);
  }

  const headers = sheet.getRange(
    1,
    1,
    1,
    expectedHeaders.length
  ).getDisplayValues()[0];

  expectedHeaders.forEach(function(header, index) {

    if (String(headers[index] || '') !== header) {
      throw new Error(
        'หัวตารางชีต ' + name +
        ' ไม่ตรงกับมาตรฐานที่คาดไว้'
      );
    }

  });

  return sheet;

}


function orderAppend_(sheet, data) {

  const headers = sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0];

  const row = headers.map(function(header) {
    return Object.prototype.hasOwnProperty.call(data, header)
      ? data[header]
      : '';
  });

  sheet.appendRow(row);

}


function orderUpdateCell_(
  sheet,
  keyHeader,
  keyValue,
  targetHeader,
  value
) {

  const headers = sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0];

  const keyCol = headers.indexOf(keyHeader) + 1;
  const targetCol = headers.indexOf(targetHeader) + 1;

  if (!keyCol || !targetCol) {
    throw new Error('ไม่พบคอลัมน์สำหรับแก้ไขข้อมูล');
  }

  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    throw new Error('ไม่พบข้อมูลที่ต้องการแก้ไข');
  }

  const values = sheet.getRange(
    2,
    keyCol,
    lastRow - 1,
    1
  ).getDisplayValues();

  for (let i = 0; i < values.length; i++) {

    if (String(values[i][0]) === String(keyValue)) {
      sheet.getRange(i + 2, targetCol).setValue(value);
      return;
    }

  }

  throw new Error('ไม่พบรายการที่ต้องการแก้ไข');

}


function orderActive_(value) {

  const text = String(value || '').trim().toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'เปิดใช้งาน'
  );

}


function orderHasPermission_(session, permission) {

  const permissions = session.permissions || [];

  return (
    permissions.indexOf('*') >= 0 ||
    permissions.indexOf(permission) >= 0
  );

}


function orderCleanText_(value, maxLength) {

  const text = String(value || '').trim();

  if (text.length > maxLength) {
    throw new Error('ข้อความยาวเกินกำหนด');
  }

  return text;

}


function orderId_(prefix) {

  return prefix + '_' +
    Utilities.getUuid().replace(/-/g, '').toUpperCase();

}


function orderDate_(value) {

  const date = value instanceof Date
    ? value
    : new Date(value);

  return isNaN(date.getTime())
    ? 0
    : date.getTime();

}


function orderFormatDate_(value) {

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (isNaN(date.getTime())) return '';

  return Utilities.formatDate(
    date,
    'Asia/Bangkok',
    'yyyy-MM-dd HH:mm:ss'
  );

}

/**
 * E-MENU — ORDER MANAGEMENT
 * Stage 5.1
 *
 * ใช้ Sheets เดิม:
 * Orders
 * OrderRounds
 * OrderItems
 * OrderItemModifiers
 * TableSessions
 * TableSessionOrders
 * Menus
 * BranchMenuSettings
 *
 * IMPORTANT:
 * - สร้างออเดอร์แล้วไม่ตัด Stock
 * - ส่งเข้าครัวแยกเป็นรอบ
 * - ตรวจสิทธิ์ทุก API
 * - ตรวจร้านและสาขาทุกครั้ง
 */

const ORDER_MANAGEMENT_CONFIG = Object.freeze({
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

  ROUND_HEADERS: [
    'round_id',
    'order_id',
    'round_number',
    'sent_to_kitchen_at',
    'sent_by',
    'round_status'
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

  MODIFIER_HEADERS: [
    'id',
    'order_item_id',
    'modifier_id',
    'option_id',
    'modifier_name_snapshot',
    'option_name_snapshot',
    'price_delta_snapshot',
    'cost_delta_snapshot',
    'quantity'
  ]
});


/**
 * โหลดข้อมูลสำหรับหน้าจัดการออเดอร์
 */
function getOrderManagementData(token) {

  const session = requireUserPermission(
    token,
    'ORDER_VIEW'
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านหรือสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const menus = orderRead_(ss, 'Menus')
    .filter(function(r) {
      return (
        String(r.restaurant_id) === restaurantId &&
        orderActive_(r.is_active)
      );
    });

  const branchSettings = orderRead_(
    ss,
    'BranchMenuSettings'
  ).filter(function(r) {
    return String(r.branch_id) === branchId;
  });

  const branchMenuMap = {};

  branchSettings.forEach(function(r) {
    branchMenuMap[String(r.menu_id)] = r;
  });

  const menuList = menus.map(function(menu) {

    const setting = branchMenuMap[
      String(menu.menu_id)
    ];

    const price = setting &&
      setting.selling_price !== '' &&
      setting.selling_price != null
        ? Number(setting.selling_price)
        : Number(menu.base_price || 0);

    return {
      menuId: String(menu.menu_id),
      menuName: String(menu.menu_name || ''),
      description: String(menu.description || ''),
      imageUrl: String(menu.image_url || ''),
      price: price,
      isAvailable:
        !setting ||
        (
          orderActive_(setting.sale_status) &&
          String(setting.availability_status).toUpperCase()
            !== 'SOLD_OUT'
        )
    };

  }).filter(function(menu) {
    return menu.isAvailable;
  });

  const sessions = orderRead_(
    ss,
    'TableSessions'
  )
    .filter(function(r) {
      return (
        String(r.branch_id) === branchId &&
        String(r.session_status).toUpperCase() === 'OPEN'
      );
    })
    .map(function(r) {
      return {
        tableSessionId: String(r.table_session_id),
        tableId: String(r.table_id),
        guestCount: Number(r.guest_count || 0)
      };
    });

  const tables = orderRead_(ss, 'Tables');

  const tableMap = {};

  tables.forEach(function(r) {
    tableMap[String(r.table_id)] = r;
  });

  sessions.forEach(function(s) {
    const table = tableMap[s.tableId];

    s.tableName = table
      ? String(table.table_name || table.table_code || '')
      : s.tableId;
  });

  // แสดงเฉพาะออเดอร์ที่ยังอยู่ระหว่างดำเนินการ
  // ออเดอร์ที่เสิร์ฟครบแล้วจะไปอยู่ในขั้นตอนชำระเงิน
  const orders = orderRead_(ss, 'Orders')
    .filter(function(r) {
      const status = String(r.order_status || '').toUpperCase();

      return (
        String(r.restaurant_id) === restaurantId &&
        String(r.branch_id) === branchId &&
        ['READY_FOR_PAYMENT', 'PAID', 'CLOSED', 'CANCELLED']
          .indexOf(status) < 0
      );
    })
    .sort(function(a, b) {
      return orderDate_(b.created_at) -
        orderDate_(a.created_at);
    })
    .slice(0, 100)
    .map(function(r) {
      return {
        orderId: String(r.order_id),
        orderNumber: String(r.order_number),
        orderType: String(r.order_type),
        tableSessionId: String(r.table_session_id || ''),
        status: String(r.order_status),
        grandTotal: Number(r.grand_total || 0),
        createdAt: orderFormatDate_(r.created_at)
      };
    });

  return {
    success: true,
    menus: menuList,
    tableSessions: sessions,
    orders: orders,
    permissions: {
      canCreate: orderHasPermission_(
        session,
        'ORDER_CREATE'
      ),
      canEdit: orderHasPermission_(
        session,
        'ORDER_EDIT'
      ),
      canSendKitchen: orderHasPermission_(
        session,
        'ORDER_SEND_KITCHEN'
      ),
      canCancel: orderHasPermission_(
        session,
        'ORDER_CANCEL'
      )
    }
  };
}


/**
 * สร้างออเดอร์ใหม่
 *
 * data = {
 *   orderType: 'DINE_IN' หรือ 'TAKEAWAY',
 *   tableSessionId: '',
 *   note: '',
 *   items: [
 *     {
 *       menuId: '',
 *       quantity: 1,
 *       note: ''
 *     }
 *   ]
 * }
 *
 * ยังไม่ส่งเข้าครัวและไม่ตัดสต็อก
 */
function createOrderForSession(token, data) {

  const session = requireUserPermission(
    token,
    'ORDER_CREATE'
  );

  if (!data || !Array.isArray(data.items)) {
    throw new Error('ข้อมูลออเดอร์ไม่ถูกต้อง');
  }

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  const userId = String(
    session.user.userId ||
    session.user.username ||
    ''
  );

  const orderType = String(
    data.orderType || ''
  ).toUpperCase();

  if (!['DINE_IN', 'TAKEAWAY'].includes(orderType)) {
    throw new Error('ประเภทออเดอร์ไม่ถูกต้อง');
  }

  const tableSessionId = String(
    data.tableSessionId || ''
  );

  if (orderType === 'DINE_IN' && !tableSessionId) {
    throw new Error('กรุณาเลือกโต๊ะ');
  }

  if (data.items.length === 0) {
    throw new Error('กรุณาเพิ่มรายการอาหาร');
  }

  if (data.items.length > 100) {
    throw new Error('รายการอาหารมากเกินไป');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    if (orderType === 'DINE_IN') {

      const tableSession = orderRead_(
        ss,
        'TableSessions'
      ).find(function(r) {
        return (
          String(r.table_session_id) === tableSessionId &&
          String(r.branch_id) === branchId &&
          String(r.session_status).toUpperCase() === 'OPEN'
        );
      });

      if (!tableSession) {
        throw new Error('โต๊ะนี้ไม่มี Session ที่เปิดใช้งาน');
      }

    }

    const menus = orderRead_(ss, 'Menus');
    const settings = orderRead_(
      ss,
      'BranchMenuSettings'
    );

    const menuMap = {};

    menus.forEach(function(r) {
      if (
        String(r.restaurant_id) === restaurantId &&
        orderActive_(r.is_active)
      ) {
        menuMap[String(r.menu_id)] = r;
      }
    });

    const settingMap = {};

    settings.forEach(function(r) {
      if (String(r.branch_id) === branchId) {
        settingMap[String(r.menu_id)] = r;
      }
    });

    const preparedItems = [];

    let subtotal = 0;

    data.items.forEach(function(item) {

      const menuId = String(item.menuId || '');

      const quantity = Number(item.quantity);

      if (
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        quantity > 999
      ) {
        throw new Error('จำนวนอาหารไม่ถูกต้อง');
      }

      const menu = menuMap[menuId];

      if (!menu) {
        throw new Error('ไม่พบเมนูที่เลือก');
      }

      const setting = settingMap[menuId];

      if (
        setting &&
        (
          !orderActive_(setting.sale_status) ||
          String(setting.availability_status).toUpperCase()
            === 'SOLD_OUT'
        )
      ) {
        throw new Error(
          'เมนู ' + menu.menu_name + ' ไม่พร้อมขาย'
        );
      }

      const price = setting &&
        setting.selling_price !== '' &&
        setting.selling_price != null
          ? Number(setting.selling_price)
          : Number(menu.base_price || 0);

      if (!Number.isFinite(price) || price < 0) {
        throw new Error('ราคาเมนูไม่ถูกต้อง');
      }

      const lineTotal = price * quantity;

      subtotal += lineTotal;

      preparedItems.push({
        menuId: menuId,
        menuName: String(menu.menu_name),
        quantity: quantity,
        unitPrice: price,
        lineTotal: lineTotal,
        note: orderCleanText_(item.note, 500)
      });

    });

    const now = new Date();

    const orderId = orderId_('ORD');

    const orderNumber =
      Utilities.formatDate(
        now,
        'Asia/Bangkok',
        'yyyyMMdd'
      ) +
      '-' +
      Utilities.getUuid().substring(0, 6).toUpperCase();

    const orderSheet = orderSheet_(
      ss,
      'Orders',
      ORDER_MANAGEMENT_CONFIG.ORDER_HEADERS
    );

    const itemSheet = orderSheet_(
      ss,
      'OrderItems',
      ORDER_MANAGEMENT_CONFIG.ITEM_HEADERS
    );

    const sessionOrderSheet = orderSheet_(
      ss,
      'TableSessionOrders',
      [
        'id',
        'table_session_id',
        'order_id',
        'added_at'
      ]
    );

    orderAppend_(orderSheet, {
      order_id: orderId,
      order_number: orderNumber,
      restaurant_id: restaurantId,
      branch_id: branchId,
      order_type: orderType,
      table_session_id: tableSessionId,
      queue_id: '',
      order_status: 'OPEN',
      subtotal: subtotal,
      discount_total: 0,
      tax_total: 0,
      service_charge_total: 0,
      grand_total: subtotal,
      paid_total: 0,
      balance_due: subtotal,
      note: orderCleanText_(data.note, 1000),
      created_at: now,
      created_by: userId,
      closed_at: ''
    });

    preparedItems.forEach(function(item) {

      orderAppend_(itemSheet, {
        order_item_id: orderId_('ITEM'),
        order_id: orderId,
        round_id: '',
        menu_id: item.menuId,
        menu_name_snapshot: item.menuName,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        discount_amount: 0,
        line_total: item.lineTotal,
        cost_snapshot: 0,
        item_note: item.note,
        item_status: 'PENDING',
        created_at: now,
        updated_at: now
      });

    });

    if (orderType === 'DINE_IN') {

      orderAppend_(sessionOrderSheet, {
        id: orderId_('TSO'),
        table_session_id: tableSessionId,
        order_id: orderId,
        added_at: now
      });

    }

    SpreadsheetApp.flush();

    return {
      success: true,
      orderId: orderId,
      orderNumber: orderNumber,
      grandTotal: subtotal,
      message: 'สร้างออเดอร์เรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * ส่งออเดอร์เข้าครัว
 * สร้าง OrderRound และ KitchenTickets
 *
 * ยังไม่มีการตัด Stock ในฟังก์ชันนี้
 */
function sendOrderRoundToKitchen(token, orderId) {

  const session = requireUserPermission(
    token,
    'ORDER_SEND_KITCHEN'
  );

  orderId = String(orderId || '');

  if (!orderId) {
    throw new Error('ไม่พบรหัสออเดอร์');
  }

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  const userId = String(
    session.user.userId ||
    session.user.username ||
    ''
  );

  const ss = getRestaurantSetupSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const orders = orderRead_(ss, 'Orders');

    const order = orders.find(function(r) {
      return (
        String(r.order_id) === orderId &&
        String(r.restaurant_id) === restaurantId &&
        String(r.branch_id) === branchId
      );
    });

    if (!order) {
      throw new Error('ไม่พบออเดอร์');
    }

    if (
      ['CANCELLED', 'CLOSED'].includes(
        String(order.order_status).toUpperCase()
      )
    ) {
      throw new Error('ออเดอร์นี้ไม่สามารถส่งเข้าครัวได้');
    }

    const roundSheet = orderSheet_(
      ss,
      'OrderRounds',
      ORDER_MANAGEMENT_CONFIG.ROUND_HEADERS
    );

    const itemSheet = orderSheet_(
      ss,
      'OrderItems',
      ORDER_MANAGEMENT_CONFIG.ITEM_HEADERS
    );

    const ticketSheet = orderSheet_(
      ss,
      'KitchenTickets',
      [
        'ticket_id',
        'branch_id',
        'order_id',
        'order_item_id',
        'station_id',
        'ticket_status',
        'received_at',
        'started_at',
        'ready_at',
        'completed_at'
      ]
    );

    const rounds = orderRead_(ss, 'OrderRounds')
      .filter(function(r) {
        return String(r.order_id) === orderId;
      });

    const nextRound = rounds.reduce(function(max, r) {
      return Math.max(max, Number(r.round_number || 0));
    }, 0) + 1;

    const pendingItems = orderRead_(ss, 'OrderItems')
      .filter(function(r) {
        return (
          String(r.order_id) === orderId &&
          String(r.item_status).toUpperCase() === 'PENDING' &&
          !String(r.round_id || '')
        );
      });

    if (!pendingItems.length) {
      throw new Error('ไม่มีรายการใหม่ที่รอส่งเข้าครัว');
    }

    const roundId = orderId_('ROUND');
    const now = new Date();

    orderAppend_(roundSheet, {
      round_id: roundId,
      order_id: orderId,
      round_number: nextRound,
      sent_to_kitchen_at: now,
      sent_by: userId,
      round_status: 'SENT'
    });

    pendingItems.forEach(function(item) {

      const itemId = String(item.order_item_id);

      orderUpdateCell_(
        itemSheet,
        'order_item_id',
        itemId,
        'round_id',
        roundId
      );

      orderUpdateCell_(
        itemSheet,
        'order_item_id',
        itemId,
        'item_status',
        'SENT'
      );

      orderUpdateCell_(
        itemSheet,
        'order_item_id',
        itemId,
        'updated_at',
        now
      );

      orderAppend_(ticketSheet, {
        ticket_id: orderId_('TICKET'),
        branch_id: branchId,
        order_id: orderId,
        order_item_id: itemId,
        station_id: '',
        ticket_status: 'NEW',
        received_at: now,
        started_at: '',
        ready_at: '',
        completed_at: ''
      });

    });

    SpreadsheetApp.flush();

    return {
      success: true,
      roundId: roundId,
      roundNumber: nextRound,
      itemCount: pendingItems.length,
      message: 'ส่งรายการเข้าครัวเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * ยกเลิกออเดอร์
 *
 * ใช้ได้เฉพาะเมื่อยังไม่มีรายการที่ส่งเข้าครัว
 * ป้องกันการยกเลิกแล้วเกิดปัญหากับการคืนสต็อกในอนาคต
 */
function cancelOrderForSession(token, orderId, reason) {

  const session = requireUserPermission(
    token,
    'ORDER_CANCEL'
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  const ss = getRestaurantSetupSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const orderSheet = orderSheet_(
      ss,
      'Orders',
      ORDER_MANAGEMENT_CONFIG.ORDER_HEADERS
    );

    const order = orderRead_(ss, 'Orders').find(function(r) {
      return (
        String(r.order_id) === String(orderId) &&
        String(r.restaurant_id) === restaurantId &&
        String(r.branch_id) === branchId
      );
    });

    if (!order) {
      throw new Error('ไม่พบออเดอร์');
    }

    if (
      String(order.order_status).toUpperCase() === 'CANCELLED'
    ) {
      throw new Error('ออเดอร์นี้ถูกยกเลิกแล้ว');
    }

    const sentItems = orderRead_(ss, 'OrderItems')
      .filter(function(r) {
        return (
          String(r.order_id) === String(orderId) &&
          String(r.round_id || '')
        );
      });

    if (sentItems.length) {
      throw new Error(
        'ออเดอร์นี้ส่งเข้าครัวแล้ว กรุณาจัดการผ่านระบบครัว'
      );
    }

    orderUpdateCell_(
      orderSheet,
      'order_id',
      String(orderId),
      'order_status',
      'CANCELLED'
    );

    orderUpdateCell_(
      orderSheet,
      'order_id',
      String(orderId),
      'note',
      String(order.note || '') +
        '\nยกเลิก: ' +
        orderCleanText_(reason, 500)
    );

    SpreadsheetApp.flush();

    return {
      success: true,
      message: 'ยกเลิกออเดอร์เรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/* =========================================================
   HELPERS
========================================================= */

function orderRead_(ss, sheetName) {

  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + sheetName);
  }

  const values = sheet.getDataRange().getValues();

  if (values.length < 2) return [];

  const headers = values[0].map(String);

  return values.slice(1).map(function(row) {

    const obj = {};

    headers.forEach(function(header, index) {
      obj[header] = row[index];
    });

    return obj;

  });

}


function orderSheet_(ss, name, expectedHeaders) {

  const sheet = ss.getSheetByName(name);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + name);
  }

  const headers = sheet.getRange(
    1,
    1,
    1,
    expectedHeaders.length
  ).getDisplayValues()[0];

  expectedHeaders.forEach(function(header, index) {

    if (String(headers[index] || '') !== header) {
      throw new Error(
        'หัวตารางชีต ' + name +
        ' ไม่ตรงกับมาตรฐานที่คาดไว้'
      );
    }

  });

  return sheet;

}


function orderAppend_(sheet, data) {

  const headers = sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0];

  const row = headers.map(function(header) {
    return Object.prototype.hasOwnProperty.call(data, header)
      ? data[header]
      : '';
  });

  sheet.appendRow(row);

}


function orderUpdateCell_(
  sheet,
  keyHeader,
  keyValue,
  targetHeader,
  value
) {

  const headers = sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0];

  const keyCol = headers.indexOf(keyHeader) + 1;
  const targetCol = headers.indexOf(targetHeader) + 1;

  if (!keyCol || !targetCol) {
    throw new Error('ไม่พบคอลัมน์สำหรับแก้ไขข้อมูล');
  }

  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    throw new Error('ไม่พบข้อมูลที่ต้องการแก้ไข');
  }

  const values = sheet.getRange(
    2,
    keyCol,
    lastRow - 1,
    1
  ).getDisplayValues();

  for (let i = 0; i < values.length; i++) {

    if (String(values[i][0]) === String(keyValue)) {
      sheet.getRange(i + 2, targetCol).setValue(value);
      return;
    }

  }

  throw new Error('ไม่พบรายการที่ต้องการแก้ไข');

}


function orderActive_(value) {

  const text = String(value || '').trim().toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'เปิดใช้งาน'
  );

}


function orderHasPermission_(session, permission) {

  const permissions = session.permissions || [];

  return (
    permissions.indexOf('*') >= 0 ||
    permissions.indexOf(permission) >= 0
  );

}


function orderCleanText_(value, maxLength) {

  const text = String(value || '').trim();

  if (text.length > maxLength) {
    throw new Error('ข้อความยาวเกินกำหนด');
  }

  return text;

}


function orderId_(prefix) {

  return prefix + '_' +
    Utilities.getUuid().replace(/-/g, '').toUpperCase();

}


function orderDate_(value) {

  const date = value instanceof Date
    ? value
    : new Date(value);

  return isNaN(date.getTime())
    ? 0
    : date.getTime();

}


function orderFormatDate_(value) {

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (isNaN(date.getTime())) return '';

  return Utilities.formatDate(
    date,
    'Asia/Bangkok',
    'yyyy-MM-dd HH:mm:ss'
  );

}
