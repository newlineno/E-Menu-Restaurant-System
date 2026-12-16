
/**
 * E-MENU — WEB APP ENTRY
 * Stage 3.7.2
 *
 * หน้าเริ่มต้นและหน้าโมดูลของ Web App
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
  }

  return HtmlService
    .createHtmlOutputFromFile(fileName)
    .setTitle(title)
    .addMetaTag(
      'viewport',
      'width=device-width, initial-scale=1'
    );
}
