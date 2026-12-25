
/**
 * E-MENU — RECIPE COSTING
 * Stage 1: Read-only current recipe costing calculation.
 *
 * Uses existing Recipes, RecipeItems, Ingredients, Units,
 * IngredientLots, Menus and BranchMenuSettings sheets.
 * Does not create sheets or modify stock/order records.
 */

function getRecipeCostingData(token) {
  const session = requireUserPermission(token, 'REPORT_COST_VIEW');
  const restaurantId = String(session.user.restaurantId || '').trim();
  const branchId = String(session.user.branchId || '').trim();

  if (!restaurantId || !branchId) {
    throw new Error('บัญชีนี้ยังไม่ได้กำหนดร้านอาหารหรือสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();
  const menus = recipeCostingRead_(ss, 'Menus');
  const ingredients = recipeCostingRead_(ss, 'Ingredients');
  const units = recipeCostingRead_(ss, 'Units');
  const recipes = recipeCostingRead_(ss, 'Recipes');
  const recipeItems = recipeCostingRead_(ss, 'RecipeItems');

  const lots = recipeCostingRead_(ss, 'IngredientLots')
    .filter(function(row) {
      return String(row.branch_id || '') === branchId;
    });

  const branchMenuSettings = recipeCostingRead_(
    ss,
    'BranchMenuSettings'
  ).filter(function(row) {
    return String(row.branch_id || '') === branchId;
  });

  const menuMap = {};

  menus.forEach(function(row) {
    if (
      String(row.restaurant_id || '') === restaurantId &&
      recipeCostingIsActive_(row.is_active)
    ) {
      menuMap[String(row.menu_id || '')] = row;
    }
  });

  const ingredientMap = {};

  ingredients.forEach(function(row) {
    if (String(row.restaurant_id || '') === restaurantId) {
      ingredientMap[String(row.ingredient_id || '')] = row;
    }
  });

  const unitMap = {};

  units.forEach(function(row) {
    unitMap[String(row.unit_id || '')] = row;
  });

  const sellingPriceMap = {};

  branchMenuSettings.forEach(function(row) {
    sellingPriceMap[String(row.menu_id || '')] = row;
  });

  // ต้นทุนเฉลี่ยถ่วงน้ำหนักจาก Lot ที่ยังมีของเหลือ
  // หากสต็อกหมด ใช้ราคาซื้อล่าสุดเป็นราคาอ้างอิงโดยระบุว่าเป็นค่าประมาณ
  const ingredientCostMap = {};

  Object.keys(ingredientMap).forEach(function(ingredientId) {
    const ingredientLots = lots.filter(function(lot) {
      return String(lot.ingredient_id || '') === ingredientId;
    });

    let remainingQty = 0;
    let remainingValue = 0;

    ingredientLots.forEach(function(lot) {
      const qty = Math.max(
        0,
        Number(lot.quantity_remaining || 0)
      );

      const cost = Number(lot.unit_cost);

      if (qty > 0 && Number.isFinite(cost) && cost >= 0) {
        remainingQty += qty;
        remainingValue += qty * cost;
      }
    });

    let unitCost = null;
    let costBasis = 'NO_PURCHASE_COST';

    if (remainingQty > 0) {
      unitCost = remainingValue / remainingQty;
      costBasis = 'CURRENT_WEIGHTED_AVERAGE';
    } else {
      const historical = ingredientLots
        .filter(function(lot) {
          const cost = Number(lot.unit_cost);

          return Number.isFinite(cost) &&
            cost >= 0 &&
            lot.received_date;
        })
        .sort(function(a, b) {
          return recipeCostingDateMillis_(b.received_date) -
            recipeCostingDateMillis_(a.received_date);
        });

      if (historical.length) {
        unitCost = Number(historical[0].unit_cost);
        costBasis = 'LATEST_PURCHASE_ESTIMATE';
      }
    }

    ingredientCostMap[ingredientId] = {
      unitCost: unitCost,
      costBasis: costBasis,
      stockQuantity: remainingQty
    };
  });

  const output = [];

  recipes.forEach(function(recipe) {
    const menuId = String(recipe.menu_id || '');
    const menu = menuMap[menuId];

    if (!menu || !recipeCostingIsActive_(recipe.is_active)) {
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

    rows.forEach(function(item) {
      const ingredientId = String(item.ingredient_id || '');
      const ingredient = ingredientMap[ingredientId];

      const selectedUnit = unitMap[
        String(item.unit_id || '')
      ];

      const baseUnit = ingredient
        ? unitMap[String(ingredient.base_unit_id || '')]
        : null;

      const costInfo = ingredientCostMap[ingredientId];

      const qty = Number(item.quantity_required || 0);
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

      } else if (!costInfo || costInfo.unitCost === null) {
        status = 'NO_PURCHASE_COST';
        complete = false;

      } else {
        const selectedFactor = Number(
          selectedUnit.conversion_factor
        );

        const baseFactor = Number(
          baseUnit.conversion_factor
        );

        if (!(selectedFactor > 0) || !(baseFactor > 0)) {
          status = 'INVALID_UNIT_CONVERSION';
          complete = false;

        } else {
          quantityBase =
            qty *
            (selectedFactor / baseFactor) *
            (1 + waste / 100);

          lineCost = quantityBase * costInfo.unitCost;
          batchCost += lineCost;

          if (
            costInfo.costBasis ===
            'LATEST_PURCHASE_ESTIMATE'
          ) {
            status = 'ESTIMATED_LATEST_PURCHASE';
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

    if (
      !rows.length ||
      !Number.isFinite(yieldQty) ||
      yieldQty <= 0
    ) {
      complete = false;
    }

    const costPerYield = complete
      ? batchCost / yieldQty
      : null;

    const branchSetting = sellingPriceMap[menuId];

    const sellingPrice =
      branchSetting &&
      branchSetting.selling_price !== '' &&
      branchSetting.selling_price !== null &&
      branchSetting.selling_price !== undefined
        ? Number(branchSetting.selling_price)
        : Number(menu.base_price || 0);

    const grossProfit = costPerYield === null
      ? null
      : sellingPrice - costPerYield;

    const grossMarginPercent =
      costPerYield === null || sellingPrice <= 0
        ? null
        : grossProfit / sellingPrice * 100;

    output.push({
      recipeId: recipeId,
      menuId: menuId,
      menuName: String(menu.menu_name || ''),
      recipeName: String(recipe.recipe_name || ''),

      variantModifierName: String(
        recipe.variant_modifier_name || ''
      ),

      variantOptionName: String(
        recipe.variant_option_name || ''
      ),

      yieldQuantity: yieldQty,

      yieldUnitName: String(
        recipe.yield_unit_name || ''
      ),

      batchCost: complete ? batchCost : null,
      costPerMenu: costPerYield,

      sellingPrice: Number.isFinite(sellingPrice)
        ? sellingPrice
        : 0,

      grossProfit: grossProfit,
      grossMarginPercent: grossMarginPercent,
      isCostComplete: complete,
      items: itemDetails
    });
  });

  output.sort(function(a, b) {
    const nameCompare = a.menuName.localeCompare(
      b.menuName,
      'th'
    );

    if (nameCompare !== 0) return nameCompare;

    return a.variantOptionName.localeCompare(
      b.variantOptionName,
      'th'
    );
  });

  return {
    success: true,
    branchId: branchId,
    recipes: output,

    summary: {
      recipeCount: output.length,

      completeCount: output.filter(function(x) {
        return x.isCostComplete;
      }).length,

      incompleteCount: output.filter(function(x) {
        return !x.isCostComplete;
      }).length
    },

    note: 'ต้นทุนนี้เป็นต้นทุนคำนวณปัจจุบัน ไม่ใช่ต้นทุนย้อนหลัง ณ วันที่ขาย'
  };
}


function recipeCostingRead_(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + sheetName);
  }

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


function recipeCostingIsActive_(value) {
  const text = String(value || '').trim().toUpperCase();

  return value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'เปิดใช้งาน';
}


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

  return selectedBase === ingredientBase ||
    String(selectedUnit.unit_id || '') ===
      String(baseUnit.unit_id || '');
}


function recipeCostingDateMillis_(value) {
  const date = value instanceof Date
    ? value
    : new Date(value);

  return isNaN(date.getTime())
    ? 0
    : date.getTime();
}
