
/**
 * E-MENU — DASHBOARD MENU SERVICE
 * Dashboard Menu + Data Retention
 */

const DASHBOARD_CONFIG = Object.freeze({
  REQUIRED_PERMISSION: 'DASHBOARD_VIEW',
  STATUS_COMING_SOON: 'COMING_SOON',
  STATUS_READY: 'READY'
});

function getDashboardMenuCatalog_() {
  return [
    {
      id: 'RESTAURANT',
      title: 'ข้อมูลร้านอาหารและสาขา',
      items: [
        {
          id: 'RESTAURANT_PROFILE',
          title: 'ข้อมูลร้านอาหาร',
          description: 'จัดการชื่อร้าน ข้อมูลติดต่อ ที่อยู่ และโลโก้',
          requiredPermissions: ['RESTAURANT_VIEW']
        },
        {
          id: 'BRANCH_MANAGEMENT',
          title: 'จัดการสาขา',
          description: 'ดูและจัดการข้อมูลสาขาของร้าน',
          requiredPermissions: ['BRANCH_VIEW', 'BRANCH_EDIT']
        }
      ]
    },
    {
      id: 'USER',
      title: 'ผู้ใช้งานและสิทธิ์',
      items: [
        {
          id: 'USER_MANAGEMENT',
          title: 'จัดการบัญชีผู้ใช้',
          description: 'สร้าง แก้ไข และระงับบัญชีพนักงาน',
          requiredPermissions: [
            'USER_VIEW',
            'USER_CREATE',
            'USER_EDIT',
            'USER_DISABLE'
          ]
        },
        {
          id: 'ROLE_MANAGEMENT',
          title: 'จัดการบทบาทและสิทธิ์',
          description: 'กำหนดสิทธิ์การใช้งานตามหน้าที่',
          requiredPermissions: ['ROLE_VIEW', 'ROLE_EDIT']
        }
      ]
    },
    {
      id: 'MENU',
      title: 'จัดการรายการอาหาร',
      items: [
        {
          id: 'CATEGORY',
          title: 'หมวดหมู่อาหาร',
          description: 'จัดการหมวดหมู่และการจัดกลุ่มเมนู',
          requiredPermissions: ['CATEGORY_VIEW']
        },
        {
          id: 'MENU_ITEMS',
          title: 'รายการอาหาร',
          description: 'เพิ่ม แก้ไข และจัดการรายการอาหาร',
          requiredPermissions: [
            'MENU_VIEW',
            'MENU_CREATE',
            'MENU_EDIT',
            'MENU_DELETE'
          ]
        },
        {
          id: 'MODIFIERS',
          title: 'ตัวเลือกเพิ่มเติม',
          description: 'จัดการตัวเลือก เช่น ขนาด ระดับความหวาน และท็อปปิง',
          requiredPermissions: ['MENU_VIEW']
        }
      ]
    },
    {
      id: 'SERVICE',
      title: 'บริการหน้าร้าน',
      items: [
        {
          id: 'TABLES',
          title: 'จัดการโต๊ะ',
          description: 'ดูสถานะโต๊ะและจัดการการใช้โต๊ะ',
          requiredPermissions: [
            'TABLE_VIEW',
            'TABLE_EDIT',
            'TABLE_SESSION_EDIT'
          ]
        },
        {
          id: 'QUEUE',
          title: 'ระบบคิว',
          description: 'จัดการคิวลูกค้าและสถานะการรอ',
          requiredPermissions: ['QUEUE_VIEW', 'QUEUE_EDIT']
        },
        {
          id: 'ORDERS',
          title: 'รายการสั่งอาหาร',
          description: 'ดูและจัดการคำสั่งซื้อของลูกค้า',
          requiredPermissions: [
            'ORDER_VIEW',
            'ORDER_CREATE',
            'ORDER_EDIT',
            'ORDER_CANCEL',
            'ORDER_SEND_KITCHEN'
          ]
        }
      ]
    },
    {
      id: 'KITCHEN',
      title: 'ระบบครัว',
      items: [
        {
          id: 'KITCHEN_DISPLAY',
          title: 'รายการอาหารในครัว',
          description: 'แสดงรายการอาหารและอัปเดตสถานะการปรุง',
          requiredPermissions: ['KITCHEN_VIEW', 'KITCHEN_UPDATE']
        }
      ]
    },
    {
      id: 'PAYMENT',
      title: 'การเงินและการชำระเงิน',
      items: [
        {
          id: 'PAYMENT_MANAGEMENT',
          title: 'รับชำระเงิน',
          description: 'ตรวจสอบยอดและบันทึกการชำระเงิน',
          requiredPermissions: ['PAYMENT_VIEW', 'PAYMENT_CREATE']
        },
        {
          id: 'PAYMENT_HISTORY',
          title: 'ประวัติการชำระเงิน',
          description: 'ค้นหาและตรวจสอบรายการรับชำระเงินย้อนหลัง',
          requiredPermissions: ['PAYMENT_VIEW']
        },
        {
          id: 'EXPENSE_MANAGEMENT',
          title: 'จัดการค่าใช้จ่าย',
          description: 'บันทึก แก้ไข และตรวจสอบค่าใช้จ่ายของร้าน',
          requiredPermissions: ['EXPENSE_VIEW']
        },
        {
          id: 'SPLIT_PAYMENT',
          title: 'แบ่งชำระเงิน',
          description: 'จัดการการแบ่งยอดชำระในหนึ่งบิล',
          requiredPermissions: ['PAYMENT_SPLIT']
        },
        {
          id: 'REFUND',
          title: 'คืนเงิน',
          description: 'จัดการคำขอและการอนุมัติคืนเงิน',
          requiredPermissions: [
            'REFUND_VIEW',
            'REFUND_REQUEST',
            'REFUND_APPROVE'
          ]
        }
      ]
    },
    {
      id: 'INVENTORY',
      title: 'คลังวัตถุดิบและต้นทุน',
      items: [
        {
          id: 'INGREDIENT',
          title: 'วัตถุดิบ',
          description: 'จัดการรายการวัตถุดิบ',
          requiredPermissions: ['INGREDIENT_VIEW', 'INGREDIENT_EDIT']
        },
        {
          id: 'STOCK',
          title: 'จัดการสต็อก',
          description: 'รับเข้า ปรับยอด และตรวจนับสต็อก',
          requiredPermissions: [
            'STOCK_VIEW',
            'STOCK_RECEIVE',
            'STOCK_ADJUST',
            'STOCK_COUNT'
          ]
        },
        {
          id: 'RECIPE',
          title: 'สูตรอาหาร',
          description: 'จัดการสูตรและปริมาณวัตถุดิบต่อเมนู',
          requiredPermissions: ['RECIPE_VIEW', 'RECIPE_EDIT']
        }
      ]
    },
    {
      id: 'PROMOTION',
      title: 'โปรโมชั่น',
      items: [
        {
          id: 'PROMOTION_MANAGEMENT',
          title: 'จัดการโปรโมชั่น',
          description: 'สร้างและจัดการโปรโมชั่นของร้าน',
          requiredPermissions: ['PROMOTION_VIEW', 'PROMOTION_EDIT']
        }
      ]
    },
    {
      id: 'REPORT',
      title: 'รายงาน',
      items: [
        {
          id: 'SALES_REPORT',
          title: 'รายงานยอดขาย',
          description: 'ดูสรุปยอดขายของร้านและสาขา',
          requiredPermissions: ['REPORT_SALES_VIEW']
        },
        {
          id: 'COST_REPORT',
          title: 'รายงานต้นทุน',
          description: 'ตรวจสอบต้นทุนวัตถุดิบและต้นทุนอาหาร',
          requiredPermissions: ['REPORT_COST_VIEW']
        },
        {
          id: 'PROFIT_REPORT',
          title: 'รายงานกำไรและขาดทุน',
          description: 'วิเคราะห์ผลประกอบการ',
          requiredPermissions: ['REPORT_PROFIT_VIEW']
        },
        {
          id: 'REPORT_EXPORT',
          title: 'ส่งออกรายงาน',
          description: 'ส่งออกรายงานสำหรับใช้งานภายนอก',
          requiredPermissions: ['REPORT_EXPORT']
        },
        {
          id: 'DATA_RETENTION',
          title: 'จัดการพื้นที่และข้อมูลระบบ',
          description: 'ตรวจสอบพื้นที่จัดเก็บและข้อมูลที่เข้าเกณฑ์เก็บรักษา 3 เดือน',
          requiredPermissions: ['BACKUP_CREATE']
        }
      ]
    },
    {
      id: 'SYSTEM',
      title: 'ตั้งค่าระบบ',
      items: [
        {
          id: 'SYSTEM_SETTINGS',
          title: 'การตั้งค่าระบบ',
          description: 'จัดการค่าพื้นฐานของระบบ',
          requiredPermissions: [
            'SYSTEM_SETTINGS_VIEW',
            'SYSTEM_SETTINGS_EDIT'
          ]
        },
        {
          id: 'BACKUP',
          title: 'สำรองและกู้คืนข้อมูล',
          description: 'จัดการการสำรองและกู้คืนข้อมูล',
          requiredPermissions: ['BACKUP_CREATE', 'BACKUP_RESTORE']
        },
        {
          id: 'SYSTEM_LOG',
          title: 'ประวัติระบบ',
          description: 'ตรวจสอบประวัติการทำงานของระบบ',
          requiredPermissions: ['SYSTEM_LOG_VIEW']
        }
      ]
    }
  ];
}


function dashboardHasAnyPermission_(userPermissions, requiredPermissions) {
  if (userPermissions.indexOf('*') >= 0) {
    return true;
  }

  return requiredPermissions.some(function(permission) {
    return userPermissions.indexOf(permission) >= 0;
  });
}


function dashboardIsReady_(itemId) {
  const readyItems = [
    'RESTAURANT_PROFILE',
    'BRANCH_MANAGEMENT',
    'CATEGORY',
    'MENU_ITEMS',
    'MODIFIERS',
    'INGREDIENT',
    'STOCK',
    'RECIPE',
    'ORDERS',
    'KITCHEN_DISPLAY',
    'TABLES',

    // Cashier
    'PAYMENT_MANAGEMENT',

    // Payment history
    'PAYMENT_HISTORY',

    // Expense management
    'EXPENSE_MANAGEMENT',

    // Sales report
    'SALES_REPORT',

    // Recipe cost report
    'COST_REPORT',

    // Profit & Loss report
    'PROFIT_REPORT',

    // Export Reports
    'REPORT_EXPORT',

    // Data Retention overview
    'DATA_RETENTION'
  ];

  return readyItems.indexOf(itemId) >= 0;
}


function getDashboardMenu(token) {
  const session = authFindAndValidateSession_(token);

  const permissions = Array.isArray(session.permissions)
    ? session.permissions
    : [];

  if (
    permissions.indexOf('*') < 0 &&
    permissions.indexOf(DASHBOARD_CONFIG.REQUIRED_PERMISSION) < 0
  ) {
    throw new Error('บัญชีนี้ไม่มีสิทธิ์เข้าถึง Dashboard');
  }

  const catalog = getDashboardMenuCatalog_();
  const visibleGroups = [];

  catalog.forEach(function(group) {
    const visibleItems = [];

    group.items.forEach(function(item) {
      if (
        dashboardHasAnyPermission_(
          permissions,
          item.requiredPermissions
        )
      ) {
        const isReady = dashboardIsReady_(item.id);

        visibleItems.push({
          id: item.id,
          title: item.title,
          description: item.description,
          status: isReady
            ? DASHBOARD_CONFIG.STATUS_READY
            : DASHBOARD_CONFIG.STATUS_COMING_SOON
        });
      }
    });

    if (visibleItems.length > 0) {
      visibleGroups.push({
        id: group.id,
        title: group.title,
        items: visibleItems
      });
    }
  });

  return {
    success: true,
    groups: visibleGroups,
    user: {
      username: session.user.username,
      displayName: session.user.displayName,
      roleCode: session.user.roleCode,
      roleName: session.user.roleName,
      restaurantId: session.user.restaurantId,
      branchId: session.user.branchId
    },
    generatedAt: new Date().toISOString()
  };
}
