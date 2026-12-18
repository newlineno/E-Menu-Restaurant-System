/**
 * E-MENU — STOCK MANAGEMENT
 * Stage 4.2 + Stock Adjustment
 *
 * - ภาพรวมสต็อกแยกตามสาขา
 * - รับวัตถุดิบเข้าสต็อกและสร้าง Lot
 * - บันทึกประวัติ StockMovements
 * - แจ้งเตือนสต็อกต่ำและใกล้หมดอายุ
 * - ปรับเพิ่ม / ปรับลดสต็อก
 *
 * รองรับการแปลงหน่วย เช่น กรัม <-> กิโลกรัม
 * ใช้ชีตเดิม ไม่สร้างชีตใหม่
 */

const STOCK_CONFIG = Object.freeze({
  VIEW_PERMISSION: 'STOCK_VIEW',
  RECEIVE_PERMISSION: 'STOCK_RECEIVE'
});


/**
 * โหลดข้อมูลหน้าจัดการสต็อก
 */
function getStockManagementData(token) {
  const session = authFindAndValidateSession_(token);

  stockRequirePermission_(
    session,
    STOCK_CONFIG.VIEW_PERMISSION
  );

  const restaurantId = String(session.user.restaurantId || '');
  const branchId = String(session.user.branchId || '');

  if (!restaurantId || !branchId) {
    throw new Error('บัญชีนี้ยังไม่ได้กำหนดร้านอาหารหรือสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();
  stockValidateSheets_(ss);

  const branch = stockReadRows_(
    ss.getSheetByName('Branches')
  ).find(r =>
    String(r.branch_id) === branchId &&
    String(r.restaurant_id) === restaurantId &&
    stockIsActive_(r.status)
  );

  if (!branch) {
    throw new Error('ไม่พบสาขาที่เปิดใช้งานสำหรับบัญชีนี้');
  }

  // วัตถุดิบของร้าน
  const ingredients = stockReadRows_(
    ss.getSheetByName('Ingredients')
  )
    .filter(r =>
      String(r.restaurant_id) === restaurantId
    )
    .map(r => ({
      ingredientId: String(r.ingredient_id || ''),
      ingredientName: String(r.ingredient_name || ''),
      baseUnitId: String(r.base_unit_id || ''),
      minimumQuantity: Number(r.minimum_quantity || 0),
      isActive: stockIsActive_(r.is_active)
    }));

  // หน่วยที่เปิดใช้งาน
  const units = stockReadRows_(
    ss.getSheetByName('Units')
  )
    .filter(r => stockIsActive_(r.is_active))
    .map(r => ({
      unitId: String(r.unit_id || ''),
      unitName: String(r.unit_name || ''),
      unitGroup: String(r.unit_group || ''),
      baseUnitId: String(r.base_unit_id || ''),
      conversionFactor: Number(r.conversion_factor || 0)
    }));

  const unitMap = {};
  units.forEach(unit => {
    unitMap[unit.unitId] = unit;
  });

  const ingredientMap = {};
  ingredients.forEach(item => {
    ingredientMap[item.ingredientId] = item;
  });

  // Lot ของสาขาปัจจุบันเท่านั้น
  const lots = stockReadRows_(
    ss.getSheetByName('IngredientLots')
  ).filter(r =>
    String(r.branch_id) === branchId
  );

  // ค่า Minimum เฉพาะสาขา
  const branchSettings = stockReadRows_(
    ss.getSheetByName('BranchIngredientSettings')
  ).filter(r =>
    String(r.branch_id) === branchId &&
    stockIsActive_(r.is_active)
  );

  const minimumMap = {};

  branchSettings.forEach(r => {
    minimumMap[String(r.ingredient_id)] =
      Number(r.minimum_quantity || 0);
  });

  // เริ่มต้นยอด 0 ให้ทุกวัตถุดิบที่เปิดใช้งาน
  const balances = {};

  ingredients
    .filter(item => item.isActive)
    .forEach(item => {
      const unit = unitMap[item.baseUnitId];

      balances[item.ingredientId] = {
        ingredientId: item.ingredientId,
        ingredientName: item.ingredientName,
        baseUnitId: item.baseUnitId,
        baseUnitName: unit ? unit.unitName : 'ไม่พบหน่วย',

        quantity: 0,
        stockValue: 0,
        lotCount: 0,

        minimumQuantity:
          Object.prototype.hasOwnProperty.call(
            minimumMap,
            item.ingredientId
          )
            ? minimumMap[item.ingredientId]
            : item.minimumQuantity
      };
    });

  // รวมยอดจาก Lot
  lots.forEach(lot => {
    const id = String(lot.ingredient_id || '');

    if (!balances[id]) return;

    const remaining = Number(lot.quantity_remaining || 0);
    const unitCost = Number(lot.unit_cost || 0);

    balances[id].quantity += remaining;
    balances[id].stockValue += remaining * unitCost;

    if (remaining > 0) {
      balances[id].lotCount++;
    }
  });

  const stockItems = Object.keys(balances)
    .map(id => {
      const item = balances[id];

      item.isLow =
        item.minimumQuantity > 0 &&
        item.quantity <= item.minimumQuantity;

      return item;
    })
    .sort((a, b) =>
      a.ingredientName.localeCompare(b.ingredientName, 'th')
    );

  // Lot ใกล้หมดอายุภายใน 7 วัน
  const today = Utilities.formatDate(
    new Date(),
    'Asia/Bangkok',
    'yyyy-MM-dd'
  );

  const expirySoon = [];

  lots.forEach(lot => {
    const remaining = Number(lot.quantity_remaining || 0);

    if (remaining <= 0 || !lot.expiry_date) return;

    const expiry = stockDateKey_(lot.expiry_date);

    if (!expiry) return;

    const days = Math.floor(
      (
        new Date(expiry + 'T00:00:00+07:00').getTime() -
        new Date(today + 'T00:00:00+07:00').getTime()
      ) / 86400000
    );

    if (days < 0 || days > 7) return;

    const ingredient =
      ingredientMap[String(lot.ingredient_id)];

    const unit = ingredient
      ? unitMap[ingredient.baseUnitId]
      : null;

    expirySoon.push({
      ingredientName: ingredient
        ? ingredient.ingredientName
        : 'ไม่พบวัตถุดิบ',

      quantity: remaining,
      unitName: unit ? unit.unitName : '',
      expiryDate: expiry,
      daysLeft: days,
      lotId: String(lot.lot_id || '')
    });
  });

  expirySoon.sort((a, b) => a.daysLeft - b.daysLeft);

  // ประวัติการเคลื่อนไหว 100 รายการล่าสุด
  const movementRows = stockReadRows_(
    ss.getSheetByName('StockMovements')
  )
    .filter(r =>
      String(r.branch_id) === branchId
    )
    .sort((a, b) =>
      stockDateMillis_(b.created_at) -
      stockDateMillis_(a.created_at)
    )
    .slice(0, 100);

  const movementHistory = movementRows.map(r => {
    const ingredient =
      ingredientMap[String(r.ingredient_id)];

    const unit = ingredient
      ? unitMap[ingredient.baseUnitId]
      : null;

    return {
      movementId: String(r.movement_id || ''),
      ingredientName: ingredient
        ? ingredient.ingredientName
        : 'ไม่พบวัตถุดิบ',
      movementType: String(r.movement_type || ''),
      quantityIn: Number(r.quantity_in || 0),
      quantityOut: Number(r.quantity_out || 0),
      unitName: unit ? unit.unitName : '',
      unitCost: Number(r.unit_cost || 0),
      reason: String(r.reason || ''),
      createdAt: stockToClientDate_(r.created_at),
      createdBy: String(r.created_by || ''),
      lotId: String(r.lot_id || '')
    };
  });

  // ตัวเลือกวัตถุดิบและหน่วยสำหรับรับเข้า
  const activeIngredients = ingredients
    .filter(item => item.isActive)
    .map(item => {
      const baseUnit = unitMap[item.baseUnitId];

      let purchaseUnits = [];

      if (
        baseUnit &&
        baseUnit.conversionFactor > 0
      ) {
        purchaseUnits = units
          .filter(unit => {
            if (unit.conversionFactor <= 0) return false;

            // หน่วยที่มีหน่วยฐานเดียวกันสามารถแปลงหากันได้
            if (baseUnit.baseUnitId) {
              return unit.baseUnitId === baseUnit.baseUnitId;
            }

            // หน่วยที่ไม่มีหน่วยฐานกลาง อนุญาตเฉพาะหน่วยเดียวกัน
            return unit.unitId === baseUnit.unitId;
          })
          .map(unit => ({
            unitId: unit.unitId,
            unitName: unit.unitName,

            // ตัวคูณแปลงจากหน่วยรับเข้า
            // ไปเป็นหน่วยหลักของวัตถุดิบ
            conversionFactor:
              unit.conversionFactor /
              baseUnit.conversionFactor
          }));
      }

      return {
        ingredientId: item.ingredientId,
        ingredientName: item.ingredientName,
        baseUnitId: item.baseUnitId,
        baseUnitName: baseUnit
          ? baseUnit.unitName
          : 'ไม่พบหน่วย',
        minimumQuantity: item.minimumQuantity,
        purchaseUnits: purchaseUnits
      };
    });

  return {
    success: true,

    branchName: String(
      branch.branch_name ||
      branch.branch_code ||
      branchId
    ),

    canReceive: stockHasPermission_(
      session,
      STOCK_CONFIG.RECEIVE_PERMISSION
    ),

    ingredients: activeIngredients,
    stockItems: stockItems,
    expirySoon: expirySoon,
    movementHistory: movementHistory,

    summary: {
      ingredientCount: stockItems.length,

      lowStockCount: stockItems.filter(
        x => x.isLow
      ).length,

      expirySoonCount: expirySoon.length,

      totalStockValue: stockItems.reduce(
        (sum, x) => sum + x.stockValue,
        0
      )
    }
  };
}


/**
 * รับวัตถุดิบเข้าสต็อก
 * สร้าง IngredientLot และ StockMovement พร้อมกัน
 *
 * data.unitCost คือราคารวมที่จ่ายสำหรับ Lot นี้
 * ระบบคำนวณต้นทุนต่อหน่วยหลักให้อัตโนมัติ
 */
function receiveStockForSession(token, data) {
  const session = authFindAndValidateSession_(token);

  stockRequirePermission_(
    session,
    STOCK_CONFIG.RECEIVE_PERMISSION
  );

  if (!data || typeof data !== 'object') {
    throw new Error('ไม่พบข้อมูลรับเข้าสต็อก');
  }

  const ingredientId = String(data.ingredientId || '').trim();
  const unitId = String(data.unitId || '').trim();
  const quantity = Number(data.quantity);
  const totalCostInput = Number(data.unitCost);

  const supplierName = stockCleanText_(data.supplierName, 150);
  const note = stockCleanText_(data.note, 500);

  const receivedDate = stockParseDate_(
    data.receivedDate,
    'วันที่รับเข้า'
  );

  const expiryDate = data.expiryDate
    ? stockParseDate_(data.expiryDate, 'วันหมดอายุ')
    : '';

  if (!ingredientId) {
    throw new Error('กรุณาเลือกวัตถุดิบ');
  }

  if (!unitId) {
    throw new Error('กรุณาเลือกหน่วยรับเข้า');
  }

  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error('จำนวนรับเข้าต้องมากกว่า 0');
  }

  if (
    !Number.isFinite(totalCostInput) ||
    totalCostInput < 0
  ) {
    throw new Error('ราคารวมที่จ่ายต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
  }

  if (expiryDate && expiryDate < receivedDate) {
    throw new Error('วันหมดอายุต้องไม่ก่อนวันที่รับเข้า');
  }

  const restaurantId = String(session.user.restaurantId || '');
  const branchId = String(session.user.branchId || '');

  const userId = String(
    session.user.userId ||
    session.user.username ||
    ''
  );

  if (!restaurantId || !branchId) {
    throw new Error('บัญชีนี้ยังไม่ได้กำหนดร้านอาหารหรือสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();
  stockValidateSheets_(ss);

  // ตรวจวัตถุดิบและร้าน
  const ingredient = stockReadRows_(
    ss.getSheetByName('Ingredients')
  ).find(r =>
    String(r.ingredient_id) === ingredientId &&
    String(r.restaurant_id) === restaurantId &&
    stockIsActive_(r.is_active)
  );

  if (!ingredient) {
    throw new Error('ไม่พบวัตถุดิบที่เปิดใช้งานในร้านนี้');
  }

  // ตรวจหน่วยหลักของวัตถุดิบ
  const allUnits = stockReadRows_(
    ss.getSheetByName('Units')
  );

  const baseUnit = allUnits.find(r =>
    String(r.unit_id) === String(ingredient.base_unit_id) &&
    stockIsActive_(r.is_active)
  );

  if (!baseUnit) {
    throw new Error('ไม่พบหน่วยหลักของวัตถุดิบ หรือหน่วยหลักถูกปิดใช้งาน');
  }

  const baseConversionFactor = Number(
    baseUnit.conversion_factor
  );

  if (
    !Number.isFinite(baseConversionFactor) ||
    baseConversionFactor <= 0
  ) {
    throw new Error('อัตราแปลงของหน่วยหลักไม่ถูกต้อง');
  }

  // ตรวจหน่วยรับเข้า
  const unit = allUnits.find(r =>
    String(r.unit_id) === unitId &&
    stockIsActive_(r.is_active)
  );

  if (!unit) {
    throw new Error('หน่วยรับเข้านี้ไม่มีอยู่หรือถูกปิดใช้งาน');
  }

  // ตรวจว่าอยู่ในกลุ่มหน่วยฐานเดียวกัน
  const sameUnitFamily = baseUnit.base_unit_id
    ? String(unit.base_unit_id || '') ===
      String(baseUnit.base_unit_id || '')
    : String(unit.unit_id) === String(baseUnit.unit_id);

  if (!sameUnitFamily) {
    throw new Error(
      'หน่วยรับเข้าไม่สามารถแปลงเป็นหน่วยหลักของวัตถุดิบได้'
    );
  }

  const purchaseConversionFactor = Number(
    unit.conversion_factor
  );

  if (
    !Number.isFinite(purchaseConversionFactor) ||
    purchaseConversionFactor <= 0
  ) {
    throw new Error('อัตราแปลงหน่วยรับเข้าไม่ถูกต้อง');
  }

  // แปลงหน่วยรับเข้าให้เป็นหน่วยหลักของวัตถุดิบ
  const conversionFactor =
    purchaseConversionFactor / baseConversionFactor;

  const quantityBase = quantity * conversionFactor;

  // คำนวณต้นทุนต่อหน่วยหลักจากราคารวมของ Lot
  // ตัวอย่าง: รับ 500 กรัม จ่าย 50 บาท
  // ถ้าหน่วยหลักเป็นกิโลกรัม จะได้ 0.5 กิโลกรัม
  // ต้นทุนต่อกิโลกรัม = 50 / 0.5 = 100 บาท
  const unitCostBase = quantityBase > 0
    ? totalCostInput / quantityBase
    : 0;

  if (
    !Number.isFinite(quantityBase) ||
    quantityBase <= 0 ||
    !Number.isFinite(unitCostBase) ||
    unitCostBase < 0
  ) {
    throw new Error('ไม่สามารถแปลงจำนวนหรือต้นทุนได้');
  }

  // ตรวจสาขา
  const branch = stockReadRows_(
    ss.getSheetByName('Branches')
  ).find(r =>
    String(r.branch_id) === branchId &&
    String(r.restaurant_id) === restaurantId &&
    stockIsActive_(r.status)
  );

  if (!branch) {
    throw new Error('ไม่พบสาขาที่เปิดใช้งานสำหรับบัญชีนี้');
  }

  const lotSheet = ss.getSheetByName('IngredientLots');
  const movementSheet = ss.getSheetByName('StockMovements');

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  let appendedLotRow = 0;

  try {
    const now = new Date();
    const lotId = stockCreateId_('LOT');
    const movementId = stockCreateId_('MOV');

    // เพิ่ม Lot
    stockAppendObject_(lotSheet, {
      lot_id: lotId,
      branch_id: branchId,
      ingredient_id: ingredientId,
      received_date: receivedDate,
      expiry_date: expiryDate,
      quantity_received: quantityBase,
      quantity_remaining: quantityBase,
      unit_cost: unitCostBase,
      supplier_name: supplierName,
      receipt_image_url: '',
      created_at: now,
      created_by: userId
    });

    appendedLotRow = lotSheet.getLastRow();

    // เพิ่ม Movement
    stockAppendObject_(movementSheet, {
      movement_id: movementId,
      branch_id: branchId,
      ingredient_id: ingredientId,
      lot_id: lotId,
      movement_type: 'RECEIVE',
      quantity_in: quantityBase,
      quantity_out: 0,
      unit_cost: unitCostBase,
      reference_type: 'STOCK_RECEIPT',
      reference_id: lotId,
      reason: note ||
        (
          supplierName
            ? 'รับเข้าจาก ' + supplierName
            : 'รับวัตถุดิบเข้าสต็อก'
        ),
      created_at: now,
      created_by: userId,
      idempotency_key: movementId
    });

    SpreadsheetApp.flush();

    return {
      success: true,
      message: 'รับวัตถุดิบเข้าสต็อกเรียบร้อยแล้ว',
      lotId: lotId,
      quantityBase: quantityBase,
      baseUnitId: String(ingredient.base_unit_id)
    };

  } catch (error) {
    // หากบันทึก Movement ไม่สำเร็จ ให้ย้อน Lot ที่เพิ่งเพิ่ม
    if (
      appendedLotRow > 0 &&
      lotSheet.getLastRow() === appendedLotRow
    ) {
      lotSheet.deleteRow(appendedLotRow);
      SpreadsheetApp.flush();
    }

    throw error;

  } finally {
    lock.releaseLock();
  }
}


/**
 * ตรวจสอบชีตและหัวตาราง
 */
function stockValidateSheets_(ss) {
  const expected = {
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
    ],

    IngredientLots: [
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
    ],

    StockMovements: [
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
    ],

    BranchIngredientSettings: [
      'id',
      'branch_id',
      'ingredient_id',
      'minimum_quantity',
      'is_active'
    ]
  };

  Object.keys(expected).forEach(name => {
    const sheet = ss.getSheetByName(name);

    if (!sheet) {
      throw new Error('ไม่พบชีต ' + name);
    }

    const headers = expected[name];

    if (sheet.getLastColumn() < headers.length) {
      throw new Error('จำนวนคอลัมน์ชีต ' + name + ' ไม่ครบ');
    }

    const actual = sheet.getRange(
      1,
      1,
      1,
      headers.length
    ).getDisplayValues()[0];

    if (!headers.every((h, i) => actual[i] === h)) {
      throw new Error(
        'หัวตารางชีต ' + name +
        ' ไม่ตรงกับมาตรฐาน ระบบหยุดเพื่อป้องกันข้อมูลเสียหาย'
      );
    }
  });
}


/**
 * อ่านชีตเป็น Array ของ Object
 */
function stockReadRows_(sheet) {
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) return [];

  const headers = values[0].map(String);

  return values.slice(1).map(row => {
    const obj = {};

    headers.forEach((header, index) => {
      obj[header] = row[index];
    });

    return obj;
  });
}


/**
 * เพิ่ม Object ตามชื่อหัวตารางจริง
 */
function stockAppendObject_(sheet, data) {
  const headers = sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0].map(String);

  sheet.appendRow(
    headers.map(header =>
      Object.prototype.hasOwnProperty.call(data, header)
        ? data[header]
        : ''
    )
  );
}


/**
 * ตรวจสิทธิ์
 */
function stockHasPermission_(session, permission) {
  const permissions = session.permissions || [];

  return (
    permissions.indexOf('*') >= 0 ||
    permissions.indexOf(permission) >= 0
  );
}


function stockRequirePermission_(session, permission) {
  if (!stockHasPermission_(session, permission)) {
    throw new Error('บัญชีนี้ไม่มีสิทธิ์ดำเนินการ');
  }
}


/**
 * ตรวจสถานะ Active
 */
function stockIsActive_(value) {
  const text = String(
    value == null ? '' : value
  ).trim().toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'เปิดใช้งาน'
  );
}


/**
 * จำกัดความยาวข้อความ
 */
function stockCleanText_(value, maxLength) {
  const text = String(
    value == null ? '' : value
  ).trim();

  if (text.length > maxLength) {
    throw new Error('ข้อความยาวเกิน ' + maxLength + ' ตัวอักษร');
  }

  return text;
}


/**
 * ตรวจและแปลงวันที่
 */
function stockParseDate_(value, label) {
  const text = String(value || '').trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    throw new Error('กรุณาระบุ' + label);
  }

  const parts = text.split('-').map(Number);

  const date = new Date(
    parts[0],
    parts[1] - 1,
    parts[2],
    12,
    0,
    0
  );

  if (
    date.getFullYear() !== parts[0] ||
    date.getMonth() !== parts[1] - 1 ||
    date.getDate() !== parts[2]
  ) {
    throw new Error(label + 'ไม่ถูกต้อง');
  }

  return date;
}


/**
 * แปลงวันที่เป็น yyyy-MM-dd
 */
function stockDateKey_(value) {
  if (!value) return '';

  if (value instanceof Date) {
    return Utilities.formatDate(
      value,
      'Asia/Bangkok',
      'yyyy-MM-dd'
    );
  }

  const text = String(value).trim();

  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    return text.substring(0, 10);
  }

  const parsed = new Date(value);

  if (isNaN(parsed.getTime())) return '';

  return Utilities.formatDate(
    parsed,
    'Asia/Bangkok',
    'yyyy-MM-dd'
  );
}


/**
 * แปลงวันที่เป็น Timestamp สำหรับเรียงประวัติ
 */
function stockDateMillis_(value) {
  if (!value) return 0;

  const date = value instanceof Date
    ? value
    : new Date(value);

  return isNaN(date.getTime())
    ? 0
    : date.getTime();
}


/**
 * แปลง Date ก่อนส่งไปหน้าเว็บ
 */
function stockToClientDate_(value) {
  if (!value) return '';

  if (value instanceof Date) {
    return Utilities.formatDate(
      value,
      'Asia/Bangkok',
      'yyyy-MM-dd HH:mm:ss'
    );
  }

  return String(value);
}


/**
 * สร้างรหัส Lot / Movement
 */
function stockCreateId_(prefix) {
  return (
    prefix + '_' +
    Utilities.getUuid()
      .replace(/-/g, '')
      .toUpperCase()
  );
}


/**
 * ปรับยอดสต็อก
 *
 * adjustmentType:
 * - DECREASE = ปรับลด โดยตัด Lot แบบ FIFO
 * - INCREASE = ปรับเพิ่ม โดยสร้าง Lot ใหม่
 *
 * totalCost:
 * - สำหรับ INCREASE ระบุราคารวมของยอดที่เพิ่มได้
 * - หากไม่ระบุ ระบบใช้ต้นทุนเฉลี่ยปัจจุบัน
 * - หากยังไม่มีสต็อก ต้องระบุต้นทุนรวม
 *
 * unitId:
 * - หน่วยที่ผู้ใช้เลือกจากหน้าเว็บ
 * - ระบบแปลงเป็นหน่วยหลักก่อนคำนวณสต็อก
 */
function adjustStockForSession(token, data) {
  const session = authFindAndValidateSession_(token);

  // ใช้สิทธิ์รับเข้าสต็อกที่มีอยู่แล้ว
  stockRequirePermission_(
    session,
    STOCK_CONFIG.RECEIVE_PERMISSION
  );

  if (!data || typeof data !== 'object') {
    throw new Error('ไม่พบข้อมูลปรับยอดสต็อก');
  }

  const ingredientId = String(data.ingredientId || '').trim();
  const adjustmentType = String(data.adjustmentType || '').trim().toUpperCase();
  const unitId = String(data.unitId || '').trim();
  const quantityInput = Number(data.quantity);
  const reason = stockCleanText_(data.reason, 500);
  const totalCostInput =
    data.totalCost === '' || data.totalCost == null
      ? null
      : Number(data.totalCost);

  if (!ingredientId) {
    throw new Error('กรุณาเลือกวัตถุดิบ');
  }

  if (!['INCREASE', 'DECREASE'].includes(adjustmentType)) {
    throw new Error('ประเภทการปรับยอดไม่ถูกต้อง');
  }

  if (!Number.isFinite(quantityInput) || quantityInput <= 0) {
    throw new Error('จำนวนที่ปรับต้องมากกว่า 0');
  }

  if (!unitId) {
    throw new Error('กรุณาเลือกหน่วยที่ใช้ปรับยอด');
  }

  if (!reason) {
    throw new Error('กรุณาระบุเหตุผลในการปรับยอด');
  }

  if (
    totalCostInput !== null &&
    (!Number.isFinite(totalCostInput) || totalCostInput < 0)
  ) {
    throw new Error('ต้นทุนรวมต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
  }

  const restaurantId = String(session.user.restaurantId || '');
  const branchId = String(session.user.branchId || '');
  const userId = String(
    session.user.userId ||
    session.user.username ||
    ''
  );

  if (!restaurantId || !branchId || !userId) {
    throw new Error('บัญชีนี้ยังไม่ได้กำหนดร้าน สาขา หรือผู้ใช้งาน');
  }

  const ss = getRestaurantSetupSpreadsheet_();
  stockValidateSheets_(ss);

  const ingredient = stockReadRows_(
    ss.getSheetByName('Ingredients')
  ).find(r =>
    String(r.ingredient_id) === ingredientId &&
    String(r.restaurant_id) === restaurantId &&
    stockIsActive_(r.is_active)
  );

  if (!ingredient) {
    throw new Error('ไม่พบวัตถุดิบที่เปิดใช้งานในร้านนี้');
  }

  // ตรวจสอบหน่วยและแปลงจำนวนเป็นหน่วยหลักของวัตถุดิบ
  const units = stockReadRows_(
    ss.getSheetByName('Units')
  )
    .filter(r => stockIsActive_(r.is_active))
    .map(r => ({
      unitId: String(r.unit_id || ''),
      unitName: String(r.unit_name || ''),
      unitGroup: String(r.unit_group || ''),
      baseUnitId: String(r.base_unit_id || ''),
      conversionFactor: Number(r.conversion_factor || 0)
    }));

  const unitMap = {};
  units.forEach(unit => {
    unitMap[unit.unitId] = unit;
  });

  const baseUnit = unitMap[String(ingredient.base_unit_id || '')];
  const selectedUnit = unitMap[unitId];

  if (!baseUnit) {
    throw new Error('ไม่พบหน่วยหลักของวัตถุดิบ');
  }

  if (!selectedUnit) {
    throw new Error('ไม่พบหน่วยที่เลือกหรือหน่วยถูกปิดใช้งาน');
  }

  if (
    !Number.isFinite(baseUnit.conversionFactor) ||
    baseUnit.conversionFactor <= 0 ||
    !Number.isFinite(selectedUnit.conversionFactor) ||
    selectedUnit.conversionFactor <= 0
  ) {
    throw new Error('อัตราแปลงหน่วยไม่ถูกต้อง');
  }

  // หน่วยที่เลือกต้องอยู่ในตระกูลเดียวกับหน่วยหลัก
  const sameUnitFamily = baseUnit.baseUnitId
    ? selectedUnit.baseUnitId === baseUnit.baseUnitId
    : selectedUnit.unitId === baseUnit.unitId;

  if (
    !sameUnitFamily ||
    selectedUnit.unitGroup !== baseUnit.unitGroup
  ) {
    throw new Error(
      'หน่วยที่เลือกไม่สามารถแปลงเป็นหน่วยหลักของวัตถุดิบได้'
    );
  }

  const conversionFactor =
    selectedUnit.conversionFactor / baseUnit.conversionFactor;

  // จำนวนที่ใช้ในระบบทั้งหมดจะเป็นหน่วยหลัก
  const quantity = quantityInput * conversionFactor;

  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error('ไม่สามารถแปลงจำนวนเป็นหน่วยหลักได้');
  }

  const branch = stockReadRows_(
    ss.getSheetByName('Branches')
  ).find(r =>
    String(r.branch_id) === branchId &&
    String(r.restaurant_id) === restaurantId &&
    stockIsActive_(r.status)
  );

  if (!branch) {
    throw new Error('ไม่พบสาขาที่เปิดใช้งานสำหรับบัญชีนี้');
  }

  const lotSheet = ss.getSheetByName('IngredientLots');
  const movementSheet = ss.getSheetByName('StockMovements');

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const lots = stockReadRows_(lotSheet)
      .map((lot, index) => ({
        ...lot,
        _row: index + 2
      }))
      .filter(lot =>
        String(lot.branch_id) === branchId &&
        String(lot.ingredient_id) === ingredientId &&
        Number(lot.quantity_remaining || 0) > 0
      );

    const currentQuantity = lots.reduce(
      (sum, lot) =>
        sum + Number(lot.quantity_remaining || 0),
      0
    );

    const currentValue = lots.reduce(
      (sum, lot) =>
        sum +
        Number(lot.quantity_remaining || 0) *
        Number(lot.unit_cost || 0),
      0
    );

    const now = new Date();

    if (adjustmentType === 'DECREASE') {
      if (quantity > currentQuantity + 0.0000001) {
        throw new Error(
          'จำนวนที่ปรับลดมากกว่ายอดคงเหลือในระบบ (' +
          currentQuantity +
          ') ในหน่วยหลัก'
        );
      }

      // FIFO: Lot ที่รับเข้าก่อนจะถูกตัดก่อน
      lots.sort((a, b) => {
        const dateA = stockDateMillis_(a.received_date);
        const dateB = stockDateMillis_(b.received_date);

        if (dateA !== dateB) return dateA - dateB;

        return String(a.lot_id).localeCompare(String(b.lot_id));
      });

      let remainingToDecrease = quantity;
      const updates = [];

      for (const lot of lots) {
        if (remainingToDecrease <= 0.0000001) break;

        const lotBalance = Number(lot.quantity_remaining || 0);
        const decreaseFromLot = Math.min(
          lotBalance,
          remainingToDecrease
        );

        updates.push({
          row: lot._row,
          newBalance: Math.max(0, lotBalance - decreaseFromLot),
          lotId: String(lot.lot_id || ''),
          quantity: decreaseFromLot,
          unitCost: Number(lot.unit_cost || 0)
        });

        remainingToDecrease -= decreaseFromLot;
      }

      if (remainingToDecrease > 0.0000001) {
        throw new Error('ไม่สามารถตัดยอดจาก Lot ได้ครบตามจำนวน');
      }

      const headers = lotSheet.getRange(
        1, 1, 1, lotSheet.getLastColumn()
      ).getDisplayValues()[0].map(String);

      const quantityColumn = headers.indexOf('quantity_remaining') + 1;

      if (!quantityColumn) {
        throw new Error('ไม่พบคอลัมน์ quantity_remaining');
      }

      // ปรับยอด Lot
      updates.forEach(item => {
        lotSheet.getRange(item.row, quantityColumn)
          .setValue(item.newBalance);
      });

      // บันทึก Movement แยกตาม Lot ที่ถูกตัด
      updates.forEach(item => {
        const movementId = stockCreateId_('MOV');

        stockAppendObject_(movementSheet, {
          movement_id: movementId,
          branch_id: branchId,
          ingredient_id: ingredientId,
          lot_id: item.lotId,
          movement_type: 'ADJUST_OUT',
          quantity_in: 0,
          quantity_out: item.quantity,
          unit_cost: item.unitCost,
          reference_type: 'STOCK_ADJUSTMENT',
          reference_id: movementId,
          reason: reason,
          created_at: now,
          created_by: userId,
          idempotency_key: movementId
        });
      });

      SpreadsheetApp.flush();

      return {
        success: true,
        message: 'ปรับลดสต็อกเรียบร้อยแล้ว',
        adjustmentType: adjustmentType,
        quantity: quantity,
        remainingQuantity: currentQuantity - quantity
      };
    }

    // INCREASE: สร้าง Lot ใหม่
    // quantity เป็นจำนวนหน่วยหลักที่แปลงแล้ว
    // totalCostInput คือราคารวมของจำนวนที่เพิ่ม
    const unitCost = totalCostInput !== null
      ? (totalCostInput / quantity)
      : (
          currentQuantity > 0
            ? currentValue / currentQuantity
            : null
        );

    if (unitCost === null) {
      throw new Error(
        'ยังไม่มีสต็อกเดิม กรุณาระบุต้นทุนรวมของจำนวนที่ปรับเพิ่ม'
      );
    }

    if (!Number.isFinite(unitCost) || unitCost < 0) {
      throw new Error('ไม่สามารถคำนวณต้นทุนของ Lot ใหม่ได้');
    }

    const lotId = stockCreateId_('LOT');
    const movementId = stockCreateId_('MOV');

    const lotData = {
      lot_id: lotId,
      branch_id: branchId,
      ingredient_id: ingredientId,
      received_date: now,
      expiry_date: '',
      quantity_received: quantity,
      quantity_remaining: quantity,
      unit_cost: unitCost,
      supplier_name: '',
      receipt_image_url: '',
      created_at: now,
      created_by: userId
    };

    stockAppendObject_(lotSheet, lotData);

    try {
      stockAppendObject_(movementSheet, {
        movement_id: movementId,
        branch_id: branchId,
        ingredient_id: ingredientId,
        lot_id: lotId,
        movement_type: 'ADJUST_IN',
        quantity_in: quantity,
        quantity_out: 0,
        unit_cost: unitCost,
        reference_type: 'STOCK_ADJUSTMENT',
        reference_id: lotId,
        reason: reason,
        created_at: now,
        created_by: userId,
        idempotency_key: movementId
      });

      SpreadsheetApp.flush();

    } catch (error) {
      // หากบันทึก Movement ไม่สำเร็จ ให้ลบ Lot ที่เพิ่งสร้าง
      const lastRow = lotSheet.getLastRow();

      if (lastRow > 1) {
        const lotIdColumn = lotSheet
          .getRange(1, 1, 1, lotSheet.getLastColumn())
          .getDisplayValues()[0]
          .map(String)
          .indexOf('lot_id') + 1;

        if (
          lotIdColumn > 0 &&
          String(lotSheet.getRange(lastRow, lotIdColumn).getValue()) === lotId
        ) {
          lotSheet.deleteRow(lastRow);
        }
      }

      throw error;
    }

    return {
      success: true,
      message: 'ปรับเพิ่มสต็อกเรียบร้อยแล้ว',
      adjustmentType: adjustmentType,
      quantity: quantity,
      lotId: lotId,
      unitCost: unitCost,
      remainingQuantity: currentQuantity + quantity
    };

  } finally {
    lock.releaseLock();
  }
}