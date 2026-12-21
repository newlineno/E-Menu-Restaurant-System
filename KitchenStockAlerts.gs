
/**
 * E-MENU — KITCHEN STOCK ALERTS
 *
 * หน้าที่:
 * - ตรวจสอบวัตถุดิบคงเหลือของสาขาปัจจุบัน
 * - ตรวจสอบค่า Minimum ของวัตถุดิบ
 * - ใช้ค่า Minimum ของสาขาก่อน
 * - หากสาขาไม่มีค่า Minimum ให้ใช้ค่าจาก Ingredients
 * - แจ้งเตือนวัตถุดิบที่หมดหรือเหลือน้อย
 * - แสดงชื่อเมนูที่ใช้วัตถุดิบนั้น
 *
 * ข้อสำคัญ:
 * - อ่านข้อมูลอย่างเดียว ไม่แก้ไขข้อมูลในชีต
 * - ไม่ตัดสต็อก
 * - ไม่สร้าง Stock Movement
 * - ไม่บล็อกการรับออเดอร์หรือการทำอาหาร
 *
 * ใช้ชีตเดิม:
 * Ingredients
 * IngredientLots
 * BranchIngredientSettings
 * Units
 * Recipes
 * RecipeItems
 * Menus
 */


/**
 * โหลดรายการแจ้งเตือนวัตถุดิบสำหรับหน้าครัว
 *
 * เรียกจาก KitchenManagement.gs:
 *
 * kitchenGetStockAlerts_(
 *   ss,
 *   restaurantId,
 *   branchId
 * );
 *
 * @param {Spreadsheet} ss
 * @param {string} restaurantId
 * @param {string} branchId
 * @return {Array}
 */
function kitchenGetStockAlerts_(
  ss,
  restaurantId,
  branchId
) {

  restaurantId = String(
    restaurantId || ''
  ).trim();

  branchId = String(
    branchId || ''
  ).trim();

  if (!ss) {
    throw new Error('ไม่พบฐานข้อมูลร้านอาหาร');
  }

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านอาหารหรือสาขา');
  }


  /* ================================================
     1. โหลดข้อมูลวัตถุดิบของร้าน
  ================================================ */

  const ingredients = kitchenReadRows_(
    ss,
    'Ingredients'
  ).filter(function(row) {

    return String(row.restaurant_id || '') === restaurantId &&
      kitchenIsActive_(row.is_active);

  });


  if (!ingredients.length) {
    return [];
  }


  const ingredientMap = {};

  ingredients.forEach(function(row) {

    const id = String(
      row.ingredient_id || ''
    );

    if (!id) return;

    ingredientMap[id] = {
      ingredientId: id,

      ingredientName: String(
        row.ingredient_name || ''
      ),

      baseUnitId: String(
        row.base_unit_id || ''
      ),

      defaultMinimum: Math.max(
        0,
        Number(row.minimum_quantity || 0)
      )
    };

  });


  /* ================================================
     2. โหลดชื่อหน่วย
  ================================================ */

  const units = kitchenReadRows_(
    ss,
    'Units'
  );

  const unitMap = {};

  units.forEach(function(row) {

    const id = String(
      row.unit_id || ''
    );

    if (!id) return;

    unitMap[id] = String(
      row.unit_name || ''
    );

  });


  /* ================================================
     3. โหลด Stock Lot ของสาขาปัจจุบัน
  ================================================ */

  const lots = kitchenReadRows_(
    ss,
    'IngredientLots'
  ).filter(function(row) {

    return String(row.branch_id || '') === branchId;

  });


  const balanceMap = {};

  Object.keys(ingredientMap).forEach(function(id) {
    balanceMap[id] = 0;
  });


  lots.forEach(function(lot) {

    const ingredientId = String(
      lot.ingredient_id || ''
    );

    if (
      !Object.prototype.hasOwnProperty.call(
        balanceMap,
        ingredientId
      )
    ) {
      return;
    }

    const remaining = Number(
      lot.quantity_remaining || 0
    );

    if (!Number.isFinite(remaining)) {
      return;
    }

    balanceMap[ingredientId] += remaining;

  });


  /* ================================================
     4. โหลด Minimum ของแต่ละสาขา
  ================================================ */

  const branchSettings = kitchenReadRows_(
    ss,
    'BranchIngredientSettings'
  ).filter(function(row) {

    return String(row.branch_id || '') === branchId &&
      kitchenIsActive_(row.is_active);

  });


  const branchMinimumMap = {};

  branchSettings.forEach(function(row) {

    const ingredientId = String(
      row.ingredient_id || ''
    );

    if (!ingredientId) return;

    const minimum = Number(
      row.minimum_quantity || 0
    );

    if (!Number.isFinite(minimum)) {
      return;
    }

    branchMinimumMap[ingredientId] = Math.max(
      0,
      minimum
    );

  });


  /* ================================================
     5. โหลดสูตรอาหารที่เปิดใช้งาน
  ================================================ */

  const recipes = kitchenReadRows_(
    ss,
    'Recipes'
  ).filter(function(row) {

    return kitchenIsActive_(row.is_active);

  });


  if (!recipes.length) {
    return [];
  }


  const recipeMap = {};

  const recipeIds = {};

  recipes.forEach(function(recipe) {

    const recipeId = String(
      recipe.recipe_id || ''
    );

    const menuId = String(
      recipe.menu_id || ''
    );

    if (!recipeId || !menuId) return;

    recipeMap[recipeId] = {
      recipeId: recipeId,
      menuId: menuId
    };

    recipeIds[recipeId] = true;

  });


  /* ================================================
     6. โหลดเมนูที่เปิดใช้งานของร้าน
  ================================================ */

  const menus = kitchenReadRows_(
    ss,
    'Menus'
  ).filter(function(row) {

    return String(row.restaurant_id || '') === restaurantId &&
      kitchenIsActive_(row.is_active);

  });


  const menuMap = {};

  menus.forEach(function(menu) {

    const menuId = String(
      menu.menu_id || ''
    );

    if (!menuId) return;

    menuMap[menuId] = String(
      menu.menu_name || ''
    );

  });


  /* ================================================
     7. เชื่อมวัตถุดิบกับเมนูจาก RecipeItems
  ================================================ */

  const recipeItems = kitchenReadRows_(
    ss,
    'RecipeItems'
  );

  const affectedMenuMap = {};


  recipeItems.forEach(function(item) {

    const recipeId = String(
      item.recipe_id || ''
    );

    const ingredientId = String(
      item.ingredient_id || ''
    );

    if (
      !recipeIds[recipeId] ||
      !ingredientMap[ingredientId]
    ) {
      return;
    }

    const recipe = recipeMap[recipeId];

    if (!recipe) return;

    const menuId = recipe.menuId;

    const menuName = menuMap[menuId];

    if (!menuName) return;

    if (!affectedMenuMap[ingredientId]) {
      affectedMenuMap[ingredientId] = {};
    }

    affectedMenuMap[ingredientId][menuId] = menuName;

  });


  /* ================================================
     8. สร้างรายการแจ้งเตือน
  ================================================ */

  const alerts = [];

  Object.keys(ingredientMap).forEach(function(ingredientId) {

    const ingredient = ingredientMap[ingredientId];

    const affectedMenus = affectedMenuMap[ingredientId]
      ? Object.keys(
          affectedMenuMap[ingredientId]
        ).map(function(menuId) {
          return affectedMenuMap[ingredientId][menuId];
        })
      : [];


    // แสดงเฉพาะวัตถุดิบที่ถูกใช้ในสูตรของเมนูที่เปิดใช้งาน
    if (!affectedMenus.length) {
      return;
    }


    const quantity = Number(
      balanceMap[ingredientId] || 0
    );


    // ใช้ Minimum ของสาขาก่อน
    // ถ้าไม่มีการตั้งค่าของสาขา ใช้ Minimum จาก Ingredients
    const minimumQuantity =
      Object.prototype.hasOwnProperty.call(
        branchMinimumMap,
        ingredientId
      )
        ? branchMinimumMap[ingredientId]
        : ingredient.defaultMinimum;


    let status = '';

    let statusLabel = '';

    let message = '';


    // ไม่มีวัตถุดิบเหลือ
    if (quantity <= 0) {

      status = 'OUT';

      statusLabel = 'วัตถุดิบหมด';

      message =
        'วัตถุดิบหมด ควรตรวจสอบและเติมสต็อก';

    }

    // เหลือน้อยกว่าหรือเท่ากับ Minimum
    else if (
      minimumQuantity > 0 &&
      quantity <= minimumQuantity
    ) {

      status = 'LOW';

      statusLabel = 'วัตถุดิบใกล้หมด';

      message =
        'วัตถุดิบเหลือน้อยกว่าหรือเท่ากับจำนวนขั้นต่ำ';

    }


    // ไม่มีปัญหา ไม่ต้องแสดงแจ้งเตือน
    if (!status) {
      return;
    }


    alerts.push({

      ingredientId: ingredientId,

      ingredientName: ingredient.ingredientName,

      quantity: quantity,

      unitId: ingredient.baseUnitId,

      unitName:
        unitMap[ingredient.baseUnitId] ||
        'ไม่พบหน่วย',

      minimumQuantity: minimumQuantity,

      status: status,

      statusLabel: statusLabel,

      message: message,

      affectedMenus: affectedMenus

    });

  });


  /* ================================================
     9. เรียงลำดับความสำคัญ
  ================================================ */

  alerts.sort(function(a, b) {

    // วัตถุดิบหมดแสดงก่อน
    if (a.status !== b.status) {
      return a.status === 'OUT' ? -1 : 1;
    }

    return String(
      a.ingredientName
    ).localeCompare(
      String(b.ingredientName),
      'th'
    );

  });


  return alerts;

}
