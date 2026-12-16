
/**
 * E-MENU — MENU MANAGEMENT
 * Stage 3.7.2
 *
 * จัดการรายการอาหารระดับร้านอาหาร
 * - โหลดรายการอาหาร / หมวดหมู่ / สาขา
 * - เพิ่มและแก้ไขรายการอาหาร
 * - เปิด / ปิดใช้งาน
 * - ลบได้เมื่อไม่มีข้อมูลอื่นอ้างอิง
 * - รองรับคำแปล th, en, lo, zh ผ่านชีต MenuTranslations
 *
 * ใช้ชีต Menus และโครงสร้างเดิม
 * เพิ่มชีต MenuTranslations เฉพาะเมื่อยังไม่มี
 */

const MENU_MANAGEMENT_CONFIG = Object.freeze({
  MENU_HEADERS: [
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
  ],

  CATEGORY_HEADERS: [
    'category_id',
    'restaurant_id',
    'category_name',
    'is_active'
  ],

  BRANCH_HEADERS: [
    'branch_id',
    'restaurant_id',
    'branch_name',
    'status'
  ],

  BRANCH_MENU_HEADERS: [
    'branch_menu_id',
    'branch_id',
    'menu_id',
    'selling_price',
    'sale_status',
    'availability_status',
    'stock_tracking_enabled',
    'updated_at',
    'updated_by'
  ],

  TRANSLATION_SHEET: 'MenuTranslations',

  TRANSLATION_HEADERS: [
    'translation_id',
    'restaurant_id',
    'entity_type',
    'entity_id',
    'language_code',
    'translated_name',
    'translated_description',
    'updated_at',
    'updated_by'
  ],

  LANGUAGES: ['en', 'lo', 'zh']
});


/**
 * โหลดข้อมูลสำหรับหน้าจัดการรายการอาหาร
 */
function getMenuManagementData(token) {
  requireUserPermission(token, 'MENU_VIEW');

  const session = authFindAndValidateSession_(token);
  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  const ss = getCategoryManagementSpreadsheet_();

  const menuSheet = menuManagementGetSheet_(
    ss,
    'Menus',
    MENU_MANAGEMENT_CONFIG.MENU_HEADERS
  );

  const categorySheet = menuManagementGetSheet_(
    ss,
    'Categories',
    MENU_MANAGEMENT_CONFIG.CATEGORY_HEADERS
  );

  const branchSheet = menuManagementGetSheet_(
    ss,
    'Branches',
    MENU_MANAGEMENT_CONFIG.BRANCH_HEADERS
  );

  const branchMenuSheet = menuManagementGetSheet_(
    ss,
    'BranchMenuSettings',
    MENU_MANAGEMENT_CONFIG.BRANCH_MENU_HEADERS
  );

  const translationSheet =
    menuManagementEnsureTranslationSheet_(ss);

  const menus = menuManagementReadObjects_(menuSheet)
    .filter(function(item) {
      return String(item.restaurant_id || '').trim() === restaurantId;
    })
    .map(function(item) {
      return {
        menuId: String(item.menu_id || ''),
        categoryId: String(item.category_id || ''),
        menuName: String(item.menu_name || ''),
        description: String(item.description || ''),
        imageUrl: String(item.image_url || ''),
        basePrice: Number(item.base_price || 0),
        isActive: menuManagementIsActive_(item.is_active),
        sortOrder: Number(item.sort_order || 0),
        createdAt: menuManagementFormatDate_(item.created_at),
        updatedAt: menuManagementFormatDate_(item.updated_at)
      };
    })
    .sort(function(a, b) {
      if (a.sortOrder !== b.sortOrder) {
        return a.sortOrder - b.sortOrder;
      }
      return a.menuName.localeCompare(b.menuName, 'th');
    });

  const categories = menuManagementReadObjects_(categorySheet)
    .filter(function(item) {
      return String(item.restaurant_id || '').trim() === restaurantId;
    })
    .map(function(item) {
      return {
        categoryId: String(item.category_id || ''),
        categoryName: String(item.category_name || ''),
        isActive: menuManagementIsActive_(item.is_active)
      };
    });

  const branches = menuManagementReadObjects_(branchSheet)
    .filter(function(item) {
      return String(item.restaurant_id || '').trim() === restaurantId;
    })
    .map(function(item) {
      return {
        branchId: String(item.branch_id || ''),
        branchName: String(item.branch_name || ''),
        status: String(item.status || '')
      };
    });

  const menuIds = new Set(
    menus.map(function(item) {
      return item.menuId;
    })
  );

  const translations = menuManagementReadObjects_(
    translationSheet
  )
    .filter(function(item) {
      return (
        String(item.restaurant_id || '').trim() === restaurantId &&
        String(item.entity_type || '').trim().toLowerCase() === 'menu' &&
        menuIds.has(String(item.entity_id || '').trim())
      );
    })
    .map(function(item) {
      return {
        menuId: String(item.entity_id || ''),
        languageCode: String(item.language_code || ''),
        name: String(item.translated_name || ''),
        description: String(item.translated_description || '')
      };
    });

      // จัดกลุ่มคำแปลตาม menuId เพื่อให้หน้าแก้ไขโหลดข้อมูลเดิมได้
      const translationsByMenu = {};

      translations.forEach(function(item) {
        if (!translationsByMenu[item.menuId]) {
          translationsByMenu[item.menuId] = {};
        }

        translationsByMenu[item.menuId][item.languageCode] = {
          name: item.name || '',
          description: item.description || ''
        };
      });

      menus.forEach(function(menu) {
        menu.translations = translationsByMenu[menu.menuId] || {};
      });


  const branchMenuSettings =
    menuManagementReadObjects_(branchMenuSheet)
      .filter(function(item) {
        return menuIds.has(String(item.menu_id || '').trim());
      })
      .map(function(item) {
        return {
          branchMenuId: String(item.branch_menu_id || ''),
          branchId: String(item.branch_id || ''),
          menuId: String(item.menu_id || ''),
          sellingPrice:
            item.selling_price === ''
              ? ''
              : Number(item.selling_price),
          saleStatus: String(item.sale_status || ''),
          availabilityStatus:
            String(item.availability_status || ''),
          stockTrackingEnabled:
            menuManagementIsActive_(
              item.stock_tracking_enabled
            ),
          updatedAt:
            menuManagementFormatDate_(item.updated_at),
          updatedBy: String(item.updated_by || '')
        };
      });

  return {
    success: true,
    restaurantId: restaurantId,
    menus: menus,
    categories: categories,
    branches: branches,
    translations: translations,
    branchMenuSettings: branchMenuSettings,
    languages: MENU_MANAGEMENT_CONFIG.LANGUAGES.slice()
  };
}


/**
 * เพิ่มหรือแก้ไขรายการอาหาร
 *
 * formData:
 * {
 *   menuId,
 *   categoryId,
 *   menuName,
 *   description,
 *   imageUrl,
 *   basePrice,
 *   sortOrder,
 *   isActive,
 *   translations: [
 *     {
 *       languageCode,
 *       name,
 *       description
 *     }
 *   ]
 * }
 */
function saveMenuForSession(token, formData) {
  if (!formData || typeof formData !== 'object') {
    throw new Error('ไม่พบข้อมูลรายการอาหาร');
  }

  const menuId = menuManagementCleanText_(
    formData.menuId,
    100
  );

  const permission = menuId
    ? 'MENU_EDIT'
    : 'MENU_CREATE';

  requireUserPermission(token, permission);

  const session = authFindAndValidateSession_(token);

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  const categoryId = menuManagementCleanText_(
    formData.categoryId,
    100
  );

  const menuName = menuManagementCleanText_(
    formData.menuName,
    200
  );

  const description = menuManagementCleanText_(
    formData.description,
    2000
  );

  const imageUrl = menuManagementCleanText_(
    formData.imageUrl,
    2000
  );

  const basePrice = Number(formData.basePrice);

  const sortOrder =
    formData.sortOrder === '' ||
    formData.sortOrder === null ||
    formData.sortOrder === undefined
      ? 0
      : Number(formData.sortOrder);

  const isActive =
    formData.isActive === undefined
      ? true
      : menuManagementIsActive_(formData.isActive);

  if (!menuName) {
    throw new Error('กรุณากรอกชื่อรายการอาหาร');
  }

  if (!Number.isFinite(basePrice) || basePrice < 0) {
    throw new Error(
      'ราคาพื้นฐานต้องเป็นตัวเลขตั้งแต่ 0 บาทขึ้นไป'
    );
  }

  if (
    !Number.isFinite(sortOrder) ||
    sortOrder < 0 ||
    sortOrder > 999999
  ) {
    throw new Error('ลำดับการแสดงผลไม่ถูกต้อง');
  }

  if (
    imageUrl &&
    !/^https?:\/\/\S+$/i.test(imageUrl)
  ) {
    throw new Error(
      'URL รูปภาพต้องขึ้นต้นด้วย http:// หรือ https://'
    );
  }

  const translations =
    menuManagementNormalizeTranslations_(
      formData.translations
    );

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    requireUserPermission(token, permission);

    const latestSession =
      authFindAndValidateSession_(token);

    if (
      String(latestSession.user.restaurantId || '').trim() !==
      restaurantId
    ) {
      throw new Error(
        'ข้อมูล Session เปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่'
      );
    }

    const ss = getCategoryManagementSpreadsheet_();

    const menuSheet = menuManagementGetSheet_(
      ss,
      'Menus',
      MENU_MANAGEMENT_CONFIG.MENU_HEADERS
    );

    const categorySheet = menuManagementGetSheet_(
      ss,
      'Categories',
      MENU_MANAGEMENT_CONFIG.CATEGORY_HEADERS
    );

    const translationSheet =
      menuManagementEnsureTranslationSheet_(ss);

    if (categoryId) {
      const categoryExists =
        menuManagementReadObjects_(categorySheet)
          .some(function(item) {
            return (
              String(item.category_id || '').trim() ===
                categoryId &&
              String(item.restaurant_id || '').trim() ===
                restaurantId
            );
          });

      if (!categoryExists) {
        throw new Error(
          'ไม่พบหมวดหมู่นี้ในร้านอาหารของคุณ'
        );
      }
    }

    const headers = menuManagementHeaders_(menuSheet);

    const rows =
      menuManagementReadObjectsWithRows_(menuSheet);

    const now = new Date();

    let target = null;

    if (menuId) {
      target = rows.find(function(entry) {
        return (
          String(entry.object.menu_id || '').trim() ===
            menuId &&
          String(entry.object.restaurant_id || '').trim() ===
            restaurantId
        );
      });

      if (!target) {
        throw new Error(
          'ไม่พบรายการอาหารที่ต้องการแก้ไข'
        );
      }
    }

    const savedMenuId =
      menuId || menuManagementCreateId_();

    const record = target
      ? target.object
      : {};

    record.menu_id = savedMenuId;
    record.restaurant_id = restaurantId;
    record.category_id = categoryId;
    record.menu_name = menuName;
    record.description = description;
    record.image_url = imageUrl;
    record.base_price = basePrice;
    record.is_active = isActive;
    record.sort_order = sortOrder;

    record.created_at = target
      ? record.created_at
      : now;

    record.updated_at = now;

    const outputRow = headers.map(function(header) {
      return record[header] === undefined
        ? ''
        : record[header];
    });

    if (target) {
      menuSheet.getRange(
        target.rowNumber,
        1,
        1,
        headers.length
      ).setValues([outputRow]);
    } else {
      menuSheet.appendRow(outputRow);
    }

    menuManagementSaveTranslations_(
      translationSheet,
      restaurantId,
      savedMenuId,
      translations,
      session.user.username || session.user.userId,
      now
    );

    SpreadsheetApp.flush();

    return {
      success: true,
      menuId: savedMenuId,
      message: menuId
        ? 'บันทึกการแก้ไขรายการอาหารเรียบร้อยแล้ว'
        : 'เพิ่มรายการอาหารเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * ลบรายการอาหาร
 *
 * จะลบได้เฉพาะเมื่อไม่มีชีตอื่นอ้างอิง menu_id
 * ป้องกันการลบข้อมูลที่มีประวัติการใช้งาน
 */

/**
 * ลบรายการอาหารและรูปภาพจาก Google Drive
 *
 * เงื่อนไข:
 * 1. ตรวจสอบสิทธิ์และเจ้าของร้าน
 * 2. ตรวจสอบข้อมูลที่อ้างอิง menu_id
 * 3. ลบข้อมูลเมนูและคำแปล
 * 4. ตรวจสอบว่ารูปภาพยังถูกใช้โดยเมนูอื่นหรือไม่
 * 5. ลบรูปจาก Google Drive ทันทีเมื่อไม่มีการใช้งาน
 */
function deleteMenuForSession(token, menuId) {
  requireUserPermission(token, 'MENU_DELETE');

  menuId = menuManagementCleanText_(menuId, 100);

  if (!menuId) {
    throw new Error('ไม่พบรหัสรายการอาหาร');
  }

  const session = authFindAndValidateSession_(token);

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    requireUserPermission(token, 'MENU_DELETE');

    const latestSession = authFindAndValidateSession_(token);

    if (
      String(latestSession.user.restaurantId || '').trim() !==
      restaurantId
    ) {
      throw new Error(
        'ข้อมูล Session เปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่'
      );
    }

    const ss = getCategoryManagementSpreadsheet_();

    const menuSheet = menuManagementGetSheet_(
      ss,
      'Menus',
      MENU_MANAGEMENT_CONFIG.MENU_HEADERS
    );

    const rows = menuManagementReadObjectsWithRows_(menuSheet);

    const target = rows.find(function(entry) {
      return (
        String(entry.object.menu_id || '').trim() === menuId &&
        String(entry.object.restaurant_id || '').trim() === restaurantId
      );
    });

    if (!target) {
      throw new Error('ไม่พบรายการอาหารที่ต้องการลบ');
    }

    // เก็บ URL รูปภาพไว้ก่อนลบข้อมูลเมนู
    const imageUrl = String(
      target.object.image_url || ''
    ).trim();

    // ตรวจสอบข้อมูลที่อ้างอิง menu_id
    const references = menuManagementFindReferences_(ss, menuId);

    if (references.length) {
      const detail = references.map(function(item) {
        return item.sheetName + ' (' + item.count + ' รายการ)';
      }).join(', ');

      throw new Error(
        'ไม่สามารถลบรายการอาหารนี้ได้ เนื่องจากยังมีข้อมูลเชื่อมโยงอยู่: ' +
        detail +
        ' กรุณาจัดการข้อมูลที่เชื่อมโยงก่อน'
      );
    }

    // ลบข้อมูลเมนู
    menuSheet.deleteRow(target.rowNumber);

    // ลบคำแปล
    const translationSheet = ss.getSheetByName(
      MENU_MANAGEMENT_CONFIG.TRANSLATION_SHEET
    );

    if (translationSheet) {
      menuManagementDeleteTranslations_(
        translationSheet,
        restaurantId,
        menuId
      );
    }

    SpreadsheetApp.flush();

    // ลบรูปภาพเมื่อไม่มีเมนูอื่นใช้งาน
    let imageResult = {
      deleted: true,
      skipped: true,
      message: 'รายการนี้ไม่มีรูปภาพ'
    };

    if (imageUrl) {
      try {
        imageResult = menuImageDeleteIfUnused_(
          ss,
          restaurantId,
          menuId,
          imageUrl
        );
      } catch (error) {
        imageResult = {
          deleted: false,
          skipped: false,
          message: error.message || String(error)
        };
      }
    }

    let message = 'ลบรายการอาหารเรียบร้อยแล้ว';

    if (imageResult.deleted && !imageResult.skipped) {
      message += ' และลบรูปภาพจาก Google Drive แล้ว';
    } else if (imageResult.skipped) {
      message += ' โดยรูปภาพยังคงอยู่เนื่องจากมีเมนูอื่นใช้งานร่วมกัน';
    } else {
      message +=
        ' แต่ไม่สามารถลบรูปภาพจาก Google Drive ได้: ' +
        imageResult.message;
    }

    return {
      success: true,
      menuDeleted: true,
      imageDeleted: imageResult.deleted,
      imageSkipped: imageResult.skipped,
      message: message
    };

  } finally {
    lock.releaseLock();
  }
}



/**
 * ค้นหาชีตอื่นที่มีคอลัมน์ menu_id
 */
function menuManagementFindReferences_(ss, menuId) {
  const references = [];

  ss.getSheets().forEach(function(sh) {
    const sheetName = sh.getName();

    if (
      sheetName === 'Menus' ||
      sheetName ===
        MENU_MANAGEMENT_CONFIG.TRANSLATION_SHEET ||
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

    const menuCol = headers.indexOf('menu_id');

    if (menuCol < 0) {
      return;
    }

    const values = sh.getRange(
      2,
      menuCol + 1,
      sh.getLastRow() - 1,
      1
    ).getDisplayValues();

    const count = values.filter(function(row) {
      return String(row[0] || '').trim() === menuId;
    }).length;

    if (count > 0) {
      references.push({
        sheetName: sheetName,
        count: count
      });
    }
  });

  return references;
}


/* =====================================
 * TRANSLATION HELPERS
 * ===================================== */


function menuManagementNormalizeTranslations_(input) {
  if (input === undefined || input === null) {
    return [];
  }

  let items = [];

  // รองรับรูปแบบ Object: { en: {}, lo: {}, zh: {} }
  if (
    !Array.isArray(input) &&
    typeof input === 'object'
  ) {
    items = Object.keys(input).map(function(languageCode) {
      const item = input[languageCode] || {};

      return {
        languageCode: languageCode,
        name: item.name || '',
        description: item.description || ''
      };
    });
  } else if (Array.isArray(input)) {
    // รองรับรูปแบบ Array เดิมด้วย
    items = input;
  } else {
    throw new Error('รูปแบบข้อมูลคำแปลไม่ถูกต้อง');
  }

  const result = [];
  const seen = {};

  items.forEach(function(item) {
    if (!item || typeof item !== 'object') {
      return;
    }

    const languageCode = menuManagementCleanText_(
      item.languageCode,
      5
    ).toLowerCase();

    if (
      MENU_MANAGEMENT_CONFIG.LANGUAGES.indexOf(
        languageCode
      ) < 0
    ) {
      return;
    }

    if (seen[languageCode]) {
      throw new Error('พบรหัสภาษาซ้ำ: ' + languageCode);
    }

    seen[languageCode] = true;

    result.push({
      languageCode: languageCode,
      name: menuManagementCleanText_(item.name, 200),
      description: menuManagementCleanText_(
        item.description,
        2000
      )
    });
  });

  return result;
}



function menuManagementSaveTranslations_(
  sheet,
  restaurantId,
  menuId,
  translations,
  updatedBy,
  now
) {
  const headers = menuManagementHeaders_(sheet);

  const rows =
    menuManagementReadObjectsWithRows_(sheet);

  translations.forEach(function(translation) {
    const target = rows.find(function(entry) {
      return (
        String(entry.object.restaurant_id || '') ===
          restaurantId &&
        String(entry.object.entity_type || '')
          .toLowerCase() === 'menu' &&
        String(entry.object.entity_id || '') ===
          menuId &&
        String(entry.object.language_code || '')
          .toLowerCase() === translation.languageCode
      );
    });

    const record = target
      ? target.object
      : {};

    record.translation_id = target
      ? record.translation_id
      : menuManagementCreateTranslationId_();

    record.restaurant_id = restaurantId;
    record.entity_type = 'menu';
    record.entity_id = menuId;
    record.language_code = translation.languageCode;
    record.translated_name = translation.name;
    record.translated_description =
      translation.description;
    record.updated_at = now;
    record.updated_by = updatedBy || '';

    const outputRow = headers.map(function(header) {
      return record[header] === undefined
        ? ''
        : record[header];
    });

    if (target) {
      sheet.getRange(
        target.rowNumber,
        1,
        1,
        headers.length
      ).setValues([outputRow]);
    } else {
      sheet.appendRow(outputRow);
    }
  });
}


function menuManagementDeleteTranslations_(
  sheet,
  restaurantId,
  menuId
) {
  const rows =
    menuManagementReadObjectsWithRows_(sheet);

  const targetRows = rows.filter(function(entry) {
    return (
      String(entry.object.restaurant_id || '') ===
        restaurantId &&
      String(entry.object.entity_type || '')
        .toLowerCase() === 'menu' &&
      String(entry.object.entity_id || '') === menuId
    );
  });

  targetRows.reverse().forEach(function(entry) {
    sheet.deleteRow(entry.rowNumber);
  });
}


function menuManagementEnsureTranslationSheet_(ss) {
  let sheet = ss.getSheetByName(
    MENU_MANAGEMENT_CONFIG.TRANSLATION_SHEET
  );

  if (!sheet) {
    sheet = ss.insertSheet(
      MENU_MANAGEMENT_CONFIG.TRANSLATION_SHEET
    );

    sheet.getRange(
      1,
      1,
      1,
      MENU_MANAGEMENT_CONFIG.TRANSLATION_HEADERS.length
    ).setValues([
      MENU_MANAGEMENT_CONFIG.TRANSLATION_HEADERS
    ]);

    sheet.setFrozenRows(1);
  }

  const headers = menuManagementHeaders_(sheet);

  const missing =
    MENU_MANAGEMENT_CONFIG.TRANSLATION_HEADERS.filter(
      function(name) {
        return headers.indexOf(name) < 0;
      }
    );

  if (missing.length) {
    throw new Error(
      'หัวตารางชีต MenuTranslations ไม่ครบ: ' +
      missing.join(', ')
    );
  }

  return sheet;
}


/* =====================================
 * SHEET AND DATA HELPERS
 * ===================================== */

function menuManagementGetSheet_(
  ss,
  sheetName,
  requiredHeaders
) {
  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error(
      'ไม่พบชีต ' + sheetName + ' ในฐานข้อมูล'
    );
  }

  const headers = menuManagementHeaders_(sheet);

  const missing = requiredHeaders.filter(
    function(name) {
      return headers.indexOf(name) < 0;
    }
  );

  if (missing.length) {
    throw new Error(
      'หัวตารางชีต ' + sheetName + ' ไม่ครบ: ' +
      missing.join(', ')
    );
  }

  return sheet;
}


function menuManagementHeaders_(sheet) {
  if (sheet.getLastColumn() < 1) {
    throw new Error(
      'ชีต ' + sheet.getName() +
      ' ไม่มีหัวตาราง'
    );
  }

  return sheet.getRange(
    1,
    1,
    1,
    sheet.getLastColumn()
  ).getDisplayValues()[0];
}


function menuManagementReadObjects_(sheet) {
  return menuManagementReadObjectsWithRows_(
    sheet
  ).map(function(entry) {
    return entry.object;
  });
}


function menuManagementReadObjectsWithRows_(sheet) {
  const headers = menuManagementHeaders_(sheet);

  if (sheet.getLastRow() < 2) {
    return [];
  }

  const values = sheet.getRange(
    2,
    1,
    sheet.getLastRow() - 1,
    headers.length
  ).getValues();

  return values.map(function(row, index) {
    const object = {};

    headers.forEach(function(header, columnIndex) {
      object[header] = row[columnIndex];
    });

    return {
      rowNumber: index + 2,
      object: object
    };
  });
}


function menuManagementCleanText_(
  value,
  maxLength
) {
  return String(
    value === undefined || value === null
      ? ''
      : value
  ).trim().substring(0, maxLength);
}


function menuManagementIsActive_(value) {
  const text = String(value)
    .trim()
    .toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'เปิดใช้งาน'
  );
}


function menuManagementFormatDate_(value) {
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


function menuManagementCreateId_() {
  return 'MNU_' +
    Utilities.getUuid()
      .replace(/-/g, '')
      .substring(0, 12)
      .toUpperCase();
}


function menuManagementCreateTranslationId_() {
  return 'TRN_' +
    Utilities.getUuid()
      .replace(/-/g, '')
      .substring(0, 12)
      .toUpperCase();
}
