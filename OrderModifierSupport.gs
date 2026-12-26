
/**
 * E-MENU — ORDER MODIFIER SUPPORT
 * Stage 5.2
 *
 * หน้าที่:
 * 1. โหลดตัวเลือกอาหารของแต่ละเมนู
 * 2. ตรวจสอบตัวเลือกก่อนสร้างออเดอร์
 * 3. บันทึกตัวเลือกและราคา ณ เวลาสั่ง
 * 4. ปรับยอดรวมออเดอร์ให้รวมราคาเพิ่มเติม
 *
 * ใช้ชีตเดิม:
 * Menus
 * Modifiers
 * ModifierOptions
 * MenuModifiers
 * BranchModifierSettings
 * OrderItems
 * OrderItemModifiers
 * Orders
 *
 * IMPORTANT:
 * - ไม่ตัดสต็อก
 * - ไม่แก้ไข OrderManagement.gs เดิม
 */

const ORDER_MODIFIER_CONFIG = Object.freeze({
  MODIFIER_HEADERS: [
    'modifier_id',
    'restaurant_id',
    'modifier_name',
    'selection_type',
    'is_required',
    'min_select',
    'max_select',
    'is_active'
  ],

  OPTION_HEADERS: [
    'option_id',
    'modifier_id',
    'option_name',
    'price_delta',
    'cost_delta',
    'is_active',
    'sort_order'
  ],

  MENU_MODIFIER_HEADERS: [
    'menu_modifier_id',
    'menu_id',
    'modifier_id',
    'sort_order',
    'is_active'
  ],

  BRANCH_SETTING_HEADERS: [
    'branch_id',
    'option_id',
    'price_delta',
    'is_available'
  ],

  ORDER_MODIFIER_HEADERS: [
    'id',
    'order_item_id',
    'modifier_id',
    'option_id',
    'modifier_name_snapshot',
    'option_name_snapshot',
    'price_delta_snapshot',
    'cost_delta_snapshot',
    'quantity'
  ]
});


/* =====================================================
   HELPERS
===================================================== */

function orderModifierIsActive_(value) {
  const text = String(value || '').trim().toUpperCase();

  return value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'ENABLED' ||
    text === 'AVAILABLE' ||
    text === 'เปิดใช้งาน';
}


function orderModifierId_(prefix) {
  return prefix + '_' +
    Utilities.getUuid().replace(/-/g, '').toUpperCase();
}


function orderModifierNumber_(value, fallback) {
  if (value === '' || value === null || value === undefined) {
    return fallback;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}


function orderModifierReadSheet_(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + sheetName);
  }

  const values = sheet.getDataRange().getValues();

  if (values.length < 2) return [];

  const headers = values[0].map(String);

  return values.slice(1).map(function(row, index) {
    const record = { _row: index + 2 };

    headers.forEach(function(header, column) {
      record[header] = row[column];
    });

    return record;
  });
}


function orderModifierRequireHeaders_(ss, sheetName, requiredHeaders) {
  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error('ไม่พบชีต ' + sheetName);
  }

  const lastColumn = sheet.getLastColumn();

  if (lastColumn < requiredHeaders.length) {
    throw new Error('หัวตารางชีต ' + sheetName + ' ไม่ครบ');
  }

  const headers = sheet.getRange(
    1, 1, 1, lastColumn
  ).getDisplayValues()[0];

  const missing = requiredHeaders.filter(function(header) {
    return headers.indexOf(header) < 0;
  });

  if (missing.length) {
    throw new Error(
      'ชีต ' + sheetName +
      ' ขาดคอลัมน์: ' + missing.join(', ')
    );
  }

  return sheet;
}


/* =====================================================
   LOAD MODIFIERS FOR ORDER PAGE
===================================================== */

/**
 * โหลดกลุ่มตัวเลือกและตัวเลือกย่อยของเมนูที่เปิดขาย
 *
 * เรียกจากหน้า Order Management:
 * google.script.run.getOrderModifierData(token)
 */
function getOrderModifierData(token) {
  const session = requireUserPermission(
    token,
    'ORDER_CREATE'
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านหรือสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const modifiers = orderModifierReadSheet_(
    ss, 'Modifiers'
  ).filter(function(row) {
    return String(row.restaurant_id) === restaurantId &&
      orderModifierIsActive_(row.is_active);
  });

  const modifierMap = {};

  modifiers.forEach(function(row) {
    modifierMap[String(row.modifier_id)] = row;
  });

  const options = orderModifierReadSheet_(
    ss, 'ModifierOptions'
  ).filter(function(row) {
    return modifierMap[String(row.modifier_id)] &&
      orderModifierIsActive_(row.is_active);
  });

  const branchSettings = orderModifierReadSheet_(
    ss, 'BranchModifierSettings'
  ).filter(function(row) {
    return String(row.branch_id) === branchId;
  });

  const branchSettingMap = {};

  branchSettings.forEach(function(row) {
    branchSettingMap[String(row.option_id)] = row;
  });

  const optionsByModifier = {};

  options.forEach(function(row) {
    const modifierId = String(row.modifier_id);
    const branchSetting = branchSettingMap[
      String(row.option_id)
    ];

    if (
      branchSetting &&
      !orderModifierIsActive_(branchSetting.is_available)
    ) {
      return;
    }

    if (!optionsByModifier[modifierId]) {
      optionsByModifier[modifierId] = [];
    }

    const branchPrice =
      branchSetting &&
      branchSetting.price_delta !== '' &&
      branchSetting.price_delta !== null
        ? Number(branchSetting.price_delta)
        : Number(row.price_delta || 0);

    optionsByModifier[modifierId].push({
      optionId: String(row.option_id),
      optionName: String(row.option_name || ''),
      priceDelta: branchPrice,
      costDelta: Number(row.cost_delta || 0),
      sortOrder: Number(row.sort_order || 0)
    });
  });

  const links = orderModifierReadSheet_(
    ss, 'MenuModifiers'
  ).filter(function(row) {
    return orderModifierIsActive_(row.is_active) &&
      modifierMap[String(row.modifier_id)];
  });

  const menus = orderModifierReadSheet_(
    ss, 'Menus'
  ).filter(function(row) {
    return String(row.restaurant_id) === restaurantId &&
      orderModifierIsActive_(row.is_active);
  });

  const menuModifiers = {};

  links.forEach(function(link) {
    const menuId = String(link.menu_id);
    const modifierId = String(link.modifier_id);
    const modifier = modifierMap[modifierId];
    const modifierOptions = optionsByModifier[modifierId] || [];

    if (!modifier || !modifierOptions.length) return;

    if (!menuModifiers[menuId]) {
      menuModifiers[menuId] = [];
    }

    menuModifiers[menuId].push({
      modifierId: modifierId,
      modifierName: String(modifier.modifier_name || ''),
      selectionType: String(
        modifier.selection_type || 'SINGLE'
      ).toUpperCase(),
      isRequired: orderModifierIsActive_(
        modifier.is_required
      ),
      minSelect: Number(modifier.min_select || 0),
      maxSelect: Number(modifier.max_select || 1),
      sortOrder: Number(link.sort_order || 0),
      options: modifierOptions.sort(function(a, b) {
        return a.sortOrder - b.sortOrder;
      })
    });
  });

  Object.keys(menuModifiers).forEach(function(menuId) {
    menuModifiers[menuId].sort(function(a, b) {
      return a.sortOrder - b.sortOrder;
    });
  });

  return {
    success: true,
    menuModifiers: menuModifiers
  };
}


/* =====================================================
   VALIDATE SELECTED MODIFIERS
===================================================== */

function orderModifierPrepareItems_(
  ss,
  restaurantId,
  branchId,
  inputItems
) {
  const menuRows = orderModifierReadSheet_(ss, 'Menus');
  const modifierRows = orderModifierReadSheet_(ss, 'Modifiers');
  const optionRows = orderModifierReadSheet_(ss, 'ModifierOptions');
  const linkRows = orderModifierReadSheet_(ss, 'MenuModifiers');
  const branchRows = orderModifierReadSheet_(
    ss, 'BranchModifierSettings'
  );

  const menuMap = {};

  menuRows.forEach(function(row) {
    if (
      String(row.restaurant_id) === restaurantId &&
      orderModifierIsActive_(row.is_active)
    ) {
      menuMap[String(row.menu_id)] = row;
    }
  });

  const modifierMap = {};

  modifierRows.forEach(function(row) {
    if (
      String(row.restaurant_id) === restaurantId &&
      orderModifierIsActive_(row.is_active)
    ) {
      modifierMap[String(row.modifier_id)] = row;
    }
  });

  const optionMap = {};

  optionRows.forEach(function(row) {
    if (orderModifierIsActive_(row.is_active)) {
      optionMap[String(row.option_id)] = row;
    }
  });

  const branchSettingMap = {};

  branchRows.forEach(function(row) {
    if (String(row.branch_id) === branchId) {
      branchSettingMap[String(row.option_id)] = row;
    }
  });

  const linkMap = {};

  linkRows.forEach(function(row) {
    if (!orderModifierIsActive_(row.is_active)) return;

    const key = String(row.menu_id) + '|' +
      String(row.modifier_id);

    linkMap[key] = true;
  });

  return inputItems.map(function(item, itemIndex) {
    const menuId = String(item.menuId || '');
    const menu = menuMap[menuId];

    if (!menu) {
      throw new Error(
        'ไม่พบเมนูที่รายการ ' + (itemIndex + 1)
      );
    }

    const selected = Array.isArray(item.modifiers)
      ? item.modifiers
      : [];

    const allowedModifiers = modifierRows.filter(function(row) {
      return (
        String(row.restaurant_id) === restaurantId &&
        orderModifierIsActive_(row.is_active) &&
        linkMap[menuId + '|' + String(row.modifier_id)]
      );
    });

    const selectedByModifier = {};

    selected.forEach(function(choice) {
      const modifierId = String(choice.modifierId || '');
      const optionId = String(choice.optionId || '');

      if (!modifierId || !optionId) {
        throw new Error('พบข้อมูลตัวเลือกไม่สมบูรณ์');
      }

      if (!selectedByModifier[modifierId]) {
        selectedByModifier[modifierId] = [];
      }

      selectedByModifier[modifierId].push(choice);
    });

    const preparedModifiers = [];
    let extraUnitPrice = 0;
    let extraUnitCost = 0;

    allowedModifiers.forEach(function(modifier) {
      const modifierId = String(modifier.modifier_id);
      const choices = selectedByModifier[modifierId] || [];

      const required = orderModifierIsActive_(
        modifier.is_required
      );

      const minSelect = Number(modifier.min_select || 0);
      const maxSelect = Number(modifier.max_select || 1);
      const effectiveMin = required
        ? Math.max(1, minSelect)
        : minSelect;

      if (choices.length < effectiveMin) {
        throw new Error(
          'กรุณาเลือก ' + modifier.modifier_name
        );
      }

      if (choices.length > maxSelect) {
        throw new Error(
          'เลือก ' + modifier.modifier_name +
          ' ได้ไม่เกิน ' + maxSelect + ' รายการ'
        );
      }

      if (
        String(modifier.selection_type).toUpperCase() === 'SINGLE' &&
        choices.length > 1
      ) {
        throw new Error(
          modifier.modifier_name + ' เลือกได้เพียง 1 รายการ'
        );
      }

      const seenOptions = {};

      choices.forEach(function(choice) {
        const optionId = String(choice.optionId);
        const option = optionMap[optionId];

        if (
          !option ||
          String(option.modifier_id) !== modifierId
        ) {
          throw new Error('พบตัวเลือกที่ไม่ตรงกับกลุ่ม');
        }

        if (seenOptions[optionId]) {
          throw new Error('พบตัวเลือกซ้ำในรายการเดียวกัน');
        }
        seenOptions[optionId] = true;

        const branchSetting = branchSettingMap[optionId];

        if (
          branchSetting &&
          !orderModifierIsActive_(branchSetting.is_available)
        ) {
          throw new Error(
            'ตัวเลือก ' + option.option_name +
            ' ไม่พร้อมให้บริการในสาขานี้'
          );
        }

        const optionQuantity = Number(choice.quantity || 1);

        if (
          !Number.isFinite(optionQuantity) ||
          optionQuantity <= 0 ||
          optionQuantity > 99
        ) {
          throw new Error('จำนวนตัวเลือกไม่ถูกต้อง');
        }

        const priceDelta =
          branchSetting &&
          branchSetting.price_delta !== '' &&
          branchSetting.price_delta !== null
            ? Number(branchSetting.price_delta)
            : Number(option.price_delta || 0);

        const costDelta = Number(option.cost_delta || 0);

        if (
          !Number.isFinite(priceDelta) ||
          priceDelta < 0 ||
          !Number.isFinite(costDelta) ||
          costDelta < 0
        ) {
          throw new Error('ราคาหรือต้นทุนตัวเลือกไม่ถูกต้อง');
        }

        extraUnitPrice += priceDelta * optionQuantity;
        extraUnitCost += costDelta * optionQuantity;

        preparedModifiers.push({
          modifierId: modifierId,
          optionId: optionId,
          modifierName: String(modifier.modifier_name || ''),
          optionName: String(option.option_name || ''),
          priceDelta: priceDelta,
          costDelta: costDelta,
          quantity: optionQuantity
        });
      });
    });

    // ป้องกันการส่ง modifier ที่ไม่ได้ผูกกับเมนูนี้
    Object.keys(selectedByModifier).forEach(function(modifierId) {
      if (!linkMap[menuId + '|' + modifierId]) {
        throw new Error(
          'ตัวเลือกที่เลือกไม่ได้ผูกกับเมนู ' +
          String(menu.menu_name || '')
        );
      }
    });

    return {
      menuId: menuId,
      modifiers: preparedModifiers,
      extraUnitPrice: extraUnitPrice,
      extraUnitCost: extraUnitCost
    };
  });
}


/* =====================================================
   CREATE ORDER WITH MODIFIERS
===================================================== */

/**
 * สร้างออเดอร์พร้อมตัวเลือกอาหาร
 *
 * data = {
 *   orderType: 'DINE_IN' หรือ 'TAKEAWAY',
 *   tableSessionId: '',
 *   note: '',
 *   items: [
 *     {
 *       menuId: '',
 *       quantity: 1,
 *       note: '',
 *       modifiers: [
 *         {
 *           modifierId: '',
 *           optionId: '',
 *           quantity: 1
 *         }
 *       ]
 *     }
 *   ]
 * }
 *
 * ฟังก์ชันนี้เรียก createOrderForSession เดิม
 * แล้วบันทึกตัวเลือกและปรับยอดเงิน
 *
 * ไม่มีการตัดสต็อก
 */
function createOrderWithModifiersForSession(token, data) {
  const session = requireUserPermission(
    token,
    'ORDER_CREATE'
  );

  if (!data || !Array.isArray(data.items) || !data.items.length) {
    throw new Error('กรุณาเพิ่มรายการอาหาร');
  }

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านหรือสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  // ตรวจสอบตัวเลือกทั้งหมดก่อนสร้างออเดอร์
  const prepared = orderModifierPrepareItems_(
    ss,
    restaurantId,
    branchId,
    data.items
  );

  // ส่งเฉพาะข้อมูลที่ API เดิมรองรับไปสร้างออเดอร์
  const baseData = {
    orderType: data.orderType,
    tableSessionId: data.tableSessionId,
    note: data.note,
    items: data.items.map(function(item) {
      return {
        menuId: item.menuId,
        quantity: item.quantity,
        note: item.note
      };
    })
  };

  const result = createOrderForSession(token, baseData);

  if (!result || !result.success || !result.orderId) {
    throw new Error('ไม่สามารถสร้างออเดอร์ได้');
  }

  const orderId = String(result.orderId);

  const itemSheet = orderModifierRequireHeaders_(
    ss,
    'OrderItems',
    [
      'order_item_id',
      'order_id',
      'menu_id',
      'quantity',
      'unit_price',
      'line_total',
      'cost_snapshot'
    ]
  );

  const modifierSheet = orderModifierRequireHeaders_(
    ss,
    'OrderItemModifiers',
    ORDER_MODIFIER_CONFIG.ORDER_MODIFIER_HEADERS
  );

  const orderSheet = orderModifierRequireHeaders_(
    ss,
    'Orders',
    [
      'order_id',
      'subtotal',
      'grand_total',
      'balance_due'
    ]
  );

  const itemHeaders = itemSheet.getRange(
    1, 1, 1, itemSheet.getLastColumn()
  ).getDisplayValues()[0];

  const itemValues = itemSheet.getDataRange().getValues();
  const orderItemRows = [];

  for (let i = 1; i < itemValues.length; i++) {
    const row = itemValues[i];
    const record = {};

    itemHeaders.forEach(function(header, index) {
      record[header] = row[index];
    });

    if (String(record.order_id) === orderId) {
      record._row = i + 1;
      orderItemRows.push(record);
    }
  }

  if (orderItemRows.length !== data.items.length) {
    throw new Error(
      'สร้างออเดอร์แล้ว แต่จำนวนรายการไม่ตรงกัน กรุณาตรวจสอบชีต OrderItems'
    );
  }

  const now = new Date();
  let correctedSubtotal = 0;

  prepared.forEach(function(preparedItem, index) {
    const itemRow = orderItemRows[index];
    const inputItem = data.items[index];
    const quantity = Number(inputItem.quantity);

    const baseUnitPrice = Number(itemRow.unit_price || 0);
    const baseLineTotal = baseUnitPrice * quantity;
    const finalUnitPrice =
      baseUnitPrice + preparedItem.extraUnitPrice;

    const finalLineTotal = finalUnitPrice * quantity;

    correctedSubtotal += finalLineTotal;

    // ปรับราคาต่อหน่วยและยอดรวมของรายการ
    const unitPriceCol = itemHeaders.indexOf('unit_price') + 1;
    const lineTotalCol = itemHeaders.indexOf('line_total') + 1;
    const costCol = itemHeaders.indexOf('cost_snapshot') + 1;

    itemSheet.getRange(
      itemRow._row, unitPriceCol
    ).setValue(finalUnitPrice);

    itemSheet.getRange(
      itemRow._row, lineTotalCol
    ).setValue(finalLineTotal);

    // ยังไม่สรุปต้นทุนในขั้นตอนสร้างออเดอร์
    // KitchenCostSnapshot จะคำนวณสูตรและตัวเลือกทั้งหมด
    // เมื่อครัวกดรับออเดอร์
    if (costCol > 0) {
      itemSheet.getRange(
        itemRow._row,
        costCol
      ).clearContent();
    }

    // บันทึกตัวเลือกพร้อม snapshot ราคาและชื่อ
    preparedItem.modifiers.forEach(function(modifier) {
      orderAppend_(modifierSheet, {
        id: orderModifierId_('OIM'),
        order_item_id: String(itemRow.order_item_id),
        modifier_id: modifier.modifierId,
        option_id: modifier.optionId,
        modifier_name_snapshot: modifier.modifierName,
        option_name_snapshot: modifier.optionName,
        price_delta_snapshot: modifier.priceDelta,
        cost_delta_snapshot: modifier.costDelta,
        quantity: modifier.quantity
      });
    });
  });

  // ปรับยอดรวมของออเดอร์ให้รวมราคาตัวเลือก
  const orderHeaders = orderSheet.getRange(
    1, 1, 1, orderSheet.getLastColumn()
  ).getDisplayValues()[0];

  const orderValues = orderSheet.getDataRange().getValues();
  let orderRowNumber = 0;

  for (let i = 1; i < orderValues.length; i++) {
    const idCol = orderHeaders.indexOf('order_id');

    if (String(orderValues[i][idCol]) === orderId) {
      orderRowNumber = i + 1;
      break;
    }
  }

  if (!orderRowNumber) {
    throw new Error('ไม่พบออเดอร์สำหรับปรับยอดรวม');
  }

  const subtotalCol = orderHeaders.indexOf('subtotal') + 1;
  const grandTotalCol = orderHeaders.indexOf('grand_total') + 1;
  const balanceCol = orderHeaders.indexOf('balance_due') + 1;

  const oldOrder = orderValues[orderRowNumber - 1];
  const oldPaid = Number(
    oldOrder[orderHeaders.indexOf('paid_total')] || 0
  );

  orderSheet.getRange(
    orderRowNumber, subtotalCol
  ).setValue(correctedSubtotal);

  orderSheet.getRange(
    orderRowNumber, grandTotalCol
  ).setValue(correctedSubtotal);

  orderSheet.getRange(
    orderRowNumber, balanceCol
  ).setValue(Math.max(0, correctedSubtotal - oldPaid));

  SpreadsheetApp.flush();

  return {
    success: true,
    orderId: orderId,
    orderNumber: result.orderNumber,
    grandTotal: correctedSubtotal,
    message: 'สร้างออเดอร์พร้อมตัวเลือกอาหารเรียบร้อยแล้ว'
  };
}
