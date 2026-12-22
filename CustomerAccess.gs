
/**
 * E-MENU — CUSTOMER ACCESS
 * จัดการรหัสลับสำหรับเข้าหน้าลูกค้าผ่าน QR
 *
 * - ไม่สร้างชีตใหม่
 * - เพิ่มคอลัมน์ public_token ในชีต Tables หากยังไม่มี
 * - ไม่ลบหรือเปลี่ยนข้อมูลโต๊ะเดิม
 * - ลูกค้าเข้าดูข้อมูลโต๊ะได้โดยไม่ต้อง Login
 */

const CUSTOMER_ACCESS_CONFIG = Object.freeze({
  TOKEN_HEADER: 'public_token',
  TOKEN_LENGTH: 32
});


/**
 * สร้าง Public Token ให้โต๊ะที่ยังไม่มี Token
 * ใช้โดยผู้ดูแลระบบที่มีสิทธิ์ TABLE_EDIT เท่านั้น
 *
 * เรียกจากหน้าจัดการโต๊ะในขั้นตอน QR ภายหลังได้
 */
function ensureCustomerTokensForSession(token) {
  requireUserPermission(token, 'TABLE_EDIT');

  const session = authFindAndValidateSession_(token);

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  const userBranchId = String(
    session.user.branchId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  const ss = getTableManagementSpreadsheet_();

  const branchSheet = ss.getSheetByName('Branches');
  const tableSheet = ss.getSheetByName('Tables');

  if (!branchSheet || !tableSheet) {
    throw new Error('ไม่พบชีตสาขาหรือชีตโต๊ะ');
  }

  const branchHeaders = customerAccessHeaders_(branchSheet);
  const branchRows = customerAccessRows_(branchSheet, branchHeaders);

  const branches = branchRows
    .map(row => customerAccessObject_(branchHeaders, row))
    .filter(item =>
      String(item.restaurant_id || '') === restaurantId &&
      String(item.status || '').toUpperCase() === 'ACTIVE'
    );

  const branchId = userBranchId ||
    String(branches[0] && branches[0].branch_id || '');

  if (!branches.some(item =>
    String(item.branch_id || '') === branchId
  )) {
    throw new Error('ไม่พบสาขาที่ได้รับอนุญาต');
  }

  let tableHeaders = customerAccessHeaders_(tableSheet);
  let tokenColumn = tableHeaders.indexOf(
    CUSTOMER_ACCESS_CONFIG.TOKEN_HEADER
  );

  // เพิ่มคอลัมน์ใหม่ต่อท้าย โดยไม่เปลี่ยนหัวตารางเดิม
  if (tokenColumn < 0) {
    tokenColumn = tableHeaders.length;
    tableSheet.getRange(1, tokenColumn + 1)
      .setValue(CUSTOMER_ACCESS_CONFIG.TOKEN_HEADER);

    tableHeaders.push(CUSTOMER_ACCESS_CONFIG.TOKEN_HEADER);
  }

  const rows = customerAccessRows_(tableSheet, tableHeaders);
  let createdCount = 0;

  rows.forEach((row, index) => {
    const item = customerAccessObject_(tableHeaders, row);

    const belongsToBranch =
      String(item.branch_id || '') === branchId;

    const isActive = customerAccessIsActive_(item.is_active);

    if (belongsToBranch && isActive && !item.public_token) {
      const newToken = customerAccessCreateToken_();

      tableSheet.getRange(index + 2, tokenColumn + 1)
        .setValue(newToken);

      createdCount++;
    }
  });

  SpreadsheetApp.flush();

  return {
    success: true,
    branchId: branchId,
    createdCount: createdCount,
    message: createdCount
      ? 'สร้างรหัสสำหรับโต๊ะเรียบร้อยแล้ว'
      : 'โต๊ะที่เปิดใช้งานมีรหัสครบแล้ว'
  };
}


/**
 * API สำหรับหน้าลูกค้า
 * ไม่ต้อง Login แต่ต้องมี Public Token ที่ถูกต้อง
 */
function getCustomerPageData(publicToken) {
  publicToken = String(publicToken || '').trim();

  if (
    !publicToken ||
    !new RegExp(
      '^[a-f0-9]{' + CUSTOMER_ACCESS_CONFIG.TOKEN_LENGTH + '}$',
      'i'
    ).test(publicToken)
  ) {
    throw new Error('ลิงก์โต๊ะไม่ถูกต้อง');
  }

  const ss = getTableManagementSpreadsheet_();

  const tableSheet = ss.getSheetByName('Tables');
  const branchSheet = ss.getSheetByName('Branches');
  const restaurantSheet = ss.getSheetByName('Restaurants');

  if (!tableSheet || !branchSheet || !restaurantSheet) {
    throw new Error('ข้อมูลร้านอาหารไม่ครบ กรุณาติดต่อพนักงาน');
  }

  const tableHeaders = customerAccessHeaders_(tableSheet);

  const tokenIndex = tableHeaders.indexOf(
    CUSTOMER_ACCESS_CONFIG.TOKEN_HEADER
  );

  if (tokenIndex < 0) {
    throw new Error('โต๊ะนี้ยังไม่ได้เปิดใช้งานลิงก์ลูกค้า');
  }

  const tableRows = customerAccessRows_(tableSheet, tableHeaders);

  let selectedTable = null;

  tableRows.forEach(row => {
    const item = customerAccessObject_(tableHeaders, row);

    if (
      String(item.public_token || '').toLowerCase() ===
      publicToken.toLowerCase()
    ) {
      selectedTable = item;
    }
  });

  if (!selectedTable) {
    throw new Error('ไม่พบโต๊ะจากลิงก์นี้');
  }

  if (!customerAccessIsActive_(selectedTable.is_active)) {
    throw new Error('โต๊ะนี้ปิดใช้งานอยู่ กรุณาติดต่อพนักงาน');
  }

  if (
    String(selectedTable.table_status || '').toUpperCase() ===
    'UNAVAILABLE'
  ) {
    throw new Error('โต๊ะนี้ไม่พร้อมให้บริการ กรุณาติดต่อพนักงาน');
  }

  const branchId = String(selectedTable.branch_id || '');

  const branchHeaders = customerAccessHeaders_(branchSheet);
  const branchRows = customerAccessRows_(branchSheet, branchHeaders);

  const branch = branchRows
    .map(row => customerAccessObject_(branchHeaders, row))
    .find(item =>
      String(item.branch_id || '') === branchId &&
      String(item.status || '').toUpperCase() === 'ACTIVE'
    );

  if (!branch) {
    throw new Error('สาขานี้ยังไม่เปิดให้บริการ');
  }

  const restaurantId = String(branch.restaurant_id || '');

  const restaurantHeaders = customerAccessHeaders_(restaurantSheet);
  const restaurantRows = customerAccessRows_(
    restaurantSheet,
    restaurantHeaders
  );

  const restaurant = restaurantRows
    .map(row => customerAccessObject_(restaurantHeaders, row))
    .find(item =>
      String(item.restaurant_id || '') === restaurantId &&
      String(item.status || '').toUpperCase() === 'ACTIVE'
    );

  if (!restaurant) {
    throw new Error('ร้านอาหารนี้ยังไม่เปิดให้บริการ');
  }

  // ส่งเฉพาะข้อมูลที่จำเป็นให้หน้าลูกค้า
  return {
    success: true,
    restaurant: {
      name: String(restaurant.restaurant_name || ''),
      logoUrl: String(restaurant.logo_url || '')
    },
    branch: {
      name: String(branch.branch_name || '')
    },
    table: {
      code: String(selectedTable.table_code || ''),
      name: String(selectedTable.table_name || ''),
      capacity: Number(selectedTable.capacity || 0)
    }
  };
}


/* =====================================
   INTERNAL HELPERS
===================================== */

function customerAccessHeaders_(sheet) {
  if (sheet.getLastColumn() < 1) {
    throw new Error('ชีต ' + sheet.getName() + ' ไม่มีหัวตาราง');
  }

  return sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0].map(value => String(value).trim());
}


function customerAccessRows_(sheet, headers) {
  if (sheet.getLastRow() < 2) {
    return [];
  }

  return sheet.getRange(
    2,
    1,
    sheet.getLastRow() - 1,
    headers.length
  ).getValues();
}


function customerAccessObject_(headers, row) {
  const result = {};

  headers.forEach((header, index) => {
    result[header] = row[index];
  });

  return result;
}


function customerAccessIsActive_(value) {
  const text = String(value).trim().toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE'
  );
}


function customerAccessCreateToken_() {
  return (
    Utilities.getUuid().replace(/-/g, '') +
    Utilities.getUuid().replace(/-/g, '')
  ).substring(0, CUSTOMER_ACCESS_CONFIG.TOKEN_LENGTH).toLowerCase();
}
