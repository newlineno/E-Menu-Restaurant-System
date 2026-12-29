
/**
 * E-MENU — WEB APP ENTRY
 * Main Page Router
 * Version: 1.0.2
 */

function doGet(e) {
  const page = e && e.parameter
    ? String(e.parameter.page || '').trim()
    : '';

  let fileName = 'Login';
  let title = 'E-Menu — เข้าสู่ระบบ';

  // Restaurant Management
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

  // Inventory Management
  } else if (page === 'ingredients') {
    fileName = 'IngredientManagementPage';
    title = 'E-Menu — จัดการวัตถุดิบ';

  } else if (page === 'stock') {
    fileName = 'StockManagementPage';
    title = 'E-Menu — จัดการสต็อก';

  } else if (page === 'recipes') {
    fileName = 'RecipeManagementPage';
    title = 'E-Menu — จัดการสูตรอาหาร';

  // Order Management
  } else if (page === 'orders') {
    fileName = 'OrderManagementPage';
    title = 'E-Menu — รายการสั่งอาหาร';

  } else if (page === 'kitchen') {
    fileName = 'KitchenDisplayPage';
    title = 'E-Menu — ระบบหน้าครัว';

  } else if (page === 'cancel-requests') {
    fileName = 'KitchenCancellationReviewPage';
    title = 'E-Menu — อนุมัติยกเลิกออเดอร์';

  // Table Management
  } else if (page === 'tables') {
    fileName = 'TableManagementPage';
    title = 'E-Menu — จัดการโต๊ะ';

  // Payment Management
  } else if (page === 'cashier') {
    fileName = 'CashierPage';
    title = 'E-Menu — แคชเชียร์และคิดเงิน';

  } else if (page === 'payment-history') {
    fileName = 'CashierPaymentHistoryPage';
    title = 'E-Menu — ประวัติการชำระเงิน';

  // Reports
  } else if (page === 'sales-report') {
    fileName = 'SalesReportPage';
    title = 'E-Menu — รายงานยอดขาย';

  } else if (page === 'export-reports') {
    fileName = 'ExportReportsPage';
    title = 'E-Menu — ส่งออกรายงาน';

  } else if (page === 'data-retention') {
    fileName = 'DataRetentionPage';
    title = 'E-Menu — จัดการพื้นที่และข้อมูลระบบ';

  } else if (page === 'cost-report') {
    fileName = 'RecipeCostReportPage';
    title = 'E-Menu — รายงานต้นทุนอาหาร';

  } else if (page === 'profit-loss') {
    fileName = 'ProfitLossReportPage';
    title = 'E-Menu — รายงานกำไรและขาดทุน';

  } else if (page === 'expenses') {
    fileName = 'ExpenseManagementPage';
    title = 'E-Menu — จัดการค่าใช้จ่าย';

  // Customer
  } else if (page === 'customer') {
    fileName = 'CustomerPage';
    title = 'E-Menu — ยินดีต้อนรับ';
  }

  const template = HtmlService.createTemplateFromFile(fileName);

  template.APP_URL = ScriptApp.getService().getUrl();

  template.CUSTOMER_TOKEN = e && e.parameter
    ? String(e.parameter.token || '').trim()
    : '';

  return template
    .evaluate()
    .setTitle(title)
    .addMetaTag(
      'viewport',
      'width=device-width, initial-scale=1'
    );
}
