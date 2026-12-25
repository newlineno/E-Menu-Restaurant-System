
/**
 * E-MENU — EXPENSE MANAGEMENT
 * Stage 1: Backend
 *
 * Features:
 * - Read expenses by branch and date
 * - Create / update expenses
 * - Void expenses without deleting records
 * - Daily / monthly expense summary
 * - Server-side permission and ownership validation
 *
 * Required sheet: Expenses
 */

const EXPENSE_CONFIG = Object.freeze({
  REQUIRED_SHEET: 'Expenses',

  VIEW_PERMISSION: 'EXPENSE_VIEW',
  EDIT_PERMISSION: 'EXPENSE_EDIT',

  CATEGORIES: [
    'RENT',
    'ELECTRICITY',
    'WATER',
    'WAGES',
    'TRANSPORTATION',
    'SUPPLIES',
    'MAINTENANCE',
    'MARKETING',
    'OTHER'
  ],

  PAYMENT_METHODS: [
    'CASH',
    'BANK_TRANSFER',
    'CARD',
    'OTHER'
  ],

  STATUS_ACTIVE: 'ACTIVE',
  STATUS_VOID: 'VOID'
});


/* =====================================================
   1. LOAD EXPENSE DATA
===================================================== */

function getExpenseManagementData(token, filters) {

  const session = authFindAndValidateSession_(token);

  expenseRequirePermission_(
    session,
    EXPENSE_CONFIG.VIEW_PERMISSION
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านหรือสาขา');
  }

  filters = filters || {};

  const dateFrom = expenseCleanDate_(
    filters.dateFrom || ''
  );

  const dateTo = expenseCleanDate_(
    filters.dateTo || ''
  );

  const category = String(
    filters.category || ''
  ).trim().toUpperCase();

  const status = String(
    filters.status || 'ACTIVE'
  ).trim().toUpperCase();

  if (
    dateFrom &&
    dateTo &&
    dateFrom > dateTo
  ) {
    throw new Error('วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด');
  }

  if (
    category &&
    EXPENSE_CONFIG.CATEGORIES.indexOf(category) < 0
  ) {
    throw new Error('หมวดหมู่ค่าใช้จ่ายไม่ถูกต้อง');
  }

  if (!['ACTIVE', 'VOID', 'ALL'].includes(status)) {
    throw new Error('สถานะรายการไม่ถูกต้อง');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const sheet = ss.getSheetByName(
    EXPENSE_CONFIG.REQUIRED_SHEET
  );

  if (!sheet) {
    throw new Error('ไม่พบชีต Expenses กรุณาตรวจสอบฐานข้อมูล');
  }

  expenseValidateSheet_(sheet);

  let rows = expenseReadRows_(sheet);

  rows = rows.filter(function(row) {

    if (
      String(row.restaurant_id || '') !== restaurantId ||
      String(row.branch_id || '') !== branchId
    ) {
      return false;
    }

    const rowDate = expenseCleanDate_(
      row.expense_date
    );

    if (dateFrom && rowDate < dateFrom) return false;
    if (dateTo && rowDate > dateTo) return false;

    if (
      category &&
      String(row.category || '').toUpperCase() !== category
    ) {
      return false;
    }

    const rowStatus = String(
      row.expense_status || 'ACTIVE'
    ).toUpperCase();

    if (
      status !== 'ALL' &&
      rowStatus !== status
    ) {
      return false;
    }

    return true;
  });

  rows.sort(function(a, b) {
    const dateCompare =
      expenseDateMillis_(b.expense_date) -
      expenseDateMillis_(a.expense_date);

    if (dateCompare !== 0) return dateCompare;

    return String(b.created_at || '')
      .localeCompare(String(a.created_at || ''));
  });

  const expenses = rows.map(function(row) {

    return {
      expenseId: String(row.expense_id || ''),
      expenseDate: expenseCleanDate_(row.expense_date),

      category: String(row.category || ''),
      description: String(row.description || ''),

      amount: Number(row.amount || 0),

      paymentMethod: String(row.payment_method || ''),
      vendorName: String(row.vendor_name || ''),
      referenceNo: String(row.reference_no || ''),

      status: String(
        row.expense_status || 'ACTIVE'
      ).toUpperCase(),

      note: String(row.note || ''),

      createdAt: expenseToClientDate_(row.created_at),
      createdBy: String(row.created_by || ''),

      updatedAt: expenseToClientDate_(row.updated_at),
      updatedBy: String(row.updated_by || '')
    };
  });

  const activeExpenses = expenses.filter(function(item) {
    return item.status === EXPENSE_CONFIG.STATUS_ACTIVE;
  });

  const voidExpenses = expenses.filter(function(item) {
    return item.status === EXPENSE_CONFIG.STATUS_VOID;
  });

  const totalAmount = activeExpenses.reduce(
    function(sum, item) {
      return sum + item.amount;
    },
    0
  );

  const categorySummary = {};

  EXPENSE_CONFIG.CATEGORIES.forEach(function(categoryName) {
    categorySummary[categoryName] = 0;
  });

  activeExpenses.forEach(function(item) {
    categorySummary[item.category] =
      (categorySummary[item.category] || 0) +
      item.amount;
  });

  return {
    success: true,

    expenses: expenses,

    summary: {
      totalCount: activeExpenses.length,
      voidCount: voidExpenses.length,
      totalAmount: totalAmount,
      categorySummary: categorySummary
    },

    categories: EXPENSE_CONFIG.CATEGORIES,
    paymentMethods: EXPENSE_CONFIG.PAYMENT_METHODS,

    canEdit: expenseHasPermission_(
      session,
      EXPENSE_CONFIG.EDIT_PERMISSION
    )
  };
}


/* =====================================================
   2. CREATE / UPDATE EXPENSE
===================================================== */

function saveExpenseForSession(token, data) {

  const session = authFindAndValidateSession_(token);

  expenseRequirePermission_(
    session,
    EXPENSE_CONFIG.EDIT_PERMISSION
  );

  if (!data || typeof data !== 'object') {
    throw new Error('ข้อมูลค่าใช้จ่ายไม่ถูกต้อง');
  }

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  const userId = String(
    session.user.userId ||
    session.user.id ||
    ''
  );

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านหรือสาขา');
  }

  const expenseId = String(
    data.expenseId || ''
  ).trim();

  const expenseDate = expenseCleanDate_(
    data.expenseDate
  );

  const category = String(
    data.category || ''
  ).trim().toUpperCase();

  const description = String(
    data.description || ''
  ).trim();

  const amount = Number(data.amount);

  const paymentMethod = String(
    data.paymentMethod || ''
  ).trim().toUpperCase();

  const vendorName = String(
    data.vendorName || ''
  ).trim();

  const referenceNo = String(
    data.referenceNo || ''
  ).trim();

  const note = String(
    data.note || ''
  ).trim();

  if (!expenseDate) {
    throw new Error('กรุณาระบุวันที่ค่าใช้จ่าย');
  }

  if (
    EXPENSE_CONFIG.CATEGORIES.indexOf(category) < 0
  ) {
    throw new Error('กรุณาเลือกหมวดหมู่ค่าใช้จ่าย');
  }

  if (!description) {
    throw new Error('กรุณากรอกรายละเอียดค่าใช้จ่าย');
  }

  if (description.length > 250) {
    throw new Error('รายละเอียดค่าใช้จ่ายยาวเกินไป');
  }

  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 100000000000
  ) {
    throw new Error('จำนวนเงินต้องมากกว่า 0 และเป็นตัวเลขที่ถูกต้อง');
  }

  if (
    EXPENSE_CONFIG.PAYMENT_METHODS.indexOf(paymentMethod) < 0
  ) {
    throw new Error('กรุณาเลือกวิธีชำระเงิน');
  }

  if (
    vendorName.length > 150 ||
    referenceNo.length > 100 ||
    note.length > 1000
  ) {
    throw new Error('ข้อมูลบางช่องมีความยาวเกินกำหนด');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const sheet = ss.getSheetByName(
    EXPENSE_CONFIG.REQUIRED_SHEET
  );

  if (!sheet) {
    throw new Error('ไม่พบชีต Expenses');
  }

  expenseValidateSheet_(sheet);

  const lock = LockService.getScriptLock();

  lock.waitLock(30000);

  try {

    const rows = expenseReadRows_(sheet);
    const headers = expenseHeaders_(sheet);

    const now = new Date();

    let targetRow = -1;
    let oldRecord = null;

    if (expenseId) {

      for (let i = 0; i < rows.length; i++) {

        const row = rows[i];

        if (
          String(row.expense_id || '') === expenseId &&
          String(row.restaurant_id || '') === restaurantId &&
          String(row.branch_id || '') === branchId
        ) {
          targetRow = i + 2;
          oldRecord = row;
          break;
        }
      }

      if (!oldRecord) {
        throw new Error('ไม่พบรายการค่าใช้จ่ายที่ต้องการแก้ไข');
      }

      if (
        String(oldRecord.expense_status || '').toUpperCase() !==
        EXPENSE_CONFIG.STATUS_ACTIVE
      ) {
        throw new Error('ไม่สามารถแก้ไขรายการที่ถูกยกเลิกแล้ว');
      }
    }

    const id = expenseId || (
      'EXP_' +
      Utilities.getUuid().replace(/-/g, '').toUpperCase()
    );

    const record = {

      expense_id: id,

      restaurant_id: restaurantId,

      branch_id: branchId,

      expense_date: expenseDate,

      category: category,

      description: description,

      amount: amount,

      payment_method: paymentMethod,

      vendor_name: vendorName,

      reference_no: referenceNo,

      expense_status: EXPENSE_CONFIG.STATUS_ACTIVE,

      note: note,

      created_at: oldRecord
        ? oldRecord.created_at
        : now,

      created_by: oldRecord
        ? oldRecord.created_by
        : userId,

      updated_at: now,

      updated_by: userId

    };

    const values = headers.map(function(header) {
      return record[header] !== undefined
        ? record[header]
        : '';
    });

    if (targetRow > 0) {

      sheet.getRange(
        targetRow,
        1,
        1,
        headers.length
      ).setValues([values]);

    } else {

      sheet.appendRow(values);

    }

    SpreadsheetApp.flush();

    return {
      success: true,
      expenseId: id,
      message: expenseId
        ? 'แก้ไขค่าใช้จ่ายเรียบร้อยแล้ว'
        : 'บันทึกค่าใช้จ่ายเรียบร้อยแล้ว'
    };

  } finally {

    lock.releaseLock();

  }
}


/* =====================================================
   3. VOID EXPENSE
===================================================== */

function voidExpenseForSession(
  token,
  expenseId,
  reason
) {

  const session = authFindAndValidateSession_(token);

  expenseRequirePermission_(
    session,
    EXPENSE_CONFIG.EDIT_PERMISSION
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  const userId = String(
    session.user.userId ||
    session.user.id ||
    ''
  );

  const id = String(expenseId || '').trim();

  const voidReason = String(reason || '').trim();

  if (!id) {
    throw new Error('ไม่พบรหัสรายการค่าใช้จ่าย');
  }

  if (!voidReason) {
    throw new Error('กรุณาระบุเหตุผลในการยกเลิกรายการ');
  }

  if (voidReason.length > 500) {
    throw new Error('เหตุผลในการยกเลิกยาวเกินไป');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const sheet = ss.getSheetByName(
    EXPENSE_CONFIG.REQUIRED_SHEET
  );

  if (!sheet) {
    throw new Error('ไม่พบชีต Expenses');
  }

  expenseValidateSheet_(sheet);

  const lock = LockService.getScriptLock();

  lock.waitLock(30000);

  try {

    const rows = expenseReadRows_(sheet);
    const headers = expenseHeaders_(sheet);

    const statusCol =
      headers.indexOf('expense_status') + 1;

    const noteCol =
      headers.indexOf('note') + 1;

    const updatedAtCol =
      headers.indexOf('updated_at') + 1;

    const updatedByCol =
      headers.indexOf('updated_by') + 1;

    for (let i = 0; i < rows.length; i++) {

      const row = rows[i];

      if (
        String(row.expense_id || '') !== id ||
        String(row.restaurant_id || '') !== restaurantId ||
        String(row.branch_id || '') !== branchId
      ) {
        continue;
      }

      if (
        String(row.expense_status || '').toUpperCase() !==
        EXPENSE_CONFIG.STATUS_ACTIVE
      ) {
        throw new Error('รายการนี้ถูกยกเลิกไปแล้ว');
      }

      const rowNumber = i + 2;

      const oldNote = String(row.note || '');

      const newNote = oldNote
        ? oldNote + '\n[ยกเลิก] ' + voidReason
        : '[ยกเลิก] ' + voidReason;

      sheet.getRange(rowNumber, statusCol)
        .setValue(EXPENSE_CONFIG.STATUS_VOID);

      sheet.getRange(rowNumber, noteCol)
        .setValue(newNote);

      sheet.getRange(rowNumber, updatedAtCol)
        .setValue(new Date());

      sheet.getRange(rowNumber, updatedByCol)
        .setValue(userId);

      SpreadsheetApp.flush();

      return {
        success: true,
        message: 'ยกเลิกรายการค่าใช้จ่ายเรียบร้อยแล้ว'
      };
    }

    throw new Error('ไม่พบรายการค่าใช้จ่ายในสาขานี้');

  } finally {

    lock.releaseLock();

  }
}


/* =====================================================
   4. PERMISSION HELPERS
===================================================== */

function expenseHasPermission_(session, permission) {

  const permissions = session.permissions || [];

  return (
    permissions.indexOf('*') >= 0 ||
    permissions.indexOf(permission) >= 0
  );
}


function expenseRequirePermission_(session, permission) {

  if (!expenseHasPermission_(session, permission)) {
    throw new Error('บัญชีนี้ไม่มีสิทธิ์จัดการค่าใช้จ่าย');
  }
}


/* =====================================================
   5. SHEET VALIDATION
===================================================== */

function expenseValidateSheet_(sheet) {

  const expected = [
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
  ];

  if (sheet.getLastColumn() < expected.length) {
    throw new Error('จำนวนคอลัมน์ชีต Expenses ไม่ครบ');
  }

  const actual = sheet.getRange(
    1,
    1,
    1,
    expected.length
  ).getDisplayValues()[0];

  if (!expected.every(function(header, index) {
    return actual[index] === header;
  })) {
    throw new Error(
      'หัวตารางชีต Expenses ไม่ตรงกับมาตรฐาน'
    );
  }
}


/* =====================================================
   6. DATA HELPERS
===================================================== */

function expenseHeaders_(sheet) {

  return sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0].map(String);
}


function expenseReadRows_(sheet) {

  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return [];
  }

  const headers = values[0].map(String);

  return values.slice(1).map(function(row) {

    const result = {};

    headers.forEach(function(header, index) {
      result[header] = row[index];
    });

    return result;
  });
}


function expenseCleanDate_(value) {

  if (!value) return '';

  let dateText = '';

  if (value instanceof Date) {

    dateText = Utilities.formatDate(
      value,
      'Asia/Bangkok',
      'yyyy-MM-dd'
    );

  } else {

    dateText = String(value).trim();

    if (
      dateText.indexOf('T') >= 0 ||
      dateText.indexOf(' ') >= 0
    ) {
      dateText = dateText.substring(0, 10);
    }

  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
    throw new Error('รูปแบบวันที่ไม่ถูกต้อง');
  }

  const parts = dateText.split('-').map(Number);

  const check = new Date(
    Date.UTC(parts[0], parts[1] - 1, parts[2])
  );

  if (
    check.getUTCFullYear() !== parts[0] ||
    check.getUTCMonth() !== parts[1] - 1 ||
    check.getUTCDate() !== parts[2]
  ) {
    throw new Error('วันที่ไม่ถูกต้อง');
  }

  return dateText;
}


function expenseDateMillis_(value) {

  const dateText = expenseCleanDate_(value);

  if (!dateText) return 0;

  return new Date(
    dateText + 'T00:00:00+07:00'
  ).getTime();
}


function expenseToClientDate_(value) {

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
