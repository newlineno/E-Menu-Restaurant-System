/**
 * E-MENU — MENU OPTIONS & BRANCH MENU SETTINGS
 * Stage 3.7.2
 *
 * ใช้ชีตเดิม:
 * Modifiers
 * ModifierOptions
 * MenuModifiers
 * BranchMenuSettings
 *
 * ไม่แก้ไข MenuManagement.gs เดิม
 */

const MENU_OPTIONS_CONFIG = Object.freeze({
  MODIFIER_HEADERS: [
    'modifier_id',
    'restaurant_id',
    'modifier_name',
    'selection_type',
    'is_required',
    'min_select',
    'max_select',
    'is_active',
    'created_at',
    'updated_at'
  ],

  OPTION_HEADERS: [
    'option_id',
    'modifier_id',
    'option_name',
    'price_delta',
    'cost_delta',
    'is_active',
    'sort_order',
    'created_at',
    'updated_at'
  ],

  MENU_MODIFIER_HEADERS: [
    'menu_modifier_id',
    'menu_id',
    'modifier_id',
    'sort_order',
    'is_active'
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
  ]
});


/* =====================================================
   DATA ACCESS
===================================================== */

function menuOptionsGetSpreadsheet_() {
  return getCategoryManagementSpreadsheet_();
}


function menuOptionsGetSheet_(ss, name, requiredHeaders) {
  const sheet = ss.getSheetByName(name);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + name + ' กรุณาตรวจสอบการติดตั้งฐานข้อมูล');
  }

  if (sheet.getLastColumn() < 1) {
    throw new Error('ชีต ' + name + ' ไม่มีหัวตาราง');
  }

  const headers = sheet
    .getRange(1, 1, 1, sheet.getLastColumn())
    .getDisplayValues()[0];

  const missing = requiredHeaders.filter(function(header) {
    return headers.indexOf(header) < 0;
  });

  if (missing.length) {
    throw new Error(
      'หัวตารางชีต ' + name + ' ไม่ครบ: ' + missing.join(', ')
    );
  }

  return {
    sheet: sheet,
    headers: headers
  };
}


function menuOptionsRead_(sheet, headers) {
  if (sheet.getLastRow() < 2) return [];

  const values = sheet.getRange(
    2,
    1,
    sheet.getLastRow() - 1,
    headers.length
  ).getValues();

  return values.map(function(row, index) {
    const item = { _row: index + 2 };

    headers.forEach(function(header, column) {
      item[header] = row[column];
    });

    return item;
  });
}


function menuOptionsWrite_(sheet, headers, rowNumber, record) {
  const existing = rowNumber
    ? sheet.getRange(rowNumber, 1, 1, headers.length).getValues()[0]
    : [];

  const output = headers.map(function(header, index) {
    if (Object.prototype.hasOwnProperty.call(record, header)) {
      return record[header];
    }

    // คงค่าคอลัมน์เพิ่มเติมที่ไม่ได้อยู่ใน record เดิมไว้
    return rowNumber ? existing[index] : '';
  });

  if (rowNumber) {
    sheet.getRange(rowNumber, 1, 1, headers.length)
      .setValues([output]);
  } else {
    sheet.appendRow(output);
  }
}


function menuOptionsText_(value, maxLength) {
  return String(value === undefined || value === null ? '' : value)
    .trim()
    .substring(0, maxLength || 200);
}


function menuOptionsId_(prefix) {
  return prefix + '_' +
    Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase();
}


function menuOptionsIsActive_(value) {
  return value === true ||
    String(value).toUpperCase() === 'TRUE' ||
    String(value).toUpperCase() === 'ACTIVE' ||
    String(value) === '1';
}


function menuOptionsGetSession_(token, permission) {
  requireUserPermission(token, permission);

  const session = authFindAndValidateSession_(token);
  const restaurantId = menuOptionsText_(
    session.user.restaurantId,
    100
  );

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  return {
    session: session,
    restaurantId: restaurantId,
    userId: menuOptionsText_(
      session.user.userId || session.user.username,
      100
    )
  };
}


/* =====================================================
   LOAD DATA
===================================================== */

function getMenuOptionsAndBranchData(token) {
  const auth = menuOptionsGetSession_(token, 'MENU_VIEW');
  const ss = menuOptionsGetSpreadsheet_();

  const modifierData = menuOptionsGetSheet_(
    ss,
    'Modifiers',
    MENU_OPTIONS_CONFIG.MODIFIER_HEADERS
  );

  const optionData = menuOptionsGetSheet_(
    ss,
    'ModifierOptions',
    MENU_OPTIONS_CONFIG.OPTION_HEADERS
  );

  const linkData = menuOptionsGetSheet_(
    ss,
    'MenuModifiers',
    MENU_OPTIONS_CONFIG.MENU_MODIFIER_HEADERS
  );

  const menuData = menuOptionsGetSheet_(
    ss,
    'Menus',
    ['menu_id', 'restaurant_id', 'menu_name', 'base_price', 'is_active']
  );

  const branchData = menuOptionsGetSheet_(
    ss,
    'Branches',
    ['branch_id', 'restaurant_id', 'branch_name', 'status']
  );

  const branchMenuData = menuOptionsGetSheet_(
    ss,
    'BranchMenuSettings',
    MENU_OPTIONS_CONFIG.BRANCH_MENU_HEADERS
  );

  const restaurantId = auth.restaurantId;

  const menus = menuOptionsRead_(
    menuData.sheet,
    menuData.headers
  ).filter(function(row) {
    return String(row.restaurant_id) === restaurantId;
  }).map(function(row) {
    return {
      menuId: String(row.menu_id),
      menuName: String(row.menu_name || ''),
      basePrice: Number(row.base_price || 0),
      isActive: menuOptionsIsActive_(row.is_active)
    };
  });

  const branches = menuOptionsRead_(
    branchData.sheet,
    branchData.headers
  ).filter(function(row) {
    return String(row.restaurant_id) === restaurantId &&
      String(row.status || '').toUpperCase() !== 'INACTIVE';
  }).map(function(row) {
    return {
      branchId: String(row.branch_id),
      branchName: String(row.branch_name || ''),
      status: String(row.status || '')
    };
  });

  const menuIds = new Set(menus.map(function(item) {
    return item.menuId;
  }));

  const modifiers = menuOptionsRead_(
    modifierData.sheet,
    modifierData.headers
  ).filter(function(row) {
    return String(row.restaurant_id) === restaurantId;
  }).map(function(row) {
    return {
      modifierId: String(row.modifier_id),
      modifierName: String(row.modifier_name || ''),
      selectionType: String(row.selection_type || 'SINGLE'),
      isRequired: menuOptionsIsActive_(row.is_required),
      minSelect: Number(row.min_select || 0),
      maxSelect: Number(row.max_select || 1),
      isActive: menuOptionsIsActive_(row.is_active)
    };
  });

  const modifierIds = new Set(modifiers.map(function(item) {
    return item.modifierId;
  }));

  const options = menuOptionsRead_(
    optionData.sheet,
    optionData.headers
  ).filter(function(row) {
    return modifierIds.has(String(row.modifier_id));
  }).map(function(row) {
    return {
      optionId: String(row.option_id),
      modifierId: String(row.modifier_id),
      optionName: String(row.option_name || ''),
      priceDelta: Number(row.price_delta || 0),
      costDelta: Number(row.cost_delta || 0),
      isActive: menuOptionsIsActive_(row.is_active),
      sortOrder: Number(row.sort_order || 0)
    };
  });

  const links = menuOptionsRead_(
    linkData.sheet,
    linkData.headers
  ).filter(function(row) {
    return menuIds.has(String(row.menu_id)) &&
      modifierIds.has(String(row.modifier_id));
  }).map(function(row) {
    return {
      menuModifierId: String(row.menu_modifier_id),
      menuId: String(row.menu_id),
      modifierId: String(row.modifier_id),
      sortOrder: Number(row.sort_order || 0),
      isActive: menuOptionsIsActive_(row.is_active)
    };
  });

  const branchSettings = menuOptionsRead_(
    branchMenuData.sheet,
    branchMenuData.headers
  ).filter(function(row) {
    return menuIds.has(String(row.menu_id)) &&
      branches.some(function(branch) {
        return branch.branchId === String(row.branch_id);
      });
  }).map(function(row) {
    return {
      branchMenuId: String(row.branch_menu_id),
      branchId: String(row.branch_id),
      menuId: String(row.menu_id),
      sellingPrice: row.selling_price === ''
        ? ''
        : Number(row.selling_price),
      saleStatus: String(row.sale_status || 'ENABLED'),
      availabilityStatus: String(
        row.availability_status || 'AVAILABLE'
      ),
      stockTrackingEnabled: menuOptionsIsActive_(
        row.stock_tracking_enabled
      )
    };
  });

  return {
    success: true,
    menus: menus,
    branches: branches,
    modifiers: modifiers,
    options: options,
    menuModifiers: links,
    branchMenuSettings: branchSettings
  };
}


/* =====================================================
   SAVE MODIFIER GROUP
===================================================== */

function saveModifierGroupForSession(token, formData) {
  const auth = menuOptionsGetSession_(token, 'MODIFIER_EDIT');

  if (!formData || typeof formData !== 'object') {
    throw new Error('ข้อมูลกลุ่มตัวเลือกไม่ถูกต้อง');
  }

  const modifierId = menuOptionsText_(formData.modifierId, 100);
  const modifierName = menuOptionsText_(formData.modifierName, 150);
  const selectionType = menuOptionsText_(
    formData.selectionType || 'SINGLE',
    20
  ).toUpperCase();

  const isRequired = formData.isRequired === true;
  const minSelect = Number(formData.minSelect || 0);
  const maxSelect = Number(formData.maxSelect || 1);

  if (!modifierName) {
    throw new Error('กรุณากรอกชื่อกลุ่มตัวเลือก');
  }

  if (!['SINGLE', 'MULTIPLE'].includes(selectionType)) {
    throw new Error('รูปแบบการเลือกไม่ถูกต้อง');
  }

  if (
    !Number.isInteger(minSelect) ||
    !Number.isInteger(maxSelect) ||
    minSelect < 0 ||
    maxSelect < 1 ||
    minSelect > maxSelect ||
    maxSelect > 50
  ) {
    throw new Error('จำนวนตัวเลือกขั้นต่ำหรือสูงสุดไม่ถูกต้อง');
  }

  if (selectionType === 'SINGLE' && maxSelect !== 1) {
    throw new Error('ตัวเลือกแบบเลือกหนึ่งรายการต้องกำหนดจำนวนสูงสุดเป็น 1');
  }

  if (!Array.isArray(formData.options) || !formData.options.length) {
    throw new Error('กรุณาเพิ่มตัวเลือกอย่างน้อย 1 รายการ');
  }

  const options = formData.options.map(function(item, index) {
    if (!item || typeof item !== 'object') {
      throw new Error('ข้อมูลตัวเลือกในรายการที่ ' + (index + 1) + ' ไม่ถูกต้อง');
    }

    const optionId = menuOptionsText_(item.optionId, 100);
    const name = menuOptionsText_(item.optionName, 150);
    const price = Number(item.priceDelta || 0);
    const cost = Number(item.costDelta || 0);

    if (!name) {
      throw new Error('กรุณากรอกชื่อตัวเลือกในรายการที่ ' + (index + 1));
    }

    if (!Number.isFinite(price) || price < 0) {
      throw new Error('ราคาเพิ่มเติมต้องเป็นตัวเลขตั้งแต่ 0 บาทขึ้นไป');
    }

    if (!Number.isFinite(cost) || cost < 0) {
      throw new Error('ต้นทุนเพิ่มเติมต้องเป็นตัวเลขตั้งแต่ 0 บาทขึ้นไป');
    }

    return {
      optionId: optionId,
      optionName: name,
      priceDelta: price,
      costDelta: cost,
      isActive: item.isActive !== false,
      sortOrder: index + 1
    };
  });

  const menuIds = Array.isArray(formData.menuIds)
    ? formData.menuIds.map(function(id) {
        return menuOptionsText_(id, 100);
      }).filter(Boolean)
    : [];

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = menuOptionsGetSpreadsheet_();

    const modifierData = menuOptionsGetSheet_(
      ss, 'Modifiers', MENU_OPTIONS_CONFIG.MODIFIER_HEADERS
    );

    const optionData = menuOptionsGetSheet_(
      ss, 'ModifierOptions', MENU_OPTIONS_CONFIG.OPTION_HEADERS
    );

    const linkData = menuOptionsGetSheet_(
      ss, 'MenuModifiers', MENU_OPTIONS_CONFIG.MENU_MODIFIER_HEADERS
    );

    const menuData = menuOptionsGetSheet_(
      ss, 'Menus',
      ['menu_id', 'restaurant_id']
    );

    const menus = menuOptionsRead_(
      menuData.sheet,
      menuData.headers
    ).filter(function(row) {
      return String(row.restaurant_id) === auth.restaurantId;
    });

    menuIds.forEach(function(id) {
      if (!menus.some(function(menu) {
        return String(menu.menu_id) === id;
      })) {
        throw new Error('พบรายการเมนูที่ไม่ได้อยู่ในร้านนี้');
      }
    });

    const allModifiers = menuOptionsRead_(
      modifierData.sheet,
      modifierData.headers
    );

    let oldModifier = null;

    if (modifierId) {
      oldModifier = allModifiers.find(function(row) {
        return String(row.modifier_id) === modifierId &&
          String(row.restaurant_id) === auth.restaurantId;
      });

      if (!oldModifier) {
        throw new Error('ไม่พบกลุ่มตัวเลือกที่ต้องการแก้ไข');
      }
    }

    const now = new Date();
    const savedId = modifierId || menuOptionsId_('MOD');

    // ตรวจสอบ option_id ทั้งหมดก่อนเริ่มเขียนข้อมูล
    const existingOptionsBeforeSave = menuOptionsRead_(
      optionData.sheet,
      optionData.headers
    ).filter(function(row) {
      return String(row.modifier_id) === savedId;
    });

    const allowedOptionIds = new Set(existingOptionsBeforeSave.map(function(row) {
      return String(row.option_id);
    }));

    const seenOptionIds = new Set();

    options.forEach(function(item) {
      if (!item.optionId) return;

      if (seenOptionIds.has(item.optionId)) {
        throw new Error('พบรหัสตัวเลือกซ้ำกันในแบบฟอร์ม');
      }

      if (!allowedOptionIds.has(item.optionId)) {
        throw new Error('พบตัวเลือกที่ไม่ได้อยู่ในกลุ่มนี้ กรุณาโหลดหน้าใหม่');
      }

      seenOptionIds.add(item.optionId);
    });

    const modifierRecord = {
      modifier_id: savedId,
      restaurant_id: auth.restaurantId,
      modifier_name: modifierName,
      selection_type: selectionType,
      is_required: isRequired,
      min_select: minSelect,
      max_select: maxSelect,
      is_active: formData.isActive !== false,
      created_at: oldModifier ? oldModifier.created_at : now,
      updated_at: now
    };

    menuOptionsWrite_(
      modifierData.sheet,
      modifierData.headers,
      oldModifier ? oldModifier._row : 0,
      modifierRecord
    );

    // ปรับปรุง Option โดยคง option_id เดิมไว้เสมอ
    // เพื่อไม่ให้ BranchModifierSettings และ OrderItemModifiers
    // สูญเสียความสัมพันธ์กับข้อมูลเดิม
    const oldOptions = existingOptionsBeforeSave;

    const oldOptionsById = {};
    oldOptions.forEach(function(row) {
      oldOptionsById[String(row.option_id)] = row;
    });

    const submittedOptionIds = new Set();

    options.forEach(function(item) {
      const oldOption = item.optionId
        ? oldOptionsById[item.optionId]
        : null;

      if (item.optionId) {
        submittedOptionIds.add(item.optionId);
      }

      const optionRecord = {
        option_id: oldOption
          ? oldOption.option_id
          : menuOptionsId_('OPT'),
        modifier_id: savedId,
        option_name: item.optionName,
        price_delta: item.priceDelta,
        cost_delta: item.costDelta,
        is_active: item.isActive,
        sort_order: item.sortOrder,
        created_at: oldOption ? oldOption.created_at : now,
        updated_at: now
      };

      menuOptionsWrite_(
        optionData.sheet,
        optionData.headers,
        oldOption ? oldOption._row : 0,
        optionRecord
      );
    });

    // ตัวเลือกที่ผู้ใช้เอาออกจากแบบฟอร์มจะถูกปิดใช้งาน
    // ไม่ลบแถวจริง เพื่อรักษาประวัติคำสั่งซื้อและการตั้งค่ารายสาขา
    oldOptions.forEach(function(row) {
      if (!submittedOptionIds.has(String(row.option_id))) {
        const inactiveRecord = {};

        optionData.headers.forEach(function(header) {
          inactiveRecord[header] = row[header];
        });

        inactiveRecord.is_active = false;
        inactiveRecord.updated_at = now;

        menuOptionsWrite_(
          optionData.sheet,
          optionData.headers,
          row._row,
          inactiveRecord
        );
      }
    });

    // แทนที่การผูกกลุ่มตัวเลือกกับเมนู
    const oldLinks = menuOptionsRead_(
      linkData.sheet,
      linkData.headers
    ).filter(function(row) {
      return String(row.modifier_id) === savedId &&
        menus.some(function(menu) {
          return String(menu.menu_id) === String(row.menu_id);
        });
    });

    oldLinks.reverse().forEach(function(row) {
      linkData.sheet.deleteRow(row._row);
    });

    menuIds.forEach(function(menuId, index) {
      menuOptionsWrite_(
        linkData.sheet,
        linkData.headers,
        0,
        {
          menu_modifier_id: menuOptionsId_('MM'),
          menu_id: menuId,
          modifier_id: savedId,
          sort_order: index + 1,
          is_active: true
        }
      );
    });

    SpreadsheetApp.flush();

    return {
      success: true,
      modifierId: savedId,
      message: modifierId
        ? 'บันทึกการแก้ไขกลุ่มตัวเลือกเรียบร้อยแล้ว'
        : 'เพิ่มกลุ่มตัวเลือกเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/* =====================================================
   DELETE MODIFIER GROUP
===================================================== */

function deleteModifierGroupForSession(token, modifierId) {
  const auth = menuOptionsGetSession_(token, 'MODIFIER_EDIT');

  modifierId = menuOptionsText_(modifierId, 100);

  if (!modifierId) {
    throw new Error('ไม่พบรหัสกลุ่มตัวเลือก');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = menuOptionsGetSpreadsheet_();

    const modifierData = menuOptionsGetSheet_(
      ss, 'Modifiers', MENU_OPTIONS_CONFIG.MODIFIER_HEADERS
    );

    const optionData = menuOptionsGetSheet_(
      ss, 'ModifierOptions', MENU_OPTIONS_CONFIG.OPTION_HEADERS
    );

    const linkData = menuOptionsGetSheet_(
      ss, 'MenuModifiers', MENU_OPTIONS_CONFIG.MENU_MODIFIER_HEADERS
    );

    const modifiers = menuOptionsRead_(
      modifierData.sheet,
      modifierData.headers
    );

    const target = modifiers.find(function(row) {
      return String(row.modifier_id) === modifierId &&
        String(row.restaurant_id) === auth.restaurantId;
    });

    if (!target) {
      throw new Error('ไม่พบกลุ่มตัวเลือกที่ต้องการลบ');
    }

    const options = menuOptionsRead_(
      optionData.sheet,
      optionData.headers
    ).filter(function(row) {
      return String(row.modifier_id) === modifierId;
    });

    const optionIds = new Set(options.map(function(row) {
      return String(row.option_id);
    }));

    // ป้องกันการลบตัวเลือกที่ถูกใช้ในประวัติคำสั่งซื้อ
    const orderModifierSheet = ss.getSheetByName('OrderItemModifiers');

    if (orderModifierSheet && orderModifierSheet.getLastRow() > 1) {
      const orderHeaders = orderModifierSheet.getRange(
        1, 1, 1, orderModifierSheet.getLastColumn()
      ).getDisplayValues()[0];

      const orderOptionCol = orderHeaders.indexOf('option_id');
      const orderModifierCol = orderHeaders.indexOf('modifier_id');

      if (orderOptionCol >= 0 || orderModifierCol >= 0) {
        const orderValues = orderModifierSheet.getRange(
          2, 1,
          orderModifierSheet.getLastRow() - 1,
          orderModifierSheet.getLastColumn()
        ).getDisplayValues();

        const isReferenced = orderValues.some(function(row) {
          const optionId = orderOptionCol >= 0
            ? String(row[orderOptionCol] || '')
            : '';
          const linkedModifierId = orderModifierCol >= 0
            ? String(row[orderModifierCol] || '')
            : '';

          return optionIds.has(optionId) ||
            linkedModifierId === modifierId;
        });

        if (isReferenced) {
          throw new Error(
            'กลุ่มตัวเลือกนี้ถูกใช้ในประวัติคำสั่งซื้อแล้ว จึงไม่สามารถลบถาวรได้ กรุณาแก้ไขกลุ่มและปิดใช้งานแทน'
          );
        }
      }
    }

    // ป้องกันลบตัวเลือกที่ถูกใช้ในการตั้งค่ารายสาขา
    const branchModifierSheet = ss.getSheetByName('BranchModifierSettings');

    if (branchModifierSheet && branchModifierSheet.getLastRow() > 1) {
      const headers = branchModifierSheet.getRange(
        1, 1, 1, branchModifierSheet.getLastColumn()
      ).getDisplayValues()[0];

      const optionCol = headers.indexOf('option_id');

      if (optionCol >= 0) {
        const values = branchModifierSheet.getRange(
          2, optionCol + 1,
          branchModifierSheet.getLastRow() - 1, 1
        ).getDisplayValues();

        if (values.some(function(row) {
          return optionIds.has(String(row[0]));
        })) {
          throw new Error(
            'กลุ่มตัวเลือกนี้มีการตั้งค่ารายสาขาอยู่ กรุณาจัดการข้อมูลสาขาก่อนลบ'
          );
        }
      }
    }

    const links = menuOptionsRead_(
      linkData.sheet,
      linkData.headers
    ).filter(function(row) {
      return String(row.modifier_id) === modifierId;
    });

    links.reverse().forEach(function(row) {
      linkData.sheet.deleteRow(row._row);
    });

    options.reverse().forEach(function(row) {
      optionData.sheet.deleteRow(row._row);
    });

    modifierData.sheet.deleteRow(target._row);

    SpreadsheetApp.flush();

    return {
      success: true,
      message: 'ลบกลุ่มตัวเลือกเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/* =====================================================
   SAVE BRANCH MENU SETTINGS
===================================================== */

function saveBranchMenuSettingForSession(token, formData) {
  const auth = menuOptionsGetSession_(token, 'MENU_EDIT');

  if (!formData || typeof formData !== 'object') {
    throw new Error('ข้อมูลการตั้งค่าเมนูไม่ถูกต้อง');
  }

  const branchId = menuOptionsText_(formData.branchId, 100);
  const menuId = menuOptionsText_(formData.menuId, 100);

  if (!branchId || !menuId) {
    throw new Error('กรุณาเลือกสาขาและรายการอาหาร');
  }

  const sellingPrice = formData.sellingPrice === '' ||
    formData.sellingPrice === null ||
    formData.sellingPrice === undefined
      ? ''
      : Number(formData.sellingPrice);

  if (
    sellingPrice !== '' &&
    (!Number.isFinite(sellingPrice) || sellingPrice < 0)
  ) {
    throw new Error('ราคาขายประจำสาขาไม่ถูกต้อง');
  }

  const saleStatus = menuOptionsText_(
    formData.saleStatus || 'ENABLED',
    20
  ).toUpperCase();

  const availabilityStatus = menuOptionsText_(
    formData.availabilityStatus || 'AVAILABLE',
    20
  ).toUpperCase();

  if (!['ENABLED', 'DISABLED'].includes(saleStatus)) {
    throw new Error('สถานะการขายไม่ถูกต้อง');
  }

  if (!['AVAILABLE', 'SOLD_OUT'].includes(availabilityStatus)) {
    throw new Error('สถานะสินค้าคงเหลือไม่ถูกต้อง');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = menuOptionsGetSpreadsheet_();

    const branchData = menuOptionsGetSheet_(
      ss, 'Branches',
      ['branch_id', 'restaurant_id']
    );

    const menuData = menuOptionsGetSheet_(
      ss, 'Menus',
      ['menu_id', 'restaurant_id']
    );

    const settingData = menuOptionsGetSheet_(
      ss,
      'BranchMenuSettings',
      MENU_OPTIONS_CONFIG.BRANCH_MENU_HEADERS
    );

    const branches = menuOptionsRead_(
      branchData.sheet,
      branchData.headers
    );

    const menus = menuOptionsRead_(
      menuData.sheet,
      menuData.headers
    );

    const branch = branches.find(function(row) {
      return String(row.branch_id) === branchId &&
        String(row.restaurant_id) === auth.restaurantId;
    });

    const menu = menus.find(function(row) {
      return String(row.menu_id) === menuId &&
        String(row.restaurant_id) === auth.restaurantId;
    });

    if (!branch) {
      throw new Error('ไม่พบสาขานี้ในร้านอาหารของคุณ');
    }

    if (!menu) {
      throw new Error('ไม่พบรายการอาหารนี้ในร้านอาหารของคุณ');
    }

    const settings = menuOptionsRead_(
      settingData.sheet,
      settingData.headers
    );

    const old = settings.find(function(row) {
      return String(row.branch_id) === branchId &&
        String(row.menu_id) === menuId;
    });

    const record = {
      branch_menu_id: old
        ? old.branch_menu_id
        : menuOptionsId_('BM'),
      branch_id: branchId,
      menu_id: menuId,
      selling_price: sellingPrice,
      sale_status: saleStatus,
      availability_status: availabilityStatus,
      stock_tracking_enabled: formData.stockTrackingEnabled === true,
      updated_at: new Date(),
      updated_by: auth.userId
    };

    menuOptionsWrite_(
      settingData.sheet,
      settingData.headers,
      old ? old._row : 0,
      record
    );

    SpreadsheetApp.flush();

    return {
      success: true,
      message: 'บันทึกการตั้งค่าเมนูประจำสาขาเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}