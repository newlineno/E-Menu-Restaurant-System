/**
 * E-MENU — AUTHENTICATION & SESSION
 * Stage 3.3
 *
 * หน้าที่:
 * - Login ด้วย Username / Password ผ่าน Firebase Authentication
 * - ตรวจ Firebase ID Token ผ่าน accounts:lookup ฝั่ง Server
 * - เทียบ Firebase UID กับ Users.firebase_uid
 * - สร้าง App Session Token แบบสุ่ม
 * - เก็บเฉพาะ HMAC Hash ของ Session Token ใน UserSessions
 * - ตรวจสถานะ User, Role และ Permission ทุกครั้งที่เรียก API
 * - Logout และยกเลิก Session
 *
 * ใช้ร่วมกับ UserAuth.gs และ UserPermissions.gs
 */

const AUTH_SESSION_CONFIG = Object.freeze({
  FIREBASE_EMAIL_DOMAIN: '@sab-sadet-emenu.firebaseapp.com',
  SESSION_HOURS: 12,
  LAST_SEEN_INTERVAL_MINUTES: 5,
  SESSION_TOKEN_PROPERTY: 'E_MENU_AUTH_PEPPER'
});


/**
 * LOGIN
 *
 * รับ Username / Password จากหน้า Login
 * ไม่รับ UID จาก Client
 */
function loginWithFirebase(formData) {
  if (!formData || typeof formData !== 'object') {
    throw new Error('ข้อมูลเข้าสู่ระบบไม่ถูกต้อง');
  }

  const username = String(formData.username || '')
    .trim()
    .toLowerCase();

  const password = String(formData.password || '');

  if (!/^[a-z0-9._-]{4,40}$/.test(username)) {
    throw new Error('กรุณาตรวจสอบ Username');
  }

  if (!password || password.length > 128) {
    throw new Error('กรุณากรอก Password');
  }

  const apiKey = PropertiesService
    .getScriptProperties()
    .getProperty('FIREBASE_WEB_API_KEY');

  if (!apiKey) {
    throw new Error('ระบบยังไม่ได้ตั้งค่า Firebase API Key');
  }

  const ss = getUserAuthSpreadsheet_();
  const userSheet = ss.getSheetByName('Users');
  const roleSheet = ss.getSheetByName('Roles');

  if (!userSheet || !roleSheet) {
    throw new Error('ไม่พบข้อมูลบัญชีผู้ใช้หรือบทบาท');
  }

  validateUserAuthHeaders_(
    userSheet,
    USER_AUTH_CONFIG.USER_HEADERS
  );

  const userRecord = authFindUserByUsername_(
    userSheet,
    username
  );

  if (!userRecord) {
    throw new Error('Username หรือ Password ไม่ถูกต้อง');
  }

  if (!authIsActive_(userRecord.status)) {
    throw new Error('บัญชีนี้ถูกระงับการใช้งาน');
  }

  const role = authFindActiveRole_(
    roleSheet,
    userRecord.role_id
  );

  if (!role) {
    throw new Error('บทบาทของบัญชีนี้ไม่ได้เปิดใช้งาน');
  }

  if (!userRecord.firebase_uid) {
    throw new Error(
      'บัญชีนี้ยังไม่ได้เชื่อมต่อ Firebase กรุณาติดต่อผู้ดูแลระบบ'
    );
  }

  const firebaseEmail =
    username + AUTH_SESSION_CONFIG.FIREBASE_EMAIL_DOMAIN;

  // 1. ตรวจ Username / Password กับ Firebase
  const signInResult = authFirebaseRequest_(
    'accounts:signInWithPassword',
    {
      email: firebaseEmail,
      password: password,
      returnSecureToken: true
    }
  );

  if (!signInResult.localId || !signInResult.idToken) {
    throw new Error('ไม่สามารถยืนยันตัวตนกับ Firebase ได้');
  }

  // 2. ตรวจ ID Token กับ Firebase ฝั่ง Server
  // ไม่ใช้ UID ที่ Client ส่งมา
  const lookupResult = authFirebaseRequest_(
    'accounts:lookup',
    {
      idToken: signInResult.idToken
    }
  );

  const firebaseAccount =
    lookupResult.users &&
    lookupResult.users.length
      ? lookupResult.users[0]
      : null;

  if (!firebaseAccount || !firebaseAccount.localId) {
    throw new Error('Firebase ไม่สามารถยืนยันบัญชีได้');
  }

  const verifiedUid = String(firebaseAccount.localId);
  const signInUid = String(signInResult.localId);
  const storedUid = String(userRecord.firebase_uid);

  // 3. ตรวจ UID จาก Firebase ทั้งสองผลลัพธ์
  // และเทียบกับ UID ที่เก็บใน Users
  if (
    verifiedUid !== signInUid ||
    verifiedUid !== storedUid
  ) {
    throw new Error(
      'บัญชี Firebase ไม่ตรงกับบัญชีผู้ใช้ในระบบ'
    );
  }

  // 4. ตรวจ Email ที่ Firebase ส่งกลับ
  if (
    String(firebaseAccount.email || '').toLowerCase() !==
    firebaseEmail.toLowerCase()
  ) {
    throw new Error('ข้อมูลบัญชี Firebase ไม่ตรงกัน');
  }

  // 5. สร้าง Session หลังตรวจสอบตัวตนสำเร็จเท่านั้น
  const session = authCreateAppSession_(
    userRecord.user_id
  );

  // 6. โหลดข้อมูลผู้ใช้และสิทธิ์ล่าสุด
  const bootstrap = getAppBootstrap(session.token);

  return {
    success: true,
    token: session.token,
    expiresAt: session.expiresAt,
    user: bootstrap.user,
    permissions: bootstrap.permissions
  };
}


/**
 * เรียก Firebase Authentication REST API
 * ใช้เฉพาะจาก Server
 */
function authFirebaseRequest_(endpoint, payload) {
  const apiKey = PropertiesService
    .getScriptProperties()
    .getProperty('FIREBASE_WEB_API_KEY');

  if (!apiKey) {
    throw new Error('ไม่พบ Firebase API Key');
  }

  const url =
    'https://identitytoolkit.googleapis.com/v1/' +
    endpoint +
    '?key=' +
    encodeURIComponent(apiKey);

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();

  let result = {};

  try {
    result = JSON.parse(
      response.getContentText() || '{}'
    );
  } catch (error) {
    throw new Error('Firebase ส่งข้อมูลกลับมาไม่ถูกต้อง');
  }

  if (status !== 200) {
    const code =
      result.error && result.error.message
        ? String(result.error.message)
        : '';

    if (
      code.includes('INVALID_LOGIN_CREDENTIALS') ||
      code.includes('EMAIL_NOT_FOUND') ||
      code.includes('INVALID_PASSWORD') ||
      code.includes('INVALID_EMAIL')
    ) {
      throw new Error('Username หรือ Password ไม่ถูกต้อง');
    }

    if (code.includes('USER_DISABLED')) {
      throw new Error('บัญชี Firebase นี้ถูกระงับ');
    }

    if (code.includes('TOO_MANY_ATTEMPTS_TRY_LATER')) {
      throw new Error(
        'มีการเข้าสู่ระบบผิดพลาดหลายครั้ง กรุณารอสักครู่'
      );
    }

    if (code.includes('OPERATION_NOT_ALLOWED')) {
      throw new Error(
        'Firebase ยังไม่ได้เปิดใช้งาน Email/Password'
      );
    }

    if (code.includes('INVALID_ID_TOKEN')) {
      throw new Error('Firebase Token ไม่ถูกต้อง');
    }

    throw new Error('ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่');
  }

  return result;
}


/**
 * ค้นหาผู้ใช้ด้วย Username
 * ต้องพบเพียงหนึ่งบัญชีเท่านั้น
 */
function authFindUserByUsername_(sheet, username) {
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return null;
  }

  const headers = values[0].map(String);
  const index = {};

  headers.forEach(function(name, i) {
    index[name] = i;
  });

  const required = [
    'user_id',
    'username',
    'firebase_uid',
    'role_id',
    'status',
    'display_name',
    'restaurant_id',
    'branch_id'
  ];

  required.forEach(function(name) {
    if (index[name] === undefined) {
      throw new Error(
        'ไม่พบคอลัมน์ ' + name + ' ในชีต Users'
      );
    }
  });

  const matches = [];

  for (let i = 1; i < values.length; i++) {
    const rowUsername = String(
      values[i][index.username] || ''
    ).trim().toLowerCase();

    if (rowUsername === username) {
      matches.push({
        rowNumber: i + 1,
        user_id: String(values[i][index.user_id] || ''),
        username: rowUsername,
        firebase_uid: String(
          values[i][index.firebase_uid] || ''
        ).trim(),
        role_id: String(values[i][index.role_id] || ''),
        status: values[i][index.status],
        display_name: String(
          values[i][index.display_name] || ''
        ),
        restaurant_id: String(
          values[i][index.restaurant_id] || ''
        ),
        branch_id: String(
          values[i][index.branch_id] || ''
        )
      });
    }
  }

  if (matches.length > 1) {
    throw new Error(
      'พบ Username ซ้ำในฐานข้อมูล กรุณาตรวจสอบก่อน'
    );
  }

  return matches.length === 1 ? matches[0] : null;
}


/**
 * ค้นหา Role และตรวจว่าเปิดใช้งาน
 */
function authFindActiveRole_(sheet, roleId) {
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return null;
  }

  const headers = values[0].map(String);

  const roleIdCol = headers.indexOf('role_id');
  const roleCodeCol = headers.indexOf('role_code');
  const roleNameCol = headers.indexOf('role_name');
  const activeCol = headers.indexOf('is_active');

  if (
    roleIdCol < 0 ||
    roleCodeCol < 0 ||
    roleNameCol < 0 ||
    activeCol < 0
  ) {
    throw new Error('โครงสร้างชีต Roles ไม่ถูกต้อง');
  }

  for (let i = 1; i < values.length; i++) {
    if (
      String(values[i][roleIdCol]).trim() ===
      String(roleId).trim()
    ) {
      if (!authIsActive_(values[i][activeCol])) {
        return null;
      }

      return {
        role_id: String(values[i][roleIdCol]),
        role_code: String(values[i][roleCodeCol]),
        role_name: String(values[i][roleNameCol])
      };
    }
  }

  return null;
}


/**
 * ตรวจค่าที่แสดงสถานะ Active
 */
function authIsActive_(value) {
  const text = String(value).trim().toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'เปิดใช้งาน'
  );
}


/**
 * สร้าง App Session
 * เก็บเฉพาะ Hash ไม่เก็บ Token จริงใน Google Sheets
 */
function authCreateAppSession_(userId) {
  const ss = getUserAuthSpreadsheet_();
  const sheet = ensureUserSessionSheet_(ss);

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    // ตรวจสถานะบัญชีอีกครั้งก่อนสร้าง Session
    const userSheet = ss.getSheetByName('Users');
    const roleSheet = ss.getSheetByName('Roles');

    const user = authFindUserById_(userSheet, userId);

    if (!user || !authIsActive_(user.status)) {
      throw new Error('บัญชีนี้ไม่ได้เปิดใช้งาน');
    }

    if (!authFindActiveRole_(roleSheet, user.role_id)) {
      throw new Error('บทบาทของบัญชีนี้ไม่ได้เปิดใช้งาน');
    }

    const token =
      Utilities.getUuid().replace(/-/g, '') +
      Utilities.getUuid().replace(/-/g, '') +
      Utilities.getUuid().replace(/-/g, '');

    const now = new Date();

    const expiresAt = new Date(
      now.getTime() +
      AUTH_SESSION_CONFIG.SESSION_HOURS * 60 * 60 * 1000
    );

    const sessionId =
      'SES_' +
      Utilities.getUuid().replace(/-/g, '').toUpperCase();

    const tokenHash = authHashSessionToken_(token);

    sheet.appendRow([
      sessionId,
      userId,
      tokenHash,
      now,
      expiresAt,
      now,
      ''
    ]);

    // อัปเดตเวลา Login
    const headers = userSheet
      .getRange(1, 1, 1, userSheet.getLastColumn())
      .getDisplayValues()[0];

    const lastLoginCol = headers.indexOf('last_login_at');
    const updatedCol = headers.indexOf('updated_at');

    if (lastLoginCol >= 0) {
      userSheet.getRange(
        user.rowNumber,
        lastLoginCol + 1
      ).setValue(now);
    }

    if (updatedCol >= 0) {
      userSheet.getRange(
        user.rowNumber,
        updatedCol + 1
      ).setValue(now);
    }

    SpreadsheetApp.flush();

    return {
      token: token,
      expiresAt: expiresAt.toISOString()
    };

  } finally {
    lock.releaseLock();
  }
}


/**
 * Hash Session Token ด้วย HMAC-SHA256
 */
function authHashSessionToken_(token) {
  const pepper = getOrCreateUserAuthPepper_();

  const bytes = Utilities.computeHmacSha256Signature(
    String(token),
    pepper
  );

  return Utilities.base64EncodeWebSafe(bytes);
}


/**
 * ค้นหาผู้ใช้ด้วย User ID
 */
function authFindUserById_(sheet, userId) {
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return null;
  }

  const headers = values[0].map(String);
  const userIdCol = headers.indexOf('user_id');

  if (userIdCol < 0) {
    throw new Error('ไม่พบคอลัมน์ user_id');
  }

  for (let i = 1; i < values.length; i++) {
    if (
      String(values[i][userIdCol]) ===
      String(userId)
    ) {
      const result = {};

      headers.forEach(function(name, index) {
        result[name] = values[i][index];
      });

      result.rowNumber = i + 1;

      return result;
    }
  }

  return null;
}


/**
 * ตรวจ Session Token
 *
 * ทุก API ที่ต้องใช้สิทธิ์ต้องเรียกผ่านฟังก์ชันนี้
 */
function validateUserSession(token) {
  const session = authFindAndValidateSession_(token);

  return {
    success: true,
    user: session.user,
    permissions: session.permissions,
    expiresAt: session.expiresAt
  };
}


/**
 * ตรวจ Session จาก Token จริง
 * เทียบด้วย Token Hash
 */
function authFindAndValidateSession_(token) {
  token = String(token || '').trim();

  if (!token || token.length < 40 || token.length > 300) {
    throw new Error('Session ไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่');
  }

  const ss = getUserAuthSpreadsheet_();
  const sessionSheet = ensureUserSessionSheet_(ss);

  const tokenHash = authHashSessionToken_(token);

  const values = sessionSheet.getDataRange().getValues();

  if (values.length < 2) {
    throw new Error('Session หมดอายุ กรุณาเข้าสู่ระบบใหม่');
  }

  const headers = values[0].map(String);
  const index = {};

  headers.forEach(function(name, i) {
    index[name] = i;
  });

  const required = [
    'session_id',
    'user_id',
    'token_hash',
    'expires_at',
    'last_seen_at',
    'revoked_at'
  ];

  required.forEach(function(name) {
    if (index[name] === undefined) {
      throw new Error(
        'ไม่พบคอลัมน์ ' + name + ' ใน UserSessions'
      );
    }
  });

  let sessionRow = null;
  let sessionRowNumber = 0;

  for (let i = 1; i < values.length; i++) {
    const storedHash = String(
      values[i][index.token_hash] || ''
    );

    if (
      storedHash &&
      safeCompareHash_(storedHash, tokenHash)
    ) {
      sessionRow = values[i];
      sessionRowNumber = i + 1;
      break;
    }
  }

  if (!sessionRow) {
    throw new Error('Session ไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่');
  }

  if (sessionRow[index.revoked_at]) {
    throw new Error('Session ถูกยกเลิกแล้ว กรุณาเข้าสู่ระบบใหม่');
  }

  const now = new Date();
  const expiresAt = new Date(sessionRow[index.expires_at]);

  if (
    isNaN(expiresAt.getTime()) ||
    expiresAt.getTime() <= now.getTime()
  ) {
    throw new Error('Session หมดอายุ กรุณาเข้าสู่ระบบใหม่');
  }

  const userId = String(sessionRow[index.user_id]);

  const userSheet = ss.getSheetByName('Users');
  const roleSheet = ss.getSheetByName('Roles');

  const user = authFindUserById_(userSheet, userId);

  if (!user || !authIsActive_(user.status)) {
    throw new Error('บัญชีผู้ใช้ถูกระงับ');
  }

  const role = authFindActiveRole_(
    roleSheet,
    user.role_id
  );

  if (!role) {
    throw new Error('บทบาทผู้ใช้ถูกระงับ');
  }

  // โหลดสิทธิ์ใหม่ทุกครั้ง เพื่อให้การเปลี่ยน Permission มีผลทันที
  const permissions = authGetEffectivePermissions_(
    ss,
    role.role_id,
    role.role_code
  );

  // อัปเดต last_seen_at เป็นช่วง ๆ
  const lastSeen = new Date(sessionRow[index.last_seen_at]);

  const interval =
    AUTH_SESSION_CONFIG.LAST_SEEN_INTERVAL_MINUTES *
    60 * 1000;

  if (
    isNaN(lastSeen.getTime()) ||
    now.getTime() - lastSeen.getTime() >= interval
  ) {
    sessionSheet.getRange(
      sessionRowNumber,
      index.last_seen_at + 1
    ).setValue(now);
  }

  return {
    sessionId: String(sessionRow[index.session_id]),
    userId: userId,
    expiresAt: expiresAt.toISOString(),

    user: {
      userId: String(user.user_id),
      username: String(user.username),
      displayName: String(user.display_name),
      restaurantId: String(user.restaurant_id),
      branchId: String(user.branch_id),
      roleId: role.role_id,
      roleCode: role.role_code,
      roleName: role.role_name
    },

    permissions: permissions
  };
}


/**
 * โหลด Permission จาก RolePermissions
 */
function authGetEffectivePermissions_(
  ss,
  roleId,
  roleCode
) {
  if (String(roleCode).toUpperCase() === 'OWNER') {
    return ['*'];
  }

  const rolePermissionSheet =
    ss.getSheetByName('RolePermissions');

  const permissionSheet =
    ss.getSheetByName('Permissions');

  if (!rolePermissionSheet || !permissionSheet) {
    throw new Error('ไม่พบข้อมูล Permission');
  }

  const roleRows =
    rolePermissionSheet.getDataRange().getValues();

  const permissionRows =
    permissionSheet.getDataRange().getValues();

  if (roleRows.length < 2 || permissionRows.length < 2) {
    return [];
  }

  const rpHeaders = roleRows[0].map(String);
  const pHeaders = permissionRows[0].map(String);

  const rp = {};
  const p = {};

  rpHeaders.forEach(function(name, i) {
    rp[name] = i;
  });

  pHeaders.forEach(function(name, i) {
    p[name] = i;
  });

  if (
    rp.role_id === undefined ||
    rp.permission_id === undefined ||
    rp.access_level === undefined ||
    p.permission_id === undefined ||
    p.permission_code === undefined
  ) {
    throw new Error('โครงสร้าง Permission ไม่ถูกต้อง');
  }

  const permissionCodeById = {};

  for (let i = 1; i < permissionRows.length; i++) {
    const id = String(
      permissionRows[i][p.permission_id] || ''
    );

    const code = String(
      permissionRows[i][p.permission_code] || ''
    );

    if (id && code) {
      permissionCodeById[id] = code;
    }
  }

  const allowed = new Set();

  for (let i = 1; i < roleRows.length; i++) {
    const row = roleRows[i];

    if (
      String(row[rp.role_id]) !== String(roleId)
    ) {
      continue;
    }

    if (
      String(row[rp.access_level]).trim().toUpperCase() !==
      'ALLOW'
    ) {
      continue;
    }

    const permissionId = String(
      row[rp.permission_id] || ''
    );

    const permissionCode =
      permissionCodeById[permissionId];

    if (permissionCode) {
      allowed.add(permissionCode);
    }
  }

  return Array.from(allowed);
}


/**
 * ตรวจสิทธิ์ก่อนให้ API ทำงาน
 *
 * ตัวอย่าง:
 * requireUserPermission(token, 'MENU_CREATE');
 */
function requireUserPermission(token, permissionCode) {
  const session = authFindAndValidateSession_(token);

  const code = String(permissionCode || '').trim();

  if (!code) {
    throw new Error('ไม่ได้ระบุ Permission');
  }

  const permissions = session.permissions;

  if (
    permissions.indexOf('*') >= 0 ||
    permissions.indexOf(code) >= 0
  ) {
    return session;
  }

  throw new Error('คุณไม่มีสิทธิ์ดำเนินการนี้');
}


/**
 * ข้อมูลเริ่มต้นหลัง Login
 */
function getAppBootstrap(token) {
  const session = authFindAndValidateSession_(token);

  return {
    success: true,
    appName: APP_CONFIG.NAME,
    version: APP_CONFIG.VERSION,
    timezone: APP_CONFIG.TIMEZONE,
    currency: APP_CONFIG.CURRENCY,
    user: session.user,
    permissions: session.permissions,
    expiresAt: session.expiresAt
  };
}


/**
 * LOGOUT
 *
 * ยกเลิก Session ปัจจุบัน
 */
function logoutUserSession(token) {
  token = String(token || '').trim();

  if (!token) {
    return {
      success: true,
      message: 'ออกจากระบบแล้ว'
    };
  }

  const tokenHash = authHashSessionToken_(token);

  const ss = getUserAuthSpreadsheet_();
  const sheet = ensureUserSessionSheet_(ss);

  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return {
      success: true,
      message: 'ออกจากระบบแล้ว'
    };
  }

  const headers = values[0].map(String);

  const hashCol = headers.indexOf('token_hash');
  const revokedCol = headers.indexOf('revoked_at');

  if (hashCol < 0 || revokedCol < 0) {
    throw new Error('โครงสร้าง UserSessions ไม่ถูกต้อง');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    for (let i = 1; i < values.length; i++) {
      const storedHash = String(values[i][hashCol] || '');

      if (
        storedHash &&
        safeCompareHash_(storedHash, tokenHash)
      ) {
        if (!values[i][revokedCol]) {
          sheet.getRange(i + 1, revokedCol + 1)
            .setValue(new Date());
        }

        SpreadsheetApp.flush();

        break;
      }
    }

  } finally {
    lock.releaseLock();
  }

  return {
    success: true,
    message: 'ออกจากระบบแล้ว'
  };
}