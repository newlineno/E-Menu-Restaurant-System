
/**
 * E-MENU — CUSTOMER CHECKOUT
 * ลูกค้าส่งออเดอร์จาก QR โดยไม่ต้อง Login
 *
 * 1. ตรวจ Public Token และโต๊ะ
 * 2. เปิด Table Session อัตโนมัติ
 * 3. ตรวจสอบเมนู ราคา และตัวเลือกจาก Server
 * 4. บันทึก Orders, OrderItems,
 *    OrderItemModifiers และ TableSessionOrders
 * 5. ยังไม่ส่งเข้าครัวและไม่ตัด Stock
 */

function submitCustomerOrder(publicToken, data) {

  const page = getCustomerPageData(publicToken);

  if (!page || !page.success) {
    throw new Error('ไม่สามารถตรวจสอบโต๊ะได้');
  }

  if (!data || !Array.isArray(data.items) || !data.items.length) {
    throw new Error('กรุณาเพิ่มรายการอาหารก่อนยืนยัน');
  }

  if (data.items.length > 100) {
    throw new Error('มีรายการอาหารมากเกินไป');
  }

  const token = String(publicToken || '')
    .trim()
    .toLowerCase();

  const ss = getTableManagementSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const tableSheet = ss.getSheetByName('Tables');
    const branchSheet = ss.getSheetByName('Branches');
    const restaurantSheet = ss.getSheetByName('Restaurants');

    const tableRows = customerCheckoutRead_(tableSheet);

    const table = tableRows.find(r =>
      String(r.public_token || '').trim().toLowerCase() === token
    );

    if (!table) {
      throw new Error('ไม่พบโต๊ะจาก QR Code นี้');
    }

    const branch = customerCheckoutRead_(branchSheet).find(r =>
      String(r.branch_id || '') === String(table.branch_id || '') &&
      String(r.status || '').toUpperCase() === 'ACTIVE'
    );

    if (!branch) {
      throw new Error('สาขานี้ยังไม่เปิดให้บริการ');
    }

    const restaurantId = String(branch.restaurant_id || '');
    const branchId = String(branch.branch_id || '');

    const restaurant = customerCheckoutRead_(restaurantSheet).find(r =>
      String(r.restaurant_id || '') === restaurantId &&
      String(r.status || '').toUpperCase() === 'ACTIVE'
    );

    if (!restaurant) {
      throw new Error('ร้านอาหารนี้ยังไม่เปิดให้บริการ');
    }

    // อ่านเมนูและราคาประจำสาขา
    const menuRows = customerCheckoutRead_(
      ss.getSheetByName('Menus')
    );

    const settingRows = customerCheckoutRead_(
      ss.getSheetByName('BranchMenuSettings')
    );

    const settings = {};

    settingRows.forEach(r => {
      if (String(r.branch_id || '') === branchId) {
        settings[String(r.menu_id)] = r;
      }
    });

    // ตรวจสอบข้อมูลรายการจากลูกค้า
    const inputItems = data.items.map((item, index) => {

      const menuId = String(item.menuId || '');

      const menu = menuRows.find(r =>
        String(r.menu_id || '') === menuId &&
        String(r.restaurant_id || '') === restaurantId &&
        orderModifierIsActive_(r.is_active)
      );

      if (!menu) {
        throw new Error(
          'ไม่พบเมนูในรายการที่ ' + (index + 1)
        );
      }

      const setting = settings[menuId];

      if (setting) {

        if (
          String(setting.sale_status || 'ENABLED').toUpperCase()
            !== 'ENABLED' ||
          String(setting.availability_status || 'AVAILABLE')
            .toUpperCase() !== 'AVAILABLE'
        ) {
          throw new Error(
            'เมนู ' + String(menu.menu_name || '') +
            ' ไม่พร้อมขาย'
          );
        }
      }

      const quantity = Number(item.quantity);

      if (
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 99
      ) {
        throw new Error('จำนวนอาหารไม่ถูกต้อง');
      }

      const choices = Array.isArray(item.modifiers)
        ? item.modifiers
        : [];

      return {
        menuId: menuId,
        quantity: quantity,
        note: customerCheckoutClean_(item.note, 500),

        modifiers: choices.map(c => ({
          modifierId: String(c.modifierId || ''),
          optionId: String(c.optionId || ''),
          quantity: Number(c.quantity || 1)
        }))
      };

    });

    // ตรวจสอบตัวเลือกจากฐานข้อมูลจริง
    // ไม่เชื่อชื่อหรือราคาที่ส่งมาจาก Browser
    const prepared = orderModifierPrepareItems_(
      ss,
      restaurantId,
      branchId,
      inputItems
    );

    const menuMap = {};

    menuRows.forEach(r => {

      if (
        String(r.restaurant_id || '') === restaurantId &&
        orderModifierIsActive_(r.is_active)
      ) {
        menuMap[String(r.menu_id)] = r;
      }

    });

    const finalItems = [];
    let grandTotal = 0;

    inputItems.forEach((input, index) => {

      const menu = menuMap[input.menuId];
      const setting = settings[input.menuId] || {};

      const basePrice =
        setting.selling_price !== '' &&
        setting.selling_price !== null &&
        setting.selling_price !== undefined
          ? Number(setting.selling_price)
          : Number(menu.base_price || 0);

      if (
        !Number.isFinite(basePrice) ||
        basePrice < 0
      ) {
        throw new Error('ราคาเมนูไม่ถูกต้อง');
      }

      const unitPrice =
        basePrice +
        Number(prepared[index].extraUnitPrice || 0);

      const lineTotal = unitPrice * input.quantity;

      grandTotal += lineTotal;

      finalItems.push({

        menuId: input.menuId,

        menuName: String(menu.menu_name || ''),

        quantity: input.quantity,

        unitPrice: unitPrice,

        lineTotal: lineTotal,

        note: input.note,

        cost:
          Number(menu.cost_per_serving || menu.unit_cost || 0) +
          Number(prepared[index].extraUnitCost || 0),

        modifiers: prepared[index].modifiers

      });

    });

    if (
      !Number.isFinite(grandTotal) ||
      grandTotal < 0
    ) {
      throw new Error('ไม่สามารถคำนวณยอดรวมได้');
    }

    // เปิด Table Session อัตโนมัติ
    const sessionSheet = ss.getSheetByName('TableSessions');

    if (!sessionSheet) {
      throw new Error('ไม่พบชีต TableSessions');
    }

    let tableSession = customerCheckoutRead_(sessionSheet).find(r =>

      String(r.table_id || '') === String(table.table_id || '') &&

      String(r.branch_id || '') === branchId &&

      String(r.session_status || '').toUpperCase() === 'OPEN'

    );

    const now = new Date();

    if (!tableSession) {

      const sessionId = orderId_('TSESSION');

      customerCheckoutAppend_(sessionSheet, {

        table_session_id: sessionId,

        branch_id: branchId,

        table_id: String(table.table_id || ''),

        session_status: 'OPEN',

        guest_count: 0,

        opened_at: now,

        closed_at: '',

        opened_by: 'CUSTOMER_QR'

      });

      tableSession = {

        table_session_id: sessionId,

        branch_id: branchId,

        table_id: String(table.table_id || ''),

        session_status: 'OPEN'

      };

    }

    const tableSessionId =
      String(tableSession.table_session_id || '');

    // สร้าง Order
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

    const modifierSheet = orderModifierRequireHeaders_(
      ss,
      'OrderItemModifiers',
      ORDER_MODIFIER_CONFIG.ORDER_MODIFIER_HEADERS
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

      order_type: 'DINE_IN',

      table_session_id: tableSessionId,

      queue_id: '',

      order_status: 'OPEN',

      subtotal: grandTotal,

      discount_total: 0,

      tax_total: 0,

      service_charge_total: 0,

      grand_total: grandTotal,

      paid_total: 0,

      balance_due: grandTotal,

      note: customerCheckoutClean_(data.note, 1000),

      created_at: now,

      created_by: 'CUSTOMER_QR',

      closed_at: ''

    });

    // บันทึกรายการอาหารและตัวเลือก
    finalItems.forEach(item => {

      const itemId = orderId_('ITEM');

      orderAppend_(itemSheet, {

        order_item_id: itemId,

        order_id: orderId,

        round_id: '',

        menu_id: item.menuId,

        menu_name_snapshot: item.menuName,

        quantity: item.quantity,

        unit_price: item.unitPrice,

        discount_amount: 0,

        line_total: item.lineTotal,

        cost_snapshot: item.cost,

        item_note: item.note,

        item_status: 'PENDING',

        created_at: now,

        updated_at: now

      });

      item.modifiers.forEach(modifier => {

        orderAppend_(modifierSheet, {

          id: orderModifierId_('OIM'),

          order_item_id: itemId,

          modifier_id: modifier.modifierId,

          option_id: modifier.optionId,

          modifier_name_snapshot: modifier.modifierName,

          option_name_snapshot: modifier.optionName,

          price_delta_snapshot: modifier.priceDelta,

          cost_delta_snapshot: modifier.costDelta,

          quantity: modifier.quantity

        });

      });

    });

    // ผูก Order เข้ากับ Table Session
    orderAppend_(sessionOrderSheet, {

      id: orderId_('TSO'),

      table_session_id: tableSessionId,

      order_id: orderId,

      added_at: now

    });

    SpreadsheetApp.flush();

    return {

      success: true,

      orderId: orderId,

      orderNumber: orderNumber,

      tableSessionId: tableSessionId,

      grandTotal: grandTotal,

      status: 'OPEN',

      message: 'รับคำสั่งซื้อเรียบร้อยแล้ว'

    };

  } finally {

    lock.releaseLock();

  }

}


/**
 * อ่านข้อมูลจากชีตเป็น Object
 */
function customerCheckoutRead_(sheet) {

  if (!sheet) {
    throw new Error('ไม่พบชีตข้อมูลที่จำเป็น');
  }

  if (sheet.getLastRow() < 2) {
    return [];
  }

  const values = sheet.getDataRange().getValues();

  const headers = values[0].map(v =>
    String(v || '').trim()
  );

  return values.slice(1).map(row => {

    const item = {};

    headers.forEach((h, i) => {

      if (h) {
        item[h] = row[i];
      }

    });

    return item;

  });

}


/**
 * เพิ่มข้อมูลลงชีตโดยอ้างอิงชื่อหัวตาราง
 */
function customerCheckoutAppend_(sheet, data) {

  const headers = sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0].map(v =>
    String(v || '').trim()
  );

  sheet.appendRow(headers.map(h =>

    Object.prototype.hasOwnProperty.call(data, h)
      ? data[h]
      : ''

  ));

}


/**
 * ทำความสะอาดข้อความ
 */
function customerCheckoutClean_(value, maxLength) {

  return String(
    value === undefined || value === null
      ? ''
      : value
  )
    .replace(/[\u0000-\u001F]/g, ' ')
    .trim()
    .substring(0, maxLength);

}
