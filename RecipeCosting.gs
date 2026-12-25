
/**
 * E-MENU — RECIPE COSTING
 * Stage 1: Read-only current recipe costing calculation.
 *
 * - ใช้ข้อมูลชีตเดิม
 * - ไม่สร้างชีตใหม่
 * - ไม่แก้ไขสต็อกหรือออเดอร์
 * - คำนวณต้นทุนตามสาขาที่ Login อยู่
 * - แสดงสถานะเมื่อใช้ราคาซื้อล่าสุดเป็นค่าประมาณ
 */


/* =========================================================
   MAIN API
========================================================= */

function getRecipeCostingData(token) {

  const session = requireUserPermission(
    token,
    'REPORT_COST_VIEW'
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  const branchId = String(
    session.user.branchId || ''
  ).trim();

  if (!restaurantId || !branchId) {
    throw new Error(
      'บัญชีนี้ยังไม่ได้กำหนดร้านอาหารหรือสาขา'
    );
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const menus = recipeCostingRead_(ss, 'Menus');
  const ingredients = recipeCostingRead_(ss, 'Ingredients');
  const units = recipeCostingRead_(ss, 'Units');
  const recipes = recipeCostingRead_(ss, 'Recipes');
  const recipeItems = recipeCostingRead_(ss, 'RecipeItems');
  const lots = recipeCostingRead_(ss, 'IngredientLots');
  const branchSettings = recipeCostingRead_(
    ss,
    'BranchMenuSettings'
  );

  // ตรวจว่าสาขานี้เป็นของร้านที่กำลัง Login
  const branchRows = recipeCostingRead_(ss, 'Branches');

  const branch = branchRows.find(function(row) {
    return (
      String(row.branch_id || '') === branchId &&
      String(row.restaurant_id || '') === restaurantId &&
      recipeCostingIsActive_(row.status)
    );
  });

  if (!branch) {
    throw new Error(
      'ไม่พบสาขาที่เปิดใช้งานสำหรับบัญชีนี้'
    );
  }


  /* -------------------------------------------------------
     MENUS
  ------------------------------------------------------- */

  const menuMap = {};

  menus.forEach(function(row) {

    if (
      String(row.restaurant_id || '') !== restaurantId ||
      !recipeCostingIsActive_(row.is_active)
    ) {
      return;
    }

    menuMap[String(row.menu_id || '')] = row;
  });


  /* -------------------------------------------------------
     INGREDIENTS
  ------------------------------------------------------- */

  const ingredientMap = {};

  ingredients.forEach(function(row) {

    if (
      String(row.restaurant_id || '') !== restaurantId ||
      !recipeCostingIsActive_(row.is_active)
    ) {
      return;
    }

    ingredientMap[String(row.ingredient_id || '')] = row;
  });


  /* -------------------------------------------------------
     UNITS
  ------------------------------------------------------- */

  const unitMap = {};

  units.forEach(function(row) {

    if (!recipeCostingIsActive_(row.is_active)) {
      return;
    }

    unitMap[String(row.unit_id || '')] = row;
  });


  /* -------------------------------------------------------
     BRANCH SELLING PRICE
  ------------------------------------------------------- */

  const sellingPriceMap = {};

  branchSettings.forEach(function(row) {

    if (
      String(row.branch_id || '') !== branchId
    ) {
      return;
    }

    const menuId = String(row.menu_id || '');

    sellingPriceMap[menuId] = row;
  });


  /* -------------------------------------------------------
     INGREDIENT COST

     ใช้ต้นทุนเฉลี่ยถ่วงน้ำหนักจาก Lot ที่เหลือ
     หากสต็อกหมด ใช้ราคาซื้อล่าสุดเป็นค่าประมาณ
  ------------------------------------------------------- */

  const branchLots = lots.filter(function(row) {
    return String(row.branch_id || '') === branchId;
  });

  const ingredientCostMap = {};

  Object.keys(ingredientMap).forEach(function(ingredientId) {

    const ingredientLots = branchLots.filter(function(lot) {
      return (
        String(lot.ingredient_id || '') === ingredientId
      );
    });

    let remainingQty = 0;
    let remainingValue = 0;

    ingredientLots.forEach(function(lot) {

      const qty = Number(lot.quantity_remaining);

      // ต้องมีต้นทุนระบุจริง ห้ามตีความช่องว่างเป็น 0
      if (
        lot.unit_cost === '' ||
        lot.unit_cost === null ||
        lot.unit_cost === undefined
      ) {
        return;
      }

      const cost = Number(lot.unit_cost);

      if (
        !Number.isFinite(qty) ||
        qty <= 0 ||
        !Number.isFinite(cost) ||
        cost < 0
      ) {
        return;
      }

      remainingQty += qty;
      remainingValue += qty * cost;
    });

    let unitCost = null;
    let costBasis = 'NO_PURCHASE_COST';

    if (remainingQty > 0) {

      unitCost = remainingValue / remainingQty;

      costBasis = 'CURRENT_WEIGHTED_AVERAGE';

    } else {

      const historical = ingredientLots
        .filter(function(lot) {

          if (
            lot.unit_cost === '' ||
            lot.unit_cost === null ||
            lot.unit_cost === undefined ||
            !lot.received_date
          ) {
            return false;
          }

          const cost = Number(lot.unit_cost);

          return (
            Number.isFinite(cost) &&
            cost >= 0
          );
        })
        .sort(function(a, b) {

          return (
            recipeCostingDateMillis_(b.received_date) -
            recipeCostingDateMillis_(a.received_date)
          );
        });

      if (historical.length) {

        unitCost = Number(
          historical[0].unit_cost
        );

        costBasis = 'LATEST_PURCHASE_ESTIMATE';
      }
    }

    ingredientCostMap[ingredientId] = {
      unitCost: unitCost,
      costBasis: costBasis,
      stockQuantity: remainingQty
    };

  });


  /* -------------------------------------------------------
     CALCULATE EACH ACTIVE RECIPE
  ------------------------------------------------------- */

  const output = [];

  recipes.forEach(function(recipe) {

    const menuId = String(recipe.menu_id || '');
    const menu = menuMap[menuId];

    if (
      !menu ||
      !recipeCostingIsActive_(recipe.is_active)
    ) {
      return;
    }

    const recipeId = String(recipe.recipe_id || '');
    const yieldQty = Number(recipe.yield_quantity || 0);

    const rows = recipeItems.filter(function(item) {
      return String(item.recipe_id || '') === recipeId;
    });

    const itemDetails = [];

    let batchCost = 0;
    let complete = true;
    let estimated = false;

    rows.forEach(function(item) {

      const ingredientId = String(
        item.ingredient_id || ''
      );

      const ingredient = ingredientMap[ingredientId];

      const selectedUnit = unitMap[
        String(item.unit_id || '')
      ];

      const baseUnit = ingredient
        ? unitMap[String(ingredient.base_unit_id || '')]
        : null;

      const costInfo = ingredientCostMap[ingredientId];

      const qty = Number(item.quantity_required);
      const waste = Number(item.waste_percent || 0);

      let quantityBase = null;
      let lineCost = null;
      let status = 'OK';

      if (
        !ingredient ||
        !selectedUnit ||
        !baseUnit ||
        !recipeCostingUnitsCompatible_(
          selectedUnit,
          baseUnit
        )
      ) {

        status = 'INVALID_INGREDIENT_OR_UNIT';
        complete = false;

      } else if (
        !Number.isFinite(qty) ||
        qty <= 0 ||
        !Number.isFinite(waste) ||
        waste < 0
      ) {

        status = 'INVALID_RECIPE_QUANTITY';
        complete = false;

      } else if (
        !costInfo ||
        costInfo.unitCost === null
      ) {

        status = 'NO_PURCHASE_COST';
        complete = false;

      } else {

        const selectedFactor = Number(
          selectedUnit.conversion_factor
        );

        const baseFactor = Number(
          baseUnit.conversion_factor
        );

        if (
          !(selectedFactor > 0) ||
          !(baseFactor > 0)
        ) {

          status = 'INVALID_UNIT_CONVERSION';
          complete = false;

        } else {

          // แปลงหน่วยสูตรเป็นหน่วยหลักของวัตถุดิบ
          quantityBase =
            qty *
            (selectedFactor / baseFactor) *
            (1 + waste / 100);

          lineCost =
            quantityBase * costInfo.unitCost;

          batchCost += lineCost;

          if (
            costInfo.costBasis ===
            'LATEST_PURCHASE_ESTIMATE'
          ) {

            status = 'ESTIMATED_LATEST_PURCHASE';
            estimated = true;
          }
        }
      }

      itemDetails.push({

        ingredientId: ingredientId,

        ingredientName: ingredient
          ? String(ingredient.ingredient_name || '')
          : 'ไม่พบวัตถุดิบ',

        quantityRequired: qty,

        unitName: selectedUnit
          ? String(selectedUnit.unit_name || '')
          : '',

        wastePercent: waste,

        quantityInBaseUnit: quantityBase,

        baseUnitName: baseUnit
          ? String(baseUnit.unit_name || '')
          : '',

        stockQuantity: costInfo
          ? costInfo.stockQuantity
          : 0,

        costPerBaseUnit: costInfo
          ? costInfo.unitCost
          : null,

        costBasis: costInfo
          ? costInfo.costBasis
          : 'NO_PURCHASE_COST',

        lineCost: lineCost,

        status: status
      });

    });


    /* -----------------------------------------------------
       RECIPE VALIDATION
    ----------------------------------------------------- */

    if (
      !rows.length ||
      !Number.isFinite(yieldQty) ||
      yieldQty <= 0
    ) {
      complete = false;
    }


    /* -----------------------------------------------------
       COST PER MENU
    ----------------------------------------------------- */

    const costPerYield = complete
      ? batchCost / yieldQty
      : null;


    /* -----------------------------------------------------
       SELLING PRICE
    ----------------------------------------------------- */

    const branchSetting = sellingPriceMap[menuId];

    let sellingPrice = 0;

    if (
      branchSetting &&
      branchSetting.selling_price !== '' &&
      branchSetting.selling_price !== null &&
      branchSetting.selling_price !== undefined
    ) {

      sellingPrice = Number(
        branchSetting.selling_price
      );

    } else {

      sellingPrice = Number(
        menu.base_price || 0
      );
    }

    if (
      !Number.isFinite(sellingPrice) ||
      sellingPrice < 0
    ) {
      sellingPrice = 0;
    }


    /* -----------------------------------------------------
       PROFIT AND MARGIN
    ----------------------------------------------------- */

    const grossProfit = costPerYield === null
      ? null
      : sellingPrice - costPerYield;

    const grossMarginPercent =
      costPerYield === null || sellingPrice <= 0
        ? null
        : (grossProfit / sellingPrice) * 100;


    /* -----------------------------------------------------
       OUTPUT
    ----------------------------------------------------- */

    output.push({

      recipeId: recipeId,

      menuId: menuId,

      menuName: String(menu.menu_name || ''),

      recipeName: String(recipe.recipe_name || ''),

      variantModifierId: String(
        recipe.variant_modifier_id || ''
      ),

      variantOptionId: String(
        recipe.variant_option_id || ''
      ),

      variantModifierName: String(
        recipe.variant_modifier_name || ''
      ),

      variantOptionName: String(
        recipe.variant_option_name || ''
      ),

      yieldQuantity: yieldQty,

      yieldUnitId: String(
        recipe.yield_unit_id || ''
      ),

      yieldUnitName: String(
        recipe.yield_unit_name || ''
      ),

      batchCost: complete
        ? batchCost
        : null,

      costPerMenu: costPerYield,

      sellingPrice: sellingPrice,

      grossProfit: grossProfit,

      grossMarginPercent: grossMarginPercent,

      isCostComplete: complete,

      isEstimated: estimated,

      items: itemDetails

    });

  });


  /* -------------------------------------------------------
     SORT
  ------------------------------------------------------- */

  output.sort(function(a, b) {

    const nameCompare = a.menuName.localeCompare(
      b.menuName,
      'th'
    );

    if (nameCompare !== 0) {
      return nameCompare;
    }

    return a.variantOptionName.localeCompare(
      b.variantOptionName,
      'th'
    );

  });


  /* -------------------------------------------------------
     SUMMARY
  ------------------------------------------------------- */

  return {

    success: true,

    branchId: branchId,

    branchName: String(
      branch.branch_name ||
      branch.branch_code ||
      branchId
    ),

    recipes: output,

    summary: {

      recipeCount: output.length,

      completeCount: output.filter(function(item) {
        return item.isCostComplete;
      }).length,

      incompleteCount: output.filter(function(item) {
        return !item.isCostComplete;
      }).length,

      estimatedCount: output.filter(function(item) {
        return item.isEstimated;
      }).length

    },

    note:
      'ต้นทุนนี้เป็นต้นทุนคำนวณปัจจุบัน ไม่ใช่ต้นทุนย้อนหลัง ณ วันที่ขาย'

  };

}


/* =========================================================
   READ SHEET
========================================================= */

function recipeCostingRead_(ss, sheetName) {

  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + sheetName);
  }

  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return [];
  }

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


/* =========================================================
   ACTIVE CHECK
========================================================= */

function recipeCostingIsActive_(value) {

  const text = String(value || '')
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


/* =========================================================
   UNIT COMPATIBILITY
========================================================= */

function recipeCostingUnitsCompatible_(
  selectedUnit,
  baseUnit
) {

  const selectedBase =
    String(selectedUnit.base_unit_id || '') ||
    String(selectedUnit.unit_id || '');

  const ingredientBase =
    String(baseUnit.base_unit_id || '') ||
    String(baseUnit.unit_id || '');

  return (
    selectedBase === ingredientBase ||
    String(selectedUnit.unit_id || '') ===
      String(baseUnit.unit_id || '')
  );

}


/* =========================================================
   DATE CONVERSION
========================================================= */

function recipeCostingDateMillis_(value) {

  const date = value instanceof Date
    ? value
    : new Date(value);

  return isNaN(date.getTime())
    ? 0
    : date.getTime();

}
