
/**
 * E-MENU — TABLE MANAGEMENT
 * Stage 1: Table Management
 *
 * ใช้ชีตเดิม:
 * - Branches
 * - Zones
 * - Tables
 * - TableSessions
 *
 * ไม่สร้างชีตใหม่ และไม่ลบข้อมูลเดิม
 */

const TABLE_MANAGEMENT_CONFIG = Object.freeze({
  TABLE_HEADERS: [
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
  ],
  ZONE_HEADERS: [
    'zone_id',
    'branch_id',
    'zone_name',
    'zone_type',
    'sort_order',
    'is_active'
  ],
  SESSION_HEADERS: [
    'table_session_id',
    'branch_id',
    'table_id',
    'session_status',
    'guest_count',
    'opened_at',
    'closed_at',
    'opened_by'
  ]
});


/**
 * โหลดข้อมูลสำหรับหน้าจัดการโต๊ะ
 */
function getTableManagementData(token) {
  requireUserPermission(token, 'TABLE_VIEW');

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

  const branchSheet = getTableManagementSheet_(
    ss,
    'Branches',
    [
      'branch_id',
      'restaurant_id',
      'branch_name',
      'status'
    ]
  );

  const branchHeaders = getTableManagementHeaders_(
    branchSheet
  );

  const branchRows = tableReadRows_(
    branchSheet,
    branchHeaders
  );

  let branches = branchRows
    .map(row => tableRowObject_(branchHeaders, row))
    .filter(item =>
      String(item.restaurant_id || '') === restaurantId &&
      String(item.status || '').toUpperCase() === 'ACTIVE'
    );

  // ถ้าบัญชีผูกกับสาขา ให้เห็นเฉพาะสาขานั้น
  if (userBranchId) {
    branches = branches.filter(item =>
      String(item.branch_id || '') === userBranchId
    );
  }

  if (!branches.length) {
    throw new Error('ไม่พบสาขาที่เปิดใช้งานสำหรับบัญชีนี้');
  }

  const allowedBranchIds = branches.map(item =>
    String(item.branch_id || '')
  );

  const branchId = userBranchId ||
    allowedBranchIds[0];

  const branch = branches.find(item =>
    String(item.branch_id || '') === branchId
  );

  if (!branch) {
    throw new Error('ไม่พบข้อมูลสาขาที่เลือก');
  }

  const zoneSheet = getTableManagementSheet_(
    ss,
    'Zones',
    TABLE_MANAGEMENT_CONFIG.ZONE_HEADERS
  );

  const tableSheet = getTableManagementSheet_(
    ss,
    'Tables',
    TABLE_MANAGEMENT_CONFIG.TABLE_HEADERS
  );

  const sessionSheet = getTableManagementSheet_(
    ss,
    'TableSessions',
    TABLE_MANAGEMENT_CONFIG.SESSION_HEADERS
  );

  const zoneHeaders = getTableManagementHeaders_(zoneSheet);
  const tableHeaders = getTableManagementHeaders_(tableSheet);
  const sessionHeaders = getTableManagementHeaders_(sessionSheet);

  const zones = tableReadRows_(zoneSheet, zoneHeaders)
    .map(row => tableRowObject_(zoneHeaders, row))
    .filter(item =>
      String(item.branch_id || '') === branchId &&
      tableIsActive_(item.is_active)
    )
    .map(item => ({
      zoneId: String(item.zone_id || ''),
      zoneName: String(item.zone_name || ''),
      zoneType: String(item.zone_type || ''),
      sortOrder: Number(item.sort_order || 0)
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const openSessions = tableReadRows_(
    sessionSheet,
    sessionHeaders
  )
    .map(row => tableRowObject_(sessionHeaders, row))
    .filter(item =>
      String(item.branch_id || '') === branchId &&
      String(item.session_status || '').toUpperCase() === 'OPEN'
    );

  const occupiedTableIds = new Set(
    openSessions.map(item => String(item.table_id || ''))
  );

  const tables = tableReadRows_(tableSheet, tableHeaders)
    .map(row => tableRowObject_(tableHeaders, row))
    .filter(item =>
      String(item.branch_id || '') === branchId
    )
    .map(item => {
      const tableId = String(item.table_id || '');
      const isActive = tableIsActive_(item.is_active);
      const isOccupied = occupiedTableIds.has(tableId);

      let displayStatus = 'AVAILABLE';

      if (!isActive) {
        displayStatus = 'INACTIVE';
      } else if (isOccupied) {
        displayStatus = 'OCCUPIED';
      } else if (
        String(item.table_status || '').toUpperCase() === 'UNAVAILABLE'
      ) {
        displayStatus = 'UNAVAILABLE';
      }

      return {
        tableId: tableId,
        zoneId: String(item.zone_id || ''),
        tableCode: String(item.table_code || ''),
        tableName: String(item.table_name || ''),
        capacity: Number(item.capacity || 0),
        isActive: isActive,
        isOccupied: isOccupied,
        status: displayStatus
      };
    })
    .sort((a, b) =>
      a.tableCode.localeCompare(b.tableCode, 'th')
    );

  return {
    success: true,
    branchId: branchId,
    branchName: String(branch.branch_name || ''),
    zones: zones,
    tables: tables,
    permissions: session.permissions || []
  };
}


/**
 * เพิ่มหรือแก้ไขโต๊ะ
 */
function saveTableForSession(token, formData) {
  requireUserPermission(token, 'TABLE_EDIT');

  if (!formData || typeof formData !== 'object') {
    throw new Error('ไม่พบข้อมูลโต๊ะ');
  }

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

  const tableId = tableCleanText_(formData.tableId, 100);
  const tableCode = tableCleanText_(
    formData.tableCode,
    30
  ).toUpperCase();

  const tableName = tableCleanText_(
    formData.tableName,
    100
  );

  const zoneId = tableCleanText_(formData.zoneId, 100);

  const capacity = Number(formData.capacity);

  if (!tableCode) {
    throw new Error('กรุณากรอกรหัสโต๊ะ');
  }

  if (!/^[A-Z0-9_-]+$/.test(tableCode)) {
    throw new Error(
      'รหัสโต๊ะใช้ได้เฉพาะ A-Z, 0-9, _ และ -'
    );
  }

  if (!tableName) {
    throw new Error('กรุณากรอกชื่อโต๊ะ');
  }

  if (
    !Number.isInteger(capacity) ||
    capacity < 1 ||
    capacity > 100
  ) {
    throw new Error('จำนวนที่นั่งต้องเป็นจำนวนเต็ม 1–100');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = getTableManagementSpreadsheet_();

    const branchSheet = getTableManagementSheet_(
      ss,
      'Branches',
      [
        'branch_id',
        'restaurant_id',
        'branch_name',
        'status'
      ]
    );

    const branchHeaders = getTableManagementHeaders_(
      branchSheet
    );

    const branchRows = tableReadRows_(
      branchSheet,
      branchHeaders
    );

    const branches = branchRows
      .map(row => tableRowObject_(branchHeaders, row))
      .filter(item =>
        String(item.restaurant_id || '') === restaurantId &&
        String(item.status || '').toUpperCase() === 'ACTIVE'
      );

    const branchId = userBranchId ||
      String(branches[0] && branches[0].branch_id || '');

    const validBranch = branches.some(item =>
      String(item.branch_id || '') === branchId
    );

    if (!validBranch) {
      throw new Error('ไม่พบสาขาที่ได้รับอนุญาต');
    }

    const zoneSheet = getTableManagementSheet_(
      ss,
      'Zones',
      TABLE_MANAGEMENT_CONFIG.ZONE_HEADERS
    );

    const zoneHeaders = getTableManagementHeaders_(zoneSheet);

    if (zoneId) {
      const zoneRows = tableReadRows_(zoneSheet, zoneHeaders);

      const validZone = zoneRows.some(row => {
        const item = tableRowObject_(zoneHeaders, row);

        return (
          String(item.zone_id || '') === zoneId &&
          String(item.branch_id || '') === branchId &&
          tableIsActive_(item.is_active)
        );
      });

      if (!validZone) {
        throw new Error('ไม่พบโซนที่เลือก หรือโซนถูกปิดใช้งาน');
      }
    }

    const tableSheet = getTableManagementSheet_(
      ss,
      'Tables',
      TABLE_MANAGEMENT_CONFIG.TABLE_HEADERS
    );

    const headers = getTableManagementHeaders_(tableSheet);
    const rows = tableReadRows_(tableSheet, headers);

    let targetRow = 0;
    let oldRecord = null;

    rows.forEach((row, index) => {
      const item = tableRowObject_(headers, row);

      const rowId = String(item.table_id || '');
      const rowBranchId = String(item.branch_id || '');
      const rowCode = String(item.table_code || '')
        .trim()
        .toUpperCase();

      if (
        tableId &&
        rowId === tableId &&
        rowBranchId === branchId
      ) {
        targetRow = index + 2;
        oldRecord = item;
      }

      if (
        rowBranchId === branchId &&
        rowCode === tableCode &&
        rowId !== tableId
      ) {
        throw new Error(
          'รหัสโต๊ะนี้มีอยู่แล้วในสาขา กรุณาใช้รหัสอื่น'
        );
      }
    });

    if (tableId && !targetRow) {
      throw new Error('ไม่พบโต๊ะที่ต้องการแก้ไข');
    }

    if (oldRecord && occupiedTableIdsForTable_(
      ss,
      tableId,
      branchId
    )) {
      // อนุญาตให้แก้ชื่อ/รหัส/จำนวนที่นั่งได้
      // แต่ไม่แก้สถานะการใช้งานจากหน้านี้
    }

    const now = new Date();
    const newId = tableId || tableCreateId_();

    const record = {
      table_id: newId,
      branch_id: branchId,
      zone_id: zoneId,
      table_code: tableCode,
      table_name: tableName,
      capacity: capacity,
      table_status: oldRecord
        ? oldRecord.table_status
        : 'AVAILABLE',
      pos_x: oldRecord ? oldRecord.pos_x : '',
      pos_y: oldRecord ? oldRecord.pos_y : '',
      is_active: oldRecord
        ? oldRecord.is_active
        : true
    };

    const output = headers.map(header =>
      Object.prototype.hasOwnProperty.call(record, header)
        ? record[header]
        : (oldRecord ? oldRecord[header] : '')
    );

    if (targetRow) {
      tableSheet.getRange(
        targetRow,
        1,
        1,
        headers.length
      ).setValues([output]);
    } else {
      tableSheet.appendRow(output);
    }

    SpreadsheetApp.flush();

    return {
      success: true,
      tableId: newId,
      message: targetRow
        ? 'แก้ไขข้อมูลโต๊ะเรียบร้อยแล้ว'
        : 'เพิ่มโต๊ะเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * เปิดหรือปิดการใช้งานโต๊ะ
 */
function setTableActiveForSession(
  token,
  tableId,
  isActive
) {
  requireUserPermission(token, 'TABLE_EDIT');

  const session = authFindAndValidateSession_(token);

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  const userBranchId = String(
    session.user.branchId || ''
  ).trim();

  tableId = tableCleanText_(tableId, 100);

  if (!tableId) {
    throw new Error('ไม่พบรหัสโต๊ะ');
  }

  if (typeof isActive !== 'boolean') {
    throw new Error('สถานะโต๊ะไม่ถูกต้อง');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = getTableManagementSpreadsheet_();

    const branchId = tableGetAuthorizedBranchId_(
      ss,
      restaurantId,
      userBranchId
    );

    const tableSheet = getTableManagementSheet_(
      ss,
      'Tables',
      TABLE_MANAGEMENT_CONFIG.TABLE_HEADERS
    );

    const headers = getTableManagementHeaders_(tableSheet);
    const rows = tableReadRows_(tableSheet, headers);

    const idCol = headers.indexOf('table_id');
    const branchCol = headers.indexOf('branch_id');
    const activeCol = headers.indexOf('is_active');

    let rowNumber = 0;

    rows.forEach((row, index) => {
      if (
        String(row[idCol] || '') === tableId &&
        String(row[branchCol] || '') === branchId
      ) {
        rowNumber = index + 2;
      }
    });

    if (!rowNumber) {
      throw new Error('ไม่พบโต๊ะที่ต้องการเปลี่ยนสถานะ');
    }

    if (!isActive && occupiedTableIdsForTable_(
      ss,
      tableId,
      branchId
    )) {
      throw new Error(
        'ไม่สามารถปิดใช้งานโต๊ะนี้ได้ เนื่องจากยังมีรอบการใช้โต๊ะเปิดอยู่'
      );
    }

    tableSheet.getRange(
      rowNumber,
      activeCol + 1
    ).setValue(isActive);

    SpreadsheetApp.flush();

    return {
      success: true,
      message: isActive
        ? 'เปิดใช้งานโต๊ะแล้ว'
        : 'ปิดใช้งานโต๊ะแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/* ================================
   INTERNAL HELPERS
================================ */

function getTableManagementSpreadsheet_() {
  const id = PropertiesService
    .getScriptProperties()
    .getProperty('E_MENU_DB_SPREADSHEET_ID');

  if (id) {
    return SpreadsheetApp.openById(id);
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();

  if (!ss) {
    throw new Error('ไม่พบฐานข้อมูล Google Sheets');
  }

  return ss;
}


function getTableManagementSheet_(ss, name, requiredHeaders) {
  const sh = ss.getSheetByName(name);

  if (!sh) {
    throw new Error('ไม่พบชีต ' + name);
  }

  const headers = getTableManagementHeaders_(sh);

  const missing = requiredHeaders.filter(header =>
    headers.indexOf(header) < 0
  );

  if (missing.length) {
    throw new Error(
      'หัวตารางชีต ' + name + ' ไม่ครบ: ' +
      missing.join(', ')
    );
  }

  return sh;
}


function getTableManagementHeaders_(sh) {
  if (sh.getLastColumn() < 1) {
    throw new Error('ชีต ' + sh.getName() + ' ไม่มีหัวตาราง');
  }

  return sh.getRange(
    1,
    1,
    1,
    sh.getLastColumn()
  ).getDisplayValues()[0];
}


function tableReadRows_(sh, headers) {
  if (sh.getLastRow() < 2) {
    return [];
  }

  return sh.getRange(
    2,
    1,
    sh.getLastRow() - 1,
    headers.length
  ).getValues();
}


function tableRowObject_(headers, row) {
  const result = {};

  headers.forEach((header, index) => {
    result[header] = row[index];
  });

  return result;
}


function tableCleanText_(value, maxLength) {
  return String(
    value === undefined || value === null
      ? ''
      : value
  ).trim().substring(0, maxLength);
}


function tableIsActive_(value) {
  const text = String(value).trim().toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE'
  );
}


function tableCreateId_() {
  return 'TBL_' +
    Utilities.getUuid()
      .replace(/-/g, '')
      .substring(0, 12)
      .toUpperCase();
}


function tableGetAuthorizedBranchId_(
  ss,
  restaurantId,
  userBranchId
) {
  const sh = getTableManagementSheet_(
    ss,
    'Branches',
    [
      'branch_id',
      'restaurant_id',
      'status'
    ]
  );

  const headers = getTableManagementHeaders_(sh);

  const branches = tableReadRows_(sh, headers)
    .map(row => tableRowObject_(headers, row))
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

  return branchId;
}


function occupiedTableIdsForTable_(
  ss,
  tableId,
  branchId
) {
  const sh = getTableManagementSheet_(
    ss,
    'TableSessions',
    TABLE_MANAGEMENT_CONFIG.SESSION_HEADERS
  );

  const headers = getTableManagementHeaders_(sh);

  const rows = tableReadRows_(sh, headers);

  return rows.some(row => {
    const item = tableRowObject_(headers, row);

    return (
      String(item.table_id || '') === tableId &&
      String(item.branch_id || '') === branchId &&
      String(item.session_status || '').toUpperCase() === 'OPEN'
    );
  });
}
