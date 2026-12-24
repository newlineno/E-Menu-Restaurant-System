
/**
 * E-MENU — KITCHEN CANCELLATION REVIEW
 * หน้าพนักงานตรวจสอบคำขอยกเลิก
 *
 * Permission: ORDER_CANCEL
 * ใช้ระบบอนุมัติเดิมใน KitchenCancellation.gs
 */

function getKitchenCancellationRequests(token) {

  const session = requireUserPermission(
    token,
    'ORDER_CANCEL'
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

  const sheet = ss.getSheetByName(
    'KitchenCancellationRequests'
  );

  if (!sheet) {
    return {
      success: true,
      requests: []
    };
  }

  const requests = kitchenCancelReadRows_(
    ss,
    'KitchenCancellationRequests'
  );

  const result = requests
    .filter(function(row) {

      return (
        String(row.restaurant_id) === restaurantId &&
        String(row.branch_id) === branchId &&
        String(row.request_status).toUpperCase() === 'PENDING'
      );

    })
    .sort(function(a, b) {

      return new Date(a.created_at).getTime() -
        new Date(b.created_at).getTime();

    })
    .map(function(row) {

      return {

        requestId: String(row.request_id || ''),

        orderId: String(row.order_id || ''),

        orderNumber: String(row.order_number || ''),

        reason: String(row.reason || ''),

        requestedBy: String(row.requested_by || ''),

        createdAt: kitchenReviewFormatDate_(
          row.created_at
        )

      };

    });

  return {
    success: true,
    requests: result
  };

}


/**
 * แปลงวันที่เพื่อแสดงในหน้าพนักงาน
 */
function kitchenReviewFormatDate_(value) {

  if (!value) return '-';

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (isNaN(date.getTime())) {
    return String(value);
  }

  return Utilities.formatDate(
    date,
    'Asia/Bangkok',
    'dd/MM/yyyy HH:mm:ss'
  );

}
