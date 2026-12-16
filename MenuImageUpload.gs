
/**
 * E-MENU — MENU IMAGE UPLOAD
 *
 * จัดเก็บรูปอาหารใน Google Drive
 * แยกโฟลเดอร์ตามร้านอาหาร
 *
 * ใช้ร่วมกับ MenuManagementPage.html
 */

const MENU_IMAGE_UPLOAD_CONFIG = Object.freeze({
  ROOT_FOLDER_NAME: 'E-MENU-MENU-IMAGES',
  MAX_FILE_SIZE: 2 * 1024 * 1024,
  ALLOWED_TYPES: ['image/jpeg']
});


/**
 * อัปโหลดรูปภาพอาหาร
 */
function uploadMenuImageForSession(
  token,
  menuId,
  base64Data,
  fileName,
  mimeType
) {
  menuId = String(menuId || '').trim();

  const permission = menuId
    ? 'MENU_EDIT'
    : 'MENU_CREATE';

  requireUserPermission(token, permission);

  const session = authFindAndValidateSession_(token);

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  }

  if (!base64Data || !fileName || !mimeType) {
    throw new Error('ข้อมูลรูปภาพไม่ครบถ้วน');
  }

  if (
    MENU_IMAGE_UPLOAD_CONFIG.ALLOWED_TYPES.indexOf(mimeType) < 0
  ) {
    throw new Error('ไฟล์รูปภาพไม่ใช่ชนิดที่รองรับ');
  }

  const cleanBase64 = String(base64Data)
    .replace(/^data:[^,]+,/, '');

  const bytes = Utilities.base64Decode(cleanBase64);

  if (!bytes.length) {
    throw new Error('ไม่พบข้อมูลรูปภาพ');
  }

  if (
    bytes.length > MENU_IMAGE_UPLOAD_CONFIG.MAX_FILE_SIZE
  ) {
    throw new Error('รูปภาพต้องมีขนาดไม่เกิน 2 MB หลังปรับขนาด');
  }

  // ตรวจสอบ Session และสิทธิ์ก่อนจัดเก็บไฟล์
  requireUserPermission(token, permission);

  const latestSession = authFindAndValidateSession_(token);

  if (
    String(latestSession.user.restaurantId || '').trim() !==
    restaurantId
  ) {
    throw new Error(
      'Session เปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่'
    );
  }

  // ตรวจสอบว่าเมนูที่กำลังแก้ไขเป็นของร้านนี้จริง
  if (menuId) {
    const ss = getCategoryManagementSpreadsheet_();

    const sheet = menuManagementGetSheet_(
      ss,
      'Menus',
      MENU_MANAGEMENT_CONFIG.MENU_HEADERS
    );

    const exists = menuManagementReadObjects_(sheet).some(
      function(item) {
        return (
          String(item.menu_id || '').trim() === menuId &&
          String(item.restaurant_id || '').trim() === restaurantId
        );
      }
    );

    if (!exists) {
      throw new Error('ไม่พบรายการอาหารที่ต้องการแก้ไข');
    }
  }

  const rootFolder = menuImageGetOrCreateFolder_(
    DriveApp.getRootFolder(),
    MENU_IMAGE_UPLOAD_CONFIG.ROOT_FOLDER_NAME
  );

  const restaurantFolder = menuImageGetOrCreateFolder_(
    rootFolder,
    restaurantId
  );

  const safeName = String(fileName)
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\.[^.]+$/, '')
    .substring(0, 80);

  const finalName =
    'MENU_' +
    Utilities.getUuid().replace(/-/g, '') +
    '_' +
    safeName +
    '.jpg';

  const blob = Utilities.newBlob(
    bytes,
    'image/jpeg',
    finalName
  );

  const file = restaurantFolder.createFile(blob);

  try {
    // รูปเมนูต้องเปิดให้หน้า E-Menu ของลูกค้าแสดงได้
    file.setSharing(
      DriveApp.Access.ANYONE_WITH_LINK,
      DriveApp.Permission.VIEW
    );
  } catch (error) {
    file.setTrashed(true);

    throw new Error(
      'Google Drive ไม่อนุญาตให้แชร์รูปภาพ กรุณาตรวจสอบนโยบายการแชร์ไฟล์ของบัญชี'
    );
  }

  const fileId = file.getId();

  return {
    success: true,
    fileId: fileId,
    imageUrl:
      'https://drive.google.com/thumbnail?id=' +
      encodeURIComponent(fileId) +
      '&sz=w1200',
    message: 'อัปโหลดรูปภาพเรียบร้อยแล้ว'
  };
}


/**
 * ค้นหาหรือสร้างโฟลเดอร์
 */
function menuImageGetOrCreateFolder_(parentFolder, folderName) {
  const folders = parentFolder.getFoldersByName(folderName);

  if (folders.hasNext()) {
    return folders.next();
  }

  return parentFolder.createFolder(folderName);
}


/**
 * ลบรูปภาพเมนูเมื่อไม่มีรายการอาหารอื่นใช้งาน
 *
 * ตรวจสอบ:
 * - ร้านอาหารเจ้าของรูป
 * - URL และ Drive File ID
 * - เมนูอื่นที่ใช้ URL เดียวกัน
 * - โฟลเดอร์จัดเก็บของร้าน
 */
function menuImageDeleteIfUnused_(
  ss,
  restaurantId,
  deletedMenuId,
  imageUrl
) {
  restaurantId = String(restaurantId || '').trim();
  deletedMenuId = String(deletedMenuId || '').trim();
  imageUrl = String(imageUrl || '').trim();

  if (!imageUrl) {
    return {
      deleted: true,
      skipped: true,
      message: 'ไม่มีรูปภาพ'
    };
  }

  // ตรวจสอบเมนูอื่นทั้งหมดก่อนลบรูป
  const menuSheet = menuManagementGetSheet_(
    ss,
    'Menus',
    MENU_MANAGEMENT_CONFIG.MENU_HEADERS
  );

  const remainingMenus = menuManagementReadObjects_(menuSheet);

  const stillUsed = remainingMenus.some(function(menu) {
    return (
      String(menu.restaurant_id || '').trim() === restaurantId &&
      String(menu.menu_id || '').trim() !== deletedMenuId &&
      String(menu.image_url || '').trim() === imageUrl
    );
  });

  if (stillUsed) {
    return {
      deleted: false,
      skipped: true,
      message: 'รูปภาพนี้ยังถูกใช้งานโดยเมนูอื่น'
    };
  }

  // รองรับ URL รูปแบบ Drive thumbnail และ Drive file
  let fileId = '';

  const thumbnailMatch = imageUrl.match(/[?&]id=([^&]+)/);
  const filePathMatch = imageUrl.match(/\/file\/d\/([^/?]+)/);

  if (thumbnailMatch) {
    fileId = decodeURIComponent(thumbnailMatch[1]);
  } else if (filePathMatch) {
    fileId = decodeURIComponent(filePathMatch[1]);
  }

  if (!fileId) {
    throw new Error('ไม่สามารถอ่าน Google Drive File ID จาก URL ได้');
  }

  // เปิดไฟล์รูปภาพ
  let file;

  try {
    file = DriveApp.getFileById(fileId);
  } catch (error) {
    throw new Error('ไม่พบไฟล์รูปภาพใน Google Drive');
  }

  if (file.isTrashed()) {
    return {
      deleted: true,
      skipped: false,
      message: 'ไฟล์ถูกลบไปแล้ว'
    };
  }

  // ตรวจสอบว่าไฟล์อยู่ในโฟลเดอร์ของร้านนี้จริง
  const parents = file.getParents();
  let belongsToRestaurant = false;

  while (parents.hasNext()) {
    const parent = parents.next();

    if (parent.getName() === restaurantId) {
      const rootParents = parent.getParents();

      while (rootParents.hasNext()) {
        const root = rootParents.next();

        if (
          root.getName() ===
          MENU_IMAGE_UPLOAD_CONFIG.ROOT_FOLDER_NAME
        ) {
          belongsToRestaurant = true;
          break;
        }
      }
    }

    if (belongsToRestaurant) break;
  }

  if (!belongsToRestaurant) {
    throw new Error(
      'ไฟล์รูปภาพไม่ได้อยู่ในโฟลเดอร์ของร้านนี้ จึงไม่ลบเพื่อป้องกันข้อมูลผิดพลาด'
    );
  }

  // ลบไฟล์ทันทีโดยย้ายลงถังขยะ Google Drive
  file.setTrashed(true);

  if (!file.isTrashed()) {
    throw new Error('Google Drive ไม่สามารถลบรูปภาพได้');
  }

  return {
    deleted: true,
    skipped: false,
    message: 'ลบรูปภาพเรียบร้อยแล้ว'
  };
}

