
/**
 * E-MENU — KITCHEN MANAGEMENT
 * Stage 6.1
 *
 * หน้าที่:
 * - โหลดรายการอาหารสำหรับหน้าครัว
 * - รับออเดอร์จากครัว
 * - เปลี่ยนสถานะ RECEIVED / PREPARING / READY / SERVED
 * - ตัดวัตถุดิบเมื่อครัวรับออเดอร์เท่านั้น
 * - ตัดวัตถุดิบแบบ FIFO
 * - ตัดเท่าที่มีจริง หากไม่พอให้บันทึกยอดขาดและแจ้งเตือน
 * - ป้องกันการตัดสต็อกซ้ำด้วย idempotency_key
 * - แจ้งเตือนวัตถุดิบหมดหรือเหลือน้อยในหน้าครัว
 *
 * ใช้ชีตเดิม:
 * KitchenTickets
 * Orders
 * OrderItems
 * OrderItemModifiers
 * Recipes
 * RecipeItems
 * Ingredients
 * Units
 * IngredientLots
 * StockMovements
 *
 * สร้างชีตเพิ่มเติม:
 * KitchenTicketIngredients
 */

const KITCHEN_CONFIG = Object.freeze({
  TICKET_HEADERS: [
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
  ],

  TICKET_INGREDIENT_HEADERS: [
    'ticket_ingredient_id',
    'ticket_id',
    'order_id',
    'order_item_id',
    'recipe_id',
    'ingredient_id',
    'quantity_required',
    'quantity_deducted',
    'quantity_shortage',
    'unit_id',
    'warning_code',
    'warning_message',
    'created_at'
  ],

  STOCK_MOVEMENT_HEADERS: [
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
   KITCHEN DISPLAY DATA
========================================================= */

/**
 * โหลดรายการอาหารสำหรับหน้าครัว
 *
 * เรียกจากหน้า Kitchen Display:
 * google.script.run.getKitchenDisplayData(token)
 *
 * เพิ่ม stockAlerts:
 * โหลดการแจ้งเตือนวัตถุดิบของสาขาปัจจุบัน
 *
 * การแจ้งเตือนเป็นแบบอ่านข้อมูลเท่านั้น
 * ไม่มีการตัดหรือแก้ไขสต็อก
 */
function getKitchenDisplayData(token) {

  const session = requireUserPermission(
    token,
    'KITCHEN_VIEW'
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านอาหารหรือสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const tickets = kitchenReadRows_(
    ss,
    'KitchenTickets'
  ).filter(function(row) {

    return String(row.branch_id) === branchId &&
      String(row.ticket_status || '').toUpperCase() !== 'SERVED';

  });

  const orders = kitchenReadRows_(ss, 'Orders');
  const items = kitchenReadRows_(ss, 'OrderItems');
  const modifiers = kitchenReadRows_(ss, 'OrderItemModifiers');

  const ticketIngredientSheet = ss.getSheetByName(
    'KitchenTicketIngredients'
  );

  const ticketIngredients = ticketIngredientSheet
    ? kitchenReadRows_(ss, 'KitchenTicketIngredients')
    : [];

  const orderMap = {};
  const itemMap = {};
  const modifierMap = {};
  const warningMap = {};

  orders.forEach(function(row) {
    if (
      String(row.restaurant_id) === restaurantId &&
      String(row.branch_id) === branchId
    ) {
      orderMap[String(row.order_id)] = row;
    }
  });

  items.forEach(function(row) {
    itemMap[String(row.order_item_id)] = row;
  });

  modifiers.forEach(function(row) {

    const itemId = String(row.order_item_id || '');

    if (!modifierMap[itemId]) {
      modifierMap[itemId] = [];
    }

    modifierMap[itemId].push({
      modifierName: String(row.modifier_name_snapshot || ''),
      optionName: String(row.option_name_snapshot || ''),
      quantity: Number(row.quantity || 1)
    });

  });

  ticketIngredients.forEach(function(row) {

    const ticketId = String(row.ticket_id || '');

    if (
      Number(row.quantity_shortage || 0) > 0 ||
      String(row.warning_code || '')
    ) {

      if (!warningMap[ticketId]) {
        warningMap[ticketId] = [];
      }

      warningMap[ticketId].push({
        ingredientName: kitchenFindIngredientName_(
          ss,
          row.ingredient_id
        ),
        shortage: Number(row.quantity_shortage || 0),
        unitId: String(row.unit_id || ''),
        warningCode: String(row.warning_code || ''),
        message: String(row.warning_message || '')
      });

    }

  });

  const result = tickets.map(function(ticket) {

    const order = orderMap[String(ticket.order_id)] || {};
    const item = itemMap[String(ticket.order_item_id)] || {};

    return {
      ticketId: String(ticket.ticket_id || ''),
      orderId: String(ticket.order_id || ''),
      orderNumber: String(order.order_number || ''),
      orderType: String(order.order_type || ''),
      orderItemId: String(ticket.order_item_id || ''),
      menuId: String(item.menu_id || ''),
      menuName: String(item.menu_name_snapshot || ''),
      quantity: Number(item.quantity || 0),
      itemNote: String(item.item_note || ''),
      status: String(ticket.ticket_status || 'NEW').toUpperCase(),
      receivedAt: kitchenDateToClient_(ticket.received_at),
      startedAt: kitchenDateToClient_(ticket.started_at),
      readyAt: kitchenDateToClient_(ticket.ready_at),
      modifiers: modifierMap[String(ticket.order_item_id)] || [],
      warnings: warningMap[String(ticket.ticket_id)] || []
    };

  });

  result.sort(function(a, b) {

    const statusOrder = {
      NEW: 1,
      RECEIVED: 2,
      PREPARING: 3,
      READY: 4
    };

    const orderA = statusOrder[a.status] || 99;
    const orderB = statusOrder[b.status] || 99;

    if (orderA !== orderB) {
      return orderA - orderB;
    }

    return String(a.receivedAt).localeCompare(
      String(b.receivedAt)
    );

  });

  // แจ้งเตือนวัตถุดิบของสาขาปัจจุบัน
  // เป็นการอ่านข้อมูลเท่านั้น ไม่ตัดสต็อก
  const stockAlerts = kitchenGetStockAlerts_(
    ss,
    restaurantId,
    branchId
  );

  return {
    success: true,
    tickets: result,
    stockAlerts: stockAlerts,
    generatedAt: new Date().toISOString()
  };
}


/* =========================================================
   UPDATE KITCHEN TICKET STATUS
========================================================= */

/**
 * เปลี่ยนสถานะรายการอาหารในครัว
 *
 * NEW        -> RECEIVED
 * RECEIVED   -> PREPARING
 * PREPARING  -> READY
 * READY      -> SERVED
 *
 * การตัด Stock เกิดเฉพาะ NEW -> RECEIVED
 */
function updateKitchenTicketStatus(
  token,
  ticketId,
  newStatus
) {

  const session = requireUserPermission(
    token,
    'KITCHEN_UPDATE'
  );

  ticketId = String(ticketId || '').trim();
  newStatus = String(newStatus || '').trim().toUpperCase();

  if (!ticketId) {
    throw new Error('ไม่พบรหัสรายการอาหาร');
  }

  const allowedStatuses = [
    'RECEIVED',
    'PREPARING',
    'READY',
    'SERVED'
  ];

  if (allowedStatuses.indexOf(newStatus) < 0) {
    throw new Error('สถานะที่ต้องการไม่ถูกต้อง');
  }

  const branchId = String(
    session.user.branchId || ''
  );

  const userId = String(
    session.user.userId ||
    session.user.username ||
    ''
  );

  if (!branchId || !userId) {
    throw new Error('ไม่พบข้อมูลสาขาหรือผู้ใช้งาน');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const ticketSheet = kitchenRequireSheet_(
      ss,
      'KitchenTickets',
      KITCHEN_CONFIG.TICKET_HEADERS
    );

    const ticketRows = kitchenReadRows_(
      ss,
      'KitchenTickets'
    );

    const ticket = ticketRows.find(function(row) {

      return String(row.ticket_id) === ticketId &&
        String(row.branch_id) === branchId;

    });

    if (!ticket) {
      throw new Error('ไม่พบรายการอาหารในสาขานี้');
    }

    const currentStatus = String(
      ticket.ticket_status || 'NEW'
    ).toUpperCase();

    // หากกด SERVED ซ้ำ ให้ซิงก์ OrderItems อีกครั้งได้
    // เพื่อรองรับกรณี Ticket เปลี่ยนสถานะแล้ว แต่การซิงก์ครั้งก่อนขัดข้อง
    if (currentStatus === newStatus) {
      if (newStatus === 'SERVED') {
        kitchenSyncServedStatusToOrder_(ss, ticket, new Date());
        SpreadsheetApp.flush();
      }

      return {
        success: true,
        alreadyUpdated: true,
        status: currentStatus,
        message: 'รายการนี้อยู่ในสถานะดังกล่าวแล้ว'
      };
    }

    const nextStatus = {
      NEW: 'RECEIVED',
      RECEIVED: 'PREPARING',
      PREPARING: 'READY',
      READY: 'SERVED'
    };

    if (nextStatus[currentStatus] !== newStatus) {
      throw new Error(
        'ไม่สามารถเปลี่ยนสถานะจาก ' +
        currentStatus + ' เป็น ' + newStatus + ' ได้'
      );
    }

    const now = new Date();

    // ตัดวัตถุดิบเฉพาะตอนครัวรับออเดอร์
    if (
      currentStatus === 'NEW' &&
      newStatus === 'RECEIVED'
    ) {

      kitchenDeductRecipeForTicket_(
        ss,
        ticket,
        userId,
        now
      );

    }

    const headers = kitchenGetHeaders_(ticketSheet);

    const statusColumn = headers.indexOf('ticket_status') + 1;

    if (!statusColumn) {
      throw new Error('ไม่พบคอลัมน์ ticket_status');
    }

    ticketSheet.getRange(
      ticket._row,
      statusColumn
    ).setValue(newStatus);

    const timestampField = {
      RECEIVED: 'received_at',
      PREPARING: 'started_at',
      READY: 'ready_at',
      SERVED: 'completed_at'
    }[newStatus];

    const timestampColumn =
      headers.indexOf(timestampField) + 1;

    if (timestampColumn > 0) {
      ticketSheet.getRange(
        ticket._row,
        timestampColumn
      ).setValue(now);
    }

    // เมื่อรายการถูกเสิร์ฟ ให้ซิงก์สถานะไปยัง OrderItems
    // และตรวจสอบว่าอาหารทุกชิ้นในออเดอร์เสิร์ฟครบแล้วหรือไม่
    if (newStatus === 'SERVED') {
      kitchenSyncServedStatusToOrder_(ss, ticket, now);
    }

    SpreadsheetApp.flush();

    return {
      success: true,
      ticketId: ticketId,
      previousStatus: currentStatus,
      status: newStatus,
      stockDeducted:
        currentStatus === 'NEW' &&
        newStatus === 'RECEIVED',
      message: 'อัปเดตสถานะเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }

}


/* =========================================================
   SYNC SERVED TICKET TO ORDER
========================================================= */

/**
 * ซิงก์สถานะรายการที่เสิร์ฟแล้วกลับไปยัง OrderItems
 *
 * - KitchenTickets.ticket_status = SERVED
 * - OrderItems.item_status = SERVED
 * - เมื่อ OrderItems ทุกแถวของ order_id นั้นเป็น SERVED
 *   จึงเปลี่ยน Orders.order_status เป็น READY_FOR_PAYMENT
 *
 * ไม่เปลี่ยนสถานะ PAID / CLOSED / CANCELLED
 * ฟังก์ชันทำงานซ้ำได้
 */
function kitchenSyncServedStatusToOrder_(ss, ticket, now) {

  const orderId = String(ticket.order_id || '');
  const orderItemId = String(ticket.order_item_id || '');
  const branchId = String(ticket.branch_id || '');

  if (!orderId || !orderItemId || !branchId) {
    throw new Error('ข้อมูล Ticket ไม่ครบสำหรับซิงก์สถานะเสิร์ฟ');
  }

  const itemSheet = kitchenRequireSheet_(
    ss,
    'OrderItems',
    ['order_item_id', 'order_id', 'item_status']
  );

  const itemHeaders = kitchenGetHeaders_(itemSheet);
  const itemRows = kitchenReadRows_(ss, 'OrderItems');

  const targetItem = itemRows.find(function(row) {
    return String(row.order_item_id) === orderItemId &&
      String(row.order_id) === orderId;
  });

  if (!targetItem) {
    throw new Error('ไม่พบรายการอาหารใน OrderItems ที่เชื่อมกับ Ticket');
  }

  const itemStatusColumn = itemHeaders.indexOf('item_status') + 1;

  itemSheet.getRange(
    targetItem._row,
    itemStatusColumn
  ).setValue('SERVED');

  const updatedAtColumn = itemHeaders.indexOf('updated_at') + 1;

  if (updatedAtColumn > 0) {
    itemSheet.getRange(
      targetItem._row,
      updatedAtColumn
    ).setValue(now || new Date());
  }

  SpreadsheetApp.flush();

  // ตรวจทุกรายการของออเดอร์ รวมถึงรายการที่ส่งเข้าครัวคนละรอบ
  // หากมี PENDING / SENT / RECEIVED / PREPARING / READY จะยังไม่จบออเดอร์
  const orderItems = kitchenReadRows_(ss, 'OrderItems')
    .filter(function(row) {
      return String(row.order_id) === orderId;
    });

  if (!orderItems.length) {
    return {
      success: true,
      orderCompleted: false,
      message: 'ไม่พบรายการอาหารสำหรับตรวจสอบ'
    };
  }

  const allServed = orderItems.every(function(row) {
    return String(row.item_status || '').toUpperCase() === 'SERVED';
  });

  if (!allServed) {
    return {
      success: true,
      orderCompleted: false,
      message: 'ยังมีรายการอาหารที่รอเสิร์ฟ'
    };
  }

  const orderSheet = kitchenRequireSheet_(
    ss,
    'Orders',
    ['order_id', 'branch_id', 'order_status']
  );

  const orderHeaders = kitchenGetHeaders_(orderSheet);
  const orderRows = kitchenReadRows_(ss, 'Orders');

  const targetOrder = orderRows.find(function(row) {
    return String(row.order_id) === orderId &&
      String(row.branch_id) === branchId;
  });

  if (!targetOrder) {
    throw new Error('ไม่พบออเดอร์ที่เชื่อมกับ Ticket');
  }

  const currentOrderStatus = String(
    targetOrder.order_status || ''
  ).toUpperCase();

  if (['PAID', 'CLOSED', 'CANCELLED'].indexOf(currentOrderStatus) >= 0) {
    return {
      success: true,
      orderCompleted: true,
      orderStatus: currentOrderStatus
    };
  }

  const orderStatusColumn =
    orderHeaders.indexOf('order_status') + 1;

  orderSheet.getRange(
    targetOrder._row,
    orderStatusColumn
  ).setValue('READY_FOR_PAYMENT');

  SpreadsheetApp.flush();

  return {
    success: true,
    orderCompleted: true,
    orderStatus: 'READY_FOR_PAYMENT'
  };
}


/* =========================================================
   RECIPE STOCK DEDUCTION
========================================================= */

/**
 * คำนวณสูตรและตัดสต็อกของ Ticket
 *
 * หากไม่มีสูตรหรือวัตถุดิบไม่พอ:
 * - ไม่ยกเลิกการรับออเดอร์
 * - ตัดเฉพาะจำนวนที่มีจริง
 * - บันทึกยอดขาดใน KitchenTicketIngredients
 */
function kitchenDeductRecipeForTicket_(
  ss,
  ticket,
  userId,
  now
) {

  const branchId = String(ticket.branch_id || '');
  const orderId = String(ticket.order_id || '');
  const orderItemId = String(ticket.order_item_id || '');
  const ticketId = String(ticket.ticket_id || '');

  const order = kitchenReadRows_(
    ss,
    'Orders'
  ).find(function(row) {
    return String(row.order_id) === orderId &&
      String(row.branch_id) === branchId;
  });

  const item = kitchenReadRows_(
    ss,
    'OrderItems'
  ).find(function(row) {
    return String(row.order_item_id) === orderItemId &&
      String(row.order_id) === orderId;
  });

  if (!order || !item) {
    kitchenRecordWarning_(
      ss,
      ticket,
      '',
      '',
      0,
      0,
      0,
      '',
      'ORDER_ITEM_NOT_FOUND',
      'ไม่พบข้อมูลรายการอาหารที่เชื่อมกับ Ticket',
      now
    );

    return;
  }

  const menuId = String(item.menu_id || '');
  const orderQuantity = Number(item.quantity || 0);

  if (!menuId || !Number.isFinite(orderQuantity) ||
      orderQuantity <= 0) {

    kitchenRecordWarning_(
      ss,
      ticket,
      '',
      '',
      0,
      0,
      0,
      '',
      'INVALID_ORDER_ITEM',
      'ข้อมูลเมนูหรือจำนวนอาหารไม่ถูกต้อง',
      now
    );

    return;
  }

  const restaurantId = String(order.restaurant_id || '');

  const recipes = kitchenReadRows_(
    ss,
    'Recipes'
  ).filter(function(row) {

    return String(row.menu_id) === menuId &&
      kitchenIsActive_(row.is_active);

  });

  if (!recipes.length) {

    kitchenRecordWarning_(
      ss,
      ticket,
      '',
      '',
      0,
      0,
      0,
      '',
      'NO_ACTIVE_RECIPE',
      'เมนูนี้ยังไม่มีสูตรอาหารที่เปิดใช้งาน ระบบจึงไม่ได้ตัดวัตถุดิบ',
      now
    );

    return;
  }

  // ตรวจตัวเลือกที่ลูกค้าเลือก เช่น ขนาดอาหาร
  const selectedModifiers = kitchenReadRows_(
    ss,
    'OrderItemModifiers'
  ).filter(function(row) {
    return String(row.order_item_id) === orderItemId;
  });

  const selectedOptionMap = {};

  selectedModifiers.forEach(function(row) {

    const key =
      String(row.modifier_id || '') + '|' +
      String(row.option_id || '');

    selectedOptionMap[key] = true;

  });

  // เลือกสูตรตามขนาดก่อน หากไม่มีจึงใช้สูตรพื้นฐาน
  let recipe = recipes.find(function(row) {

    const modifierId = String(
      row.variant_modifier_id || ''
    );

    const optionId = String(
      row.variant_option_id || ''
    );

    return modifierId &&
      optionId &&
      selectedOptionMap[modifierId + '|' + optionId];

  });

  if (!recipe) {

    recipe = recipes.find(function(row) {
      return !String(row.variant_option_id || '');
    });

  }

  if (!recipe) {

    kitchenRecordWarning_(
      ss,
      ticket,
      '',
      '',
      0,
      0,
      0,
      '',
      'NO_MATCHING_RECIPE',
      'ไม่พบสูตรที่ตรงกับขนาดอาหารที่ลูกค้าเลือก',
      now
    );

    return;
  }

  const recipeId = String(recipe.recipe_id || '');
  const yieldQuantity = Number(recipe.yield_quantity || 0);

  if (!recipeId || !Number.isFinite(yieldQuantity) ||
      yieldQuantity <= 0) {

    kitchenRecordWarning_(
      ss,
      ticket,
      recipeId,
      '',
      0,
      0,
      0,
      '',
      'INVALID_RECIPE_YIELD',
      'จำนวนผลผลิตของสูตรไม่ถูกต้อง',
      now
    );

    return;
  }

  const recipeItems = kitchenReadRows_(
    ss,
    'RecipeItems'
  ).filter(function(row) {
    return String(row.recipe_id) === recipeId;
  });

  if (!recipeItems.length) {

    kitchenRecordWarning_(
      ss,
      ticket,
      recipeId,
      '',
      0,
      0,
      0,
      '',
      'EMPTY_RECIPE',
      'สูตรอาหารนี้ยังไม่มีรายการวัตถุดิบ',
      now
    );

    return;
  }

  const ingredients = kitchenReadRows_(
    ss,
    'Ingredients'
  );

  const units = kitchenReadRows_(
    ss,
    'Units'
  );

  const unitMap = {};

  units.forEach(function(row) {
    unitMap[String(row.unit_id)] = row;
  });

  const ingredientMap = {};

  ingredients.forEach(function(row) {

    if (String(row.restaurant_id) === restaurantId) {
      ingredientMap[String(row.ingredient_id)] = row;
    }

  });

  const lotSheet = kitchenRequireSheet_(
    ss,
    'IngredientLots',
    [
      'lot_id',
      'branch_id',
      'ingredient_id',
      'received_date',
      'quantity_received',
      'quantity_remaining',
      'unit_cost'
    ]
  );

  const movementSheet = kitchenRequireSheet_(
    ss,
    'StockMovements',
    KITCHEN_CONFIG.STOCK_MOVEMENT_HEADERS
  );

  const ticketIngredientSheet =
    kitchenEnsureTicketIngredientSheet_(ss);

  const movementRows = kitchenReadRows_(
    ss,
    'StockMovements'
  );

  const lotRows = kitchenReadRows_(
    ss,
    'IngredientLots'
  );

  const ticketIngredientRows = kitchenReadRows_(
    ss,
    'KitchenTicketIngredients'
  );

  recipeItems.forEach(function(recipeItem) {

    const ingredientId = String(
      recipeItem.ingredient_id || ''
    );

    const ingredient = ingredientMap[ingredientId];

    if (!ingredient || !kitchenIsActive_(ingredient.is_active)) {

      kitchenRecordWarning_(
        ss,
        ticket,
        recipeId,
        ingredientId,
        0,
        0,
        0,
        '',
        'INGREDIENT_NOT_AVAILABLE',
        'ไม่พบวัตถุดิบในระบบหรือวัตถุดิบถูกปิดใช้งาน',
        now
      );

      return;
    }

    // ป้องกันบันทึกซ้ำสำหรับ Ticket + วัตถุดิบ
    const alreadyRecorded = ticketIngredientRows.some(function(row) {

      return String(row.ticket_id) === ticketId &&
        String(row.ingredient_id) === ingredientId;

    });

    if (alreadyRecorded) {
      return;
    }

    const requiredInput = Number(
      recipeItem.quantity_required || 0
    );

    const wastePercent = Number(
      recipeItem.waste_percent || 0
    );

    const selectedUnit = unitMap[
      String(recipeItem.unit_id || '')
    ];

    const baseUnit = unitMap[
      String(ingredient.base_unit_id || '')
    ];

    if (
      !selectedUnit ||
      !baseUnit ||
      !kitchenUnitsCompatible_(selectedUnit, baseUnit, units)
    ) {

      kitchenRecordWarning_(
        ss,
        ticket,
        recipeId,
        ingredientId,
        0,
        0,
        0,
        String(ingredient.base_unit_id || ''),
        'INVALID_RECIPE_UNIT',
        'หน่วยในสูตรไม่สามารถแปลงเป็นหน่วยหลักของวัตถุดิบได้',
        now
      );

      return;
    }

    if (
      !Number.isFinite(requiredInput) ||
      requiredInput <= 0 ||
      !Number.isFinite(wastePercent) ||
      wastePercent < 0
    ) {

      kitchenRecordWarning_(
        ss,
        ticket,
        recipeId,
        ingredientId,
        0,
        0,
        0,
        String(ingredient.base_unit_id || ''),
        'INVALID_RECIPE_QUANTITY',
        'ปริมาณวัตถุดิบในสูตรไม่ถูกต้อง',
        now
      );

      return;
    }

    // แปลงเป็นหน่วยหลักของวัตถุดิบ
    const conversionFactor =
      Number(selectedUnit.conversion_factor) /
      Number(baseUnit.conversion_factor);

    // สูตรเป็นปริมาณสำหรับ yield_quantity หน่วย
    const requiredBase =
      requiredInput *
      conversionFactor *
      (1 + wastePercent / 100) *
      orderQuantity /
      yieldQuantity;

    if (!Number.isFinite(requiredBase) || requiredBase <= 0) {
      return;
    }

    // ตรวจยอดที่เคยตัดจาก Ticket นี้แล้ว
    const existingOut = movementRows
      .filter(function(row) {

        return String(row.reference_type) === 'KITCHEN_TICKET' &&
          String(row.reference_id) === ticketId &&
          String(row.ingredient_id) === ingredientId;

      })
      .reduce(function(sum, row) {
        return sum + Number(row.quantity_out || 0);
      }, 0);

    let remainingToDeduct = Math.max(
      0,
      requiredBase - existingOut
    );

    let totalDeducted = existingOut;

    const lots = lotRows
      .filter(function(row) {

        return String(row.branch_id) === branchId &&
          String(row.ingredient_id) === ingredientId &&
          Number(row.quantity_remaining || 0) > 0;

      })
      .map(function(row) {
        return Object.assign({}, row);
      });

    // FIFO: Lot ที่รับเข้าก่อนถูกตัดก่อน
    lots.sort(function(a, b) {

      const dateA = kitchenDateMillis_(a.received_date);
      const dateB = kitchenDateMillis_(b.received_date);

      if (dateA !== dateB) {
        return dateA - dateB;
      }

      return String(a.lot_id).localeCompare(
        String(b.lot_id)
      );

    });

    const lotHeaders = kitchenGetHeaders_(lotSheet);
    const quantityColumn =
      lotHeaders.indexOf('quantity_remaining') + 1;

    let lotBalanceById = {};

    lots.forEach(function(lot) {
      lotBalanceById[String(lot.lot_id)] = lot;
    });

    for (let i = 0; i < lots.length; i++) {

      if (remainingToDeduct <= 0.0000001) {
        break;
      }

      const lot = lots[i];
      const lotId = String(lot.lot_id || '');

      const currentBalance = Number(
        lot.quantity_remaining || 0
      );

      const take = Math.min(
        currentBalance,
        remainingToDeduct
      );

      if (take <= 0) {
        continue;
      }

      const idempotencyKey =
        'KITCHEN|' + ticketId + '|' +
        ingredientId + '|' + lotId;

      const movementExists = movementRows.some(function(row) {
        return String(row.idempotency_key) === idempotencyKey;
      });

      if (movementExists) {
        continue;
      }

      const newBalance = Math.max(
        0,
        currentBalance - take
      );

      // บันทึกยอด Lot ก่อน และย้อนกลับหากบันทึก Movement ไม่สำเร็จ
      const movementId = kitchenCreateId_('MOV');

      lotSheet.getRange(
        lot._row,
        quantityColumn
      ).setValue(newBalance);

      try {
        kitchenAppendObject_(
          movementSheet,
          {
            movement_id: movementId,
            branch_id: branchId,
            ingredient_id: ingredientId,
            lot_id: lotId,
            movement_type: 'RECIPE_OUT',
            quantity_in: 0,
            quantity_out: take,
            unit_cost: Number(lot.unit_cost || 0),
            reference_type: 'KITCHEN_TICKET',
            reference_id: ticketId,
            reason: 'ตัดวัตถุดิบตามสูตรเมื่อครัวรับออเดอร์',
            created_at: now,
            created_by: userId,
            idempotency_key: idempotencyKey
          }
        );
      } catch (error) {
        // คืนยอด Lot หากบันทึก Movement ไม่สำเร็จ
        lotSheet.getRange(
          lot._row,
          quantityColumn
        ).setValue(currentBalance);

        SpreadsheetApp.flush();
        throw error;
      }

      // เก็บข้อมูล Movement ที่สร้างแล้วไว้ในรอบนี้
      movementRows.push({
        movement_id: movementId,
        branch_id: branchId,
        ingredient_id: ingredientId,
        lot_id: lotId,
        movement_type: 'RECIPE_OUT',
        quantity_in: 0,
        quantity_out: take,
        reference_type: 'KITCHEN_TICKET',
        reference_id: ticketId,
        idempotency_key: idempotencyKey
      });

      lot.quantity_remaining = newBalance;

      remainingToDeduct -= take;
      totalDeducted += take;

    }

    const shortage = Math.max(
      0,
      requiredBase - totalDeducted
    );

    kitchenAppendObject_(
      ticketIngredientSheet,
      {
        ticket_ingredient_id: kitchenCreateId_('KTI'),
        ticket_id: ticketId,
        order_id: orderId,
        order_item_id: orderItemId,
        recipe_id: recipeId,
        ingredient_id: ingredientId,
        quantity_required: requiredBase,
        quantity_deducted: totalDeducted,
        quantity_shortage: shortage,
        unit_id: String(ingredient.base_unit_id || ''),
        warning_code: shortage > 0.0000001
          ? 'INSUFFICIENT_STOCK'
          : '',
        warning_message: shortage > 0.0000001
          ? 'วัตถุดิบมีไม่พอ ระบบตัดเฉพาะจำนวนที่มีจริง'
          : '',
        created_at: now
      }
    );

  });

  SpreadsheetApp.flush();

}


/* =========================================================
   TICKET INGREDIENT WARNING STORAGE
========================================================= */

function kitchenEnsureTicketIngredientSheet_(ss) {

  let sheet = ss.getSheetByName(
    'KitchenTicketIngredients'
  );

  if (!sheet) {

    sheet = ss.insertSheet(
      'KitchenTicketIngredients'
    );

    sheet.getRange(
      1,
      1,
      1,
      KITCHEN_CONFIG.TICKET_INGREDIENT_HEADERS.length
    ).setValues([
      KITCHEN_CONFIG.TICKET_INGREDIENT_HEADERS
    ]);

    sheet.setFrozenRows(1);

    return sheet;
  }

  const headers = kitchenGetHeaders_(sheet);

  const missing = KITCHEN_CONFIG
    .TICKET_INGREDIENT_HEADERS
    .filter(function(header) {
      return headers.indexOf(header) < 0;
    });

  if (missing.length) {
    throw new Error(
      'ชีต KitchenTicketIngredients มีหัวตารางไม่ครบ: ' +
      missing.join(', ')
    );
  }

  return sheet;
}


function kitchenRecordWarning_(
  ss,
  ticket,
  recipeId,
  ingredientId,
  required,
  deducted,
  shortage,
  unitId,
  warningCode,
  warningMessage,
  now
) {

  const sheet = kitchenEnsureTicketIngredientSheet_(ss);

  const rows = kitchenReadRows_(
    ss,
    'KitchenTicketIngredients'
  );

  const exists = rows.some(function(row) {

    return String(row.ticket_id) === String(ticket.ticket_id) &&
      String(row.ingredient_id || '') === String(ingredientId || '') &&
      String(row.warning_code || '') === String(warningCode || '');

  });

  if (exists) {
    return;
  }

  kitchenAppendObject_(
    sheet,
    {
      ticket_ingredient_id: kitchenCreateId_('KTI'),
      ticket_id: String(ticket.ticket_id || ''),
      order_id: String(ticket.order_id || ''),
      order_item_id: String(ticket.order_item_id || ''),
      recipe_id: recipeId || '',
      ingredient_id: ingredientId || '',
      quantity_required: required || 0,
      quantity_deducted: deducted || 0,
      quantity_shortage: shortage || 0,
      unit_id: unitId || '',
      warning_code: warningCode || '',
      warning_message: warningMessage || '',
      created_at: now || new Date()
    }
  );

}


/* =========================================================
   UNIT CONVERSION
========================================================= */

function kitchenUnitsCompatible_(
  selectedUnit,
  baseUnit,
  allUnits
) {

  const selectedRoot = kitchenGetBaseUnitId_(
    selectedUnit.unit_id,
    allUnits
  );

  const baseRoot = kitchenGetBaseUnitId_(
    baseUnit.unit_id,
    allUnits
  );

  if (!selectedRoot || !baseRoot) {
    return false;
  }

  if (selectedRoot !== baseRoot) {
    return false;
  }

  if (
    String(selectedUnit.unit_group || '') !==
    String(baseUnit.unit_group || '')
  ) {
    return false;
  }

  const selectedFactor = Number(
    selectedUnit.conversion_factor
  );

  const baseFactor = Number(
    baseUnit.conversion_factor
  );

  return Number.isFinite(selectedFactor) &&
    selectedFactor > 0 &&
    Number.isFinite(baseFactor) &&
    baseFactor > 0;
}


function kitchenGetBaseUnitId_(unitId, allUnits) {

  let currentId = String(unitId || '').trim();

  if (!currentId) {
    return '';
  }

  const visited = {};

  for (let i = 0; i < 20; i++) {

    if (visited[currentId]) {
      return '';
    }

    visited[currentId] = true;

    const current = allUnits.find(function(row) {
      return String(row.unit_id || '') === currentId;
    });

    if (!current) {
      return currentId;
    }

    const nextId = String(
      current.base_unit_id || ''
    ).trim();

    if (!nextId || nextId === currentId) {
      return currentId;
    }

    currentId = nextId;

  }

  return '';
}


/* =========================================================
   COMMON HELPERS
========================================================= */

function kitchenReadRows_(ss, sheetName) {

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


function kitchenRequireSheet_(
  ss,
  sheetName,
  requiredHeaders
) {

  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + sheetName);
  }

  const headers = kitchenGetHeaders_(sheet);

  const missing = requiredHeaders.filter(function(header) {
    return headers.indexOf(header) < 0;
  });

  if (missing.length) {
    throw new Error(
      'ชีต ' + sheetName +
      ' ขาดคอลัมน์: ' + missing.join(', ')
    );
  }

  return sheet;
}


function kitchenGetHeaders_(sheet) {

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


function kitchenAppendObject_(sheet, data) {

  const headers = kitchenGetHeaders_(sheet);

  sheet.appendRow(
    headers.map(function(header) {

      return Object.prototype.hasOwnProperty.call(data, header)
        ? data[header]
        : '';

    })
  );

}


function kitchenIsActive_(value) {

  const text = String(
    value == null ? '' : value
  ).trim().toUpperCase();

  return value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'ENABLED' ||
    text === 'เปิดใช้งาน';

}


function kitchenCreateId_(prefix) {

  return prefix + '_' +
    Utilities.getUuid()
      .replace(/-/g, '')
      .toUpperCase();

}


function kitchenDateMillis_(value) {

  if (!value) {
    return 0;
  }

  const date = value instanceof Date
    ? value
    : new Date(value);

  return isNaN(date.getTime())
    ? 0
    : date.getTime();

}


function kitchenDateToClient_(value) {

  if (!value) {
    return '';
  }

  if (value instanceof Date) {
    return Utilities.formatDate(
      value,
      'Asia/Bangkok',
      'yyyy-MM-dd HH:mm:ss'
    );
  }

  return String(value);

}


function kitchenFindIngredientName_(ss, ingredientId) {

  if (!ingredientId) {
    return '';
  }

  const rows = kitchenReadRows_(
    ss,
    'Ingredients'
  );

  const found = rows.find(function(row) {
    return String(row.ingredient_id) === String(ingredientId);
  });

  return found
    ? String(found.ingredient_name || '')
    : '';

}
