/**
 * E-MENU — RECIPE MANAGEMENT
 * Stage 4.3
 *
 * จัดการสูตรอาหารและเก็บประวัติสูตรแต่ละเวอร์ชัน
 * ใช้ชีต Recipes และ RecipeItems ที่มีอยู่แล้ว
 *
 * หมายเหตุ:
 * - การแก้สูตรจะสร้าง recipe_id ใหม่
 * - สูตรเดิมจะถูกเก็บไว้และเปลี่ยน is_active เป็น FALSE
 * - ไม่ลบประวัติสูตรเดิม
 * - ขั้นตอนนี้ยังไม่ตัดสต็อกอัตโนมัติ
 */

const RECIPE_MANAGEMENT_CONFIG = Object.freeze({
  RECIPE_HEADERS: [
    'recipe_id',
    'menu_id',
    'recipe_name',
    'yield_quantity',
    'yield_unit_id',
    'is_active',
    'created_at',
    'updated_at'
  ],

  ITEM_HEADERS: [
    'recipe_item_id',
    'recipe_id',
    'ingredient_id',
    'quantity_required',
    'unit_id',
    'waste_percent',
    'created_at'
  ],

  MENU_HEADERS: [
    'menu_id',
    'restaurant_id',
    'menu_name',
    'is_active'
  ],

  INGREDIENT_HEADERS: [
    'ingredient_id',
    'restaurant_id',
    'ingredient_name',
    'base_unit_id',
    'is_active'
  ],

  UNIT_HEADERS: [
    'unit_id',
    'unit_name',
    'unit_group',
    'base_unit_id',
    'conversion_factor',
    'is_active'
  ]
});


/**
 * โหลดข้อมูลสำหรับหน้าจัดการสูตรอาหาร
 */
function getRecipeManagementData(token) {
  const session = requireUserPermission(token, 'RECIPE_VIEW');
  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const recipeSheet = recipeManagementGetSheet_(
    ss,
    'Recipes',
    RECIPE_MANAGEMENT_CONFIG.RECIPE_HEADERS
  );

  const itemSheet = recipeManagementGetSheet_(
    ss,
    'RecipeItems',
    RECIPE_MANAGEMENT_CONFIG.ITEM_HEADERS
  );

  const menuSheet = recipeManagementGetSheet_(
    ss,
    'Menus',
    RECIPE_MANAGEMENT_CONFIG.MENU_HEADERS
  );

  const ingredientSheet = recipeManagementGetSheet_(
    ss,
    'Ingredients',
    RECIPE_MANAGEMENT_CONFIG.INGREDIENT_HEADERS
  );

  const unitSheet = recipeManagementGetSheet_(
    ss,
    'Units',
    RECIPE_MANAGEMENT_CONFIG.UNIT_HEADERS
  );

  const menus = recipeManagementRead_(menuSheet)
    .filter(function(row) {
      return String(row.restaurant_id || '') === restaurantId &&
        recipeManagementIsActive_(row.is_active);
    })
    .map(function(row) {
      return {
        menuId: String(row.menu_id || ''),
        menuName: String(row.menu_name || '')
      };
    })
    .sort(function(a, b) {
      return a.menuName.localeCompare(b.menuName, 'th');
    });

  const ingredients = recipeManagementRead_(ingredientSheet)
    .filter(function(row) {
      return String(row.restaurant_id || '') === restaurantId &&
        recipeManagementIsActive_(row.is_active);
    })
    .map(function(row) {
      return {
        ingredientId: String(row.ingredient_id || ''),
        ingredientName: String(row.ingredient_name || ''),
        baseUnitId: String(row.base_unit_id || '')
      };
    })
    .sort(function(a, b) {
      return a.ingredientName.localeCompare(b.ingredientName, 'th');
    });

  const units = recipeManagementRead_(unitSheet)
    .filter(function(row) {
      return recipeManagementIsActive_(row.is_active);
    })
    .map(function(row) {
      return {
        unitId: String(row.unit_id || ''),
        unitName: String(row.unit_name || ''),
        unitGroup: String(row.unit_group || ''),
        baseUnitId: String(row.base_unit_id || ''),
        conversionFactor: Number(row.conversion_factor || 1)
      };
    });

  const menuIds = {};
  menus.forEach(function(menu) {
    menuIds[menu.menuId] = true;
  });

  const recipeRows = recipeManagementRead_(recipeSheet)
    .filter(function(row) {
      return menuIds[String(row.menu_id || '')];
    });

  const itemRows = recipeManagementRead_(itemSheet);

  const recipes = recipeRows.map(function(row) {
    const recipeId = String(row.recipe_id || '');
    const menu = menus.find(function(item) {
      return item.menuId === String(row.menu_id || '');
    });

    const items = itemRows
      .filter(function(item) {
        return String(item.recipe_id || '') === recipeId;
      })
      .map(function(item) {
        const ingredient = ingredients.find(function(x) {
          return x.ingredientId === String(item.ingredient_id || '');
        });

        const unit = units.find(function(x) {
          return x.unitId === String(item.unit_id || '');
        });

        return {
          ingredientId: String(item.ingredient_id || ''),
          ingredientName: ingredient
            ? ingredient.ingredientName
            : 'วัตถุดิบเดิมหรือถูกปิดใช้งาน',
          quantityRequired: Number(item.quantity_required || 0),
          unitId: String(item.unit_id || ''),
          unitName: unit ? unit.unitName : 'ไม่พบหน่วย',
          wastePercent: Number(item.waste_percent || 0)
        };
      });

    return {
      recipeId: recipeId,
      menuId: String(row.menu_id || ''),
      menuName: menu ? menu.menuName : '',
      recipeName: String(row.recipe_name || ''),
      yieldQuantity: Number(row.yield_quantity || 1),
      yieldUnitId: String(row.yield_unit_id || ''),
      isActive: recipeManagementIsActive_(row.is_active),
      createdAt: recipeManagementDate_(row.created_at),
      updatedAt: recipeManagementDate_(row.updated_at),
      items: items
    };
  });

  recipes.sort(function(a, b) {
    return a.menuName.localeCompare(b.menuName, 'th');
  });

  return {
    success: true,
    canEdit: recipeManagementHasPermission_(
      session,
      'RECIPE_EDIT'
    ),
    menus: menus,
    ingredients: ingredients,
    units: units,
    recipes: recipes
  };
}


/**
 * บันทึกสูตรอาหาร
 *
 * ทุกครั้งที่บันทึกจะสร้างเวอร์ชันใหม่
 * สูตรเก่าจะถูกเก็บไว้ ไม่เขียนทับรายการเดิม
 */
function saveRecipeForSession(token, data) {
  const session = requireUserPermission(token, 'RECIPE_EDIT');

  if (!data || typeof data !== 'object') {
    throw new Error('ข้อมูลสูตรอาหารไม่ถูกต้อง');
  }

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  const menuId = String(data.menuId || '').trim();
  const recipeName = String(data.recipeName || '').trim();
  const yieldQuantity = Number(data.yieldQuantity);
  const yieldUnitId = String(data.yieldUnitId || '').trim();
  const items = Array.isArray(data.items) ? data.items : [];

  if (!menuId) {
    throw new Error('กรุณาเลือกเมนูอาหาร');
  }

  if (!recipeName) {
    throw new Error('กรุณากรอกชื่อสูตรอาหาร');
  }

  if (!Number.isFinite(yieldQuantity) || yieldQuantity <= 0) {
    throw new Error('จำนวนผลผลิตต้องมากกว่า 0');
  }

  if (!yieldUnitId) {
    throw new Error('กรุณาเลือกหน่วยผลผลิต');
  }

  if (!items.length) {
    throw new Error('กรุณาเพิ่มวัตถุดิบอย่างน้อย 1 รายการ');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const recipeSheet = recipeManagementGetSheet_(
    ss,
    'Recipes',
    RECIPE_MANAGEMENT_CONFIG.RECIPE_HEADERS
  );

  const itemSheet = recipeManagementGetSheet_(
    ss,
    'RecipeItems',
    RECIPE_MANAGEMENT_CONFIG.ITEM_HEADERS
  );

  const menuSheet = recipeManagementGetSheet_(
    ss,
    'Menus',
    RECIPE_MANAGEMENT_CONFIG.MENU_HEADERS
  );

  const ingredientSheet = recipeManagementGetSheet_(
    ss,
    'Ingredients',
    RECIPE_MANAGEMENT_CONFIG.INGREDIENT_HEADERS
  );

  const unitSheet = recipeManagementGetSheet_(
    ss,
    'Units',
    RECIPE_MANAGEMENT_CONFIG.UNIT_HEADERS
  );

  const menu = recipeManagementRead_(menuSheet).find(function(row) {
    return String(row.menu_id || '') === menuId &&
      String(row.restaurant_id || '') === restaurantId &&
      recipeManagementIsActive_(row.is_active);
  });

  if (!menu) {
    throw new Error('ไม่พบเมนูอาหารหรือเมนูถูกปิดใช้งาน');
  }

  const ingredientRows = recipeManagementRead_(ingredientSheet)
    .filter(function(row) {
      return String(row.restaurant_id || '') === restaurantId &&
        recipeManagementIsActive_(row.is_active);
    });

  const unitRows = recipeManagementRead_(unitSheet)
    .filter(function(row) {
      return recipeManagementIsActive_(row.is_active);
    });

  const yieldUnit = unitRows.find(function(row) {
    return String(row.unit_id || '') === yieldUnitId;
  });

  if (!yieldUnit) {
    throw new Error('หน่วยผลผลิตไม่มีอยู่หรือถูกปิดใช้งาน');
  }

  const cleanItems = [];
  const usedIngredientIds = {};

  items.forEach(function(item, index) {
    const ingredientId = String(
      item.ingredientId || ''
    ).trim();

    const unitId = String(item.unitId || '').trim();
    const quantity = Number(item.quantityRequired);
    const waste = Number(item.wastePercent || 0);

    if (!ingredientId) {
      throw new Error('กรุณาเลือกวัตถุดิบรายการที่ ' + (index + 1));
    }

    if (!unitId) {
      throw new Error('กรุณาเลือกหน่วยรายการที่ ' + (index + 1));
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error(
        'ปริมาณวัตถุดิบรายการที่ ' + (index + 1) +
        ' ต้องมากกว่า 0'
      );
    }

    if (!Number.isFinite(waste) || waste < 0 || waste > 100) {
      throw new Error(
        'เปอร์เซ็นต์สูญเสียรายการที่ ' + (index + 1) +
        ' ต้องอยู่ระหว่าง 0 ถึง 100'
      );
    }

    if (usedIngredientIds[ingredientId]) {
      throw new Error('มีวัตถุดิบซ้ำในสูตร กรุณารวมเป็นรายการเดียว');
    }

    const ingredient = ingredientRows.find(function(row) {
      return String(row.ingredient_id || '') === ingredientId;
    });

    if (!ingredient) {
      throw new Error(
        'ไม่พบวัตถุดิบรายการที่ ' + (index + 1) +
        ' หรือวัตถุดิบถูกปิดใช้งาน'
      );
    }

    const unit = unitRows.find(function(row) {
      return String(row.unit_id || '') === unitId;
    });

    if (!unit) {
      throw new Error(
        'หน่วยของวัตถุดิบรายการที่ ' + (index + 1) +
        ' ไม่มีอยู่หรือถูกปิดใช้งาน'
      );
    }

    if (
      String(unit.base_unit_id || '') !==
      String(ingredient.base_unit_id || '')
    ) {
      throw new Error(
        'หน่วยของวัตถุดิบ "' +
        String(ingredient.ingredient_name || '') +
        '" ไม่ตรงกับหน่วยหลักของวัตถุดิบ'
      );
    }

    usedIngredientIds[ingredientId] = true;

    cleanItems.push({
      ingredientId: ingredientId,
      quantityRequired: quantity,
      unitId: unitId,
      wastePercent: waste
    });
  });

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const now = new Date();

    const existingRecipes = recipeManagementRead_(recipeSheet);
    const activeRecipe = existingRecipes.find(function(row) {
      return String(row.menu_id || '') === menuId &&
        recipeManagementIsActive_(row.is_active);
    });

    // ปิดใช้งานเวอร์ชันก่อนหน้า แต่เก็บข้อมูลเดิมทั้งหมดไว้
    if (activeRecipe) {
      const headers = recipeManagementHeaders_(recipeSheet);
      const activeRow = recipeManagementFindRow_(
        recipeSheet,
        'recipe_id',
        String(activeRecipe.recipe_id)
      );

      if (activeRow > 0) {
        const activeCol = headers.indexOf('is_active') + 1;
        const updatedCol = headers.indexOf('updated_at') + 1;

        recipeSheet.getRange(activeRow, activeCol).setValue(false);

        if (updatedCol > 0) {
          recipeSheet.getRange(activeRow, updatedCol).setValue(now);
        }
      }
    }

    const newRecipeId = recipeManagementCreateId_('RCP');

    recipeManagementAppendObject_(
      recipeSheet,
      RECIPE_MANAGEMENT_CONFIG.RECIPE_HEADERS,
      {
        recipe_id: newRecipeId,
        menu_id: menuId,
        recipe_name: recipeName,
        yield_quantity: yieldQuantity,
        yield_unit_id: yieldUnitId,
        is_active: true,
        created_at: now,
        updated_at: now
      }
    );

    cleanItems.forEach(function(item) {
      recipeManagementAppendObject_(
        itemSheet,
        RECIPE_MANAGEMENT_CONFIG.ITEM_HEADERS,
        {
          recipe_item_id: recipeManagementCreateId_('RPI'),
          recipe_id: newRecipeId,
          ingredient_id: item.ingredientId,
          quantity_required: item.quantityRequired,
          unit_id: item.unitId,
          waste_percent: item.wastePercent,
          created_at: now
        }
      );
    });

    SpreadsheetApp.flush();

    return {
      success: true,
      recipeId: newRecipeId,
      message: activeRecipe
        ? 'บันทึกสูตรเวอร์ชันใหม่แล้ว โดยเก็บสูตรเดิมไว้ในประวัติ'
        : 'บันทึกสูตรอาหารเรียบร้อยแล้ว'
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * ปิดใช้งานสูตรปัจจุบัน
 * ไม่ลบสูตรหรือประวัติเดิม
 */
function disableRecipeForSession(token, recipeId) {
  requireUserPermission(token, 'RECIPE_EDIT');

  recipeId = String(recipeId || '').trim();

  if (!recipeId) {
    throw new Error('ไม่พบรหัสสูตรอาหาร');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const recipeSheet = recipeManagementGetSheet_(
    ss,
    'Recipes',
    RECIPE_MANAGEMENT_CONFIG.RECIPE_HEADERS
  );

  const menuSheet = recipeManagementGetSheet_(
    ss,
    'Menus',
    RECIPE_MANAGEMENT_CONFIG.MENU_HEADERS
  );

  const session = authFindAndValidateSession_(token);
  const restaurantId = String(session.user.restaurantId || '');

  const menuIds = {};
  recipeManagementRead_(menuSheet).forEach(function(row) {
    if (String(row.restaurant_id || '') === restaurantId) {
      menuIds[String(row.menu_id || '')] = true;
    }
  });

  const recipes = recipeManagementRead_(recipeSheet);
  const recipe = recipes.find(function(row) {
    return String(row.recipe_id || '') === recipeId &&
      menuIds[String(row.menu_id || '')];
  });

  if (!recipe) {
    throw new Error('ไม่พบสูตรอาหารนี้');
  }

  const rowNumber = recipeManagementFindRow_(
    recipeSheet,
    'recipe_id',
    recipeId
  );

  if (rowNumber < 2) {
    throw new Error('ไม่พบแถวข้อมูลสูตรอาหาร');
  }

  const headers = recipeManagementHeaders_(recipeSheet);
  const activeCol = headers.indexOf('is_active') + 1;
  const updatedCol = headers.indexOf('updated_at') + 1;

  if (activeCol < 1) {
    throw new Error('ไม่พบคอลัมน์ is_active');
  }

  recipeSheet.getRange(rowNumber, activeCol).setValue(false);

  if (updatedCol > 0) {
    recipeSheet.getRange(rowNumber, updatedCol).setValue(new Date());
  }

  SpreadsheetApp.flush();

  return {
    success: true,
    message: 'ปิดใช้งานสูตรแล้ว โดยยังเก็บประวัติสูตรไว้'
  };
}


/* =========================================================
 * PRIVATE HELPERS
 * ใช้ชื่อเฉพาะ Recipe เพื่อหลีกเลี่ยงชนกับไฟล์อื่น
 * ========================================================= */

function recipeManagementGetSheet_(ss, name, requiredHeaders) {
  const sheet = ss.getSheetByName(name);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + name);
  }

  const headers = recipeManagementHeaders_(sheet);

  requiredHeaders.forEach(function(header) {
    if (headers.indexOf(header) < 0) {
      throw new Error(
        'ชีต ' + name + ' ไม่มีคอลัมน์ ' + header
      );
    }
  });

  return sheet;
}


function recipeManagementHeaders_(sheet) {
  if (sheet.getLastColumn() < 1) return [];

  return sheet.getRange(
    1, 1, 1, sheet.getLastColumn()
  ).getDisplayValues()[0].map(function(value) {
    return String(value || '').trim();
  });
}


function recipeManagementRead_(sheet) {
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) return [];

  const headers = values[0].map(function(value) {
    return String(value || '').trim();
  });

  return values.slice(1).map(function(row) {
    const object = {};

    headers.forEach(function(header, index) {
      object[header] = row[index];
    });

    return object;
  });
}


function recipeManagementAppendObject_(sheet, expectedHeaders, object) {
  const headers = recipeManagementHeaders_(sheet);

  const row = headers.map(function(header) {
    return object[header] !== undefined
      ? object[header]
      : '';
  });

  sheet.appendRow(row);
}


function recipeManagementFindRow_(sheet, keyName, keyValue) {
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) return -1;

  const headers = values[0].map(String);
  const keyIndex = headers.indexOf(keyName);

  if (keyIndex < 0) return -1;

  for (let i = 1; i < values.length; i++) {
    if (String(values[i][keyIndex] || '') === String(keyValue)) {
      return i + 1;
    }
  }

  return -1;
}


function recipeManagementIsActive_(value) {
  const text = String(value || '').trim().toUpperCase();

  return value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'เปิดใช้งาน';
}


function recipeManagementHasPermission_(session, permission) {
  const permissions = session.permissions || [];

  return permissions.indexOf('*') >= 0 ||
    permissions.indexOf(permission) >= 0;
}


function recipeManagementDate_(value) {
  if (!value) return '';

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (isNaN(date.getTime())) return '';

  return Utilities.formatDate(
    date,
    'Asia/Bangkok',
    'dd/MM/yyyy HH:mm'
  );
}


function recipeManagementCreateId_(prefix) {
  return prefix + '_' +
    Utilities.getUuid().replace(/-/g, '').toUpperCase();
}