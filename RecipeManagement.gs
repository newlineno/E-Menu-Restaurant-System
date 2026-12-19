/**
 * E-MENU — RECIPE MANAGEMENT
 * Stage 4.4
 *
 * รองรับ:
 * - หน่วยผลผลิตแบบกำหนดเอง เช่น จาน / ถ้วย / ชาม / ถุง
 * - สูตรพื้นฐานและสูตรแยกตามตัวเลือกขนาดของเมนู
 * - เก็บประวัติสูตรทุกเวอร์ชัน
 * - ตรวจสอบหน่วยวัตถุดิบโดยเทียบหน่วยหลัก
 *
 * หมายเหตุ:
 * - ยังไม่ตัดสต็อกอัตโนมัติในขั้นตอนนี้
 * - สูตรเก่าไม่ถูกลบ
 * - เพิ่มคอลัมน์ใหม่ใน Recipes โดยอัตโนมัติ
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
    'updated_at',
    'yield_unit_name',
    'variant_modifier_id',
    'variant_option_id',
    'variant_modifier_name',
    'variant_option_name'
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
  ],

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
  ]

});


/* =========================================================
   LOAD RECIPE MANAGEMENT DATA
========================================================= */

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

  const modifierSheet = recipeManagementGetSheet_(
    ss,
    'Modifiers',
    RECIPE_MANAGEMENT_CONFIG.MODIFIER_HEADERS
  );

  const optionSheet = recipeManagementGetSheet_(
    ss,
    'ModifierOptions',
    RECIPE_MANAGEMENT_CONFIG.OPTION_HEADERS
  );

  const menuModifierSheet = recipeManagementGetSheet_(
    ss,
    'MenuModifiers',
    RECIPE_MANAGEMENT_CONFIG.MENU_MODIFIER_HEADERS
  );


  /* -------------------------
     MENUS
  ------------------------- */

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


  /* -------------------------
     INGREDIENTS
  ------------------------- */

  const ingredients = recipeManagementRead_(ingredientSheet)
    .filter(function(row) {
      return String(row.restaurant_id || '') === restaurantId &&
        recipeManagementIsActive_(row.is_active);
    })
    .map(function(row) {
      return {
        ingredientId: String(row.ingredient_id || ''),
        ingredientName: String(row.ingredient_name || ''),
        baseUnitId: String(row.base_unit_id || '').trim()
      };
    })
    .sort(function(a, b) {
      return a.ingredientName.localeCompare(b.ingredientName, 'th');
    });


  /* -------------------------
     UNITS
  ------------------------- */

  const units = recipeManagementRead_(unitSheet)
    .filter(function(row) {
      return recipeManagementIsActive_(row.is_active);
    })
    .map(function(row) {
      return {
        unitId: String(row.unit_id || '').trim(),
        unitName: String(row.unit_name || ''),
        unitGroup: String(row.unit_group || ''),
        baseUnitId: String(row.base_unit_id || '').trim(),
        conversionFactor: Number(row.conversion_factor || 1)
      };
    });


  /* -------------------------
     MENU SIZE / MODIFIER OPTIONS
  ------------------------- */

  const activeMenuIds = {};

  menus.forEach(function(menu) {
    activeMenuIds[menu.menuId] = true;
  });

  const modifiers = recipeManagementRead_(modifierSheet)
    .filter(function(row) {
      return String(row.restaurant_id || '') === restaurantId &&
        recipeManagementIsActive_(row.is_active);
    });

  const modifierMap = {};

  modifiers.forEach(function(modifier) {
    modifierMap[String(modifier.modifier_id)] = modifier;
  });

  const activeOptions = recipeManagementRead_(optionSheet)
    .filter(function(row) {
      return recipeManagementIsActive_(row.is_active);
    });

  const optionsByModifier = {};

  activeOptions.forEach(function(option) {

    const modifierId = String(option.modifier_id || '');

    if (!optionsByModifier[modifierId]) {
      optionsByModifier[modifierId] = [];
    }

    optionsByModifier[modifierId].push({
      optionId: String(option.option_id || ''),
      optionName: String(option.option_name || ''),
      sortOrder: Number(option.sort_order || 0)
    });

  });

  const menuOptionGroups = [];

  recipeManagementRead_(menuModifierSheet)
    .filter(function(link) {
      return recipeManagementIsActive_(link.is_active) &&
        activeMenuIds[String(link.menu_id || '')];
    })
    .forEach(function(link) {

      const menuId = String(link.menu_id || '');
      const modifierId = String(link.modifier_id || '');

      const modifier = modifierMap[modifierId];

      if (!modifier) return;

      const options = optionsByModifier[modifierId] || [];

      if (!options.length) return;

      menuOptionGroups.push({
        menuId: menuId,
        modifierId: modifierId,
        modifierName: String(modifier.modifier_name || ''),
        options: options.sort(function(a, b) {
          return a.sortOrder - b.sortOrder;
        })
      });

    });


  /* -------------------------
     RECIPES
  ------------------------- */

  const recipeRows = recipeManagementRead_(recipeSheet)
    .filter(function(row) {
      return activeMenuIds[String(row.menu_id || '')];
    });

  const itemRows = recipeManagementRead_(itemSheet);

  const recipes = recipeRows.map(function(row) {

    const recipeId = String(row.recipe_id || '');
    const menuId = String(row.menu_id || '');

    const menu = menus.find(function(item) {
      return item.menuId === menuId;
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

    const oldYieldUnit = units.find(function(unit) {
      return unit.unitId === String(row.yield_unit_id || '');
    });

    return {

      recipeId: recipeId,

      menuId: menuId,

      menuName: menu ? menu.menuName : '',

      recipeName: String(row.recipe_name || ''),

      yieldQuantity: Number(row.yield_quantity || 1),

      yieldUnitId: String(row.yield_unit_id || ''),

      yieldUnitName: String(
        row.yield_unit_name ||
        (oldYieldUnit ? oldYieldUnit.unitName : '')
      ),

      variantModifierId: String(
        row.variant_modifier_id || ''
      ),

      variantOptionId: String(
        row.variant_option_id || ''
      ),

      variantModifierName: String(
        row.variant_modifier_name || ''
      ),

      variantOptionName: String(
        row.variant_option_name || ''
      ),

      isActive: recipeManagementIsActive_(row.is_active),

      createdAt: recipeManagementDate_(row.created_at),

      updatedAt: recipeManagementDate_(row.updated_at),

      items: items

    };

  });


  recipes.sort(function(a, b) {

    const menuCompare = a.menuName.localeCompare(
      b.menuName,
      'th'
    );

    if (menuCompare !== 0) return menuCompare;

    return a.variantOptionName.localeCompare(
      b.variantOptionName,
      'th'
    );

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

    menuOptionGroups: menuOptionGroups,

    recipes: recipes

  };

}


/* =========================================================
   SAVE RECIPE
========================================================= */

function saveRecipeForSession(token, data) {

  const session = requireUserPermission(token, 'RECIPE_EDIT');

  if (!data || typeof data !== 'object') {
    throw new Error('ข้อมูลสูตรอาหารไม่ถูกต้อง');
  }

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  const menuId = String(data.menuId || '').trim();

  const recipeName = String(
    data.recipeName || ''
  ).trim();

  const yieldQuantity = Number(data.yieldQuantity);

  const yieldUnitName = String(
    data.yieldUnitName || ''
  ).trim();

  const variantModifierId = String(
    data.variantModifierId || ''
  ).trim();

  const variantOptionId = String(
    data.variantOptionId || ''
  ).trim();

  const items = Array.isArray(data.items)
    ? data.items
    : [];


  if (!menuId) {
    throw new Error('กรุณาเลือกเมนูอาหาร');
  }

  if (!recipeName) {
    throw new Error('กรุณากรอกชื่อสูตรอาหาร');
  }

  if (!Number.isFinite(yieldQuantity) || yieldQuantity <= 0) {
    throw new Error('จำนวนผลผลิตต้องมากกว่า 0');
  }

  if (!yieldUnitName) {
    throw new Error('กรุณากรอกหน่วยผลผลิต เช่น จาน ถ้วย หรือถุง');
  }

  if (yieldUnitName.length > 50) {
    throw new Error('หน่วยผลผลิตต้องไม่เกิน 50 ตัวอักษร');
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


  /* -------------------------
     VERIFY MENU
  ------------------------- */

  const menu = recipeManagementRead_(menuSheet).find(function(row) {

    return String(row.menu_id || '') === menuId &&
      String(row.restaurant_id || '') === restaurantId &&
      recipeManagementIsActive_(row.is_active);

  });

  if (!menu) {
    throw new Error('ไม่พบเมนูอาหารหรือเมนูถูกปิดใช้งาน');
  }


  /* -------------------------
     VERIFY VARIANT OPTION
  ------------------------- */

  let variantModifierName = '';
  let variantOptionName = '';

  if (variantOptionId) {

    if (!variantModifierId) {
      throw new Error('ไม่พบกลุ่มตัวเลือกของขนาดอาหาร');
    }

    const modifierSheet = recipeManagementGetSheet_(
      ss,
      'Modifiers',
      RECIPE_MANAGEMENT_CONFIG.MODIFIER_HEADERS
    );

    const optionSheet = recipeManagementGetSheet_(
      ss,
      'ModifierOptions',
      RECIPE_MANAGEMENT_CONFIG.OPTION_HEADERS
    );

    const menuModifierSheet = recipeManagementGetSheet_(
      ss,
      'MenuModifiers',
      RECIPE_MANAGEMENT_CONFIG.MENU_MODIFIER_HEADERS
    );

    const modifier = recipeManagementRead_(modifierSheet).find(function(row) {

      return String(row.modifier_id || '') === variantModifierId &&
        String(row.restaurant_id || '') === restaurantId &&
        recipeManagementIsActive_(row.is_active);

    });

    if (!modifier) {
      throw new Error('ไม่พบกลุ่มตัวเลือกหรือกลุ่มตัวเลือกถูกปิดใช้งาน');
    }

    const option = recipeManagementRead_(optionSheet).find(function(row) {

      return String(row.option_id || '') === variantOptionId &&
        String(row.modifier_id || '') === variantModifierId &&
        recipeManagementIsActive_(row.is_active);

    });

    if (!option) {
      throw new Error('ไม่พบตัวเลือกขนาดหรือถูกปิดใช้งาน');
    }

    const linked = recipeManagementRead_(menuModifierSheet).some(function(row) {

      return String(row.menu_id || '') === menuId &&
        String(row.modifier_id || '') === variantModifierId &&
        recipeManagementIsActive_(row.is_active);

    });

    if (!linked) {
      throw new Error('กลุ่มตัวเลือกนี้ไม่ได้ผูกอยู่กับเมนูที่เลือก');
    }

    variantModifierName = String(modifier.modifier_name || '');
    variantOptionName = String(option.option_name || '');

  } else if (variantModifierId) {

    throw new Error('กรุณาเลือกตัวเลือกขนาดอาหาร');

  }


  /* -------------------------
     INGREDIENTS AND UNITS
  ------------------------- */

  const ingredientRows = recipeManagementRead_(ingredientSheet)
    .filter(function(row) {

      return String(row.restaurant_id || '') === restaurantId &&
        recipeManagementIsActive_(row.is_active);

    });

  const unitRows = recipeManagementRead_(unitSheet)
    .filter(function(row) {
      return recipeManagementIsActive_(row.is_active);
    });


  const cleanItems = [];
  const usedIngredientIds = {};


  items.forEach(function(item, index) {

    const ingredientId = String(
      item.ingredientId || ''
    ).trim();

    const unitId = String(
      item.unitId || ''
    ).trim();

    const quantity = Number(item.quantityRequired);

    const waste = Number(item.wastePercent || 0);


    if (!ingredientId) {
      throw new Error(
        'กรุณาเลือกวัตถุดิบรายการที่ ' + (index + 1)
      );
    }

    if (!unitId) {
      throw new Error(
        'กรุณาเลือกหน่วยรายการที่ ' + (index + 1)
      );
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
      throw new Error(
        'มีวัตถุดิบซ้ำในสูตร กรุณารวมเป็นรายการเดียว'
      );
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


    const ingredientBase = recipeManagementGetBaseUnitId_(
      ingredient.base_unit_id,
      unitRows
    );

    const selectedUnitBase = recipeManagementGetBaseUnitId_(
      unit.unit_id,
      unitRows
    );

    if (!ingredientBase || !selectedUnitBase ||
        ingredientBase !== selectedUnitBase) {

      throw new Error(
        'หน่วย "' + String(unit.unit_name || '') +
        '" ไม่สามารถใช้กับวัตถุดิบ "' +
        String(ingredient.ingredient_name || '') + '" ได้'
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


  /* -------------------------
     SAVE NEW RECIPE VERSION
  ------------------------- */

  const lock = LockService.getScriptLock();

  lock.waitLock(30000);

  try {

    const now = new Date();

    const existingRecipes = recipeManagementRead_(recipeSheet);


    // สูตรเดิมที่ถือว่าเป็นสูตรเดียวกัน:
    // เมนูเดียวกัน + ตัวเลือกขนาดเดียวกัน
    const activeRecipe = existingRecipes.find(function(row) {

      return String(row.menu_id || '') === menuId &&
        String(row.variant_option_id || '') === variantOptionId &&
        recipeManagementIsActive_(row.is_active);

    });


    // ปิดเฉพาะสูตรเวอร์ชันก่อนหน้าของขนาดเดียวกัน
    if (activeRecipe) {

      const activeRow = recipeManagementFindRow_(
        recipeSheet,
        'recipe_id',
        String(activeRecipe.recipe_id)
      );

      if (activeRow > 0) {

        const headers = recipeManagementHeaders_(recipeSheet);

        const activeCol = headers.indexOf('is_active') + 1;

        const updatedCol = headers.indexOf('updated_at') + 1;

        recipeSheet.getRange(
          activeRow,
          activeCol
        ).setValue(false);

        if (updatedCol > 0) {

          recipeSheet.getRange(
            activeRow,
            updatedCol
          ).setValue(now);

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

        // สูตรใหม่ใช้หน่วยผลผลิตแบบข้อความ
        // คอลัมน์เดิมยังคงไว้เพื่อรองรับข้อมูลเก่า
        yield_unit_id: '',

        is_active: true,

        created_at: now,

        updated_at: now,

        yield_unit_name: yieldUnitName,

        variant_modifier_id: variantModifierId,

        variant_option_id: variantOptionId,

        variant_modifier_name: variantModifierName,

        variant_option_name: variantOptionName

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
        ? 'บันทึกสูตรเวอร์ชันใหม่แล้ว โดยเก็บประวัติสูตรเดิมไว้'
        : 'บันทึกสูตรอาหารเรียบร้อยแล้ว'

    };

  } finally {

    lock.releaseLock();

  }

}


/* =========================================================
   DISABLE RECIPE
========================================================= */


/* =========================================================
   DELETE RECIPE PERMANENTLY
   ลบสูตรและประวัติเวอร์ชันของสูตรเดียวกันถาวร
========================================================= */

function deleteRecipeForSession(token, recipeId) {

  requireUserPermission(token, 'RECIPE_EDIT');

  recipeId = String(recipeId || '').trim();

  if (!recipeId) {
    throw new Error('ไม่พบรหัสสูตรอาหาร');
  }

  const session = authFindAndValidateSession_(token);

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบร้านอาหารใน Session');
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

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {

    const menuIds = {};

    recipeManagementRead_(menuSheet).forEach(function(row) {

      if (String(row.restaurant_id || '') === restaurantId) {
        menuIds[String(row.menu_id || '')] = true;
      }

    });

    const recipeRows = recipeManagementRead_(recipeSheet);

    const selectedRecipe = recipeRows.find(function(row) {

      return String(row.recipe_id || '') === recipeId &&
        menuIds[String(row.menu_id || '')];

    });

    if (!selectedRecipe) {
      throw new Error('ไม่พบสูตรอาหารนี้ หรือไม่มีสิทธิ์ลบ');
    }

    // ลบทุกเวอร์ชันของสูตรเดียวกัน
    // โดยอ้างอิงเมนูและตัวเลือกขนาดเดียวกัน
    const targetMenuId = String(selectedRecipe.menu_id || '');
    const targetModifierId = String(
      selectedRecipe.variant_modifier_id || ''
    );
    const targetOptionId = String(
      selectedRecipe.variant_option_id || ''
    );

    const recipeIds = {};

    recipeRows.forEach(function(row) {

      const sameRecipeGroup =
        String(row.menu_id || '') === targetMenuId &&
        String(row.variant_modifier_id || '') === targetModifierId &&
        String(row.variant_option_id || '') === targetOptionId;

      if (sameRecipeGroup && menuIds[targetMenuId]) {
        recipeIds[String(row.recipe_id || '')] = true;
      }

    });

    // ตรวจว่ามีสูตรที่จะลบจริง
    const ids = Object.keys(recipeIds);

    if (!ids.length) {
      throw new Error('ไม่พบข้อมูลสูตรที่ต้องการลบ');
    }

    const itemHeaders = recipeManagementHeaders_(itemSheet);
    const itemRecipeCol = itemHeaders.indexOf('recipe_id');

    if (itemRecipeCol < 0) {
      throw new Error('ไม่พบคอลัมน์ recipe_id ใน RecipeItems');
    }

    // ลบรายการวัตถุดิบที่ผูกกับทุกเวอร์ชัน
    const itemData = itemSheet.getDataRange().getValues();
    const itemRowsToDelete = [];

    for (let i = 1; i < itemData.length; i++) {

      const linkedRecipeId = String(
        itemData[i][itemRecipeCol] || ''
      );

      if (recipeIds[linkedRecipeId]) {
        itemRowsToDelete.push(i + 1);
      }

    }

    // ลบจากล่างขึ้นบน ป้องกันเลขแถวเลื่อน
    itemRowsToDelete.reverse().forEach(function(rowNumber) {
      itemSheet.deleteRow(rowNumber);
    });

    // ลบข้อมูลสูตรทั้งหมดของกลุ่มเดียวกัน
    const recipeHeaders = recipeManagementHeaders_(recipeSheet);
    const recipeIdCol = recipeHeaders.indexOf('recipe_id');

    if (recipeIdCol < 0) {
      throw new Error('ไม่พบคอลัมน์ recipe_id ใน Recipes');
    }

    const recipeData = recipeSheet.getDataRange().getValues();
    const recipeRowsToDelete = [];

    for (let i = 1; i < recipeData.length; i++) {

      const id = String(recipeData[i][recipeIdCol] || '');

      if (recipeIds[id]) {
        recipeRowsToDelete.push(i + 1);
      }

    }

    recipeRowsToDelete.reverse().forEach(function(rowNumber) {
      recipeSheet.deleteRow(rowNumber);
    });

    SpreadsheetApp.flush();

    return {
      success: true,
      deletedRecipeCount: recipeRowsToDelete.length,
      deletedItemCount: itemRowsToDelete.length,
      message:
        'ลบสูตรอาหารและประวัติเวอร์ชันทั้งหมดเรียบร้อยแล้ว'
    };

  } finally {

    lock.releaseLock();

  }

}



/* =========================================================
   UNIT COMPATIBILITY
========================================================= */

/**
 * คืนค่า ID ของหน่วยหลัก
 *
 * ตัวอย่าง:
 * UNIT_KG -> UNIT_G
 * UNIT_G  -> UNIT_G
 *
 * รองรับกรณีข้อมูล base_unit_id ว่าง
 * โดยถือว่า unit_id เป็นหน่วยหลักของตัวเอง
 */
function recipeManagementGetBaseUnitId_(unitId, unitRows) {

  let currentId = String(unitId || '').trim();

  if (!currentId) return '';

  const visited = {};

  for (let i = 0; i < 20; i++) {

    if (visited[currentId]) {
      return '';
    }

    visited[currentId] = true;

    const current = unitRows.find(function(unit) {

      return String(unit.unit_id || '').trim() === currentId;

    });

    if (!current) {
      return currentId;
    }

    const nextId = String(
      current.base_unit_id || ''
    ).trim();

    if (!nextId || nextId === currentId) {
      return currentId;
    }

    currentId = nextId;

  }

  return '';

}


/* =========================================================
   PRIVATE HELPERS
========================================================= */

function recipeManagementGetSheet_(ss, name, requiredHeaders) {

  const sheet = ss.getSheetByName(name);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + name);
  }


  let headers = recipeManagementHeaders_(sheet);


  // เพิ่มคอลัมน์ใหม่เฉพาะชีต Recipes
  // ไม่ลบ ไม่ย้าย และไม่เขียนทับข้อมูลเดิม
  if (name === 'Recipes') {

    requiredHeaders.forEach(function(header) {

      if (headers.indexOf(header) < 0) {

        const newColumn = sheet.getLastColumn() + 1;

        sheet.getRange(
          1,
          newColumn
        ).setValue(header);

        headers.push(header);

      }

    });

  }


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
    1,
    1,
    1,
    sheet.getLastColumn()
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

    if (
      String(values[i][keyIndex] || '') ===
      String(keyValue)
    ) {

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