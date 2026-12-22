
/**
 * E-MENU — CUSTOMER MENU
 * Stage 1: แสดงหมวดหมู่และรายการอาหารให้ลูกค้า
 *
 * ใช้ข้อมูลเดิมจาก:
 * - Categories
 * - Menus
 * - BranchMenuSettings
 *
 * ตรวจสอบโต๊ะและสาขาด้วย Public Token ก่อนส่งข้อมูล
 * ไม่มีการสร้างชีตใหม่ และไม่มีการแก้ไขข้อมูลเดิม
 */

function getCustomerMenuData(publicToken) {
  // ตรวจสอบ Token, โต๊ะ, สาขา และร้านอาหารก่อน
  const pageData = getCustomerPageData(publicToken);

  if (!pageData || pageData.success !== true) {
    throw new Error('ไม่สามารถตรวจสอบข้อมูลโต๊ะได้');
  }

  const ss = getTableManagementSpreadsheet_();

  const categorySheet = ss.getSheetByName('Categories');
  const menuSheet = ss.getSheetByName('Menus');
  const branchMenuSheet = ss.getSheetByName('BranchMenuSettings');

  if (!categorySheet || !menuSheet) {
    throw new Error('ไม่พบข้อมูลหมวดหมู่หรือรายการอาหาร');
  }

  const branchId = customerMenuFindBranchId_(publicToken);
  if (!branchId) {
    throw new Error('ไม่พบข้อมูลสาขาของโต๊ะนี้');
  }

  const restaurantId = customerMenuFindRestaurantId_(branchId);
  if (!restaurantId) {
    throw new Error('ไม่พบข้อมูลร้านอาหารของสาขานี้');
  }

  const categories = customerMenuReadObjects_(categorySheet)
    .filter(function(row) {
      return String(row.restaurant_id || '').trim() === restaurantId &&
        customerMenuIsActive_(row.is_active);
    })
    .map(function(row) {
      return {
        categoryId: String(row.category_id || ''),
        categoryName: String(row.category_name || '')
      };
    });

  const categoryMap = {};
  categories.forEach(function(category) {
    categoryMap[category.categoryId] = category.categoryName;
  });

  const branchSettings = branchMenuSheet
    ? customerMenuReadObjects_(branchMenuSheet)
    : [];

  const settingsByMenu = {};

  branchSettings.forEach(function(row) {
    if (String(row.branch_id || '').trim() === branchId) {
      settingsByMenu[String(row.menu_id || '').trim()] = row;
    }
  });

  const menus = customerMenuReadObjects_(menuSheet)
    .filter(function(row) {
      const menuId = String(row.menu_id || '').trim();
      const categoryId = String(row.category_id || '').trim();

      if (
        String(row.restaurant_id || '').trim() !== restaurantId ||
        !customerMenuIsActive_(row.is_active) ||
        !categoryMap[categoryId]
      ) {
        return false;
      }

      const setting = settingsByMenu[menuId];

      // หากมีการตั้งค่าประจำสาขา ต้องเปิดขายและพร้อมขาย
      if (setting) {
        const saleStatus = String(
          setting.sale_status || 'ENABLED'
        ).trim().toUpperCase();

        const availabilityStatus = String(
          setting.availability_status || 'AVAILABLE'
        ).trim().toUpperCase();

        if (saleStatus !== 'ENABLED') return false;
        if (availabilityStatus !== 'AVAILABLE') return false;
      }

      return true;
    })
    .map(function(row) {
      const menuId = String(row.menu_id || '').trim();
      const setting = settingsByMenu[menuId] || {};

      const basePrice = Number(row.base_price || 0);
      const hasSellingPrice =
        setting.selling_price !== '' &&
        setting.selling_price !== null &&
        setting.selling_price !== undefined;

      const price = hasSellingPrice
        ? Number(setting.selling_price)
        : basePrice;

      return {
        menuId: menuId,
        categoryId: String(row.category_id || ''),
        categoryName: categoryMap[String(row.category_id || '')] || '',
        menuName: String(row.menu_name || ''),
        description: String(row.description || ''),
        imageUrl: customerMenuSafeImageUrl_(row.image_url),
        price: Number.isFinite(price) ? price : basePrice,
        sortOrder: Number(row.sort_order || 0)
      };
    })
    .sort(function(a, b) {
      if (a.sortOrder !== b.sortOrder) {
        return a.sortOrder - b.sortOrder;
      }
      return a.menuName.localeCompare(b.menuName, 'th');
    });

  return {
    success: true,
    restaurant: pageData.restaurant,
    branch: pageData.branch,
    table: pageData.table,
    categories: categories,
    menus: menus,
    currency: 'THB'
  };
}


/**
 * หา Branch ID จาก Token ของโต๊ะ
 */
function customerMenuFindBranchId_(publicToken) {
  const ss = getTableManagementSpreadsheet_();
  const sheet = ss.getSheetByName('Tables');

  if (!sheet) throw new Error('ไม่พบชีต Tables');

  const rows = customerMenuReadObjects_(sheet);

  const table = rows.find(function(row) {
    return String(row.public_token || '').toLowerCase() ===
      String(publicToken || '').trim().toLowerCase();
  });

  return table ? String(table.branch_id || '').trim() : '';
}


/**
 * หา Restaurant ID จาก Branch ID
 */
function customerMenuFindRestaurantId_(branchId) {
  const ss = getTableManagementSpreadsheet_();
  const sheet = ss.getSheetByName('Branches');

  if (!sheet) throw new Error('ไม่พบชีต Branches');

  const rows = customerMenuReadObjects_(sheet);

  const branch = rows.find(function(row) {
    return String(row.branch_id || '').trim() === branchId &&
      String(row.status || '').toUpperCase() === 'ACTIVE';
  });

  return branch ? String(branch.restaurant_id || '').trim() : '';
}


/**
 * อ่านข้อมูลจากชีตเป็น Object โดยอ้างอิงชื่อหัวตาราง
 */
function customerMenuReadObjects_(sheet) {
  if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < 1) {
    return [];
  }

  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(function(value) {
    return String(value || '').trim();
  });

  return values.slice(1).map(function(row) {
    const item = {};

    headers.forEach(function(header, index) {
      if (header) item[header] = row[index];
    });

    return item;
  });
}


/**
 * ตรวจสอบสถานะใช้งาน
 */
function customerMenuIsActive_(value) {
  const text = String(value).trim().toUpperCase();

  return value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE';
}


/**
 * ยอมรับเฉพาะ URL รูปภาพ HTTPS
 */
function customerMenuSafeImageUrl_(value) {
  const url = String(value || '').trim();

  return /^https:\/\/\S+$/i.test(url) ? url : '';
}
