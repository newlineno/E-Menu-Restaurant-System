
/**
 * E-MENU — USER PERMISSION CATALOG
 * ชุดที่ 3.1: รายการสิทธิ์และกำหนดสิทธิ์ตามบทบาท
 *
 * ปลอดภัยต่อข้อมูลเดิม:
 * - ไม่สร้างชีตใหม่
 * - ไม่ลบข้อมูล
 * - ไม่แก้ไขบัญชีผู้ใช้
 * - เพิ่มเฉพาะ Permission และ RolePermission ที่ยังไม่มี
 */

const USER_PERMISSION_CONFIG = Object.freeze({
  ACCESS_LEVEL: 'ALLOW',
  REQUIRED_SHEETS: [
    'Roles',
    'Permissions',
    'RolePermissions'
  ]
});

/**
 * รายการสิทธิ์ของระบบ
 * แยกสิทธิ์เป็นรายงานและการกระทำ
 */
function getUserPermissionCatalog_() {
  return [
    // Dashboard
    ['DASHBOARD_VIEW', 'ดูภาพรวมระบบ', 'DASHBOARD'],

    // Restaurant & Branch
    ['RESTAURANT_VIEW', 'ดูข้อมูลร้านอาหาร', 'RESTAURANT'],
    ['RESTAURANT_EDIT', 'แก้ไขข้อมูลร้านอาหาร', 'RESTAURANT'],
    ['BRANCH_VIEW', 'ดูข้อมูลสาขา', 'BRANCH'],
    ['BRANCH_EDIT', 'แก้ไขข้อมูลสาขา', 'BRANCH'],

    // Users & Roles
    ['USER_VIEW', 'ดูบัญชีผู้ใช้', 'USER'],
    ['USER_CREATE', 'สร้างบัญชีผู้ใช้', 'USER'],
    ['USER_EDIT', 'แก้ไขบัญชีผู้ใช้', 'USER'],
    ['USER_DISABLE', 'ระงับบัญชีผู้ใช้', 'USER'],
    ['ROLE_VIEW', 'ดูบทบาทและสิทธิ์', 'ROLE'],
    ['ROLE_EDIT', 'แก้ไขสิทธิ์บทบาท', 'ROLE'],

    // Menu
    ['CATEGORY_VIEW', 'ดูหมวดหมู่เมนู', 'MENU'],
    ['CATEGORY_EDIT', 'จัดการหมวดหมู่เมนู', 'MENU'],
    ['MENU_VIEW', 'ดูรายการอาหาร', 'MENU'],
    ['MENU_CREATE', 'เพิ่มรายการอาหาร', 'MENU'],
    ['MENU_EDIT', 'แก้ไขรายการอาหาร', 'MENU'],
    ['MENU_DELETE', 'ลบรายการอาหาร', 'MENU'],
    ['MODIFIER_EDIT', 'จัดการตัวเลือกเพิ่มเติม', 'MENU'],

    // Tables & Queues
    ['TABLE_VIEW', 'ดูโต๊ะอาหาร', 'TABLE'],
    ['TABLE_EDIT', 'จัดการโต๊ะอาหาร', 'TABLE'],
    ['TABLE_SESSION_EDIT', 'จัดการรอบการใช้โต๊ะ', 'TABLE'],
    ['QUEUE_VIEW', 'ดูคิว', 'QUEUE'],
    ['QUEUE_EDIT', 'จัดการคิว', 'QUEUE'],

    // Orders
    ['ORDER_VIEW', 'ดูรายการสั่งอาหาร', 'ORDER'],
    ['ORDER_CREATE', 'สร้างรายการสั่งอาหาร', 'ORDER'],
    ['ORDER_EDIT', 'แก้ไขรายการสั่งอาหาร', 'ORDER'],
    ['ORDER_CANCEL', 'ยกเลิกรายการสั่งอาหาร', 'ORDER'],
    ['ORDER_SEND_KITCHEN', 'ส่งรายการเข้าครัว', 'ORDER'],

    // Kitchen
    ['KITCHEN_VIEW', 'ดูรายการอาหารในครัว', 'KITCHEN'],
    ['KITCHEN_UPDATE', 'อัปเดตสถานะอาหาร', 'KITCHEN'],

    // Payment & Refund
    ['PAYMENT_VIEW', 'ดูข้อมูลการชำระเงิน', 'PAYMENT'],
    ['PAYMENT_CREATE', 'รับชำระเงิน', 'PAYMENT'],
    ['PAYMENT_SPLIT', 'แบ่งชำระเงิน', 'PAYMENT'],
    ['REFUND_VIEW', 'ดูข้อมูลคืนเงิน', 'REFUND'],
    ['REFUND_REQUEST', 'ส่งคำขอคืนเงิน', 'REFUND'],
    ['REFUND_APPROVE', 'อนุมัติคืนเงิน', 'REFUND'],

    // Inventory
    ['INGREDIENT_VIEW', 'ดูวัตถุดิบ', 'INVENTORY'],
    ['INGREDIENT_EDIT', 'จัดการวัตถุดิบ', 'INVENTORY'],
    ['STOCK_VIEW', 'ดูสต็อก', 'INVENTORY'],
    ['STOCK_RECEIVE', 'รับวัตถุดิบเข้าสต็อก', 'INVENTORY'],
    ['STOCK_ADJUST', 'ปรับยอดสต็อก', 'INVENTORY'],
    ['STOCK_COUNT', 'ตรวจนับสต็อก', 'INVENTORY'],
    ['RECIPE_VIEW', 'ดูสูตรอาหาร', 'INVENTORY'],
    ['RECIPE_EDIT', 'จัดการสูตรอาหาร', 'INVENTORY'],

    // Promotions
    ['PROMOTION_VIEW', 'ดูโปรโมชั่น', 'PROMOTION'],
    ['PROMOTION_EDIT', 'จัดการโปรโมชั่น', 'PROMOTION'],

    // Reports
    ['REPORT_SALES_VIEW', 'ดูรายงานยอดขาย', 'REPORT'],
    ['REPORT_COST_VIEW', 'ดูรายงานต้นทุน', 'REPORT'],
    ['REPORT_PROFIT_VIEW', 'ดูกำไรและขาดทุน', 'REPORT'],
    ['REPORT_EXPORT', 'ส่งออกรายงาน', 'REPORT'],

    // Expense Management
    ['EXPENSE_VIEW', 'ดูรายการค่าใช้จ่าย', 'EXPENSE'],
    ['EXPENSE_EDIT', 'เพิ่ม แก้ไข และยกเลิกรายการค่าใช้จ่าย', 'EXPENSE'],

    // System
    ['SYSTEM_SETTINGS_VIEW', 'ดูการตั้งค่าระบบ', 'SYSTEM'],
    ['SYSTEM_SETTINGS_EDIT', 'แก้ไขการตั้งค่าระบบ', 'SYSTEM'],
    ['BACKUP_CREATE', 'สำรองข้อมูล', 'SYSTEM'],
    ['BACKUP_RESTORE', 'กู้คืนข้อมูล', 'SYSTEM'],
    ['SYSTEM_LOG_VIEW', 'ดูประวัติระบบ', 'SYSTEM']
  ];
}

/**
 * กำหนดสิทธิ์เริ่มต้นแต่ละบทบาท
 * เจ้าของร้านได้รับทุกสิทธิ์
 */
function getUserRolePermissionMap_() {
  return {
    OWNER: '*',

    MANAGER: [
      'DASHBOARD_VIEW',
      'RESTAURANT_VIEW',
      'BRANCH_VIEW',
      'BRANCH_EDIT',

      'USER_VIEW',
      'USER_CREATE',
      'USER_EDIT',
      'USER_DISABLE',
      'ROLE_VIEW',

      'CATEGORY_VIEW',
      'CATEGORY_EDIT',
      'MENU_VIEW',
      'MENU_CREATE',
      'MENU_EDIT',
      'MENU_DELETE',
      'MODIFIER_EDIT',

      'TABLE_VIEW',
      'TABLE_EDIT',
      'TABLE_SESSION_EDIT',
      'QUEUE_VIEW',
      'QUEUE_EDIT',

      'ORDER_VIEW',
      'ORDER_CREATE',
      'ORDER_EDIT',
      'ORDER_CANCEL',
      'ORDER_SEND_KITCHEN',

      'KITCHEN_VIEW',
      'KITCHEN_UPDATE',

      'PAYMENT_VIEW',
      'PAYMENT_CREATE',
      'PAYMENT_SPLIT',
      'REFUND_VIEW',
      'REFUND_REQUEST',

      'INGREDIENT_VIEW',
      'INGREDIENT_EDIT',
      'STOCK_VIEW',
      'STOCK_RECEIVE',
      'STOCK_ADJUST',
      'STOCK_COUNT',
      'RECIPE_VIEW',
      'RECIPE_EDIT',

      'PROMOTION_VIEW',
      'PROMOTION_EDIT',

      'REPORT_SALES_VIEW',
      'REPORT_COST_VIEW',
      'REPORT_PROFIT_VIEW',
      'REPORT_EXPORT',

      // Expense Management
      'EXPENSE_VIEW',
      'EXPENSE_EDIT',

      'SYSTEM_SETTINGS_VIEW',
      'BACKUP_CREATE',
      'SYSTEM_LOG_VIEW'
    ],

    CASHIER: [
      'DASHBOARD_VIEW',
      'MENU_VIEW',
      'CATEGORY_VIEW',
      'TABLE_VIEW',
      'TABLE_SESSION_EDIT',
      'QUEUE_VIEW',
      'QUEUE_EDIT',
      'ORDER_VIEW',
      'ORDER_CREATE',
      'ORDER_EDIT',
      'ORDER_CANCEL',
      'ORDER_SEND_KITCHEN',
      'PAYMENT_VIEW',
      'PAYMENT_CREATE',
      'PAYMENT_SPLIT',
      'REFUND_VIEW',
      'REFUND_REQUEST',
      'PROMOTION_VIEW'
    ],

    KITCHEN: [
      'DASHBOARD_VIEW',
      'ORDER_VIEW',
      'KITCHEN_VIEW',
      'KITCHEN_UPDATE'
    ],

    SERVICE: [
      'DASHBOARD_VIEW',
      'MENU_VIEW',
      'CATEGORY_VIEW',
      'TABLE_VIEW',
      'TABLE_EDIT',
      'TABLE_SESSION_EDIT',
      'QUEUE_VIEW',
      'QUEUE_EDIT',
      'ORDER_VIEW',
      'ORDER_CREATE',
      'ORDER_EDIT',
      'ORDER_SEND_KITCHEN',
      'KITCHEN_VIEW'
    ],

    INVENTORY: [
      'DASHBOARD_VIEW',
      'INGREDIENT_VIEW',
      'INGREDIENT_EDIT',
      'STOCK_VIEW',
      'STOCK_RECEIVE',
      'STOCK_ADJUST',
      'STOCK_COUNT',
      'RECIPE_VIEW',
      'RECIPE_EDIT'
    ]
  };
}

/**
 * ฟังก์ชันหลักสำหรับติดตั้ง Permission
 * รันซ้ำได้โดยไม่เพิ่มข้อมูลซ้ำ
 */
function setupUserPermissionCatalog() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = getUserPermissionSpreadsheet_();
    validateUserPermissionSheets_(ss);

    const permissionResult = seedUserPermissions_(ss);
    const roleResult = seedUserRolePermissions_(ss);

    SpreadsheetApp.flush();

    const result = {
      success: true,
      permissionCount: permissionResult.total,
      permissionsAdded: permissionResult.added,
      rolePermissionCount: roleResult.total,
      rolePermissionsAdded: roleResult.added,
      message: 'ติดตั้งรายการสิทธิ์เรียบร้อยแล้ว'
    };

    console.log(JSON.stringify(result, null, 2));
    return result;

  } finally {
    lock.releaseLock();
  }
}

/**
 * หา Spreadsheet ฐานข้อมูลหลัก
 */
function getUserPermissionSpreadsheet_() {
  const id = PropertiesService
    .getScriptProperties()
    .getProperty('E_MENU_DB_SPREADSHEET_ID');

  if (id) {
    return SpreadsheetApp.openById(id);
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();

  if (!ss) {
    throw new Error('ไม่พบฐานข้อมูลหลัก');
  }

  return ss;
}

/**
 * ตรวจสอบชีตและหัวตาราง
 */
function validateUserPermissionSheets_(ss) {
  const expected = {
    Roles: [
      'role_id',
      'role_code',
      'role_name',
      'description',
      'is_system_role',
      'is_active'
    ],
    Permissions: [
      'permission_id',
      'permission_code',
      'permission_name',
      'module_name',
      'description'
    ],
    RolePermissions: [
      'role_permission_id',
      'role_id',
      'permission_id',
      'access_level'
    ]
  };

  Object.keys(expected).forEach(name => {
    const sheet = ss.getSheetByName(name);

    if (!sheet) {
      throw new Error('ไม่พบชีต ' + name);
    }

    const headers = sheet.getRange(
      1, 1, 1, expected[name].length
    ).getDisplayValues()[0];

    const valid = expected[name].every(
      (header, index) => headers[index] === header
    );

    if (!valid) {
      throw new Error(
        'หัวตารางชีต ' + name + ' ไม่ตรงกับมาตรฐาน'
      );
    }
  });
}

/**
 * เพิ่ม Permission ที่ยังไม่มี
 */
function seedUserPermissions_(ss) {
  const sheet = ss.getSheetByName('Permissions');
  const catalog = getUserPermissionCatalog_();

  const lastRow = sheet.getLastRow();

  const existing = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, 2).getValues()
    : [];

  const existingCodes = new Set(
    existing.map(row => String(row[1] || '').trim())
  );

  const rows = [];

  catalog.forEach(item => {
    const code = item[0];

    if (!existingCodes.has(code)) {
      rows.push([
        'PERM_' + code,
        code,
        item[1],
        item[2],
        ''
      ]);
    }
  });

  if (rows.length) {
    sheet.getRange(
      sheet.getLastRow() + 1,
      1,
      rows.length,
      5
    ).setValues(rows);
  }

  return {
    added: rows.length,
    total: catalog.length
  };
}

/**
 * เชื่อม Permission เข้ากับ Role
 */
function seedUserRolePermissions_(ss) {
  const roleSheet = ss.getSheetByName('Roles');
  const permissionSheet = ss.getSheetByName('Permissions');
  const mappingSheet = ss.getSheetByName('RolePermissions');

  const roleRows = roleSheet.getLastRow() > 1
    ? roleSheet.getRange(
        2, 1, roleSheet.getLastRow() - 1, 6
      ).getValues()
    : [];

  const permissionRows = permissionSheet.getLastRow() > 1
    ? permissionSheet.getRange(
        2, 1, permissionSheet.getLastRow() - 1, 5
      ).getValues()
    : [];

  const mapping = getUserRolePermissionMap_();

  const roles = {};

  roleRows.forEach(row => {
    if (row[0] && row[1]) {
      roles[String(row[1]).trim().toUpperCase()] =
        String(row[0]).trim();
    }
  });

  const permissions = {};

  permissionRows.forEach(row => {
    if (row[0] && row[1]) {
      permissions[String(row[1]).trim()] =
        String(row[0]).trim();
    }
  });

  const lastRow = mappingSheet.getLastRow();

  const existing = lastRow > 1
    ? mappingSheet.getRange(
        2, 1, lastRow - 1, 4
      ).getValues()
    : [];

  const existingPairs = new Set();

  existing.forEach(row => {
    existingPairs.add(
      String(row[1]) + '|' + String(row[2])
    );
  });

  const rows = [];

  Object.keys(mapping).forEach(roleCode => {
    const roleId = roles[roleCode];

    if (!roleId) {
      throw new Error(
        'ไม่พบบทบาท ' + roleCode +
        ' กรุณาตรวจสอบชีต Roles'
      );
    }

    const allowed = mapping[roleCode] === '*'
      ? Object.keys(permissions)
      : mapping[roleCode];

    allowed.forEach(permissionCode => {
      const permissionId = permissions[permissionCode];

      if (!permissionId) {
        throw new Error(
          'ไม่พบ Permission ' + permissionCode
        );
      }

      const pair = roleId + '|' + permissionId;

      if (!existingPairs.has(pair)) {
        rows.push([
          'RP_' + Utilities.getUuid()
            .replace(/-/g, '')
            .substring(0, 12)
            .toUpperCase(),
          roleId,
          permissionId,
          USER_PERMISSION_CONFIG.ACCESS_LEVEL
        ]);

        existingPairs.add(pair);
      }
    });
  });

  if (rows.length) {
    mappingSheet.getRange(
      mappingSheet.getLastRow() + 1,
      1,
      rows.length,
      4
    ).setValues(rows);
  }

  return {
    added: rows.length,
    total: existingPairs.size
  };
}
