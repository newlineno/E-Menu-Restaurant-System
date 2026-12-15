
/**
 * E-MENU — CATEGORY MANAGEMENT
 * Stage 3.7.1
 *
 * จัดการหมวดหมู่อาหารระดับร้านอาหาร
 * - ดูรายการหมวดหมู่
 * - เพิ่ม / แก้ไขหมวดหมู่
 * - เปิด / ปิดใช้งาน
 * - ลบหมวดหมู่เมื่อไม่มีข้อมูลอื่นอ้างอิง
 *
 * ใช้ชีต Categories เดิมเท่านั้น
 * ไม่สร้างชีตใหม่
 */

const CATEGORY_MANAGEMENT_CONFIG = Object.freeze({
  REQUIRED_HEADERS: [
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
});


/**
 * โหลดข้อมูลหมวดหมู่ของร้านอาหารจาก Session
 */
function getCategoryManagementData(token) {
  requireUserPermission(token, 'CATEGORY_VIEW');

  const session = authFindAndValidateSession_(token);
  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  const ss = getCategoryManagementSpreadsheet_();
  const sh = getCategoryManagementSheet_(ss);
  const headers = getCategoryManagementHeaders_(sh);

  const rows = sh.getLastRow() > 1
    ? sh.getRange(
        2,
        1,
        sh.getLastRow() - 1,
        headers.length
      ).getValues()
    : [];

  const categories = rows
    .map(function(row) {
      return categoryRowToObject_(headers, row);
    })
    .filter(function(item) {
      return String(item.restaurant_id || '').trim() === restaurantId;
    })
    .map(function(item) {
      return {
        categoryId: String(item.category_id || ''),
        categoryName: String(item.category_name || ''),
        description: String(item.description || ''),
        imageUrl: String(item.image_url || ''),
        sortOrder: Number(item.sort_order || 0),
        isActive: categoryIsActive_(item.is_active),

        // แปลง Date Object เป็นข้อความก่อนส่งกลับหน้าเว็บ
        createdAt: categoryFormatDate_(item.created_at),
        updatedAt: categoryFormatDate_(item.updated_at)
      };
    })
    .sort(function(a, b) {
      if (a.sortOrder !== b.sortOrder) {
        return a.sortOrder - b.sortOrder;
      }

      return a.categoryName.localeCompare(
        b.categoryName,
        'th'
      );
    });

  return {
    success: true,
    restaurantId: restaurantId,
    categories: categories
  };
}


/**
 * เพิ่มหรือแก้ไขหมวดหมู่
 *
 * formData:
 * {
 *   categoryId: '',
 *   categoryName: '',
 *   description: '',
 *   imageUrl: '',
 *   sortOrder: 1
 * }
 */
function saveCategoryForSession(token, formData) {
  requireUserPermission(token, 'CATEGORY_EDIT');

  const session = authFindAndValidateSession_(token);
  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  if (!formData || typeof formData !== 'object') {
    throw new Error('ไม่พบข้อมูลหมวดหมู่');
  }

  const categoryId = categoryCleanText_(
    formData.categoryId,
    100
  );

  const categoryName = categoryCleanText_(
    formData.categoryName,
    150
  );

  const description = categoryCleanText_(
    formData.description,
    1000
  );

  const imageUrl = categoryCleanText_(
    formData.imageUrl,
    2000
  );

  const sortOrderRaw = formData.sortOrder;
  const sortOrder = sortOrderRaw === '' ||
    sortOrderRaw === null ||
    sortOrderRaw === undefined
      ? 0
      : Number(sortOrderRaw);

  if (!categoryName) {
    throw new Error('กรุณากรอกชื่อหมวดหมู่');
  }

  if (categoryName.length < 1) {
    throw new Error('ชื่อหมวดหมู่ไม่ถูกต้อง');
  }

  if (
    !Number.isFinite(sortOrder) ||
    sortOrder < 0 ||
    sortOrder > 999999
  ) {
    throw new Error('ลำดับการแสดงผลต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
  }

  if (imageUrl) {
    if (
      !/^https?:\/\/\S+$/i.test(imageUrl)
    ) {
      throw new Error('URL รูปภาพต้องขึ้นต้นด้วย http:// หรือ https://');
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    // ตรวจ Session และ Permission อีกครั้งภายในช่วงบันทึก
    const latestSession = requireUserPermission(
      token,
      'CATEGORY_EDIT'
    );

    if (
      String(latestSession.user.restaurantId || '') !==
      restaurantId
    ) {
      throw new Error('ข้อมูล Session เปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่');
    }

    const ss = getCategoryManagementSpreadsheet_();
    const sh = getCategoryManagementSheet_(ss);
    const headers = getCategoryManagementHeaders_(sh);

    const rows = sh.getLastRow() > 1
      ? sh.getRange(
          2,
          1,
          sh.getLastRow() - 1,
          headers.length
        ).getValues()
      : [];

    let targetRowNumber = 0;
    let oldRecord = null;

    const normalizedName = categoryName.toLocaleLowerCase();

    rows.forEach(function(row, index) {
      const item = categoryRowToObject_(headers, row);

      const rowRestaurantId = String(
        item.restaurant_id || ''
      );

      const rowCategoryId = String(
        item.category_id || ''
      );

      if (
        categoryId &&
        rowCategoryId === categoryId &&
        rowRestaurantId === restaurantId
      ) {
        targetRowNumber = index + 2;
        oldRecord = item;
      }

      if (
        rowRestaurantId === restaurantId &&
        rowCategoryId !== categoryId &&
        String(item.category_name || '')
          .trim()
          .toLocaleLowerCase() === normalizedName
      ) {
        throw new Error(
          'มีชื่อหมวดหมู่นี้อยู่แล้ว กรุณาใช้ชื่ออื่น'
        );
      }
    });

    if (categoryId && !targetRowNumber) {
      throw new Error('ไม่พบหมวดหมู่ที่ต้องการแก้ไข');
    }

    const now = new Date();

    const newCategoryId = categoryId ||
      categoryCreateId_();

    const record = {
      category_id: newCategoryId,
      restaurant_id: restaurantId,
      category_name: categoryName,
      description: description,
      image_url: imageUrl,
      sort_order: sortOrder,
      is_active: oldRecord
        ? oldRecord.is_active
        : true,
      created_at: oldRecord
        ? oldRecord.created_at
        : now,
      updated_at: now
    };

    const output = headers.map(function(header) {
      if (
        Object.prototype.hasOwnProperty.call(
          record,
          header
        )
      ) {
        return record[header];
      }

      return oldRecord
        ? oldRecord[header]
        : '';
    });

    if (targetRowNumber) {
      sh.getRange(
        targetRowNumber,
        1,
        1,
        headers.length
      ).setValues([output]);
    } else {
      sh.appendRow(output);
    }

    SpreadsheetApp.flush();

    return {
      success: true,
      categoryId: newCategoryId,
      message: targetRowNumber
        ? 'บันทึกการแก้ไขหมวดหมู่เรียบร้อยแล้ว'
        : 'เพิ่มหมวดหมู่เรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * เปิด / ปิดการใช้งานหมวดหมู่
 */
function setCategoryActiveForSession(
  token,
  categoryId,
  isActive
) {
  requireUserPermission(token, 'CATEGORY_EDIT');

  const session = authFindAndValidateSession_(token);
  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  categoryId = categoryCleanText_(categoryId, 100);

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  if (!categoryId) {
    throw new Error('ไม่พบรหัสหมวดหมู่');
  }

  if (typeof isActive !== 'boolean') {
    throw new Error('สถานะหมวดหมู่ไม่ถูกต้อง');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = getCategoryManagementSpreadsheet_();
    const sh = getCategoryManagementSheet_(ss);
    const headers = getCategoryManagementHeaders_(sh);

    const idCol = headers.indexOf('category_id');
    const restaurantCol = headers.indexOf('restaurant_id');
    const activeCol = headers.indexOf('is_active');
    const updatedCol = headers.indexOf('updated_at');

    const rows = sh.getLastRow() > 1
      ? sh.getRange(
          2,
          1,
          sh.getLastRow() - 1,
          headers.length
        ).getValues()
      : [];

    let rowNumber = 0;

    rows.forEach(function(row, index) {
      if (
        String(row[idCol] || '') === categoryId &&
        String(row[restaurantCol] || '') === restaurantId
      ) {
        rowNumber = index + 2;
      }
    });

    if (!rowNumber) {
      throw new Error('ไม่พบหมวดหมู่ที่ต้องการเปลี่ยนสถานะ');
    }

    sh.getRange(rowNumber, activeCol + 1)
      .setValue(isActive);

    if (updatedCol >= 0) {
      sh.getRange(rowNumber, updatedCol + 1)
        .setValue(new Date());
    }

    SpreadsheetApp.flush();

    return {
      success: true,
      message: isActive
        ? 'เปิดใช้งานหมวดหมู่แล้ว'
        : 'ปิดใช้งานหมวดหมู่แล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * ลบหมวดหมู่
 * ป้องกันการลบหากมีชีตอื่นอ้างอิง category_id
 */
function deleteCategoryForSession(token, categoryId) {
  requireUserPermission(token, 'CATEGORY_EDIT');

  const session = authFindAndValidateSession_(token);
  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  categoryId = categoryCleanText_(categoryId, 100);

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  if (!categoryId) {
    throw new Error('ไม่พบรหัสหมวดหมู่ที่ต้องการลบ');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = getCategoryManagementSpreadsheet_();
    const sh = getCategoryManagementSheet_(ss);
    const headers = getCategoryManagementHeaders_(sh);

    const idCol = headers.indexOf('category_id');
    const restaurantCol = headers.indexOf('restaurant_id');
    const nameCol = headers.indexOf('category_name');

    const rows = sh.getLastRow() > 1
      ? sh.getRange(
          2,
          1,
          sh.getLastRow() - 1,
          headers.length
        ).getValues()
      : [];

    let rowNumber = 0;
    let categoryName = '';

    rows.forEach(function(row, index) {
      if (
        String(row[idCol] || '') === categoryId &&
        String(row[restaurantCol] || '') === restaurantId
      ) {
        rowNumber = index + 2;
        categoryName = String(row[nameCol] || '');
      }
    });

    if (!rowNumber) {
      throw new Error('ไม่พบหมวดหมู่ที่ต้องการลบ');
    }

    const references = findCategoryReferences_(
      ss,
      categoryId
    );

    if (references.length) {
      const detail = references.map(function(item) {
        return item.sheetName +
          ' (' + item.count + ' รายการ)';
      }).join(', ');

      throw new Error(
        'ไม่สามารถลบหมวดหมู่ "' +
        categoryName +
        '" ได้ เนื่องจากยังมีข้อมูลเชื่อมโยงอยู่: ' +
        detail +
        ' กรุณาจัดการข้อมูลที่เชื่อมโยงก่อน'
      );
    }

    sh.deleteRow(rowNumber);
    SpreadsheetApp.flush();

    return {
      success: true,
      message: 'ลบหมวดหมู่ "' +
        categoryName +
        '" เรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * ค้นหาชีตอื่นที่มีคอลัมน์ category_id
 */
function findCategoryReferences_(ss, categoryId) {
  const references = [];

  ss.getSheets().forEach(function(sh) {
    if (
      sh.getName() === 'Categories' ||
      sh.getLastRow() < 2 ||
      sh.getLastColumn() < 1
    ) {
      return;
    }

    const headers = sh.getRange(
      1,
      1,
      1,
      sh.getLastColumn()
    ).getDisplayValues()[0];

    const categoryCol = headers.indexOf('category_id');

    if (categoryCol < 0) {
      return;
    }

    const values = sh.getRange(
      2,
      categoryCol + 1,
      sh.getLastRow() - 1,
      1
    ).getDisplayValues();

    const count = values.filter(function(row) {
      return String(row[0] || '').trim() === categoryId;
    }).length;

    if (count > 0) {
      references.push({
        sheetName: sh.getName(),
        count: count
      });
    }
  });

  return references;
}


/**
 * เปิดฐานข้อมูลเดิม
 */
function getCategoryManagementSpreadsheet_() {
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


/**
 * ตรวจสอบชีต Categories และหัวตาราง
 */
function getCategoryManagementSheet_(ss) {
  const sh = ss.getSheetByName('Categories');

  if (!sh) {
    throw new Error(
      'ไม่พบชีต Categories กรุณาตรวจสอบฐานข้อมูลเดิม'
    );
  }

  const headers = getCategoryManagementHeaders_(sh);

  const missing =
    CATEGORY_MANAGEMENT_CONFIG.REQUIRED_HEADERS.filter(
      function(name) {
        return headers.indexOf(name) < 0;
      }
    );

  if (missing.length) {
    throw new Error(
      'หัวตารางชีต Categories ไม่ครบ: ' +
      missing.join(', ')
    );
  }

  return sh;
}


function getCategoryManagementHeaders_(sh) {
  if (sh.getLastColumn() < 1) {
    throw new Error('ชีต Categories ไม่มีหัวตาราง');
  }

  return sh.getRange(
    1,
    1,
    1,
    sh.getLastColumn()
  ).getDisplayValues()[0];
}


function categoryRowToObject_(headers, row) {
  const result = {};

  headers.forEach(function(header, index) {
    result[header] = row[index];
  });

  return result;
}


function categoryCleanText_(value, maxLength) {
  return String(
    value === undefined || value === null
      ? ''
      : value
  ).trim().substring(0, maxLength);
}


/**
 * แปลงวันที่ให้เป็นข้อความธรรมดา
 * เพื่อให้ google.script.run ส่งข้อมูลกลับหน้าเว็บได้
 */
function categoryFormatDate_(value) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return '';
  }

  if (value instanceof Date) {
    if (isNaN(value.getTime())) {
      return '';
    }

    return Utilities.formatDate(
      value,
      'Asia/Bangkok',
      'yyyy-MM-dd HH:mm:ss'
    );
  }

  return String(value);
}


function categoryCreateId_() {
  return 'CAT_' +
    Utilities.getUuid()
      .replace(/-/g, '')
      .substring(0, 12)
      .toUpperCase();
}


function categoryIsActive_(value) {
  const text = String(value).trim().toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'เปิดใช้งาน'
  );
}
