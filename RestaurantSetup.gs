
/**
 * E-MENU RESTAURANT SETUP
 * ชุดที่ 2: ตั้งค่าร้านอาหารและสาขาแรก
 *
 * ไม่สร้างชีตใหม่
 * ไม่ลบข้อมูลเดิม
 * ไม่แก้ไข Code.gs
 */

const RESTAURANT_SETUP_CONFIG = Object.freeze({
  TIMEZONE: 'Asia/Bangkok',
  CURRENCY: 'THB',
  LOCALE: 'th-TH',
  UI_TOKEN_TTL_SECONDS: 900,
  UI_TOKEN_CACHE_PREFIX: 'RESTAURANT_SETUP_UI_',
  REQUIRED_SHEETS: [
    'Restaurants',
    'Branches',
    'BranchSettings',
    'BusinessHours',
    'SystemSettings'
  ]
});

/**
 * เปิดหน้าตั้งค่าร้านอาหาร
 */
function openRestaurantSetup() {
  const uiToken = Utilities.getUuid().replace(/-/g, '') +
    Utilities.getUuid().replace(/-/g, '');

  CacheService.getScriptCache().put(
    restaurantSetupUiCacheKey_(uiToken),
    'AUTHORIZED',
    RESTAURANT_SETUP_CONFIG.UI_TOKEN_TTL_SECONDS
  );

  const template = HtmlService.createTemplateFromFile('RestaurantSetupPage');
  template.setupUiToken = uiToken;

  const html = template.evaluate()
    .setWidth(520)
    .setHeight(720);

  SpreadsheetApp.getUi().showModalDialog(
    html,
    'ตั้งค่าร้านอาหาร'
  );
}

/**
 * โหลดข้อมูลร้านเดิมมาแสดงในแบบฟอร์ม
 * สำหรับหน้าต่างที่เปิดจาก Google Sheets
 */
function getRestaurantSetupData(uiToken) {
  requireRestaurantSetupUiToken_(uiToken);
  return getRestaurantSetupData_();
}

/**
 * API สำหรับ Web App หลัง Login
 * ผู้ใช้ต้องมีสิทธิ์ดูข้อมูลร้านอาหาร
 */
function getRestaurantSetupDataForSession(token) {
  requireUserPermission(token, 'RESTAURANT_VIEW');
  return getRestaurantSetupData_();
}

/**
 * ฟังก์ชันภายในสำหรับอ่านข้อมูลร้าน
 */
function getRestaurantSetupData_() {
  const ss = getRestaurantSetupSpreadsheet_();

  validateRestaurantSetupSheets_(ss);

  const restaurantSheet = ss.getSheetByName('Restaurants');
  const branchSheet = ss.getSheetByName('Branches');

  const restaurant = getFirstDataObject_(
    restaurantSheet,
    [
      'restaurant_id',
      'restaurant_name',
      'legal_name',
      'phone',
      'email',
      'address',
      'logo_url',
      'status'
    ]
  );

  const branch = getFirstDataObject_(
    branchSheet,
    [
      'branch_id',
      'restaurant_id',
      'branch_code',
      'branch_name',
      'phone',
      'address',
      'timezone',
      'currency',
      'status'
    ]
  );

  return {
    success: true,
    restaurant: restaurant || {},
    branch: branch || {},
    timezone: RESTAURANT_SETUP_CONFIG.TIMEZONE,
    currency: RESTAURANT_SETUP_CONFIG.CURRENCY,
    locale: RESTAURANT_SETUP_CONFIG.LOCALE
  };
}

/**
 * บันทึกข้อมูลร้านและสาขาแรก
 * สำหรับหน้าต่างที่เปิดจาก Google Sheets
 */
function saveRestaurantSetup(uiToken, formData) {
  requireRestaurantSetupUiToken_(uiToken);
  return saveRestaurantSetup_(formData);
}

/**
 * API สำหรับ Web App หลัง Login
 * ผู้ใช้ต้องมีสิทธิ์แก้ไขข้อมูลร้านอาหาร
 */
function saveRestaurantSetupForSession(token, formData) {
  requireUserPermission(token, 'RESTAURANT_EDIT');
  return saveRestaurantSetup_(formData);
}

/**
 * ฟังก์ชันภายในสำหรับบันทึกข้อมูลร้านและสาขา
 */
function saveRestaurantSetup_(formData) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    if (!formData || typeof formData !== 'object') {
      throw new Error('ไม่พบข้อมูลที่ส่งมาจากแบบฟอร์ม');
    }

    const restaurantName = cleanSetupText_(
      formData.restaurantName,
      150
    );

    const branchName = cleanSetupText_(
      formData.branchName,
      150
    );

    if (!restaurantName) {
      throw new Error('กรุณากรอกชื่อร้านอาหาร');
    }

    if (!branchName) {
      throw new Error('กรุณากรอกชื่อสาขา');
    }

    const phone = cleanSetupText_(formData.phone, 40);
    const email = cleanSetupText_(formData.email, 150);
    const address = cleanSetupText_(formData.address, 1000);
    const legalName = cleanSetupText_(formData.legalName, 200);
    const logoUrl = cleanSetupText_(formData.logoUrl, 1000);

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('รูปแบบอีเมลไม่ถูกต้อง');
    }

    if (
      logoUrl &&
      !/^https:\/\/\S+$/i.test(logoUrl)
    ) {
      throw new Error('ลิงก์โลโก้ต้องเป็น HTTPS');
    }

    const ss = getRestaurantSetupSpreadsheet_();

    validateRestaurantSetupSheets_(ss);

    // ตั้งค่าภูมิภาคและเขตเวลาของ Google Sheets
    ss.setSpreadsheetTimeZone(
      RESTAURANT_SETUP_CONFIG.TIMEZONE
    );

    ss.setSpreadsheetLocale(
      RESTAURANT_SETUP_CONFIG.LOCALE
    );

    const now = new Date();

    const restaurantSheet = ss.getSheetByName('Restaurants');
    const branchSheet = ss.getSheetByName('Branches');

    const restaurantHeaders = getSetupHeaders_(restaurantSheet);
    const branchHeaders = getSetupHeaders_(branchSheet);

    let restaurantRow = findFirstActiveDataRow_(restaurantSheet);
    let branchRow = findFirstActiveDataRow_(branchSheet);

    let restaurantId;
    let branchId;

    // ร้านอาหาร
    if (restaurantRow) {
      const oldRestaurant = getSetupRowObject_(
        restaurantSheet,
        restaurantRow,
        restaurantHeaders
      );

      restaurantId = oldRestaurant.restaurant_id;

      if (!restaurantId) {
        restaurantId = createSetupId_('RES');
      }

      updateSetupRow_(
        restaurantSheet,
        restaurantRow,
        restaurantHeaders,
        {
          restaurant_id: restaurantId,
          restaurant_name: restaurantName,
          legal_name: legalName,
          phone: phone,
          email: email,
          address: address,
          logo_url: logoUrl,
          status: 'ACTIVE',
          updated_at: now
        }
      );

    } else {
      restaurantId = createSetupId_('RES');

      appendSetupObject_(
        restaurantSheet,
        restaurantHeaders,
        {
          restaurant_id: restaurantId,
          restaurant_name: restaurantName,
          legal_name: legalName,
          phone: phone,
          email: email,
          address: address,
          logo_url: logoUrl,
          status: 'ACTIVE',
          created_at: now,
          updated_at: now
        }
      );
    }

    // สาขาแรก
    if (branchRow) {
      const oldBranch = getSetupRowObject_(
        branchSheet,
        branchRow,
        branchHeaders
      );

      branchId = oldBranch.branch_id;

      if (!branchId) {
        branchId = createSetupId_('BR');
      }

      updateSetupRow_(
        branchSheet,
        branchRow,
        branchHeaders,
        {
          branch_id: branchId,
          restaurant_id: restaurantId,
          branch_code: oldBranch.branch_code || 'MAIN',
          branch_name: branchName,
          phone: phone,
          address: address,
          timezone: RESTAURANT_SETUP_CONFIG.TIMEZONE,
          currency: RESTAURANT_SETUP_CONFIG.CURRENCY,
          status: 'ACTIVE',
          updated_at: now
        }
      );

    } else {
      branchId = createSetupId_('BR');

      appendSetupObject_(
        branchSheet,
        branchHeaders,
        {
          branch_id: branchId,
          restaurant_id: restaurantId,
          branch_code: 'MAIN',
          branch_name: branchName,
          phone: phone,
          address: address,
          timezone: RESTAURANT_SETUP_CONFIG.TIMEZONE,
          currency: RESTAURANT_SETUP_CONFIG.CURRENCY,
          status: 'ACTIVE',
          created_at: now,
          updated_at: now
        }
      );
    }

    // อัปเดต SystemSettings โดยไม่เพิ่ม key ซ้ำ
    updateRestaurantSystemSetting_(
      ss,
      'DEFAULT_TIMEZONE',
      RESTAURANT_SETUP_CONFIG.TIMEZONE,
      'text',
      'เขตเวลาหลักของระบบ'
    );

    updateRestaurantSystemSetting_(
      ss,
      'DEFAULT_CURRENCY',
      RESTAURANT_SETUP_CONFIG.CURRENCY,
      'text',
      'สกุลเงินหลักของระบบ'
    );

    updateRestaurantSystemSetting_(
      ss,
      'DEFAULT_LOCALE',
      RESTAURANT_SETUP_CONFIG.LOCALE,
      'text',
      'ภาษาและภูมิภาคเริ่มต้น'
    );

    updateRestaurantSystemSetting_(
      ss,
      'DEFAULT_RESTAURANT_ID',
      restaurantId,
      'text',
      'รหัสร้านหลัก'
    );

    updateRestaurantSystemSetting_(
      ss,
      'DEFAULT_BRANCH_ID',
      branchId,
      'text',
      'รหัสสาขาหลัก'
    );

    SpreadsheetApp.flush();

    const result = {
      success: true,
      message: 'บันทึกข้อมูลร้านอาหารเรียบร้อยแล้ว',
      restaurantId: restaurantId,
      branchId: branchId,
      timezone: RESTAURANT_SETUP_CONFIG.TIMEZONE,
      currency: RESTAURANT_SETUP_CONFIG.CURRENCY,
      locale: RESTAURANT_SETUP_CONFIG.LOCALE
    };

    console.log(JSON.stringify(result, null, 2));

    return result;

  } catch (error) {
    console.error(error.stack || error);
    throw new Error(error.message || 'ไม่สามารถบันทึกข้อมูลได้');

  } finally {
    lock.releaseLock();
  }
}

/**
 * หา Spreadsheet ที่ติดตั้งฐานข้อมูลไว้
 */
function getRestaurantSetupSpreadsheet_() {
  const properties = PropertiesService.getScriptProperties();

  const spreadsheetId = properties.getProperty(
    'E_MENU_DB_SPREADSHEET_ID'
  );

  if (spreadsheetId) {
    return SpreadsheetApp.openById(spreadsheetId);
  }

  const active = SpreadsheetApp.getActiveSpreadsheet();

  if (!active) {
    throw new Error(
      'ไม่พบฐานข้อมูล กรุณาเปิดไฟล์ Google Sheets ที่ติดตั้งระบบไว้'
    );
  }

  return active;
}

/**
 * ตรวจสอบชีตที่จำเป็น
 */
function validateRestaurantSetupSheets_(ss) {
  const missing = [];

  RESTAURANT_SETUP_CONFIG.REQUIRED_SHEETS.forEach(name => {
    if (!ss.getSheetByName(name)) {
      missing.push(name);
    }
  });

  if (missing.length) {
    throw new Error(
      'ไม่พบชีตที่จำเป็น: ' + missing.join(', ') +
      ' กรุณาตรวจสอบการติดตั้งฐานข้อมูลชุดแรก'
    );
  }

  const expectedHeaders = {
    Restaurants: [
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
    ],
    Branches: [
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
    ],
    SystemSettings: [
      'setting_key',
      'setting_value',
      'value_type',
      'description',
      'updated_at'
    ]
  };

  Object.keys(expectedHeaders).forEach(name => {
    const sheet = ss.getSheetByName(name);
    const expected = expectedHeaders[name];

    const actual = sheet.getRange(
      1,
      1,
      1,
      expected.length
    ).getDisplayValues()[0];

    const mismatch = expected.some(
      (header, index) => actual[index] !== header
    );

    if (mismatch) {
      throw new Error(
        'หัวตารางชีต ' + name +
        ' ไม่ตรงกับมาตรฐาน ระบบหยุดเพื่อป้องกันข้อมูลเสียหาย'
      );
    }
  });
}

/**
 * อ่านหัวตาราง
 */
function getSetupHeaders_(sheet) {
  return sheet
    .getRange(1, 1, 1, sheet.getLastColumn())
    .getDisplayValues()[0];
}

/**
 * อ่านข้อมูลแถวแรก
 */
function getFirstDataObject_(sheet, headers) {
  const row = findFirstActiveDataRow_(sheet);

  if (!row) return null;

  return getSetupRowObject_(sheet, row, headers);
}

/**
 * หาแถวข้อมูลแรกที่มีสถานะ ACTIVE
 */
function findFirstActiveDataRow_(sheet) {
  const lastRow = sheet.getLastRow();

  if (lastRow < 2) return null;

  const lastColumn = sheet.getLastColumn();

  const headers = sheet
    .getRange(1, 1, 1, lastColumn)
    .getDisplayValues()[0];

  const statusIndex = headers.indexOf('status');

  if (statusIndex === -1) {
    throw new Error(
      'ไม่พบคอลัมน์ status ในชีต ' + sheet.getName()
    );
  }

  const values = sheet.getRange(
    2,
    1,
    lastRow - 1,
    lastColumn
  ).getValues();

  for (let i = 0; i < values.length; i++) {
    const row = values[i];

    const hasData = row.some(
      value => value !== '' && value !== null
    );

    const status = String(
      row[statusIndex] || ''
    ).trim().toUpperCase();

    if (hasData && status === 'ACTIVE') {
      return i + 2;
    }
  }

  return null;
}

/**
 * แปลงแถวเป็น Object
 */
function getSetupRowObject_(sheet, rowNumber, headers) {
  const values = sheet.getRange(
    rowNumber,
    1,
    1,
    headers.length
  ).getValues()[0];

  const result = {};

  headers.forEach((header, index) => {
    result[header] = values[index];
  });

  return result;
}

/**
 * เพิ่มข้อมูลตามชื่อหัวตาราง
 */
function appendSetupObject_(sheet, headers, data) {
  const row = headers.map(header =>
    Object.prototype.hasOwnProperty.call(data, header)
      ? data[header]
      : ''
  );

  sheet.appendRow(row);
}

/**
 * แก้ไขข้อมูลเฉพาะคอลัมน์ที่กำหนด
 */
function updateSetupRow_(sheet, rowNumber, headers, data) {
  const range = sheet.getRange(
    rowNumber,
    1,
    1,
    headers.length
  );

  const current = range.getValues()[0];

  const updated = headers.map((header, index) => {
    if (Object.prototype.hasOwnProperty.call(data, header)) {
      return data[header];
    }

    return current[index];
  });

  range.setValues([updated]);
}

/**
 * อัปเดต SystemSettings โดยไม่เพิ่ม key ซ้ำ
 */
function updateRestaurantSystemSetting_(
  ss,
  key,
  value,
  type,
  description
) {
  const sheet = ss.getSheetByName('SystemSettings');

  const lastRow = sheet.getLastRow();

  const keys = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, 1)
        .getDisplayValues()
        .flat()
    : [];

  const index = keys.indexOf(key);
  const now = new Date();

  if (index >= 0) {
    const rowNumber = index + 2;

    sheet.getRange(rowNumber, 2, 1, 4).setValues([[
      value,
      type,
      description,
      now
    ]]);

  } else {
    sheet.appendRow([
      key,
      value,
      type,
      description,
      now
    ]);
  }
}

/**
 * สร้างรหัสรายการ
 */
function createSetupId_(prefix) {
  return prefix + '_' +
    Utilities.getUuid().replace(/-/g, '').substring(0, 12).toUpperCase();
}

/**
 * ทำความสะอาดข้อความ
 */
function cleanSetupText_(value, maxLength) {
  if (value === undefined || value === null) {
    return '';
  }

  return String(value)
    .trim()
    .substring(0, maxLength);
}

/**
 * ตรวจสอบ Token สำหรับหน้าต่างตั้งค่าที่เปิดจาก Google Sheets
 */
function requireRestaurantSetupUiToken_(token) {
  token = String(token || '').trim();

  if (!token || token.length < 40 || token.length > 100) {
    throw new Error(
      'หน้าตั้งค่าหมดอายุ กรุณาปิดแล้วเปิดจากเมนู E-Menu System ใหม่'
    );
  }

  if (
    CacheService.getScriptCache().get(
      restaurantSetupUiCacheKey_(token)
    ) !== 'AUTHORIZED'
  ) {
    throw new Error(
      'ไม่มีสิทธิ์ใช้งานหน้าตั้งค่านี้ หรือ Token หมดอายุแล้ว'
    );
  }
}

/**
 * สร้าง Cache Key จาก Hash ของ Token
 */
function restaurantSetupUiCacheKey_(token) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(token),
    Utilities.Charset.UTF_8
  );

  const hash = Utilities.base64EncodeWebSafe(digest)
    .replace(/=+$/g, '');

  return RESTAURANT_SETUP_CONFIG.UI_TOKEN_CACHE_PREFIX + hash;
}
