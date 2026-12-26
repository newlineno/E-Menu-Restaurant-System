
/**
 * E-MENU — TABLE SESSION RELEASE
 *
 * คืนโต๊ะเป็นโต๊ะว่างหลังจากลูกค้าออกจากร้าน
 *
 * เงื่อนไข:
 * - ต้องมีสิทธิ์ TABLE_EDIT
 * - ตรวจสอบร้านและสาขาของผู้ใช้
 * - ต้องมีรอบโต๊ะ OPEN
 * - ออเดอร์ในรอบโต๊ะต้องเป็น CANCELLED, PAID หรือ CLOSED ทั้งหมด
 * - ไม่ลบประวัติออเดอร์
 */

function releaseTableSessionForSession(token, tableId) {
  requireUserPermission(token, 'TABLE_EDIT');

  const auth = authFindAndValidateSession_(token);

  const restaurantId = String(
    auth.user.restaurantId || ''
  ).trim();

  const userBranchId = String(
    auth.user.branchId || ''
  ).trim();

  tableId = String(tableId || '').trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  if (!tableId) {
    throw new Error('ไม่พบรหัสโต๊ะ');
  }

  const ss = getTableManagementSpreadsheet_();

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    // ตรวจสอบสาขาที่ผู้ใช้ได้รับอนุญาต
    const branchId = tableGetAuthorizedBranchId_(
      ss,
      restaurantId,
      userBranchId
    );

    // ตรวจสอบว่าโต๊ะนี้อยู่ในสาขาที่ได้รับอนุญาตจริง
    const tableSheet = getTableManagementSheet_(
      ss,
      'Tables',
      TABLE_MANAGEMENT_CONFIG.TABLE_HEADERS
    );

    const tableHeaders = getTableManagementHeaders_(tableSheet);

    const tableRows = tableReadRows_(
      tableSheet,
      tableHeaders
    );

    const tableExists = tableRows.some(function(row) {
      const item = tableRowObject_(tableHeaders, row);

      return (
        String(item.table_id || '') === tableId &&
        String(item.branch_id || '') === branchId
      );
    });

    if (!tableExists) {
      throw new Error('ไม่พบโต๊ะนี้ในสาขาที่ได้รับอนุญาต');
    }

    // ค้นหารอบโต๊ะที่ยังเปิดอยู่
    const sessionSheet = getTableManagementSheet_(
      ss,
      'TableSessions',
      TABLE_MANAGEMENT_CONFIG.SESSION_HEADERS
    );

    const sessionHeaders = getTableManagementHeaders_(
      sessionSheet
    );

    const sessionRows = tableReadRows_(
      sessionSheet,
      sessionHeaders
    );

    const openSessions = [];

    sessionRows.forEach(function(row, index) {
      const item = tableRowObject_(sessionHeaders, row);

      if (
        String(item.table_id || '') === tableId &&
        String(item.branch_id || '') === branchId &&
        String(item.session_status || '').toUpperCase() === 'OPEN'
      ) {
        openSessions.push({
          rowNumber: index + 2,
          item: item
        });
      }
    });

    if (!openSessions.length) {
      throw new Error('โต๊ะนี้ว่างอยู่แล้ว ไม่มีรอบการใช้งานที่เปิดอยู่');
    }

    if (openSessions.length > 1) {
      throw new Error(
        'พบรอบการใช้งานโต๊ะซ้ำหลายรายการ กรุณาตรวจสอบข้อมูลก่อน'
      );
    }

    const openSession = openSessions[0];
    const tableSessionId = String(
      openSession.item.table_session_id || ''
    );

    if (!tableSessionId) {
      throw new Error('ไม่พบรหัสรอบการใช้งานโต๊ะ');
    }

    // ตรวจสอบออเดอร์ทั้งหมดที่อยู่ในรอบโต๊ะนี้
    const orderSheet = getTableManagementSheet_(
      ss,
      'Orders',
      [
        'order_id',
        'restaurant_id',
        'branch_id',
        'table_session_id',
        'order_status'
      ]
    );

    const orderHeaders = getTableManagementHeaders_(orderSheet);

    const orderRows = tableReadRows_(
      orderSheet,
      orderHeaders
    );

    const completedStatuses = [
      'CANCELLED',
      'PAID',
      'CLOSED'
    ];

    const pendingOrders = [];

    orderRows.forEach(function(row) {
      const order = tableRowObject_(orderHeaders, row);

      const belongsToSession = (
        String(order.restaurant_id || '') === restaurantId &&
        String(order.branch_id || '') === branchId &&
        String(order.table_session_id || '') === tableSessionId
      );

      if (!belongsToSession) {
        return;
      }

      const status = String(
        order.order_status || ''
      ).trim().toUpperCase();

      if (completedStatuses.indexOf(status) < 0) {
        pendingOrders.push({
          orderNumber: String(order.order_number || order.order_id || ''),
          status: status || 'ไม่ระบุสถานะ'
        });
      }
    });

    if (pendingOrders.length) {
      const details = pendingOrders.map(function(order) {
        return order.orderNumber + ' (' + order.status + ')';
      }).join(', ');

      throw new Error(
        'ยังคืนโต๊ะไม่ได้ เนื่องจากมีออเดอร์ที่ยังดำเนินการไม่เสร็จ: ' +
        details +
        ' กรุณาจัดการออเดอร์หรือชำระเงินให้เรียบร้อยก่อน'
      );
    }

    // ปิดรอบการใช้งานโต๊ะ
    const statusColumn = sessionHeaders.indexOf('session_status');
    const closedAtColumn = sessionHeaders.indexOf('closed_at');

    if (statusColumn < 0 || closedAtColumn < 0) {
      throw new Error(
        'ไม่พบคอลัมน์ session_status หรือ closed_at ในชีต TableSessions'
      );
    }

    const now = new Date();

    sessionSheet.getRange(
      openSession.rowNumber,
      statusColumn + 1
    ).setValue('CLOSED');

    sessionSheet.getRange(
      openSession.rowNumber,
      closedAtColumn + 1
    ).setValue(now);

    SpreadsheetApp.flush();

    return {
      success: true,
      tableId: tableId,
      tableSessionId: tableSessionId,
      message: 'คืนโต๊ะเรียบร้อยแล้ว โต๊ะพร้อมให้ลูกค้ากลุ่มใหม่ใช้งาน'
    };

  } finally {
    lock.releaseLock();
  }
}
