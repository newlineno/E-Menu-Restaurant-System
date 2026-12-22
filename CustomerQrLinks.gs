
/**
 * E-MENU — CUSTOMER QR LINKS
 *
 * หน้าที่:
 * - เตรียม Public Token ให้โต๊ะที่เปิดใช้งาน
 * - สร้างลิงก์ Customer URL แยกตามโต๊ะ
 * - ใช้ข้อมูล Tables และ Branches เดิม
 * - ไม่สร้างชีตใหม่
 * - ไม่เปลี่ยนข้อมูลโต๊ะเดิม
 */


/**
 * ดึงลิงก์ลูกค้าของโต๊ะในสาขาที่ผู้ใช้มีสิทธิ์
 *
 * เรียกจากหน้าจัดการโต๊ะ
 * ต้องมีสิทธิ์ TABLE_EDIT
 */
function getCustomerTableLinksForSession(token) {
  requireUserPermission(token, 'TABLE_EDIT');

  const session = authFindAndValidateSession_(token);

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  const userBranchId = String(
    session.user.branchId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  // สร้าง Token ให้โต๊ะที่ยังไม่มี
  const tokenResult = ensureCustomerTokensForSession(token);

  const ss = getTableManagementSpreadsheet_();

  const branchSheet = ss.getSheetByName('Branches');
  const tableSheet = ss.getSheetByName('Tables');

  if (!branchSheet || !tableSheet) {
    throw new Error('ไม่พบชีตสาขาหรือชีตโต๊ะ');
  }

  const branchHeaders = customerAccessHeaders_(branchSheet);
  const branchRows = customerAccessRows_(
    branchSheet,
    branchHeaders
  );

  const branches = branchRows
    .map(row => customerAccessObject_(branchHeaders, row))
    .filter(item =>
      String(item.restaurant_id || '') === restaurantId &&
      String(item.status || '').toUpperCase() === 'ACTIVE'
    );

  const branchId = userBranchId ||
    String(branches[0] && branches[0].branch_id || '');

  const branch = branches.find(item =>
    String(item.branch_id || '') === branchId
  );

  if (!branch) {
    throw new Error('ไม่พบสาขาที่ได้รับอนุญาต');
  }

  const tableHeaders = customerAccessHeaders_(tableSheet);

  const tokenIndex = tableHeaders.indexOf('public_token');

  if (tokenIndex < 0) {
    throw new Error('ไม่พบคอลัมน์ public_token ในชีต Tables');
  }

  const tableRows = customerAccessRows_(
    tableSheet,
    tableHeaders
  );

  const baseUrl = ScriptApp.getService().getUrl();

  if (!baseUrl) {
    throw new Error('ไม่พบ URL ของ Web App กรุณา Deploy ระบบก่อน');
  }

  const tables = tableRows
    .map(row => customerAccessObject_(tableHeaders, row))
    .filter(item =>
      String(item.branch_id || '') === branchId &&
      customerAccessIsActive_(item.is_active) &&
      String(item.table_status || '').toUpperCase() !== 'UNAVAILABLE' &&
      String(item.public_token || '').trim() !== ''
    )
    .map(item => {
      const publicToken = String(item.public_token).trim();

      return {
        tableId: String(item.table_id || ''),
        tableCode: String(item.table_code || ''),
        tableName: String(item.table_name || ''),
        publicUrl: baseUrl +
          '?page=customer&token=' +
          encodeURIComponent(publicToken)
      };
    })
    .sort((a, b) =>
      a.tableCode.localeCompare(b.tableCode, 'th')
    );

  return {
    success: true,
    branchId: branchId,
    branchName: String(branch.branch_name || ''),
    createdCount: Number(tokenResult.createdCount || 0),
    tables: tables,
    message: 'เตรียมลิงก์ลูกค้าเรียบร้อยแล้ว'
  };
}
