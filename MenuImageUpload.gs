
/**
 * E-MENU — MENU IMAGE UPLOAD
 * อัปโหลดรูปอาหารไปเก็บใน Google Drive
 */

const MENU_IMAGE_CONFIG = {
  ROOT_FOLDER_NAME: 'E-MENU-MENU-IMAGES',
  MAX_FILE_SIZE: 4 * 1024 * 1024,
  ALLOWED_TYPES: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif'
  ]
};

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
    MENU_IMAGE_CONFIG.ALLOWED_TYPES.indexOf(mimeType) < 0
  ) {
    throw new Error(
      'รองรับเฉพาะ JPG, PNG, WEBP และ GIF'
    );
  }

  const cleanBase64 = String(base64Data)
    .replace(/^data:[^,]+,/, '');

  const bytes = Utilities.base64Decode(cleanBase64);

  if (!bytes.length) {
    throw new Error('ไม่พบข้อมูลรูปภาพ');
  }

  if (bytes.length > MENU_IMAGE_CONFIG.MAX_FILE_SIZE) {
    throw new Error('รูปภาพต้องมีขนาดไม่เกิน 4 MB');
  }

  // ตรวจสอบสิทธิ์อีกครั้งก่อนสร้างไฟล์
  requireUserPermission(token, permission);

  const latestSession =
    authFindAndValidateSession_(token);

  if (
    String(latestSession.user.restaurantId || '').trim() !==
    restaurantId
  ) {
    throw new Error('Session เปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่');
  }

  // ถ้าเป็นการแก้ไข ต้องตรวจสอบว่าเมนูเป็นของร้านนี้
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
    MENU_IMAGE_CONFIG.ROOT_FOLDER_NAME
  );

  const restaurantFolder = menuImageGetOrCreateFolder_(
    rootFolder,
    restaurantId
  );

  const extensionMap = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif'
  };

  const safeName = String(fileName)
    .replace(/[\\/:*?"<>|]/g, '_')
    .substring(0, 100);

  const finalName =
    Date.now() + '_' +
    Utilities.getUuid().substring(0, 8) +
    '_' + safeName.replace(/\.[^.]+$/, '') +
    extensionMap[mimeType];

  const blob = Utilities.newBlob(
    bytes,
    mimeType,
    finalName
  );

  const file = restaurantFolder.createFile(blob);

  try {
    file.setSharing(
      DriveApp.Access.ANYONE_WITH_LINK,
      DriveApp.Permission.VIEW
    );
  } catch (error) {
    file.setTrashed(true);
    throw new Error(
      'ไม่สามารถเปิดสิทธิ์ให้แสดงรูปภาพได้ กรุณาตรวจสอบนโยบาย Google Drive ของบัญชี'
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


function menuImageGetOrCreateFolder_(parentFolder, name) {
  const folders = parentFolder.getFoldersByName(name);

  if (folders.hasNext()) {
    return folders.next();
  }

  return parentFolder.createFolder(name);
}
