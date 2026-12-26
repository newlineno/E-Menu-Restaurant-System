
/**
 * E-MENU — KITCHEN COST SNAPSHOT
 *
 * บันทึกต้นทุนอาหาร ณ เวลาที่ครัวรับออเดอร์
 *
 * หลักการ:
 * 1. ต้นทุนวัตถุดิบจาก StockMovements ที่ตัดจริง
 * 2. ส่วนที่สต็อกไม่พอ ประเมินด้วยต้นทุนเฉลี่ยจากล็อต
 * 3. รวมต้นทุนตัวเลือกอาหารจาก OrderItemModifiers
 * 4. คูณต้นทุนตัวเลือกด้วยจำนวนอาหารที่สั่ง
 * 5. cost_snapshot คือ ต้นทุนรวมของ OrderItem ทั้งบรรทัด
 * 6. หากคำนวณไม่ครบ ให้ cost_snapshot เป็นค่าว่าง
 *
 * ไม่แก้ไขยอดขายหรือประวัติการชำระเงิน
 */


/* =====================================================
   MAIN
===================================================== */

function kitchenSaveCostSnapshotForTicket_(ss, ticket, now) {

  const ticketId = String(ticket.ticket_id || '');
  const orderId = String(ticket.order_id || '');
  const orderItemId = String(ticket.order_item_id || '');
  const branchId = String(ticket.branch_id || '');

  if (!ticketId || !orderId || !orderItemId || !branchId) {
    throw new Error('ข้อมูล Ticket ไม่ครบสำหรับบันทึกต้นทุน');
  }

  const itemSheet = kitchenRequireSheet_(
    ss,
    'OrderItems',
    [
      'order_item_id',
      'order_id',
      'cost_snapshot'
    ]
  );

  const itemHeaders = kitchenGetHeaders_(itemSheet);

  const item = kitchenReadRows_(
    ss,
    'OrderItems'
  ).find(function(row) {

    return String(row.order_item_id) === orderItemId &&
      String(row.order_id) === orderId;

  });

  if (!item) {
    throw new Error('ไม่พบ OrderItems สำหรับบันทึกต้นทุน');
  }

  const costColumn =
    itemHeaders.indexOf('cost_snapshot') + 1;

  if (costColumn < 1) {
    throw new Error('ไม่พบคอลัมน์ cost_snapshot');
  }

  /*
   * สำคัญ:
   * ล้างต้นทุนเก่าก่อนคำนวณทุกครั้ง
   * ป้องกันการใช้ต้นทุนประมาณหรือค่า 0 เดิม
   * ในกรณีที่สูตรคำนวณไม่สำเร็จ
   */
  itemSheet.getRange(
    item._row,
    costColumn
  ).clearContent();

  SpreadsheetApp.flush();


  /* ---------------------------------------------------
     1. READ TICKET INGREDIENTS
  --------------------------------------------------- */

  const ticketIngredientSheet = ss.getSheetByName(
    'KitchenTicketIngredients'
  );

  if (!ticketIngredientSheet) {
    return kitchenCostSnapshotFail_(
      'ไม่พบข้อมูลวัตถุดิบของ Ticket'
    );
  }

  const ticketIngredients = kitchenReadRows_(
    ss,
    'KitchenTicketIngredients'
  ).filter(function(row) {

    return String(row.ticket_id) === ticketId;

  });

  if (!ticketIngredients.length) {
    return kitchenCostSnapshotFail_(
      'ไม่มีข้อมูลต้นทุนวัตถุดิบของ Ticket'
    );
  }


  /* ---------------------------------------------------
     2. VALIDATE WARNINGS
  --------------------------------------------------- */

  const invalidWarning = ticketIngredients.some(
    function(row) {

      const code = String(
        row.warning_code || ''
      ).trim();

      return code &&
        code !== 'INSUFFICIENT_STOCK';

    }
  );

  if (invalidWarning) {
    return kitchenCostSnapshotFail_(
      'สูตรหรือข้อมูลวัตถุดิบบางรายการไม่สมบูรณ์'
    );
  }


  /* ---------------------------------------------------
     3. READ STOCK MOVEMENTS
  --------------------------------------------------- */

  const movementSheet = ss.getSheetByName(
    'StockMovements'
  );

  if (!movementSheet) {
    return kitchenCostSnapshotFail_(
      'ไม่พบข้อมูล StockMovements'
    );
  }

  const movementRows = kitchenReadRows_(
    ss,
    'StockMovements'
  ).filter(function(movement) {

    return String(movement.reference_type) === 'KITCHEN_TICKET' &&
      String(movement.reference_id) === ticketId &&
      String(movement.branch_id) === branchId;

  });


  /* ---------------------------------------------------
     4. READ INGREDIENT LOTS
  --------------------------------------------------- */

  const lotSheet = ss.getSheetByName(
    'IngredientLots'
  );

  if (!lotSheet) {
    return kitchenCostSnapshotFail_(
      'ไม่พบข้อมูล IngredientLots'
    );
  }

  const lotRows = kitchenReadRows_(
    ss,
    'IngredientLots'
  ).filter(function(lot) {

    return String(lot.branch_id) === branchId;

  });


  /* ---------------------------------------------------
     5. CALCULATE INGREDIENT COST
  --------------------------------------------------- */

  let totalIngredientCost = 0;
  let isComplete = true;

  ticketIngredients.forEach(function(record) {

    const ingredientId = String(
      record.ingredient_id || ''
    );

    const required = Number(
      record.quantity_required
    );

    if (
      !ingredientId ||
      !Number.isFinite(required) ||
      required <= 0
    ) {
      isComplete = false;
      return;
    }

    const ingredientMovements = movementRows.filter(
      function(movement) {

        return String(movement.ingredient_id) === ingredientId;

      }
    );

    let deductedQuantity = 0;
    let deductedCost = 0;

    ingredientMovements.forEach(function(movement) {

      const quantity = Number(
        movement.quantity_out
      );

      const unitCost = Number(
        movement.unit_cost
      );

      if (
        !Number.isFinite(quantity) ||
        quantity < 0 ||
        !Number.isFinite(unitCost) ||
        unitCost < 0
      ) {
        isComplete = false;
        return;
      }

      deductedQuantity += quantity;

      deductedCost += quantity * unitCost;

    });

    const shortage = Math.max(
      0,
      required - deductedQuantity
    );

    let shortageCost = 0;

    /*
     * หากสต็อกไม่พอ:
     * ใช้ต้นทุนเฉลี่ยถ่วงน้ำหนักจากล็อต
     */
    if (shortage > 0.0000001) {

      const ingredientLots = lotRows.filter(
        function(lot) {

          return String(lot.ingredient_id) === ingredientId;

        }
      );

      let weightedQuantity = 0;
      let weightedValue = 0;

      ingredientLots.forEach(function(lot) {

        const received = Number(
          lot.quantity_received
        );

        const unitCost = Number(
          lot.unit_cost
        );

        if (
          Number.isFinite(received) &&
          received > 0 &&
          Number.isFinite(unitCost) &&
          unitCost >= 0
        ) {

          weightedQuantity += received;

          weightedValue += received * unitCost;

        }

      });

      if (weightedQuantity <= 0) {
        isComplete = false;
        return;
      }

      const averageUnitCost =
        weightedValue / weightedQuantity;

      shortageCost =
        shortage * averageUnitCost;

    }

    totalIngredientCost +=
      deductedCost + shortageCost;

  });


  if (!isComplete) {
    return kitchenCostSnapshotFail_(
      'ต้นทุนวัตถุดิบบางรายการยังไม่สามารถคำนวณได้'
    );
  }


  /* ---------------------------------------------------
     6. CALCULATE MODIFIER COST
  --------------------------------------------------- */

  const orderQuantity = Number(
    item.quantity
  );

  if (
    !Number.isFinite(orderQuantity) ||
    orderQuantity <= 0
  ) {
    return kitchenCostSnapshotFail_(
      'จำนวนอาหารไม่ถูกต้อง'
    );
  }

  let totalModifierCost = 0;

  const modifierSheet = ss.getSheetByName(
    'OrderItemModifiers'
  );

  if (modifierSheet) {

    const modifierRows = kitchenReadRows_(
      ss,
      'OrderItemModifiers'
    ).filter(function(row) {

      return String(row.order_item_id) === orderItemId;

    });

    modifierRows.forEach(function(modifier) {

      const rawCost = modifier.cost_delta_snapshot;

      const rawQuantity = modifier.quantity;

      /*
       * ต้องมีต้นทุนตัวเลือกที่บันทึกไว้
       * หากเป็นค่าว่าง จะไม่ถือว่าเป็นต้นทุน 0
       */
      if (
        rawCost === '' ||
        rawCost === null ||
        rawCost === undefined ||
        rawQuantity === '' ||
        rawQuantity === null ||
        rawQuantity === undefined
      ) {
        isComplete = false;
        return;
      }

      const costPerOption = Number(rawCost);

      const optionQuantity = Number(rawQuantity);

      if (
        !Number.isFinite(costPerOption) ||
        costPerOption < 0 ||
        !Number.isFinite(optionQuantity) ||
        optionQuantity <= 0
      ) {
        isComplete = false;
        return;
      }

      /*
       * ต้นทุนตัวเลือก:
       * ต้นทุนต่อหนึ่งตัวเลือก
       * × จำนวนตัวเลือกต่อจาน
       * × จำนวนจานที่สั่ง
       */
      totalModifierCost +=
        costPerOption *
        optionQuantity *
        orderQuantity;

    });

  }


  if (!isComplete) {
    return kitchenCostSnapshotFail_(
      'ต้นทุนตัวเลือกอาหารบางรายการไม่สมบูรณ์'
    );
  }


  /* ---------------------------------------------------
     7. FINAL TOTAL COST
  --------------------------------------------------- */

  const totalCost =
    kitchenCostSnapshotRound_(
      totalIngredientCost + totalModifierCost
    );

  if (
    !Number.isFinite(totalCost) ||
    totalCost < 0
  ) {
    return kitchenCostSnapshotFail_(
      'ไม่สามารถคำนวณต้นทุนรวมได้'
    );
  }


  /* ---------------------------------------------------
     8. SAVE COST SNAPSHOT
  --------------------------------------------------- */

  itemSheet.getRange(
    item._row,
    costColumn
  ).setValue(totalCost);

  const updatedAtColumn =
    itemHeaders.indexOf('updated_at') + 1;

  if (updatedAtColumn > 0) {

    itemSheet.getRange(
      item._row,
      updatedAtColumn
    ).setValue(now || new Date());

  }

  SpreadsheetApp.flush();

  return {

    success: true,

    complete: true,

    orderItemId: orderItemId,

    costSnapshot: totalCost,

    ingredientCost: kitchenCostSnapshotRound_(
      totalIngredientCost
    ),

    modifierCost: kitchenCostSnapshotRound_(
      totalModifierCost
    ),

    quantity: orderQuantity,

    message: 'บันทึกต้นทุนอาหารและตัวเลือกเรียบร้อยแล้ว'

  };

}


/* =====================================================
   FAILURE RESULT
===================================================== */

function kitchenCostSnapshotFail_(message) {

  return {

    success: false,

    complete: false,

    costSnapshot: null,

    message: String(message || 'ไม่สามารถคำนวณต้นทุนได้')

  };

}


/* =====================================================
   ROUNDING
===================================================== */

function kitchenCostSnapshotRound_(value) {

  return Math.round(
    (Number(value || 0) + Number.EPSILON) * 100
  ) / 100;

}
