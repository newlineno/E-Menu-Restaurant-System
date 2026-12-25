
/**
 * E-MENU & RESTAURANT MANAGEMENT SYSTEM
 * CORE DATABASE SETUP
 * VERSION 1.0.0
 *
 * วิธีติดตั้ง:
 * 1. สร้าง Google Sheets ใหม่
 * 2. เปิด Extensions > Apps Script
 * 3. วางโค้ดนี้ใน Code.gs
 * 4. Save
 * 5. Run: setupRestaurantSystem
 *
 * IMPORTANT:
 * - ไม่ลบชีตเดิม
 * - ไม่ลบข้อมูลเดิม
 * - ไม่เขียนทับข้อมูลเดิม
 * - สามารถรันซ้ำได้
 */

const APP_CONFIG = Object.freeze({
  NAME: 'E-Menu & Restaurant Management System',
  VERSION: '1.0.0',
  TIMEZONE: 'Asia/Bangkok',
  CURRENCY: 'THB',

  HEADER_COLOR: '#183153',
  HEADER_TEXT_COLOR: '#FFFFFF',

  SHEETS: [

    // =====================================
    // 01 RESTAURANT
    // =====================================

    {
      name: 'Restaurants',
      headers: [
        'restaurant_id',
        'restaurant_name',
        'legal_name',
        'phone',
        'email',
        'address',
        'logo_url',
        'status',
        'created_at',
        'updated_at'
      ]
    },

    {
      name: 'Branches',
      headers: [
        'branch_id',
        'restaurant_id',
        'branch_code',
        'branch_name',
        'phone',
        'address',
        'timezone',
        'currency',
        'status',
        'created_at',
        'updated_at'
      ]
    },

    {
      name: 'BranchSettings',
      headers: [
        'setting_id',
        'restaurant_id',
        'branch_id',
        'setting_key',
        'setting_value',
        'value_type',
        'updated_at',
        'updated_by'
      ]
    },

    {
      name: 'BusinessHours',
      headers: [
        'hours_id',
        'branch_id',
        'day_of_week',
        'open_time',
        'close_time',
        'is_closed',
        'period_no',
        'updated_at'
      ]
    },

    {
      name: 'SpecialClosures',
      headers: [
        'closure_id',
        'branch_id',
        'start_at',
        'end_at',
        'reason',
        'is_active',
        'created_at',
        'created_by'
      ]
    },

    // =====================================
    // 02 MENU
    // =====================================

    {
      name: 'Categories',
      headers: [
        'category_id',
        'restaurant_id',
        'category_name',
        'description',
        'image_url',
        'sort_order',
        'is_active',
        'created_at',
        'updated_at'
      ]
    },

    {
      name: 'Menus',
      headers: [
        'menu_id',
        'restaurant_id',
        'category_id',
        'menu_name',
        'description',
        'image_url',
        'base_price',
        'is_active',
        'sort_order',
        'created_at',
        'updated_at'
      ]
    },

    {
      name: 'BranchMenuSettings',
      headers: [
        'branch_menu_id',
        'branch_id',
        'menu_id',
        'selling_price',
        'sale_status',
        'availability_status',
        'stock_tracking_enabled',
        'updated_at',
        'updated_by'
      ]
    },

    {
      name: 'Modifiers',
      headers: [
        'modifier_id',
        'restaurant_id',
        'modifier_name',
        'selection_type',
        'is_required',
        'min_select',
        'max_select',
        'is_active',
        'created_at',
        'updated_at'
      ]
    },

    {
      name: 'ModifierOptions',
      headers: [
        'option_id',
        'modifier_id',
        'option_name',
        'price_delta',
        'cost_delta',
        'is_active',
        'sort_order',
        'created_at',
        'updated_at'
      ]
    },

    {
      name: 'MenuModifiers',
      headers: [
        'menu_modifier_id',
        'menu_id',
        'modifier_id',
        'sort_order',
        'is_active'
      ]
    },

    {
      name: 'BranchModifierSettings',
      headers: [
        'branch_modifier_id',
        'branch_id',
        'option_id',
        'price_delta',
        'is_available',
        'updated_at'
      ]
    },

    // =====================================
    // 03 USERS & PERMISSIONS
    // =====================================

    {
      name: 'Users',
      headers: [
        'user_id',
        'restaurant_id',
        'branch_id',
        'username',
        'password_hash',
        'pin_hash',
        'display_name',
        'role_id',
        'status',
        'last_login_at',
        'created_at',
        'updated_at',
        'firebase_uid'
      ]
    },

    {
      name: 'Roles',
      headers: [
        'role_id',
        'role_code',
        'role_name',
        'description',
        'is_system_role',
        'is_active'
      ]
    },

    {
      name: 'Permissions',
      headers: [
        'permission_id',
        'permission_code',
        'permission_name',
        'module_name',
        'description'
      ]
    },

    {
      name: 'RolePermissions',
      headers: [
        'role_permission_id',
        'role_id',
        'permission_id',
        'access_level'
      ]
    },

    // =====================================
    // 04 TABLES & QUEUES
    // =====================================

    {
      name: 'Zones',
      headers: [
        'zone_id',
        'branch_id',
        'zone_name',
        'zone_type',
        'sort_order',
        'is_active'
      ]
    },

    {
      name: 'Tables',
      headers: [
        'table_id',
        'branch_id',
        'zone_id',
        'table_code',
        'table_name',
        'capacity',
        'table_status',
        'pos_x',
        'pos_y',
        'is_active'
      ]
    },

    {
      name: 'TableSessions',
      headers: [
        'table_session_id',
        'branch_id',
        'table_id',
        'session_status',
        'guest_count',
        'opened_at',
        'closed_at',
        'opened_by'
      ]
    },

    {
      name: 'TableSessionOrders',
      headers: [
        'id',
        'table_session_id',
        'order_id',
        'added_at'
      ]
    },

    {
      name: 'Queues',
      headers: [
        'queue_id',
        'branch_id',
        'queue_number',
        'queue_type',
        'guest_count',
        'queue_status',
        'assigned_table_id',
        'created_at',
        'called_at',
        'completed_at'
      ]
    },

    // =====================================
    // 05 ORDERS
    // =====================================

    {
      name: 'Orders',
      headers: [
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
      ]
    },

    {
      name: 'OrderRounds',
      headers: [
        'round_id',
        'order_id',
        'round_number',
        'sent_to_kitchen_at',
        'sent_by',
        'round_status'
      ]
    },

    {
      name: 'OrderItems',
      headers: [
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
      ]
    },

    {
      name: 'OrderItemModifiers',
      headers: [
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
    },

    // =====================================
    // 06 KITCHEN
    // =====================================

    {
      name: 'KitchenStations',
      headers: [
        'station_id',
        'branch_id',
        'station_name',
        'sort_order',
        'is_active'
      ]
    },

    {
      name: 'KitchenTickets',
      headers: [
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
    },

    // =====================================
    // 07 PAYMENTS
    // =====================================

    {
      name: 'PaymentMethods',
      headers: [
        'payment_method_id',
        'branch_id',
        'method_code',
        'method_name',
        'is_active',
        'sort_order'
      ]
    },

    {
      name: 'Payments',
      headers: [
        'payment_id',
        'order_id',
        'payment_method_id',
        'amount',
        'reference_no',
        'payment_status',
        'paid_at',
        'received_by',
        'idempotency_key'
      ]
    },

    {
      name: 'PaymentAllocations',
      headers: [
        'allocation_id',
        'payment_id',
        'order_item_id',
        'allocated_amount'
      ]
    },

    {
      name: 'Refunds',
      headers: [
        'refund_id',
        'order_id',
        'payment_id',
        'amount',
        'refund_method',
        'reason',
        'refund_status',
        'created_at',
        'created_by',
        'completed_at'
      ]
    },

    {
      name: 'Discounts',
      headers: [
        'discount_id',
        'order_id',
        'order_item_id',
        'discount_type',
        'discount_value',
        'discount_amount',
        'reason',
        'created_at',
        'created_by'
      ]
    },

    // =====================================
    // 08 INVENTORY
    // =====================================

    {
      name: 'Units',
      headers: [
        'unit_id',
        'unit_name',
        'unit_group',
        'base_unit_id',
        'conversion_factor',
        'is_active'
      ]
    },

    {
      name: 'Ingredients',
      headers: [
        'ingredient_id',
        'restaurant_id',
        'ingredient_name',
        'base_unit_id',
        'minimum_quantity',
        'is_active',
        'created_at',
        'updated_at'
      ]
    },

    {
      name: 'IngredientLots',
      headers: [
        'lot_id',
        'branch_id',
        'ingredient_id',
        'received_date',
        'expiry_date',
        'quantity_received',
        'quantity_remaining',
        'unit_cost',
        'supplier_name',
        'receipt_image_url',
        'created_at',
        'created_by'
      ]
    },

    {
      name: 'StockMovements',
      headers: [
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
    },

    {
      name: 'Recipes',
      headers: [
        'recipe_id',
        'menu_id',
        'recipe_name',
        'yield_quantity',
        'yield_unit_id',
        'is_active',
        'created_at',
        'updated_at'
      ]
    },

    {
      name: 'RecipeItems',
      headers: [
        'recipe_item_id',
        'recipe_id',
        'ingredient_id',
        'quantity_required',
        'unit_id',
        'waste_percent',
        'created_at'
      ]
    },

    {
      name: 'BranchIngredientSettings',
      headers: [
        'id',
        'branch_id',
        'ingredient_id',
        'minimum_quantity',
        'is_active'
      ]
    },

    {
      name: 'StockCounts',
      headers: [
        'count_id',
        'branch_id',
        'count_date',
        'count_status',
        'note',
        'created_at',
        'created_by',
        'approved_at',
        'approved_by'
      ]
    },

    {
      name: 'Expenses',
      headers: [
        'expense_id',
        'restaurant_id',
        'branch_id',
        'expense_date',
        'category',
        'description',
        'amount',
        'payment_method',
        'vendor_name',
        'reference_no',
        'expense_status',
        'note',
        'created_at',
        'created_by',
        'updated_at',
        'updated_by'
      ]
    },

    {
      name: 'StockCountItems',
      headers: [
        'id',
        'count_id',
        'ingredient_id',
        'system_quantity',
        'actual_quantity',
        'difference_quantity',
        'unit_id'
      ]
    },

    // =====================================
    // 09 PROMOTIONS
    // =====================================

    {
      name: 'Promotions',
      headers: [
        'promotion_id',
        'restaurant_id',
        'promotion_name',
        'promotion_type',
        'discount_value',
        'start_at',
        'end_at',
        'minimum_amount',
        'usage_limit',
        'is_stackable',
        'is_active',
        'created_at'
      ]
    },

    {
      name: 'PromotionMenus',
      headers: [
        'id',
        'promotion_id',
        'menu_id'
      ]
    },

    {
      name: 'Coupons',
      headers: [
        'coupon_id',
        'restaurant_id',
        'coupon_code',
        'promotion_id',
        'usage_limit',
        'used_count',
        'start_at',
        'end_at',
        'is_active'
      ]
    },

    {
      name: 'CouponRedemptions',
      headers: [
        'redemption_id',
        'coupon_id',
        'order_id',
        'discount_amount',
        'redeemed_at'
      ]
    },

    // =====================================
    // 10 NOTIFICATIONS & SYSTEM
    // =====================================

    {
      name: 'Notifications',
      headers: [
        'notification_id',
        'branch_id',
        'event_type',
        'title',
        'message',
        'reference_type',
        'reference_id',
        'is_read',
        'created_at'
      ]
    },

    {
      name: 'SystemSettings',
      headers: [
        'setting_key',
        'setting_value',
        'value_type',
        'description',
        'updated_at'
      ]
    },

    {
      name: 'SystemLogs',
      headers: [
        'log_id',
        'event_type',
        'module_name',
        'reference_id',
        'message',
        'created_at',
        'actor_user_id'
      ]
    },

    {
      name: 'BackupHistory',
      headers: [
        'backup_id',
        'file_id',
        'file_name',
        'backup_type',
        'backup_status',
        'created_at',
        'created_by',
        'notes'
      ]
    }

  ]
});

/**
 * เพิ่มเมนูใน Google Sheets
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('E-Menu System')
    .addItem(
      'ติดตั้ง / ตรวจสอบฐานข้อมูล',
      'setupRestaurantSystem'
    )
    .addItem(
      'ตรวจสอบโครงสร้างฐานข้อมูล',
      'validateRestaurantDatabase'
    )
    .addSeparator()
    .addItem(
      'ตั้งค่าร้านอาหารและสาขาหลัก',
      'openRestaurantSetup'
    )
    .addItem(
      'เชื่อมบัญชี Owner กับ Firebase',
      'openOwnerFirebaseLink'
    )
    .addToUi();
}

/**
 * ติดตั้งฐานข้อมูล
 */
function setupRestaurantSystem() {

  const lock = LockService.getScriptLock();

  lock.waitLock(30000);

  try {

    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (!ss) {
      throw new Error(
        'ไม่พบ Google Sheets ที่เชื่อมต่อ'
      );
    }

    ss.setSpreadsheetTimeZone(
      APP_CONFIG.TIMEZONE
    );

    const created = [];
    const existing = [];

    APP_CONFIG.SHEETS.forEach(def => {

      let sheet = ss.getSheetByName(
        def.name
      );

      if (!sheet) {

        sheet = ss.insertSheet(
          def.name
        );

        created.push(def.name);

      } else {

        existing.push(def.name);

      }

      ensureSheetHeaders_(
        sheet,
        def.headers
      );

      formatDatabaseSheet_(
        sheet,
        def
      );

    });


    // ค่าเริ่มต้นระบบ
    seedSystemSettings_(ss);

    seedRoles_(ss);

    seedUnits_(ss);


    // บันทึกสถานะการติดตั้ง
    PropertiesService
      .getScriptProperties()
      .setProperties({

        E_MENU_DB_SPREADSHEET_ID:
          ss.getId(),

        E_MENU_DB_VERSION:
          APP_CONFIG.VERSION,

        E_MENU_DB_INITIALIZED_AT:
          new Date().toISOString()

      }, false);


    SpreadsheetApp.flush();


    const result = {

      success: true,

      app: APP_CONFIG.NAME,

      version: APP_CONFIG.VERSION,

      spreadsheetId: ss.getId(),

      createdSheets: created,

      existingSheets: existing,

      totalSheets: APP_CONFIG.SHEETS.length

    };


    console.log(
      JSON.stringify(result, null, 2)
    );


    SpreadsheetApp.getUi().alert(

      'ติดตั้งฐานข้อมูลเรียบร้อย',

      'สร้างชีตใหม่ ' +
      created.length +

      ' ชีต\nตรวจพบชีตเดิม ' +

      existing.length +

      ' ชีต\nรวมทั้งหมด ' +

      APP_CONFIG.SHEETS.length +

      ' ชีต\n\nระบบไม่ได้ลบข้อมูลเดิม',

      SpreadsheetApp.getUi().ButtonSet.OK

    );


    return result;

  }

  catch (error) {

    console.error(
      error.stack || error
    );

    SpreadsheetApp.getUi().alert(
      'ติดตั้งไม่สำเร็จ',
      error.message,
      SpreadsheetApp.getUi().ButtonSet.OK
    );

    throw error;

  }

  finally {

    lock.releaseLock();

  }

}


/**
 * ตรวจสอบหัวตาราง
 */
function ensureSheetHeaders_(
  sheet,
  headers
) {

  const lastRow = sheet.getLastRow();

  const lastCol = sheet.getLastColumn();


  if (lastRow === 0 || lastCol === 0) {

    sheet
      .getRange(
        1,
        1,
        1,
        headers.length
      )
      .setValues([headers]);

    return;

  }


  const currentHeaders = sheet
    .getRange(
      1,
      1,
      1,
      Math.max(
        lastCol,
        headers.length
      )
    )
    .getDisplayValues()[0];


  const mismatch = headers.filter(
    (header, index) =>
      currentHeaders[index] !== header
  );


  if (mismatch.length > 0) {

    throw new Error(

      'หัวตารางไม่ตรงกับมาตรฐานในชีต: ' +
      sheet.getName() +

      '\nหยุดทำงานเพื่อป้องกันข้อมูลเดิมเสียหาย'

    );

  }

}


/**
 * จัดรูปแบบชีต
 */
function formatDatabaseSheet_(
  sheet,
  definition
) {

  const headerRange = sheet.getRange(
    1,
    1,
    1,
    definition.headers.length
  );


  headerRange
    .setBackground(
      APP_CONFIG.HEADER_COLOR
    )
    .setFontColor(
      APP_CONFIG.HEADER_TEXT_COLOR
    )
    .setFontWeight('bold')
    .setWrap(true)
    .setVerticalAlignment('middle');


  sheet.setFrozenRows(1);

  sheet.setRowHeight(1, 34);


  if (
    sheet.getMaxColumns() <
    definition.headers.length
  ) {

    sheet.insertColumnsAfter(
      sheet.getMaxColumns(),
      definition.headers.length -
      sheet.getMaxColumns()
    );

  }


  sheet.setColumnWidths(
    1,
    definition.headers.length,
    150
  );


  sheet.setColumnWidth(1, 180);


  if (
    !sheet.getFilter() &&
    sheet.getLastRow() > 1
  ) {

    sheet.getRange(
      1,
      1,
      sheet.getLastRow(),
      definition.headers.length
    ).createFilter();

  }

}


/**
 * เพิ่มค่าตั้งต้นระบบ
 */
function seedSystemSettings_(ss) {

  const sheet = ss.getSheetByName(
    'SystemSettings'
  );


  const rows = [

    [
      'APP_NAME',
      APP_CONFIG.NAME,
      'text',
      'ชื่อระบบ',
      new Date()
    ],

    [
      'APP_VERSION',
      APP_CONFIG.VERSION,
      'text',
      'เวอร์ชันระบบ',
      new Date()
    ],

    [
      'DEFAULT_TIMEZONE',
      APP_CONFIG.TIMEZONE,
      'text',
      'เขตเวลา',
      new Date()
    ],

    [
      'DEFAULT_CURRENCY',
      APP_CONFIG.CURRENCY,
      'text',
      'สกุลเงินเริ่มต้น กรุณายืนยันก่อนเปิดใช้งานจริง',
      new Date()
    ],

    [
      'DATABASE_SCHEMA_VERSION',
      '1',
      'number',
      'เวอร์ชันโครงสร้างฐานข้อมูล',
      new Date()
    ]

  ];


  appendMissingByKey_(
    sheet,
    rows,
    1
  );

}


/**
 * เพิ่มบทบาทเริ่มต้น
 */
function seedRoles_(ss) {

  const sheet = ss.getSheetByName(
    'Roles'
  );


  const rows = [

    [
      'ROLE_OWNER',
      'OWNER',
      'เจ้าของร้าน',
      'จัดการได้ทุกส่วน',
      true,
      true
    ],

    [
      'ROLE_MANAGER',
      'MANAGER',
      'ผู้จัดการ',
      'จัดการงานร้านตามสิทธิ์',
      true,
      true
    ],

    [
      'ROLE_CASHIER',
      'CASHIER',
      'แคชเชียร์',
      'รับออเดอร์และชำระเงิน',
      true,
      true
    ],

    [
      'ROLE_KITCHEN',
      'KITCHEN',
      'ครัว',
      'รับและอัปเดตสถานะอาหาร',
      true,
      true
    ],

    [
      'ROLE_SERVICE',
      'SERVICE',
      'พนักงานบริการ',
      'จัดการโต๊ะและออเดอร์',
      true,
      true
    ],

    [
      'ROLE_INVENTORY',
      'INVENTORY',
      'ผู้ดูแลสต็อก',
      'จัดการวัตถุดิบ',
      true,
      true
    ]

  ];


  appendMissingByKey_(
    sheet,
    rows,
    1
  );

}


/**
 * เพิ่มหน่วยวัตถุดิบเริ่มต้น
 */
function seedUnits_(ss) {

  const sheet = ss.getSheetByName(
    'Units'
  );


  const rows = [

    [
      'UNIT_G',
      'กรัม',
      'MASS',
      'UNIT_G',
      1,
      true
    ],

    [
      'UNIT_KG',
      'กิโลกรัม',
      'MASS',
      'UNIT_G',
      1000,
      true
    ],

    [
      'UNIT_ML',
      'มิลลิลิตร',
      'VOLUME',
      'UNIT_ML',
      1,
      true
    ],

    [
      'UNIT_L',
      'ลิตร',
      'VOLUME',
      'UNIT_ML',
      1000,
      true
    ],

    [
      'UNIT_PCS',
      'ชิ้น',
      'COUNT',
      'UNIT_PCS',
      1,
      true
    ],

    [
      'UNIT_PACK',
      'แพ็ก',
      'CUSTOM',
      '',
      1,
      true
    ]

  ];


  appendMissingByKey_(
    sheet,
    rows,
    1
  );

}


/**
 * เพิ่มข้อมูลเฉพาะรายการที่ยังไม่มีรหัส
 */
function appendMissingByKey_(
  sheet,
  rows,
  keyColumn
) {

  const lastRow = sheet.getLastRow();


  const existingKeys = lastRow > 1

    ? sheet
        .getRange(
          2,
          keyColumn,
          lastRow - 1,
          1
        )
        .getDisplayValues()
        .flat()

    : [];


  const keySet = new Set(
    existingKeys.filter(String)
  );


  const toAppend = rows.filter(
    row =>
      !keySet.has(
        String(
          row[keyColumn - 1]
        )
      )
  );


  if (toAppend.length > 0) {

    sheet
      .getRange(
        sheet.getLastRow() + 1,
        1,
        toAppend.length,
        toAppend[0].length
      )
      .setValues(toAppend);

  }

}


/**
 * ตรวจสอบโครงสร้างฐานข้อมูล
 */
function validateRestaurantDatabase() {

  const ss = SpreadsheetApp.getActiveSpreadsheet();

  const issues = [];

  let validCount = 0;


  APP_CONFIG.SHEETS.forEach(def => {

    const sheet = ss.getSheetByName(
      def.name
    );


    if (!sheet) {

      issues.push(
        'ไม่มีชีต: ' + def.name
      );

      return;

    }


    const actual = sheet
      .getRange(
        1,
        1,
        1,
        def.headers.length
      )
      .getDisplayValues()[0];


    const mismatch = def.headers.filter(
      (header, index) =>
        actual[index] !== header
    );


    if (mismatch.length > 0) {

      issues.push(
        'หัวตารางไม่ตรง: ' + def.name
      );

    } else {

      validCount++;

    }

  });


  const result = {

    success: issues.length === 0,

    validSheetCount: validCount,

    expectedSheetCount:
      APP_CONFIG.SHEETS.length,

    issues: issues

  };


  console.log(
    JSON.stringify(result, null, 2)
  );


  SpreadsheetApp.getUi().alert(

    result.success
      ? 'ตรวจสอบผ่าน'
      : 'พบปัญหาโครงสร้าง',

    'ผ่าน ' +
    validCount +
    '/' +
    APP_CONFIG.SHEETS.length +
    ' ชีต\n\n' +

    (
      issues.length
        ? issues.join('\n')
        : 'โครงสร้างฐานข้อมูลครบถ้วน'
    ),

    SpreadsheetApp.getUi().ButtonSet.OK

  );


  return result;

}
