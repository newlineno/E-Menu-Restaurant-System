
/**
 * E-MENU — INGREDIENT MANAGEMENT
 * Stage 4.1
 *
 * จัดการทะเบียนวัตถุดิบพื้นฐาน
 * - ไม่จัดการยอดสต็อกใน Stage นี้
 * - ไม่สร้างวัตถุดิบตัวอย่าง
 * - ใช้ Ingredients และ Units ที่มีอยู่แล้ว
 * - รองรับหลายร้าน
 */

const INGREDIENT_CONFIG = Object.freeze({
  REQUIRED_SHEETS: ['Ingredients', 'Units'],
  VIEW_PERMISSION: 'INGREDIENT_VIEW',
  EDIT_PERMISSION: 'INGREDIENT_EDIT'
});

/**
 * ตรวจสิทธิ์และโหลดข้อมูลตั้งต้น
 */
function getIngredientManagementData(token) {
  const session = authFindAndValidateSession_(token);
  ingredientRequirePermission_(session, INGREDIENT_CONFIG.VIEW_PERMISSION);

  const ss = getRestaurantSetupSpreadsheet_();
  ingredientValidateSheets_(ss);

  const restaurantId = String(session.user.restaurantId);

  const ingredientSheet = ss.getSheetByName('Ingredients');
  const unitSheet = ss.getSheetByName('Units');

  const ingredients = ingredientReadRows_(ingredientSheet)
    .filter(row => String(row.restaurant_id) === restaurantId)
    .map(row => ({
      ingredientId: String(row.ingredient_id || ''),
      ingredientName: String(row.ingredient_name || ''),
      baseUnitId: String(row.base_unit_id || ''),
      baseUnitName: '',
      minimumQuantity: Number(row.minimum_quantity || 0),
      isActive: ingredientToBoolean_(row.is_active),

      // แปลง Date เป็น String ก่อนส่งกลับหน้าเว็บ
      createdAt: ingredientToClientDate_(row.created_at),
      updatedAt: ingredientToClientDate_(row.updated_at)
    }));

  const units = ingredientReadRows_(unitSheet)
    .filter(row => ingredientToBoolean_(row.is_active))
    .map(row => ({
      unitId: String(row.unit_id || ''),
      unitName: String(row.unit_name || ''),
      unitGroup: String(row.unit_group || ''),
      baseUnitId: String(row.base_unit_id || ''),
      conversionFactor: Number(row.conversion_factor || 1)
    }));

  const unitMap = {};

  units.forEach(unit => {
    unitMap[unit.unitId] = unit.unitName;
  });

  ingredients.forEach(item => {
    item.baseUnitName = unitMap[item.baseUnitId] || 'ไม่พบหน่วย';
  });

  ingredients.sort((a, b) =>
    a.ingredientName.localeCompare(b.ingredientName, 'th')
  );

  return {
    success: true,
    canEdit: ingredientHasPermission_(
      session,
      INGREDIENT_CONFIG.EDIT_PERMISSION
    ),
    ingredients: ingredients,
    units: units,
    summary: {
      total: ingredients.length,
      active: ingredients.filter(x => x.isActive).length,
      inactive: ingredients.filter(x => !x.isActive).length
    }
  };
}

/**
 * เพิ่มหรือแก้ไขวัตถุดิบ
 */
function saveIngredientForSession(token, data) {
  const session = authFindAndValidateSession_(token);
  ingredientRequirePermission_(session, INGREDIENT_CONFIG.EDIT_PERMISSION);

  if (!data || typeof data !== 'object') {
    throw new Error('ข้อมูลวัตถุดิบไม่ถูกต้อง');
  }

  const name = String(data.ingredientName || '').trim();
  const unitId = String(data.baseUnitId || '').trim();
  const minimum = Number(data.minimumQuantity || 0);
  const ingredientId = String(data.ingredientId || '').trim();

  if (!name) {
    throw new Error('กรุณากรอกชื่อวัตถุดิบ');
  }

  if (name.length > 150) {
    throw new Error('ชื่อวัตถุดิบยาวเกินไป');
  }

  if (!unitId) {
    throw new Error('กรุณาเลือกหน่วยหลัก');
  }

  if (!Number.isFinite(minimum) || minimum < 0) {
    throw new Error('ปริมาณขั้นต่ำต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
  }

  const ss = getRestaurantSetupSpreadsheet_();
  ingredientValidateSheets_(ss);

  const sheet = ss.getSheetByName('Ingredients');
  const unitSheet = ss.getSheetByName('Units');

  const units = ingredientReadRows_(unitSheet);

  const selectedUnit = units.find(row =>
    String(row.unit_id) === unitId &&
    ingredientToBoolean_(row.is_active)
  );

  if (!selectedUnit) {
    throw new Error('หน่วยที่เลือกไม่มีอยู่หรือถูกปิดใช้งาน');
  }

  const restaurantId = String(session.user.restaurantId);
  const rows = ingredientReadRows_(sheet);

  const duplicate = rows.find(row =>
    String(row.restaurant_id) === restaurantId &&
    String(row.ingredient_name || '').trim().toLowerCase() === name.toLowerCase() &&
    String(row.ingredient_id) !== ingredientId
  );

  if (duplicate) {
    throw new Error('มีชื่อวัตถุดิบนี้อยู่แล้ว');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const currentRows = ingredientReadRows_(sheet);
    const headers = ingredientHeaders_(sheet);
    const now = new Date();

    let targetRow = -1;
    let oldRow = null;

    if (ingredientId) {
      for (let i = 0; i < currentRows.length; i++) {
        if (
          String(currentRows[i].ingredient_id) === ingredientId &&
          String(currentRows[i].restaurant_id) === restaurantId
        ) {
          targetRow = i + 2;
          oldRow = currentRows[i];
          break;
        }
      }

      if (!oldRow) {
        throw new Error('ไม่พบวัตถุดิบที่ต้องการแก้ไข');
      }
    }

    const id = ingredientId || (
      'ING_' + Utilities.getUuid().replace(/-/g, '').toUpperCase()
    );

    const record = {
      ingredient_id: id,
      restaurant_id: restaurantId,
      ingredient_name: name,
      base_unit_id: unitId,
      minimum_quantity: minimum,
      is_active: oldRow ? oldRow.is_active : true,
      created_at: oldRow ? oldRow.created_at : now,
      updated_at: now
    };

    const values = headers.map(header =>
      record[header] !== undefined ? record[header] : ''
    );

    if (targetRow > 0) {
      sheet.getRange(targetRow, 1, 1, headers.length)
        .setValues([values]);
    } else {
      sheet.appendRow(values);
    }

    SpreadsheetApp.flush();

    return {
      success: true,
      ingredientId: id,
      message: ingredientId
        ? 'แก้ไขวัตถุดิบเรียบร้อยแล้ว'
        : 'เพิ่มวัตถุดิบเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}

/**
 * เปิด / ปิดวัตถุดิบ
 * ใช้ Soft Delete เพื่อรักษาประวัติการใช้งานในอนาคต
 */
function setIngredientActiveForSession(token, ingredientId, active) {
  const session = authFindAndValidateSession_(token);
  ingredientRequirePermission_(session, INGREDIENT_CONFIG.EDIT_PERMISSION);

  const id = String(ingredientId || '').trim();

  if (!id) {
    throw new Error('ไม่พบรหัสวัตถุดิบ');
  }

  const ss = getRestaurantSetupSpreadsheet_();
  const sheet = ss.getSheetByName('Ingredients');

  if (!sheet) {
    throw new Error('ไม่พบชีต Ingredients');
  }

  const rows = ingredientReadRows_(sheet);
  const restaurantId = String(session.user.restaurantId);
  const headers = ingredientHeaders_(sheet);

  const activeCol = headers.indexOf('is_active') + 1;
  const updatedCol = headers.indexOf('updated_at') + 1;

  if (activeCol === 0 || updatedCol === 0) {
    throw new Error('ไม่พบคอลัมน์สถานะหรือวันที่แก้ไขใน Ingredients');
  }

  for (let i = 0; i < rows.length; i++) {
    if (
      String(rows[i].ingredient_id) === id &&
      String(rows[i].restaurant_id) === restaurantId
    ) {
      const rowNumber = i + 2;

      sheet.getRange(rowNumber, activeCol).setValue(Boolean(active));
      sheet.getRange(rowNumber, updatedCol).setValue(new Date());

      SpreadsheetApp.flush();

      return {
        success: true,
        message: active
          ? 'เปิดใช้งานวัตถุดิบแล้ว'
          : 'ปิดใช้งานวัตถุดิบแล้ว'
      };
    }
  }

  throw new Error('ไม่พบวัตถุดิบนี้ในร้านของคุณ');
}

/**
 * ตรวจสิทธิ์
 */
function ingredientHasPermission_(session, permission) {
  const permissions = session.permissions || [];

  return permissions.indexOf('*') >= 0 ||
    permissions.indexOf(permission) >= 0;
}

function ingredientRequirePermission_(session, permission) {
  if (!ingredientHasPermission_(session, permission)) {
    throw new Error('บัญชีนี้ไม่มีสิทธิ์ดำเนินการ');
  }
}

/**
 * ตรวจสอบโครงสร้างชีต
 */
function ingredientValidateSheets_(ss) {
  const expected = {
    Ingredients: [
      'ingredient_id',
      'restaurant_id',
      'ingredient_name',
      'base_unit_id',
      'minimum_quantity',
      'is_active',
      'created_at',
      'updated_at'
    ],
    Units: [
      'unit_id',
      'unit_name',
      'unit_group',
      'base_unit_id',
      'conversion_factor',
      'is_active'
    ]
  };

  Object.keys(expected).forEach(name => {
    const sheet = ss.getSheetByName(name);

    if (!sheet) {
      throw new Error('ไม่พบชีต ' + name);
    }

    if (sheet.getLastColumn() < expected[name].length) {
      throw new Error('จำนวนคอลัมน์ชีต ' + name + ' ไม่ครบ');
    }

    const actual = sheet.getRange(
      1, 1, 1, expected[name].length
    ).getDisplayValues()[0];

    if (!expected[name].every((h, i) => actual[i] === h)) {
      throw new Error('หัวตารางชีต ' + name + ' ไม่ตรงกับมาตรฐาน');
    }
  });
}

/**
 * อ่านหัวตาราง
 */
function ingredientHeaders_(sheet) {
  return sheet.getRange(
    1, 1, 1, sheet.getLastColumn()
  ).getDisplayValues()[0].map(String);
}

/**
 * อ่านข้อมูลเป็น Object ตามชื่อหัวตาราง
 */
function ingredientReadRows_(sheet) {
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return [];
  }

  const headers = values[0].map(String);

  return values.slice(1).map(row => {
    const obj = {};

    headers.forEach((header, i) => {
      obj[header] = row[i];
    });

    return obj;
  });
}

/**
 * แปลงวันที่ให้เป็น String ก่อนส่งให้หน้าเว็บ
 * ป้องกัน google.script.run ส่ง Date object ไม่ได้
 */
function ingredientToClientDate_(value) {
  if (!value) {
    return '';
  }

  if (value instanceof Date) {
    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone() || 'Asia/Bangkok',
      'yyyy-MM-dd HH:mm:ss'
    );
  }

  return String(value);
}

/**
 * แปลงค่าเป็น Boolean
 */
function ingredientToBoolean_(value) {
  return value === true ||
    String(value).toUpperCase() === 'TRUE' ||
    String(value) === '1';
}


/**
 * E-MENU — INGREDIENT MANAGEMENT
 * Stage 4.1
 *
 * จัดการทะเบียนวัตถุดิบพื้นฐาน
 * - ไม่จัดการยอดสต็อกใน Stage นี้
 * - ไม่สร้างวัตถุดิบตัวอย่าง
 * - ใช้ Ingredients และ Units ที่มีอยู่แล้ว
 * - รองรับหลายร้าน
 */

const INGREDIENT_CONFIG = Object.freeze({
  REQUIRED_SHEETS: ['Ingredients', 'Units'],
  VIEW_PERMISSION: 'INGREDIENT_VIEW',
  EDIT_PERMISSION: 'INGREDIENT_EDIT'
});

/**
 * ตรวจสิทธิ์และโหลดข้อมูลตั้งต้น
 */
function getIngredientManagementData(token) {
  const session = authFindAndValidateSession_(token);
  ingredientRequirePermission_(session, INGREDIENT_CONFIG.VIEW_PERMISSION);

  const ss = getRestaurantSetupSpreadsheet_();
  ingredientValidateSheets_(ss);

  const restaurantId = String(session.user.restaurantId);

  const ingredientSheet = ss.getSheetByName('Ingredients');
  const unitSheet = ss.getSheetByName('Units');

  const ingredients = ingredientReadRows_(ingredientSheet)
    .filter(row => String(row.restaurant_id) === restaurantId)
    .map(row => ({
      ingredientId: String(row.ingredient_id || ''),
      ingredientName: String(row.ingredient_name || ''),
      baseUnitId: String(row.base_unit_id || ''),
      baseUnitName: '',
      minimumQuantity: Number(row.minimum_quantity || 0),
      isActive: ingredientToBoolean_(row.is_active),

      // แปลง Date เป็น String ก่อนส่งกลับหน้าเว็บ
      createdAt: ingredientToClientDate_(row.created_at),
      updatedAt: ingredientToClientDate_(row.updated_at)
    }));

  const units = ingredientReadRows_(unitSheet)
    .filter(row => ingredientToBoolean_(row.is_active))
    .map(row => ({
      unitId: String(row.unit_id || ''),
      unitName: String(row.unit_name || ''),
      unitGroup: String(row.unit_group || ''),
      baseUnitId: String(row.base_unit_id || ''),
      conversionFactor: Number(row.conversion_factor || 1)
    }));

  const unitMap = {};

  units.forEach(unit => {
    unitMap[unit.unitId] = unit.unitName;
  });

  ingredients.forEach(item => {
    item.baseUnitName = unitMap[item.baseUnitId] || 'ไม่พบหน่วย';
  });

  ingredients.sort((a, b) =>
    a.ingredientName.localeCompare(b.ingredientName, 'th')
  );

  return {
    success: true,
    canEdit: ingredientHasPermission_(
      session,
      INGREDIENT_CONFIG.EDIT_PERMISSION
    ),
    ingredients: ingredients,
    units: units,
    summary: {
      total: ingredients.length,
      active: ingredients.filter(x => x.isActive).length,
      inactive: ingredients.filter(x => !x.isActive).length
    }
  };
}

/**
 * เพิ่มหรือแก้ไขวัตถุดิบ
 */
function saveIngredientForSession(token, data) {
  const session = authFindAndValidateSession_(token);
  ingredientRequirePermission_(session, INGREDIENT_CONFIG.EDIT_PERMISSION);

  if (!data || typeof data !== 'object') {
    throw new Error('ข้อมูลวัตถุดิบไม่ถูกต้อง');
  }

  const name = String(data.ingredientName || '').trim();
  const unitId = String(data.baseUnitId || '').trim();
  const minimum = Number(data.minimumQuantity || 0);
  const ingredientId = String(data.ingredientId || '').trim();

  if (!name) {
    throw new Error('กรุณากรอกชื่อวัตถุดิบ');
  }

  if (name.length > 150) {
    throw new Error('ชื่อวัตถุดิบยาวเกินไป');
  }

  if (!unitId) {
    throw new Error('กรุณาเลือกหน่วยหลัก');
  }

  if (!Number.isFinite(minimum) || minimum < 0) {
    throw new Error('ปริมาณขั้นต่ำต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
  }

  const ss = getRestaurantSetupSpreadsheet_();
  ingredientValidateSheets_(ss);

  const sheet = ss.getSheetByName('Ingredients');
  const unitSheet = ss.getSheetByName('Units');

  const units = ingredientReadRows_(unitSheet);

  const selectedUnit = units.find(row =>
    String(row.unit_id) === unitId &&
    ingredientToBoolean_(row.is_active)
  );

  if (!selectedUnit) {
    throw new Error('หน่วยที่เลือกไม่มีอยู่หรือถูกปิดใช้งาน');
  }

  const restaurantId = String(session.user.restaurantId);
  const rows = ingredientReadRows_(sheet);

  const duplicate = rows.find(row =>
    String(row.restaurant_id) === restaurantId &&
    String(row.ingredient_name || '').trim().toLowerCase() === name.toLowerCase() &&
    String(row.ingredient_id) !== ingredientId
  );

  if (duplicate) {
    throw new Error('มีชื่อวัตถุดิบนี้อยู่แล้ว');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const currentRows = ingredientReadRows_(sheet);
    const headers = ingredientHeaders_(sheet);
    const now = new Date();

    let targetRow = -1;
    let oldRow = null;

    if (ingredientId) {
      for (let i = 0; i < currentRows.length; i++) {
        if (
          String(currentRows[i].ingredient_id) === ingredientId &&
          String(currentRows[i].restaurant_id) === restaurantId
        ) {
          targetRow = i + 2;
          oldRow = currentRows[i];
          break;
        }
      }

      if (!oldRow) {
        throw new Error('ไม่พบวัตถุดิบที่ต้องการแก้ไข');
      }
    }

    const id = ingredientId || (
      'ING_' + Utilities.getUuid().replace(/-/g, '').toUpperCase()
    );

    const record = {
      ingredient_id: id,
      restaurant_id: restaurantId,
      ingredient_name: name,
      base_unit_id: unitId,
      minimum_quantity: minimum,
      is_active: oldRow ? oldRow.is_active : true,
      created_at: oldRow ? oldRow.created_at : now,
      updated_at: now
    };

    const values = headers.map(header =>
      record[header] !== undefined ? record[header] : ''
    );

    if (targetRow > 0) {
      sheet.getRange(targetRow, 1, 1, headers.length)
        .setValues([values]);
    } else {
      sheet.appendRow(values);
    }

    SpreadsheetApp.flush();

    return {
      success: true,
      ingredientId: id,
      message: ingredientId
        ? 'แก้ไขวัตถุดิบเรียบร้อยแล้ว'
        : 'เพิ่มวัตถุดิบเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}

/**
 * เปิด / ปิดวัตถุดิบ
 * ใช้ Soft Delete เพื่อรักษาประวัติการใช้งานในอนาคต
 */
function setIngredientActiveForSession(token, ingredientId, active) {
  const session = authFindAndValidateSession_(token);
  ingredientRequirePermission_(session, INGREDIENT_CONFIG.EDIT_PERMISSION);

  const id = String(ingredientId || '').trim();

  if (!id) {
    throw new Error('ไม่พบรหัสวัตถุดิบ');
  }

  const ss = getRestaurantSetupSpreadsheet_();
  const sheet = ss.getSheetByName('Ingredients');

  if (!sheet) {
    throw new Error('ไม่พบชีต Ingredients');
  }

  const rows = ingredientReadRows_(sheet);
  const restaurantId = String(session.user.restaurantId);
  const headers = ingredientHeaders_(sheet);

  const activeCol = headers.indexOf('is_active') + 1;
  const updatedCol = headers.indexOf('updated_at') + 1;

  if (activeCol === 0 || updatedCol === 0) {
    throw new Error('ไม่พบคอลัมน์สถานะหรือวันที่แก้ไขใน Ingredients');
  }

  for (let i = 0; i < rows.length; i++) {
    if (
      String(rows[i].ingredient_id) === id &&
      String(rows[i].restaurant_id) === restaurantId
    ) {
      const rowNumber = i + 2;

      sheet.getRange(rowNumber, activeCol).setValue(Boolean(active));
      sheet.getRange(rowNumber, updatedCol).setValue(new Date());

      SpreadsheetApp.flush();

      return {
        success: true,
        message: active
          ? 'เปิดใช้งานวัตถุดิบแล้ว'
          : 'ปิดใช้งานวัตถุดิบแล้ว'
      };
    }
  }

  throw new Error('ไม่พบวัตถุดิบนี้ในร้านของคุณ');
}

/**
 * ตรวจสิทธิ์
 */
function ingredientHasPermission_(session, permission) {
  const permissions = session.permissions || [];

  return permissions.indexOf('*') >= 0 ||
    permissions.indexOf(permission) >= 0;
}

function ingredientRequirePermission_(session, permission) {
  if (!ingredientHasPermission_(session, permission)) {
    throw new Error('บัญชีนี้ไม่มีสิทธิ์ดำเนินการ');
  }
}

/**
 * ตรวจสอบโครงสร้างชีต
 */
function ingredientValidateSheets_(ss) {
  const expected = {
    Ingredients: [
      'ingredient_id',
      'restaurant_id',
      'ingredient_name',
      'base_unit_id',
      'minimum_quantity',
      'is_active',
      'created_at',
      'updated_at'
    ],
    Units: [
      'unit_id',
      'unit_name',
      'unit_group',
      'base_unit_id',
      'conversion_factor',
      'is_active'
    ]
  };

  Object.keys(expected).forEach(name => {
    const sheet = ss.getSheetByName(name);

    if (!sheet) {
      throw new Error('ไม่พบชีต ' + name);
    }

    if (sheet.getLastColumn() < expected[name].length) {
      throw new Error('จำนวนคอลัมน์ชีต ' + name + ' ไม่ครบ');
    }

    const actual = sheet.getRange(
      1, 1, 1, expected[name].length
    ).getDisplayValues()[0];

    if (!expected[name].every((h, i) => actual[i] === h)) {
      throw new Error('หัวตารางชีต ' + name + ' ไม่ตรงกับมาตรฐาน');
    }
  });
}

/**
 * อ่านหัวตาราง
 */
function ingredientHeaders_(sheet) {
  return sheet.getRange(
    1, 1, 1, sheet.getLastColumn()
  ).getDisplayValues()[0].map(String);
}

/**
 * อ่านข้อมูลเป็น Object ตามชื่อหัวตาราง
 */
function ingredientReadRows_(sheet) {
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return [];
  }

  const headers = values[0].map(String);

  return values.slice(1).map(row => {
    const obj = {};

    headers.forEach((header, i) => {
      obj[header] = row[i];
    });

    return obj;
  });
}

/**
 * แปลงวันที่ให้เป็น String ก่อนส่งให้หน้าเว็บ
 * ป้องกัน google.script.run ส่ง Date object ไม่ได้
 */
function ingredientToClientDate_(value) {
  if (!value) {
    return '';
  }

  if (value instanceof Date) {
    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone() || 'Asia/Bangkok',
      'yyyy-MM-dd HH:mm:ss'
    );
  }

  return String(value);
}

/**
 * แปลงค่าเป็น Boolean
 */
function ingredientToBoolean_(value) {
  return value === true ||
    String(value).toUpperCase() === 'TRUE' ||
    String(value) === '1';
}


/**
 * ลบวัตถุดิบถาวร
 * อนุญาตเฉพาะรายการที่ไม่มีชีตอื่นอ้างอิงถึง
 */
function deleteIngredientForSession(token, ingredientId) {
  const session = authFindAndValidateSession_(token);
  ingredientRequirePermission_(
    session,
    INGREDIENT_CONFIG.EDIT_PERMISSION
  );

  const id = String(ingredientId || '').trim();
  if (!id) {
    throw new Error('ไม่พบรหัสวัตถุดิบ');
  }

  const ss = getRestaurantSetupSpreadsheet_();
  const ingredientSheet = ss.getSheetByName('Ingredients');

  if (!ingredientSheet) {
    throw new Error('ไม่พบชีต Ingredients');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const rows = ingredientReadRows_(ingredientSheet);
    const restaurantId = String(session.user.restaurantId);

    const targetIndex = rows.findIndex(row =>
      String(row.ingredient_id) === id &&
      String(row.restaurant_id) === restaurantId
    );

    if (targetIndex < 0) {
      throw new Error('ไม่พบวัตถุดิบนี้ในร้านของคุณ');
    }

    // ตรวจทุกชีตที่มีคอลัมน์ ingredient_id
    // ป้องกันการลบข้อมูลที่มีประวัติหรือถูกใช้งานแล้ว
    const references = [];

    ss.getSheets().forEach(sheet => {
      const sheetName = sheet.getName();

      if (sheetName === 'Ingredients') return;
      if (sheet.getLastRow() < 2 || sheet.getLastColumn() < 1) return;

      const values = sheet.getDataRange().getValues();
      const headers = values[0].map(String);
      const ingredientCol = headers.indexOf('ingredient_id');

      if (ingredientCol < 0) return;

      for (let i = 1; i < values.length; i++) {
        if (String(values[i][ingredientCol]).trim() === id) {
          references.push(sheetName);
          break;
        }
      }
    });

    if (references.length > 0) {
      const names = [...new Set(references)];

      throw new Error(
        'ไม่สามารถลบวัตถุดิบนี้ได้ เนื่องจากมีข้อมูลอ้างอิงอยู่ในชีต: ' +
        names.join(', ') +
        '\n\nกรุณาใช้ปุ่มปิดใช้งานแทน เพื่อรักษาประวัติข้อมูล'
      );
    }

    // ลบเฉพาะแถวของร้านที่เข้าสู่ระบบ
    ingredientSheet.deleteRow(targetIndex + 2);
    SpreadsheetApp.flush();

    return {
      success: true,
      message: 'ลบวัตถุดิบถาวรเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}
