
/**
 * E-MENU — DATA RETENTION PREVIEW
 * Version 1.1
 *
 * Restaurant-wide preview across all branches.
 * Calendar retention: 3 months.
 *
 * This file NEVER deletes data.
 */

const DATA_RETENTION_PREVIEW_CONFIG = Object.freeze({
  TIMEZONE: 'Asia/Bangkok',
  RETENTION_MONTHS: 3,

  REQUIRED_PERMISSION: 'BACKUP_CREATE',

  // Operational and financial transaction sheets.
  CANDIDATE_SHEETS: [
    'Orders',
    'OrderItems',
    'OrderRounds',
    'OrderItemModifiers',
    'KitchenTickets',
    'TableSessionOrders',
    'TableSessions',
    'Payments',
    'PaymentAllocations',
    'Refunds',
    'Expenses',
    'StockMovements',
    'Queues',
    'Notifications'
  ],

  // These sheets are never candidates.
  PROTECTED_SHEETS: [
    'Users',
    'Roles',
    'Permissions',
    'RolePermissions',
    'Restaurants',
    'Branches',
    'Categories',
    'Menus',
    'Ingredients',
    'IngredientLots',
    'Recipes',
    'RecipeItems',
    'Units',
    'StockCounts',
    'StockCountItems',
    'SystemSettings',
    'SystemLogs',
    'BackupHistory'
  ]
});


/**
 * Public API for DataRetentionPage.html
 */
function getDataRetentionCleanupPreview(token) {
  const session = requireUserPermission(
    token,
    DATA_RETENTION_PREVIEW_CONFIG.REQUIRED_PERMISSION
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหาร');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const today = Utilities.formatDate(
    new Date(),
    DATA_RETENTION_PREVIEW_CONFIG.TIMEZONE,
    'yyyy-MM-dd'
  );

  const cutoffDate = dataRetentionPreviewCutoff_(
    today,
    DATA_RETENTION_PREVIEW_CONFIG.RETENTION_MONTHS
  );

  const missingSheets = [];

  const branchData = dataRetentionPreviewRead_(
    ss,
    'Branches',
    missingSheets
  );

  const branches = branchData.rows.filter(function(row) {
    return String(row.restaurant_id || '') === restaurantId;
  });

  if (!branches.length) {
    throw new Error('ไม่พบสาขาของร้านอาหารนี้');
  }

  const branchIds = new Set(
    branches.map(function(row) {
      return String(row.branch_id || '');
    }).filter(Boolean)
  );

  const allTables = {};

  DATA_RETENTION_PREVIEW_CONFIG.CANDIDATE_SHEETS
    .forEach(function(name) {
      allTables[name] = dataRetentionPreviewRead_(
        ss,
        name,
        missingSheets
      );
    });

  const orders = allTables.Orders.rows.filter(function(row) {
    return (
      String(row.restaurant_id || '') === restaurantId &&
      branchIds.has(String(row.branch_id || ''))
    );
  });

  const eligibleOrders = orders.filter(function(row) {
    const status = String(
      row.order_status || ''
    ).trim().toUpperCase();

    if (
      ['PAID', 'CLOSED', 'CANCELLED'].indexOf(status) < 0
    ) {
      return false;
    }

    if (
      status !== 'CANCELLED' &&
      Number(row.balance_due || 0) > 0
    ) {
      return false;
    }

    const referenceDate = status === 'CANCELLED'
      ? row.created_at
      : row.closed_at;

    return dataRetentionPreviewOld_(
      referenceDate,
      cutoffDate
    );
  });

  const eligibleOrderIds = new Set(
    eligibleOrders.map(function(row) {
      return String(row.order_id || '');
    }).filter(Boolean)
  );

  const eligibleItems = allTables.OrderItems.rows.filter(
    function(row) {
      return eligibleOrderIds.has(
        String(row.order_id || '')
      );
    }
  );

  const eligibleItemIds = new Set(
    eligibleItems.map(function(row) {
      return String(row.order_item_id || '');
    }).filter(Boolean)
  );

  const requiredPeriods = new Set();

  const summaries = [];

  const blocked = [];

  function addSummary(
    sheetName,
    rows,
    predicate,
    dateField,
    note
  ) {
    let count = 0;

    rows.forEach(function(row) {
      if (!predicate(row)) return;

      count++;

      const date = dataRetentionPreviewDate_(
        row[dateField]
      );

      if (date) {
        requiredPeriods.add(date.substring(0, 7));
      }
    });

    summaries.push({
      sheetName: sheetName,
      totalRows: rows.length,
      cleanupRows: count,
      protectedRows: Math.max(0, rows.length - count),
      dateField: dateField,
      note: note
    });
  }

  // Parent orders.
  addSummary(
    'Orders',
    orders,
    function(row) {
      return eligibleOrderIds.has(
        String(row.order_id || '')
      );
    },
    'closed_at',
    'ออเดอร์ที่ปิดแล้ว ชำระครบ หรือยกเลิกแล้ว'
  );

  // Order items and modifiers.
  addSummary(
    'OrderItems',
    allTables.OrderItems.rows,
    function(row) {
      return eligibleOrderIds.has(
        String(row.order_id || '')
      );
    },
    'created_at',
    'รายการอาหารของออเดอร์ที่เข้าเกณฑ์'
  );

  addSummary(
    'OrderRounds',
    allTables.OrderRounds.rows,
    function(row) {
      return eligibleOrderIds.has(
        String(row.order_id || '')
      );
    },
    'sent_to_kitchen_at',
    'รอบการส่งอาหารเข้าครัว'
  );

  addSummary(
    'OrderItemModifiers',
    allTables.OrderItemModifiers.rows,
    function(row) {
      return eligibleItemIds.has(
        String(row.order_item_id || '')
      );
    },
    'created_at',
    'ตัวเลือกเพิ่มเติมของรายการอาหาร'
  );

  // Kitchen tickets must be terminal.
  addSummary(
    'KitchenTickets',
    allTables.KitchenTickets.rows,
    function(row) {
      const status = String(
        row.ticket_status || ''
      ).toUpperCase();

      return (
        eligibleOrderIds.has(String(row.order_id || '')) &&
        ['COMPLETED', 'CANCELLED', 'SERVED', 'DONE']
          .indexOf(status) >= 0
      );
    },
    'completed_at',
    'บัตรครัวที่สิ้นสุดแล้ว'
  );

  addSummary(
    'TableSessionOrders',
    allTables.TableSessionOrders.rows,
    function(row) {
      return eligibleOrderIds.has(
        String(row.order_id || '')
      );
    },
    'added_at',
    'ความสัมพันธ์ระหว่างรอบโต๊ะกับออเดอร์'
  );

  addSummary(
    'TableSessions',
    allTables.TableSessions.rows.filter(function(row) {
      return branchIds.has(String(row.branch_id || ''));
    }),
    function(row) {
      return (
        String(row.session_status || '').toUpperCase() !== 'OPEN' &&
        dataRetentionPreviewOld_(row.closed_at, cutoffDate)
      );
    },
    'closed_at',
    'รอบโต๊ะที่ปิดแล้ว'
  );

  // Payments: only completed payments.
  addSummary(
    'Payments',
    allTables.Payments.rows.filter(function(row) {
      return branchIds.has(String(row.branch_id || ''));
    }),
    function(row) {
      const status = String(
        row.payment_status || ''
      ).toUpperCase();

      return (
        status === 'COMPLETED' &&
        dataRetentionPreviewOld_(row.paid_at, cutoffDate)
      );
    },
    'paid_at',
    'รายการรับชำระที่เสร็จสมบูรณ์'
  );

  const eligiblePaymentIds = new Set(
    allTables.Payments.rows.filter(function(row) {
      return (
        branchIds.has(String(row.branch_id || '')) &&
        String(row.payment_status || '').toUpperCase() === 'COMPLETED' &&
        dataRetentionPreviewOld_(row.paid_at, cutoffDate)
      );
    }).map(function(row) {
      return String(row.payment_id || '');
    }).filter(Boolean)
  );

  addSummary(
    'PaymentAllocations',
    allTables.PaymentAllocations.rows,
    function(row) {
      return eligiblePaymentIds.has(
        String(row.payment_id || '')
      );
    },
    'created_at',
    'รายละเอียดการจัดสรรยอดชำระ'
  );

  // Refunds: only completed refunds.
  addSummary(
    'Refunds',
    allTables.Refunds.rows.filter(function(row) {
      return branchIds.has(String(row.branch_id || ''));
    }),
    function(row) {
      return (
        String(row.refund_status || '').toUpperCase() === 'COMPLETED' &&
        dataRetentionPreviewOld_(row.completed_at, cutoffDate)
      );
    },
    'completed_at',
    'รายการคืนเงินที่เสร็จสมบูรณ์'
  );

  // Expenses: ACTIVE and VOID transaction history.
  addSummary(
    'Expenses',
    allTables.Expenses.rows.filter(function(row) {
      return branchIds.has(String(row.branch_id || ''));
    }),
    function(row) {
      return dataRetentionPreviewOld_(
        row.expense_date,
        cutoffDate
      );
    },
    'expense_date',
    'ประวัติค่าใช้จ่าย ทั้งรายการปกติและยกเลิก'
  );

  // Stock movement history. Current stock is not included.
  addSummary(
    'StockMovements',
    allTables.StockMovements.rows.filter(function(row) {
      return branchIds.has(String(row.branch_id || ''));
    }),
    function(row) {
      return dataRetentionPreviewOld_(
        row.created_at,
        cutoffDate
      );
    },
    'created_at',
    'ประวัติการรับเข้า เบิก และปรับสต็อก'
  );

  // Queue history.
  addSummary(
    'Queues',
    allTables.Queues.rows.filter(function(row) {
      return branchIds.has(String(row.branch_id || ''));
    }),
    function(row) {
      const status = String(
        row.queue_status || ''
      ).toUpperCase();

      return (
        ['COMPLETED', 'CANCELLED', 'EXPIRED'].indexOf(status) >= 0 &&
        dataRetentionPreviewOld_(
          row.completed_at || row.created_at,
          cutoffDate
        )
      );
    },
    'completed_at',
    'คิวที่เสร็จสิ้น ยกเลิก หรือหมดอายุ'
  );

  // Notifications.
  addSummary(
    'Notifications',
    allTables.Notifications.rows.filter(function(row) {
      return branchIds.has(String(row.branch_id || ''));
    }),
    function(row) {
      return dataRetentionPreviewOld_(
        row.created_at,
        cutoffDate
      );
    },
    'created_at',
    'ประวัติการแจ้งเตือนเก่า'
  );

  // Verify every required month against actual BackupHistory.
  const archiveCheck = dataRetentionPreviewVerifyArchives_(
    ss,
    restaurantId,
    Array.from(requiredPeriods)
  );

  // Protect all master and reference data.
  const protectedSummaries = [];

  DATA_RETENTION_PREVIEW_CONFIG.PROTECTED_SHEETS
    .forEach(function(name) {
      const result = dataRetentionPreviewRead_(
        ss,
        name,
        missingSheets
      );

      protectedSummaries.push({
        sheetName: name,
        totalRows: result.rows.length,
        cleanupRows: 0,
        note: 'ไม่ลบโดยระบบ Data Retention'
      });
    });

  // Count transaction rows that are not eligible.
  const candidateRows = summaries.reduce(
    function(total, item) {
      return total + item.cleanupRows;
    },
    0
  );

  let spreadsheetBytes = null;
  let driveStorageBytes = null;

  try {
    spreadsheetBytes = DriveApp
      .getFileById(ss.getId())
      .getSize();
  } catch (error) {}

  try {
    driveStorageBytes = DriveApp.getStorageUsed();
  } catch (error) {}

  const latestBackup = dataRetentionPreviewLatestBackup_(
    ss,
    missingSheets,
    restaurantId
  );

  const readyForNextStage =
    missingSheets.length === 0 &&
    archiveCheck.missing.length === 0 &&
    archiveCheck.verified.length > 0 &&
    candidateRows > 0;

  return {
    success: true,

    policy: {
      retentionMonths: 3,
      method: 'CALENDAR_MONTHS',
      timezone: DATA_RETENTION_PREVIEW_CONFIG.TIMEZONE,
      today: today,
      cutoffDate: cutoffDate,
      scope: 'ALL_BRANCHES_IN_RESTAURANT'
    },

    restaurant: {
      restaurantId: restaurantId,
      branchCount: branches.length
    },

    storage: {
      spreadsheetBytes: spreadsheetBytes,
      driveStorageBytes: driveStorageBytes
    },

    summary: {
      potentialCleanupRows: candidateRows,
      candidateSheetCount: summaries.length,
      protectedSheetCount: protectedSummaries.length,
      requiredArchiveMonths: requiredPeriods.size,
      verifiedArchiveMonths: archiveCheck.verified.length,
      missingArchiveMonths: archiveCheck.missing.length
    },

    candidates: summaries,
    protected: protectedSummaries,

    archives: {
      verified: archiveCheck.verified,
      missing: archiveCheck.missing
    },

    latestBackup: latestBackup,
    missingSheets: missingSheets,
    blockedItems: blocked,

    cleanupEnabled: false,
    readyForNextStage: readyForNextStage,

    message: readyForNextStage
      ? 'ตรวจสอบเบื้องต้นผ่าน ยังต้องตรวจความสัมพันธ์ก่อนเปิดระบบลบ'
      : 'ยังไม่พร้อมสำหรับการลบ กรุณาตรวจสอบไฟล์สำรองหรือโครงสร้างชีต'
  };
}


/**
 * Read sheet using header row.
 */
function dataRetentionPreviewRead_(ss, name, missing) {
  const sheet = ss.getSheetByName(name);

  if (!sheet) {
    if (missing.indexOf(name) < 0) missing.push(name);
    return { sheet: null, rows: [] };
  }

  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();

  if (lastRow < 2 || lastColumn < 1) {
    return { sheet: sheet, rows: [] };
  }

  const values = sheet.getRange(
    1, 1, lastRow, lastColumn
  ).getValues();

  const headers = values[0].map(function(value) {
    return String(value || '').trim();
  });

  const rows = values.slice(1).map(function(valuesRow) {
    const row = {};

    headers.forEach(function(header, index) {
      if (header) row[header] = valuesRow[index];
    });

    return row;
  }).filter(function(row) {
    return Object.keys(row).some(function(key) {
      return row[key] !== '' &&
        row[key] !== null &&
        row[key] !== undefined;
    });
  });

  return { sheet: sheet, rows: rows };
}


/**
 * Verify archive records using the exact MonthlyArchive format.
 */
function dataRetentionPreviewVerifyArchives_(
  ss,
  restaurantId,
  periods
) {
  const missingSheets = [];
  const history = dataRetentionPreviewRead_(
    ss,
    'BackupHistory',
    missingSheets
  ).rows;

  const verified = [];
  const missing = [];

  periods.forEach(function(period) {
    const matches = history.filter(function(row) {
      const notes = String(row.notes || '');

      return (
        String(row.backup_type || '') === 'MONTHLY_ARCHIVE' &&
        String(row.backup_status || '').toUpperCase() === 'VERIFIED' &&
        notes.indexOf('Period=' + period) >= 0 &&
        notes.indexOf('Restaurant=' + restaurantId) >= 0
      );
    });

    let passed = false;

    matches.forEach(function(row) {
      if (passed) return;

      const notes = String(row.notes || '');
      const excelMatch = notes.match(/Excel=([A-Za-z0-9_-]+)/);
      const pdfMatch = notes.match(/PDF=([A-Za-z0-9_-]+)/);

      const excelId = excelMatch
        ? excelMatch[1]
        : String(row.file_id || '');

      const pdfId = pdfMatch ? pdfMatch[1] : '';

      if (!excelId || !pdfId) return;

      try {
        const excelFile = DriveApp.getFileById(excelId);
        const pdfFile = DriveApp.getFileById(pdfId);

        if (excelFile.isTrashed() || pdfFile.isTrashed()) {
          return;
        }

        const verification = monthlyArchiveVerifyFiles_(
          excelFile,
          pdfFile
        );

        passed = !!(
          verification &&
          verification.success === true
        );
      } catch (error) {
        passed = false;
      }
    });

    if (passed) {
      verified.push(period);
    } else {
      missing.push(period);
    }
  });

  return {
    verified: verified,
    missing: missing
  };
}


/**
 * Latest monthly archive for this restaurant.
 */
function dataRetentionPreviewLatestBackup_(
  ss,
  missingSheets,
  restaurantId
) {
  const rows = dataRetentionPreviewRead_(
    ss,
    'BackupHistory',
    missingSheets
  ).rows;

  const matching = rows.filter(function(row) {
    const notes = String(row.notes || '');

    return (
      String(row.backup_type || '') === 'MONTHLY_ARCHIVE' &&
      notes.indexOf('Restaurant=' + restaurantId) >= 0
    );
  });

  matching.sort(function(a, b) {
    return dataRetentionPreviewMillis_(b.created_at) -
      dataRetentionPreviewMillis_(a.created_at);
  });

  if (!matching.length) return null;

  const row = matching[0];

  return {
    fileName: String(row.file_name || ''),
    backupType: String(row.backup_type || ''),
    status: String(row.backup_status || ''),
    createdAt: dataRetentionPreviewDate_(row.created_at),
    notes: String(row.notes || '')
  };
}


/**
 * Calendar-month cutoff, clamping month-end dates.
 */
function dataRetentionPreviewCutoff_(dateText, months) {
  const parts = String(dateText).split('-').map(Number);

  const first = new Date(Date.UTC(
    parts[0],
    parts[1] - 1 - months,
    1
  ));

  const lastDay = new Date(Date.UTC(
    first.getUTCFullYear(),
    first.getUTCMonth() + 1,
    0
  )).getUTCDate();

  const day = Math.min(parts[2], lastDay);

  return [
    first.getUTCFullYear(),
    String(first.getUTCMonth() + 1).padStart(2, '0'),
    String(day).padStart(2, '0')
  ].join('-');
}


function dataRetentionPreviewDate_(value) {
  if (!value) return '';

  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(
      value,
      DATA_RETENTION_PREVIEW_CONFIG.TIMEZONE,
      'yyyy-MM-dd'
    );
  }

  const text = String(value).trim();

  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    return text.substring(0, 10);
  }

  const date = new Date(value);

  if (isNaN(date.getTime())) return '';

  return Utilities.formatDate(
    date,
    DATA_RETENTION_PREVIEW_CONFIG.TIMEZONE,
    'yyyy-MM-dd'
  );
}


function dataRetentionPreviewOld_(value, cutoffDate) {
  const date = dataRetentionPreviewDate_(value);

  return !!date && date < cutoffDate;
}


function dataRetentionPreviewMillis_(value) {
  if (!value) return 0;

  const date = value instanceof Date
    ? value
    : new Date(value);

  return isNaN(date.getTime()) ? 0 : date.getTime();
}
