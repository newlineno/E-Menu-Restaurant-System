
/**
 * E-MENU — USER AUTH FOUNDATION
 * Stage 3.2A: Initial Owner Bootstrap
 *
 * - สร้างบัญชี Owner แรกเพียงครั้งเดียว
 * - ไม่เก็บรหัสผ่านแบบข้อความธรรมดา
 * - สร้าง UserSessions สำหรับระบบ Session ในขั้นถัดไป
 */

const USER_AUTH_CONFIG = Object.freeze({
  USER_HEADERS: [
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
  ],

  SESSION_SHEET: 'UserSessions',

  SESSION_HEADERS: [
    'session_id',
    'user_id',
    'token_hash',
    'created_at',
    'expires_at',
    'last_seen_at',
    'revoked_at'
  ],

  PEPPER_PROPERTY: 'E_MENU_AUTH_PEPPER',
  HASH_ROUNDS: 1200
});

/**
 * เปิดหน้าสร้างบัญชี Owner แรก
 * เรียกจาก Apps Script Editor เท่านั้น
 */
function openInitialOwnerSetup() {
  const ss = getUserAuthSpreadsheet_();
  const userSheet = ss.getSheetByName('Users');

  if (!userSheet) {
    throw new Error('ไม่พบชีต Users กรุณาติดตั้งฐานข้อมูลก่อน');
  }

  validateUserAuthHeaders_(userSheet, USER_AUTH_CONFIG.USER_HEADERS);

  if (userSheet.getLastRow() > 1) {
    throw new Error('มีบัญชีผู้ใช้แล้ว ไม่สามารถสร้าง Owner เริ่มต้นซ้ำได้');
  }

  const html = HtmlService
    .createHtmlOutputFromFile('InitialOwnerSetup')
    .setWidth(430)
    .setHeight(540);

  SpreadsheetApp.getUi().showModalDialog(
    html,
    'สร้างบัญชี Owner เริ่มต้น'
  );
}

/**
 * สร้าง Owner คนแรก
 */
function createInitialOwnerAccount(formData) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    if (!formData || typeof formData !== 'object') {
      throw new Error('ข้อมูลแบบฟอร์มไม่ถูกต้อง');
    }

    const username = String(formData.username || '')
      .trim()
      .toLowerCase();

    const password = String(formData.password || '');
    const displayName = String(formData.displayName || '').trim();

    if (!/^[a-z0-9._-]{4,40}$/.test(username)) {
      throw new Error('ชื่อผู้ใช้ต้องมี 4–40 ตัวอักษร ใช้ a-z, 0-9, จุด ขีด หรือขีดล่าง');
    }

    if (password.length < 12 || password.length > 128) {
      throw new Error('รหัสผ่านต้องมีความยาว 12–128 ตัวอักษร');
    }

    if (displayName.length < 2 || displayName.length > 100) {
      throw new Error('กรุณาระบุชื่อแสดงผล 2–100 ตัวอักษร');
    }

    const ss = getUserAuthSpreadsheet_();
    const userSheet = ss.getSheetByName('Users');
    const roleSheet = ss.getSheetByName('Roles');
    const settingsSheet = ss.getSheetByName('SystemSettings');

    if (!userSheet || !roleSheet || !settingsSheet) {
      throw new Error('ไม่พบชีตที่จำเป็น กรุณาตรวจสอบการติดตั้งฐานข้อมูล');
    }

    validateUserAuthHeaders_(userSheet, USER_AUTH_CONFIG.USER_HEADERS);

    // ป้องกันการสร้าง Owner ซ้ำ
    if (userSheet.getLastRow() > 1) {
      throw new Error('มีบัญชีผู้ใช้อยู่แล้ว ยกเลิกการสร้างบัญชีเริ่มต้น');
    }

    const roleValues = roleSheet.getDataRange().getValues();
    const roleHeaders = roleValues[0].map(String);
    const roleCodeCol = roleHeaders.indexOf('role_code');
    const roleIdCol = roleHeaders.indexOf('role_id');
    const activeCol = roleHeaders.indexOf('is_active');

    if (roleCodeCol < 0 || roleIdCol < 0 || activeCol < 0) {
      throw new Error('โครงสร้างชีต Roles ไม่ถูกต้อง');
    }

    let ownerRoleId = '';

    for (let i = 1; i < roleValues.length; i++) {
      const row = roleValues[i];
      if (
        String(row[roleCodeCol]).trim() === 'OWNER' &&
        String(row[activeCol]).toUpperCase() !== 'FALSE'
      ) {
        ownerRoleId = String(row[roleIdCol]).trim();
        break;
      }
    }

    if (!ownerRoleId) {
      throw new Error('ไม่พบ Role OWNER ที่เปิดใช้งาน');
    }

    const settings = settingsSheet.getDataRange().getValues();
    const settingHeaders = settings[0].map(String);
    const keyCol = settingHeaders.indexOf('setting_key');
    const valueCol = settingHeaders.indexOf('setting_value');

    if (keyCol < 0 || valueCol < 0) {
      throw new Error('โครงสร้างชีต SystemSettings ไม่ถูกต้อง');
    }

    const settingMap = {};
    for (let i = 1; i < settings.length; i++) {
      settingMap[String(settings[i][keyCol]).trim()] =
        String(settings[i][valueCol] || '').trim();
    }

    const restaurantId = settingMap.DEFAULT_RESTAURANT_ID || '';
    const branchId = settingMap.DEFAULT_BRANCH_ID || '';

    if (!restaurantId || !branchId) {
      throw new Error('ยังไม่ได้ตั้งค่า DEFAULT_RESTAURANT_ID หรือ DEFAULT_BRANCH_ID');
    }

    const pepper = getOrCreateUserAuthPepper_();
    const salt = Utilities.getUuid() + Utilities.getUuid();
    const passwordHash = hashUserPassword_(password, salt, pepper);

    const now = new Date();
    const userId = 'USR_' + Utilities.getUuid().replace(/-/g, '').toUpperCase();

    const newRow = [
      userId,
      restaurantId,
      branchId,
      username,
      salt + ':' + passwordHash,
      '',
      displayName,
      ownerRoleId,
      'ACTIVE',
      '',
      now,
      now
    ];

    // สร้าง UserSessions หากยังไม่มี
    ensureUserSessionSheet_(ss);

    userSheet.getRange(2, 1, 1, newRow.length).setValues([newRow]);

    return {
      success: true,
      username: username,
      displayName: displayName,
      message: 'สร้างบัญชี Owner เริ่มต้นเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}

/**
 * เปิดฐานข้อมูลเดียวกับระบบตั้งค่าร้าน
 */
function getUserAuthSpreadsheet_() {
  const properties = PropertiesService.getScriptProperties();
  const spreadsheetId = properties.getProperty(
    'E_MENU_DB_SPREADSHEET_ID'
  );

  if (spreadsheetId) {
    return SpreadsheetApp.openById(spreadsheetId);
  }

  const active = SpreadsheetApp.getActiveSpreadsheet();

  if (!active) {
    throw new Error('ไม่พบฐานข้อมูล กรุณาตรวจสอบ Script Property');
  }

  return active;
}

/**
 * ตรวจสอบหัวตาราง
 */
function validateUserAuthHeaders_(sheet, expectedHeaders) {
  const actual = sheet
    .getRange(1, 1, 1, expectedHeaders.length)
    .getValues()[0]
    .map(String);

  if (JSON.stringify(actual) !== JSON.stringify(expectedHeaders)) {
    throw new Error(
      'หัวตารางชีต ' + sheet.getName() + ' ไม่ตรงกับโครงสร้างที่ระบบต้องการ'
    );
  }
}

/**
 * สร้างชีต Session โดยไม่ลบข้อมูลเดิม
 */
function ensureUserSessionSheet_(ss) {
  let sheet = ss.getSheetByName(USER_AUTH_CONFIG.SESSION_SHEET);

  if (!sheet) {
    sheet = ss.insertSheet(USER_AUTH_CONFIG.SESSION_SHEET);
    sheet.getRange(
      1, 1, 1, USER_AUTH_CONFIG.SESSION_HEADERS.length
    ).setValues([USER_AUTH_CONFIG.SESSION_HEADERS]);

    sheet.setFrozenRows(1);
    sheet.getRange(
      1, 1, 1, USER_AUTH_CONFIG.SESSION_HEADERS.length
    ).setFontWeight('bold');
  } else {
    validateUserAuthHeaders_(
      sheet,
      USER_AUTH_CONFIG.SESSION_HEADERS
    );
  }

  return sheet;
}

/**
 * สร้าง Secret สำหรับ HMAC เก็บใน Script Properties
 */
function getOrCreateUserAuthPepper_() {
  const properties = PropertiesService.getScriptProperties();
  let pepper = properties.getProperty(
    USER_AUTH_CONFIG.PEPPER_PROPERTY
  );

  if (!pepper) {
    pepper = Utilities.getUuid() + Utilities.getUuid();
    properties.setProperty(
      USER_AUTH_CONFIG.PEPPER_PROPERTY,
      pepper
    );
  }

  return pepper;
}

/**
 * แฮชรหัสผ่านด้วย HMAC-SHA256 แบบวนซ้ำ
 */
function hashUserPassword_(password, salt, pepper) {
  let value = salt + ':' + password + ':' + pepper;

  for (let i = 0; i < USER_AUTH_CONFIG.HASH_ROUNDS; i++) {
    const bytes = Utilities.computeHmacSha256Signature(
      value,
      pepper
    );

    value = Utilities.base64EncodeWebSafe(bytes);
  }

  return value;
}


/**
 * Stage 3.2B
 * เพิ่ม firebase_uid ต่อท้าย Users
 *
 * ปลอดภัยต่อข้อมูลเดิม:
 * - ตรวจสอบหัวตารางเดิม 12 ช่อง
 * - เพิ่ม firebase_uid ในช่องที่ 13 เท่านั้น
 * - ไม่ลบหรือแก้ไขข้อมูลบัญชีเดิม
 * - รันซ้ำได้
 */
function migrateUsersAddFirebaseUid() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = getUserAuthSpreadsheet_();
    const sheet = ss.getSheetByName('Users');

    if (!sheet) {
      throw new Error('ไม่พบชีต Users');
    }

    const oldHeaders = [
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
      'updated_at'
    ];

    const current = sheet
      .getRange(1, 1, 1, 12)
      .getDisplayValues()[0];

    if (JSON.stringify(current) !== JSON.stringify(oldHeaders)) {
      throw new Error(
        'หัวตาราง Users 12 ช่องแรกไม่ตรงกับมาตรฐาน หยุดเพื่อป้องกันข้อมูลเสียหาย'
      );
    }

    const lastColumn = sheet.getLastColumn();

    if (lastColumn >= 13) {
      const existing = String(
        sheet.getRange(1, 13).getDisplayValue()
      ).trim();

      if (existing !== 'firebase_uid') {
        throw new Error(
          'พบข้อมูลหรือหัวตารางอื่นในคอลัมน์ที่ 13 กรุณาตรวจสอบก่อน'
        );
      }
    } else {
      if (sheet.getMaxColumns() < 13) {
        sheet.insertColumnAfter(sheet.getMaxColumns());
      }

      sheet.getRange(1, 13).setValue('firebase_uid');
    }

    sheet.getRange(1, 13)
      .setBackground(APP_CONFIG.HEADER_COLOR)
      .setFontColor(APP_CONFIG.HEADER_TEXT_COLOR)
      .setFontWeight('bold');

    sheet.setColumnWidth(13, 220);
    SpreadsheetApp.flush();

    return {
      success: true,
      message: 'เพิ่ม firebase_uid สำเร็จ',
      totalColumns: 13
    };

  } finally {
    lock.releaseLock();
  }
}


function saveFirebaseApiKeyOnce() {
  PropertiesService.getScriptProperties().setProperty(
    'FIREBASE_WEB_API_KEY',
    'ใส่ค่า_API_KEY_ของคุณตรงนี้'
  );

  return 'บันทึก Firebase API Key สำเร็จ';
}


function testScriptProperties() {
  const props = PropertiesService.getScriptProperties();

  props.setProperty('TEST_PROPERTY', 'OK');

  Logger.log(
    'TEST_PROPERTY = ' + props.getProperty('TEST_PROPERTY')
  );
}

function addFirebaseApiKeyProperty() {
  const apiKey = 'AIzaSyBgB23FQ5AFUW2aa7T-Fu0PjnEZr5nHJ8g';

  if (!apiKey || apiKey.includes('ใส่ Firebase')) {
    throw new Error('กรุณาใส่ Firebase API Key ก่อน');
  }

  PropertiesService.getScriptProperties()
    .setProperty('FIREBASE_WEB_API_KEY', apiKey);

  return 'บันทึก Firebase API Key สำเร็จ';
}

function checkFirebaseApiKeyProperty() {
  const key = PropertiesService.getScriptProperties()
    .getProperty('FIREBASE_WEB_API_KEY');

  Logger.log(
    key && key.trim() !== ''
      ? 'FIREBASE_WEB_API_KEY: FOUND'
      : 'FIREBASE_WEB_API_KEY: NOT FOUND'
  );
}