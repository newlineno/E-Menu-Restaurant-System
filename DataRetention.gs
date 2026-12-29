
/**
 * E-MENU — DATA RETENTION
 * Phase 1: Overview and dry-run preview only.
 *
 * IMPORTANT:
 * - Calendar-month retention: 3 months.
 * - This phase NEVER deletes or edits database rows.
 * - Financial, accounting, refund and stock records are protected.
 */

const DATA_RETENTION_CONFIG = Object.freeze({
  TIMEZONE: 'Asia/Bangkok',
  RETENTION_MONTHS: 3,

  PROTECTED_SHEETS: [
    'Payments',
    'PaymentAllocations',
    'Refunds',
    'Expenses',
    'StockMovements',
    'IngredientLots',
    'StockCounts',
    'StockCountItems',
    'Discounts',
    'CouponRedemptions'
  ]
});


/**
 * API: Load data-retention overview.
 * Requires BACKUP_CREATE permission.
 */
function getDataRetentionOverview(token) {
  const session = requireUserPermission(
    token,
    'BACKUP_CREATE'
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  );

  const branchId = String(
    session.user.branchId || ''
  );

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านอาหารหรือสาขาของบัญชีนี้');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const today = Utilities.formatDate(
    new Date(),
    DATA_RETENTION_CONFIG.TIMEZONE,
    'yyyy-MM-dd'
  );

  const cutoffDate = dataRetentionSubtractCalendarMonths_(
    today,
    DATA_RETENTION_CONFIG.RETENTION_MONTHS
  );

  const missingSheets = [];
  const summaries = [];

  const orders = dataRetentionReadRows_(ss, 'Orders', missingSheets)
    .filter(function(row) {
      return (
        String(row.restaurant_id || '') === restaurantId &&
        String(row.branch_id || '') === branchId
      );
    });

  const eligibleOrders = orders.filter(function(order) {
    const status = String(
      order.order_status || ''
    ).trim().toUpperCase();

    const closedStatuses = [
      'PAID',
      'CLOSED',
      'CANCELLED'
    ];

    if (closedStatuses.indexOf(status) < 0) {
      return false;
    }

    const balanceDue = Number(order.balance_due || 0);

    if (status !== 'CANCELLED' && balanceDue > 0) {
      return false;
    }

    const referenceDate =
      order.closed_at ||
      (status === 'CANCELLED' ? order.created_at : '');

    return dataRetentionIsOlderThan_(
      referenceDate,
      cutoffDate
    );
  });

  const eligibleOrderIds = new Set(
    eligibleOrders.map(function(row) {
      return String(row.order_id || '');
    }).filter(Boolean)
  );

  const allItems = dataRetentionReadRows_(
    ss,
    'OrderItems',
    missingSheets
  );

  const eligibleItems = allItems.filter(function(row) {
    return eligibleOrderIds.has(
      String(row.order_id || '')
    );
  });

  const eligibleItemIds = new Set(
    eligibleItems.map(function(row) {
      return String(row.order_item_id || '');
    }).filter(Boolean)
  );

  const rounds = dataRetentionReadRows_(
    ss,
    'OrderRounds',
    missingSheets
  );

  const modifiers = dataRetentionReadRows_(
    ss,
    'OrderItemModifiers',
    missingSheets
  );

  const kitchenTickets = dataRetentionReadRows_(
    ss,
    'KitchenTickets',
    missingSheets
  );

  const tableSessionOrders = dataRetentionReadRows_(
    ss,
    'TableSessionOrders',
    missingSheets
  );

  const queues = dataRetentionReadRows_(
    ss,
    'Queues',
    missingSheets
  ).filter(function(row) {
    return String(row.branch_id || '') === branchId;
  });

  const notifications = dataRetentionReadRows_(
    ss,
    'Notifications',
    missingSheets
  ).filter(function(row) {
    return String(row.branch_id || '') === branchId;
  });

  const tableSessions = dataRetentionReadRows_(
    ss,
    'TableSessions',
    missingSheets
  ).filter(function(row) {
    return String(row.branch_id || '') === branchId;
  });


  // Orders: only old, closed, paid or cancelled orders.
  summaries.push(
    dataRetentionSummary_(
      'Orders',
      orders,
      function(row) {
        return eligibleOrderIds.has(
          String(row.order_id || '')
        );
      },
      'closed_at / created_at',
      'เฉพาะออเดอร์ที่ปิดแล้ว ชำระครบ หรือยกเลิกแล้ว'
    )
  );


  // Order details are considered together with their parent order.
  summaries.push(
    dataRetentionSummary_(
      'OrderItems',
      allItems,
      function(row) {
        return eligibleOrderIds.has(
          String(row.order_id || '')
        );
      },
      'created_at',
      'รายการอาหารที่อยู่ในออเดอร์ที่เข้าเกณฑ์'
    )
  );


  summaries.push(
    dataRetentionSummary_(
      'OrderRounds',
      rounds,
      function(row) {
        return eligibleOrderIds.has(
          String(row.order_id || '')
        );
      },
      'sent_to_kitchen_at',
      'รอบการส่งอาหารเข้าครัวของออเดอร์ที่เข้าเกณฑ์'
    )
  );


  summaries.push(
    dataRetentionSummary_(
      'OrderItemModifiers',
      modifiers,
      function(row) {
        return eligibleItemIds.has(
          String(row.order_item_id || '')
        );
      },
      '',
      'ตัวเลือกอาหารของรายการที่เข้าเกณฑ์'
    )
  );


  // Kitchen tickets must already be in a terminal state.
  summaries.push(
    dataRetentionSummary_(
      'KitchenTickets',
      kitchenTickets,
      function(row) {
        const status = String(
          row.ticket_status || ''
        ).trim().toUpperCase();

        const terminal = [
          'COMPLETED',
          'CANCELLED',
          'SERVED',
          'DONE'
        ];

        return (
          eligibleOrderIds.has(String(row.order_id || '')) &&
          terminal.indexOf(status) >= 0
        );
      },
      'completed_at / ready_at',
      'เฉพาะบัตรครัวที่อยู่ในสถานะสิ้นสุดแล้ว'
    )
  );


  summaries.push(
    dataRetentionSummary_(
      'TableSessionOrders',
      tableSessionOrders,
      function(row) {
        return eligibleOrderIds.has(
          String(row.order_id || '')
        );
      },
      'added_at',
      'ความสัมพันธ์ระหว่างรอบโต๊ะกับออเดอร์ที่เข้าเกณฑ์'
    )
  );


  summaries.push(
    dataRetentionSummary_(
      'TableSessions',
      tableSessions,
      function(row) {
        const status = String(
          row.session_status || ''
        ).trim().toUpperCase();

        return (
          status !== 'OPEN' &&
          dataRetentionIsOlderThan_(
            row.closed_at,
            cutoffDate
          )
        );
      },
      'closed_at',
      'เฉพาะรอบโต๊ะที่ปิดแล้วและเก่ากว่าเกณฑ์'
    )
  );


  summaries.push(
    dataRetentionSummary_(
      'Queues',
      queues,
      function(row) {
        const status = String(
          row.queue_status || ''
        ).trim().toUpperCase();

        const terminal = [
          'COMPLETED',
          'CANCELLED',
          'EXPIRED'
        ];

        return (
          terminal.indexOf(status) >= 0 &&
          dataRetentionIsOlderThan_(
            row.completed_at || row.created_at,
            cutoffDate
          )
        );
      },
      'completed_at / created_at',
      'เฉพาะคิวที่เสร็จสิ้นหรือยกเลิกแล้ว'
    )
  );


  summaries.push(
    dataRetentionSummary_(
      'Notifications',
      notifications,
      function(row) {
        return dataRetentionIsOlderThan_(
          row.created_at,
          cutoffDate
        );
      },
      'created_at',
      'การแจ้งเตือนเก่าของสาขาปัจจุบัน'
    )
  );


  // Protected records: count only, never eligible for cleanup here.
  const protectedSummaries = [];

  DATA_RETENTION_CONFIG.PROTECTED_SHEETS.forEach(
    function(sheetName) {
      const rows = dataRetentionReadRows_(
        ss,
        sheetName,
        missingSheets
      );

      protectedSummaries.push({
        sheetName: sheetName,
        totalRows: rows.length,
        cleanupRows: 0,
        note: 'เก็บรักษาไว้ ไม่รวมในการล้างข้อมูลอัตโนมัติ'
      });
    }
  );


  let spreadsheetBytes = null;
  let driveStorageBytes = null;

  try {
    spreadsheetBytes = DriveApp
      .getFileById(ss.getId())
      .getSize();
  } catch (error) {
    spreadsheetBytes = null;
  }

  try {
    driveStorageBytes = DriveApp.getStorageUsed();
  } catch (error) {
    driveStorageBytes = null;
  }


  const backupHistory = dataRetentionReadRows_(
    ss,
    'BackupHistory',
    missingSheets
  );

  backupHistory.sort(function(a, b) {
    return dataRetentionDateMillis_(b.created_at) -
      dataRetentionDateMillis_(a.created_at);
  });

  const latestBackup = backupHistory.length
    ? {
        fileName: String(backupHistory[0].file_name || ''),
        backupType: String(backupHistory[0].backup_type || ''),
        status: String(backupHistory[0].backup_status || ''),
        createdAt: dataRetentionDateText_(
          backupHistory[0].created_at
        )
      }
    : null;


  const potentialCleanupRows = summaries.reduce(
    function(total, item) {
      return total + Number(item.cleanupRows || 0);
    },
    0
  );

  return {
    success: true,

    policy: {
      retentionMonths: DATA_RETENTION_CONFIG.RETENTION_MONTHS,
      method: 'CALENDAR_MONTHS',
      timezone: DATA_RETENTION_CONFIG.TIMEZONE,
      today: today,
      cutoffDate: cutoffDate
    },

    storage: {
      spreadsheetBytes: spreadsheetBytes,
      driveStorageBytes: driveStorageBytes
    },

    summary: {
      potentialCleanupRows: potentialCleanupRows,
      protectedSheetCount: protectedSummaries.length,
      candidateSheetCount: summaries.length
    },

    candidates: summaries,
    protected: protectedSummaries,
    latestBackup: latestBackup,
    missingSheets: missingSheets,

    cleanupEnabled: false,

    message:
      'นี่เป็นการตรวจสอบเบื้องต้นเท่านั้น ยังไม่มีการลบหรือแก้ไขข้อมูล'
  };
}


/**
 * Read a sheet as objects using its first row as headers.
 */
function dataRetentionReadRows_(ss, sheetName, missingSheets) {
  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    if (missingSheets.indexOf(sheetName) < 0) {
      missingSheets.push(sheetName);
    }
    return [];
  }

  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();

  if (lastRow < 2 || lastColumn < 1) {
    return [];
  }

  const values = sheet.getRange(
    1,
    1,
    lastRow,
    lastColumn
  ).getValues();

  const headers = values[0].map(function(value) {
    return String(value || '').trim();
  });

  return values.slice(1).map(function(row) {
    const item = {};

    headers.forEach(function(header, index) {
      if (header) {
        item[header] = row[index];
      }
    });

    return item;
  }).filter(function(item) {
    return Object.keys(item).some(function(key) {
      return item[key] !== '' &&
        item[key] !== null &&
        item[key] !== undefined;
    });
  });
}


/**
 * Build a sheet preview.
 * cleanupRows means preliminary candidates only, not approved deletions.
 */
function dataRetentionSummary_(
  sheetName,
  rows,
  predicate,
  dateColumn,
  note
) {
  let cleanupRows = 0;

  rows.forEach(function(row) {
    if (predicate(row)) {
      cleanupRows++;
    }
  });

  return {
    sheetName: sheetName,
    totalRows: rows.length,
    cleanupRows: cleanupRows,
    protectedRows: Math.max(0, rows.length - cleanupRows),
    dateColumn: dateColumn,
    note: note
  };
}


/**
 * Subtract calendar months and clamp the day to the last day
 * of the target month.
 */
function dataRetentionSubtractCalendarMonths_(dateText, months) {
  const parts = String(dateText).split('-').map(Number);

  if (parts.length !== 3 || parts.some(isNaN)) {
    throw new Error('รูปแบบวันที่สำหรับคำนวณวันเก็บข้อมูลไม่ถูกต้อง');
  }

  const year = parts[0];
  const monthIndex = parts[1] - 1;
  const day = parts[2];

  const targetFirst = new Date(
    Date.UTC(year, monthIndex - months, 1)
  );

  const targetYear = targetFirst.getUTCFullYear();
  const targetMonth = targetFirst.getUTCMonth();

  const lastDay = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0)
  ).getUTCDate();

  const targetDay = Math.min(day, lastDay);

  return [
    targetYear,
    String(targetMonth + 1).padStart(2, '0'),
    String(targetDay).padStart(2, '0')
  ].join('-');
}


/**
 * Convert sheet date values to yyyy-MM-dd in Bangkok timezone.
 */
function dataRetentionDateText_(value) {
  if (!value) return '';

  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(
      value,
      DATA_RETENTION_CONFIG.TIMEZONE,
      'yyyy-MM-dd'
    );
  }

  const text = String(value).trim();

  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    return text.substring(0, 10);
  }

  const parsed = new Date(value);

  if (isNaN(parsed.getTime())) {
    return '';
  }

  return Utilities.formatDate(
    parsed,
    DATA_RETENTION_CONFIG.TIMEZONE,
    'yyyy-MM-dd'
  );
}


function dataRetentionIsOlderThan_(value, cutoffDate) {
  const dateText = dataRetentionDateText_(value);

  return !!dateText && dateText < cutoffDate;
}


function dataRetentionDateMillis_(value) {
  if (!value) return 0;

  if (value instanceof Date) {
    return value.getTime();
  }

  const parsed = new Date(value);

  return isNaN(parsed.getTime())
    ? 0
    : parsed.getTime();
}
