
/**
 * E-MENU — WEB APP ENTRY
 * หน้าที่:
 * - กำหนดเส้นทางหน้า Web App
 * - เปิดหน้า Login และหน้าจัดการระบบ
 * - รองรับหน้า Order Management
 * - รองรับหน้า Kitchen Display
 * - รองรับหน้า Table Management
 * - ส่ง APP_URL ให้ HTML Template
 */

function doGet(e) {
  const page = e && e.parameter
    ? String(e.parameter.page || '').trim()
    : '';

  let fileName = 'Login';
  let title = 'E-Menu — เข้าสู่ระบบ';

  if (page === 'restaurant') {
    fileName = 'RestaurantProfilePage';
    title = 'E-Menu — ข้อมูลร้านอาหาร';

  } else if (page === 'branches') {
    fileName = 'BranchManagementPage';
    title = 'E-Menu — จัดการสาขา';

  } else if (page === 'categories') {
    fileName = 'CategoryManagementPage';
    title = 'E-Menu — จัดการหมวดหมู่อาหาร';

  } else if (page === 'menus') {
    fileName = 'MenuManagementPage';
    title = 'E-Menu — จัดการรายการอาหาร';

  } else if (page === 'menu-options') {
    fileName = 'MenuOptionsPage';
    title = 'E-Menu — ตัวเลือกและการตั้งค่าสาขา';

  } else if (page === 'ingredients') {
    fileName = 'IngredientManagementPage';
    title = 'E-Menu — จัดการวัตถุดิบ';

  } else if (page === 'stock') {
    fileName = 'StockManagementPage';
    title = 'E-Menu — จัดการสต็อก';

  } else if (page === 'recipes') {
    fileName = 'RecipeManagementPage';
    title = 'E-Menu — จัดการสูตรอาหาร';

  } else if (page === 'orders') {
    fileName = 'OrderManagementPage';
    title = 'E-Menu — รายการสั่งอาหาร';

  } else if (page === 'kitchen') {
    fileName = 'KitchenDisplayPage';
    title = 'E-Menu — ระบบหน้าครัว';

  } else if (page === 'tables') {
    fileName = 'TableManagementPage';
    title = 'E-Menu — จัดการโต๊ะ';
  }

  const template = HtmlService.createTemplateFromFile(fileName);

  template.APP_URL = ScriptApp.getService().getUrl();

  return template
    .evaluate()
    .setTitle(title)
    .addMetaTag(
      'viewport',
      'width=device-width, initial-scale=1'
    );
}
