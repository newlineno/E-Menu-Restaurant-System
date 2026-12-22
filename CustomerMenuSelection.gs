
/**
 * CUSTOMER MENU SELECTION
 * โหลดตัวเลือกอาหารสำหรับลูกค้าจาก QR Token
 *
 * ใช้ชีตเดิม:
 * Tables, Branches, Menus
 * Modifiers, ModifierOptions
 * MenuModifiers, BranchModifierSettings
 *
 * ไม่สร้างชีตใหม่
 * ไม่ต้อง Login พนักงาน
 * ไม่แก้ไข OrderManagement
 */

function getCustomerMenuModifiers(publicToken) {
  // ตรวจสอบสิทธิ์ของโต๊ะก่อน
  const page = getCustomerPageData(publicToken);

  if (!page || !page.success) {
    throw new Error('ไม่สามารถตรวจสอบโต๊ะได้');
  }

  const branchId = customerMenuFindBranchId_(publicToken);
  const restaurantId = customerMenuFindRestaurantId_(branchId);

  if (!branchId || !restaurantId) {
    throw new Error('ไม่พบข้อมูลร้านหรือสาขา');
  }

  const ss = getTableManagementSpreadsheet_();

  const modifierSheet = ss.getSheetByName('Modifiers');
  const optionSheet = ss.getSheetByName('ModifierOptions');
  const linkSheet = ss.getSheetByName('MenuModifiers');
  const branchSheet = ss.getSheetByName('BranchModifierSettings');

  if (!modifierSheet || !optionSheet || !linkSheet) {
    throw new Error('ไม่พบข้อมูลตัวเลือกอาหาร กรุณาตรวจสอบชีต');
  }

  const modifiers = customerMenuReadObjects_(modifierSheet)
    .filter(function(row) {
      return String(row.restaurant_id || '') === restaurantId &&
        customerMenuIsActive_(row.is_active);
    });

  const modifierMap = {};

  modifiers.forEach(function(row) {
    modifierMap[String(row.modifier_id)] = row;
  });

  const branchSettings = branchSheet
    ? customerMenuReadObjects_(branchSheet)
    : [];

  const branchMap = {};

  branchSettings.forEach(function(row) {
    if (String(row.branch_id || '') === branchId) {
      branchMap[String(row.option_id)] = row;
    }
  });

  const options = customerMenuReadObjects_(optionSheet)
    .filter(function(row) {
      return modifierMap[String(row.modifier_id)] &&
        customerMenuIsActive_(row.is_active);
    });

  const optionsMap = {};

  options.forEach(function(row) {
    const optionId = String(row.option_id);
    const setting = branchMap[optionId];

    if (setting && !customerSelectionAvailable_(setting.is_available)) {
      return;
    }

    const price =
      setting &&
      setting.price_delta !== '' &&
      setting.price_delta !== null &&
      setting.price_delta !== undefined
        ? Number(setting.price_delta)
        : Number(row.price_delta || 0);

    const modifierId = String(row.modifier_id);

    if (!optionsMap[modifierId]) {
      optionsMap[modifierId] = [];
    }

    optionsMap[modifierId].push({
      optionId: optionId,
      optionName: String(row.option_name || ''),
      priceDelta: Number.isFinite(price) ? price : 0,
      sortOrder: Number(row.sort_order || 0)
    });
  });

  const links = customerMenuReadObjects_(linkSheet)
    .filter(function(row) {
      return customerMenuIsActive_(row.is_active) &&
        modifierMap[String(row.modifier_id)];
    });

  const result = {};

  links.forEach(function(link) {
    const menuId = String(link.menu_id || '');
    const modifierId = String(link.modifier_id || '');
    const modifier = modifierMap[modifierId];

    if (!modifier) return;

    const modifierOptions = optionsMap[modifierId] || [];

    if (!result[menuId]) {
      result[menuId] = [];
    }

    result[menuId].push({
      modifierId: modifierId,
      modifierName: String(modifier.modifier_name || ''),
      selectionType: String(
        modifier.selection_type || 'SINGLE'
      ).toUpperCase(),
      isRequired: customerMenuIsActive_(modifier.is_required),
      minSelect: Number(modifier.min_select || 0),
      maxSelect: Number(modifier.max_select || 1),
      sortOrder: Number(link.sort_order || 0),
      options: modifierOptions.sort(function(a, b) {
        return a.sortOrder - b.sortOrder;
      })
    });
  });

  Object.keys(result).forEach(function(menuId) {
    result[menuId].sort(function(a, b) {
      return a.sortOrder - b.sortOrder;
    });
  });

  return {
    success: true,
    menuModifiers: result
  };
}


function customerSelectionAvailable_(value) {
  const text = String(value).trim().toUpperCase();

  return value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'AVAILABLE' ||
    text === 'ENABLED' ||
    text === 'เปิดใช้งาน';
}
