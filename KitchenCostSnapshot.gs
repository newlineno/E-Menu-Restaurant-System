
/**
 * E-MENU — KITCHEN COST SNAPSHOT
 *
 * บันทึกต้นทุนอาหาร ณ เวลาที่ครัวรับออเดอร์
 *
 * ใช้ต้นทุนจาก StockMovements ที่ตัดจริง
 * ส่วนที่ขาดใช้ราคาเฉลี่ยจากล็อตที่มีข้อมูล
 * หากข้อมูลต้นทุนไม่ครบ จะไม่บันทึกตัวเลขที่ไม่ถูกต้อง
 */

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

  const ticketIngredientSheet = ss.getSheetByName(
    'KitchenTicketIngredients'
  );

  if (!ticketIngredientSheet) {
    return {
      success: false,
      complete: false,
      message: 'ไม่พบข้อมูลวัตถุดิบที่ใช้ใน Ticket'
    };
  }

  const ticketIngredients = kitchenReadRows_(
    ss,
    'KitchenTicketIngredients'
  ).filter(function(row) {
    return String(row.ticket_id) === ticketId;
  });

  if (!ticketIngredients.length) {
    return {
      success: false,
      complete: false,
      message: 'ไม่มีข้อมูลต้นทุนวัตถุดิบของ Ticket'
    };
  }

  // หากมีคำเตือนที่ไม่ใช่สต็อกไม่พอ ให้หยุดคำนวณ
  const invalidWarning = ticketIngredients.some(function(row) {

    const code = String(row.warning_code || '').trim();

    return code &&
      code !== 'INSUFFICIENT_STOCK';

  });

  if (invalidWarning) {
    return {
      success: false,
      complete: false,
      message: 'สูตรหรือข้อมูลวัตถุดิบบางรายการไม่สมบูรณ์'
    };
  }

  const movementRows = kitchenReadRows_(
    ss,
    'StockMovements'
  ).filter(function(row) {

    return String(row.reference_type) === 'KITCHEN_TICKET' &&
      String(row.reference_id) === ticketId &&
      String(row.branch_id) === branchId;

  });

  const lotRows = kitchenReadRows_(
    ss,
    'IngredientLots'
  ).filter(function(row) {
    return String(row.branch_id) === branchId;
  });

  let totalCost = 0;
  let isComplete = true;

  ticketIngredients.forEach(function(record) {

    const ingredientId = String(record.ingredient_id || '');
    const required = Number(record.quantity_required || 0);

    if (
      !ingredientId ||
      !Number.isFinite(required) ||
      required <= 0
    ) {
      isComplete = false;
      return;
    }

    // คำนวณต้นทุนที่ตัดจริง
    const ingredientMovements = movementRows.filter(
      function(movement) {
        return String(movement.ingredient_id) === ingredientId;
      }
    );

    let deductedQuantity = 0;
    let deductedCost = 0;

    ingredientMovements.forEach(function(movement) {

      const quantity = Number(movement.quantity_out || 0);
      const unitCost = Number(movement.unit_cost);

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

    // ประเมินต้นทุนส่วนที่สต็อกไม่พอ
    if (shortage > 0.0000001) {

      const ingredientLots = lotRows.filter(
        function(lot) {
          return String(lot.ingredient_id) === ingredientId;
        }
      );

      let weightedQuantity = 0;
      let weightedValue = 0;

      ingredientLots.forEach(function(lot) {

        const received = Number(lot.quantity_received || 0);
        const unitCost = Number(lot.unit_cost);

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

      shortageCost = shortage * averageUnitCost;

    }

    totalCost += deductedCost + shortageCost;

  });

  if (!isComplete) {
    return {
      success: false,
      complete: false,
      message: 'ต้นทุนวัตถุดิบบางรายการยังไม่สามารถคำนวณได้'
    };
  }

  totalCost = Math.round(
    (totalCost + Number.EPSILON) * 100
  ) / 100;

  const costColumn =
    itemHeaders.indexOf('cost_snapshot') + 1;

  if (costColumn < 1) {
    throw new Error('ไม่พบคอลัมน์ cost_snapshot');
  }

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
    message: 'บันทึกต้นทุนอาหารเรียบร้อยแล้ว'
  };

}
