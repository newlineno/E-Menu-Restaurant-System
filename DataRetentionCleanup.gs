
/**
 * E-MENU — DATA RETENTION CLEANUP
 * Version 1.1 — Safer deletion and progress audit
 *
 * Policy:
 * - Keep operational data for 3 calendar months.
 * - Restaurant-wide across all branches.
 * - Require verified monthly Excel + PDF archive.
 * - Manual confirmation required for deletion.
 * - No automatic deletion trigger.
 *
 * Protected:
 * - Users, roles, permissions
 * - Restaurants, branches
 * - Menus, ingredients, recipes
 * - Current stock and ingredient lots
 * - System logs and backup history
 */

const DATA_RETENTION_CLEANUP_CONFIG = Object.freeze({
  TIMEZONE: 'Asia/Bangkok',
  RETENTION_MONTHS: 3,
  REQUIRED_PERMISSION: 'BACKUP_CREATE',
  CONFIRMATION_TEXT: 'DELETE OLD DATA',

  ORDER_TERMINAL_STATUSES: [
    'PAID',
    'CLOSED',
    'CANCELLED'
  ],

  KITCHEN_TERMINAL_STATUSES: [
    'COMPLETED',
    'CANCELLED',
    'SERVED',
    'DONE'
  ],

  QUEUE_TERMINAL_STATUSES: [
    'COMPLETED',
    'CANCELLED',
    'EXPIRED'
  ],

  CLEANABLE_SHEETS: [
    'OrderItemModifiers',
    'KitchenTickets',
    'OrderRounds',
    'PaymentAllocations',
    'Refunds',
    'Payments',
    'TableSessionOrders',
    'OrderItems',
    'Orders',
    'Expenses',
    'StockMovements',
    'Queues',
    'Notifications',
    'TableSessions'
  ]
});


/**
 * PUBLIC API
 * Preview only. Never deletes data.
 */
function getDataRetentionCleanupPreview(token) {
  const session = requireUserPermission(
    token,
    DATA_RETENTION_CLEANUP_CONFIG.REQUIRED_PERMISSION
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหาร');
  }

  const plan = dataRetentionBuildCleanupPlan_(
    restaurantId
  );

  return {
    success: true,
    policy: plan.policy,
    summary: plan.summary,
    candidates: plan.candidates,
    missingArchivePeriods: plan.missingArchivePeriods,
    blockedOrders: plan.blockedOrders,
    protected: plan.protected,
    readyToDelete: plan.readyToDelete,
    confirmationText:
      DATA_RETENTION_CLEANUP_CONFIG.CONFIRMATION_TEXT,
    message: plan.readyToDelete
      ? 'ตรวจสอบเบื้องต้นผ่าน สามารถเข้าสู่ขั้นตอนยืนยันการลบได้'
      : 'ยังไม่สามารถลบได้ กรุณาตรวจสอบรายการที่ติดเงื่อนไข'
  };
}


/**
 * PUBLIC API
 * Actual deletion. Must be explicitly confirmed.
 *
 * SAFETY:
 * 1. Rebuild cleanup plan under lock.
 * 2. Verify all target sheets and row numbers.
 * 3. Write STARTED audit record.
 * 4. Delete dependent records first.
 * 5. Verify row count after each sheet.
 * 6. Persist progress after each sheet.
 * 7. Write SUCCESS or PARTIAL/FAILED audit record.
 *
 * NOTE:
 * Google Sheets does not support an atomic transaction
 * spanning multiple sheets. Partial deletion cannot be
 * automatically rolled back by this function.
 */
function executeDataRetentionCleanup(
  token,
  confirmationText
) {
  const session = requireUserPermission(
    token,
    DATA_RETENTION_CLEANUP_CONFIG.REQUIRED_PERMISSION
  );

  if (
    String(confirmationText || '').trim() !==
    DATA_RETENTION_CLEANUP_CONFIG.CONFIRMATION_TEXT
  ) {
    throw new Error(
      'คำยืนยันไม่ถูกต้อง ระบบไม่ได้ลบข้อมูล'
    );
  }

  const lock = LockService.getScriptLock();

  lock.waitLock(30000);

  const progress = {};
  let totalDeleted = 0;
  let plan = null;
  let restaurantId = '';

  try {
    restaurantId = String(
      session.user.restaurantId || ''
    ).trim();

    if (!restaurantId) {
      throw new Error('ไม่พบรหัสร้านอาหาร');
    }

    // Rebuild plan and reverify archives while holding the lock.
    plan = dataRetentionBuildCleanupPlan_(
      restaurantId
    );

    if (!plan.readyToDelete) {
      throw new Error(
        'ยกเลิกการลบ: ยังมีข้อมูลหรือไฟล์สำรองที่ไม่ผ่านเงื่อนไข'
      );
    }

    const ss = getRestaurantSetupSpreadsheet_();

    // Delete dependent records before parent records.
    const deletionOrder = [
      'OrderItemModifiers',
      'KitchenTickets',
      'OrderRounds',
      'PaymentAllocations',
      'Refunds',
      'Payments',
      'TableSessionOrders',
      'OrderItems',
      'Orders',
      'Expenses',
      'StockMovements',
      'Queues',
      'Notifications',
      'TableSessions'
    ];

    // PREFLIGHT:
    // Verify every sheet and every row before the first deletion.
    const preflight = {};

    deletionOrder.forEach(function(sheetName) {
      const sheet = ss.getSheetByName(sheetName);

      if (!sheet) {
        throw new Error(
          'ตรวจสอบก่อนลบไม่ผ่าน: ไม่พบชีต ' +
          sheetName
        );
      }

      const rows = Array.from(
        new Set(plan.rowsToDelete[sheetName] || [])
      );

      const lastRow = sheet.getLastRow();

      rows.forEach(function(rowNumber) {
        if (
          !Number.isInteger(rowNumber) ||
          rowNumber < 2 ||
          rowNumber > lastRow
        ) {
          throw new Error(
            'ตรวจสอบก่อนลบไม่ผ่าน: หมายเลขแถวไม่ถูกต้องในชีต ' +
            sheetName
          );
        }
      });

      preflight[sheetName] = {
        sheet: sheet,
        rows: rows,
        beforeRows: Math.max(0, lastRow - 1)
      };
    });

    // Durable STARTED record before deletion begins.
    dataRetentionWriteCleanupLog_(
      ss,
      session,
      restaurantId,
      plan,
      progress,
      0,
      'STARTED'
    );

    deletionOrder.forEach(function(sheetName) {
      const item = preflight[sheetName];

      const expected = item.rows.length;

      if (!expected) {
        progress[sheetName] = {
          expected: 0,
          deleted: 0,
          status: 'NO_ROWS'
        };

        return;
      }

      const deletedCount = dataRetentionDeleteRows_(
        item.sheet,
        item.rows
      );

      SpreadsheetApp.flush();

      const afterRows = Math.max(
        0,
        item.sheet.getLastRow() - 1
      );

      const observedDifference =
        item.beforeRows - afterRows;

      progress[sheetName] = {
        expected: expected,
        deleted: deletedCount,
        beforeRows: item.beforeRows,
        afterRows: afterRows,
        observedDifference: observedDifference,

        status:
          deletedCount === expected &&
          observedDifference === expected
            ? 'VERIFIED'
            : 'MISMATCH'
      };

      totalDeleted += deletedCount;

      // Save progress after every sheet.
      dataRetentionWriteCleanupLog_(
        ss,
        session,
        restaurantId,
        plan,
        progress,
        totalDeleted,

        progress[sheetName].status === 'VERIFIED'
          ? 'PROGRESS'
          : 'PARTIAL'
      );

      if (
        progress[sheetName].status !== 'VERIFIED'
      ) {
        throw new Error(
          'จำนวนแถวหลังลบไม่ตรงกับแผนในชีต ' +
          sheetName +
          ' ระบบหยุดแล้ว'
        );
      }
    });

    SpreadsheetApp.flush();

    dataRetentionWriteCleanupLog_(
      ss,
      session,
      restaurantId,
      plan,
      progress,
      totalDeleted,
      'SUCCESS'
    );

    return {
      success: true,
      deleted: progress,
      totalDeleted: totalDeleted,
      cutoffDate: plan.policy.cutoffDate,

      message:
        'ลบข้อมูลเก่าตามเงื่อนไขเสร็จแล้วและตรวจจำนวนแถวหลังลบแล้ว'
    };

  } catch (error) {

    try {
      const ss = getRestaurantSetupSpreadsheet_();

      dataRetentionWriteCleanupLog_(
        ss,
        session,
        restaurantId,
        plan,
        progress,
        totalDeleted,

        totalDeleted > 0
          ? 'PARTIAL: ' + error.message
          : 'FAILED: ' + error.message
      );

    } catch (logError) {
      // Preserve the original error.
    }

    throw error;

  } finally {
    lock.releaseLock();
  }
}


/**
 * BUILD A RESTAURANT-WIDE CLEANUP PLAN.
 */
function dataRetentionBuildCleanupPlan_(restaurantId) {
  const ss = getRestaurantSetupSpreadsheet_();

  const today = Utilities.formatDate(
    new Date(),
    DATA_RETENTION_CLEANUP_CONFIG.TIMEZONE,
    'yyyy-MM-dd'
  );

  const cutoffDate = dataRetentionSubtractCalendarMonths_(
    today,
    DATA_RETENTION_CLEANUP_CONFIG.RETENTION_MONTHS
  );

  const branches = dataRetentionCleanupRead_(
    ss,
    'Branches',
    true
  ).rows.filter(function(row) {
    return String(row.restaurant_id || '') === restaurantId;
  });

  if (!branches.length) {
    throw new Error('ไม่พบสาขาของร้านนี้');
  }

  const branchIds = new Set(
    branches.map(function(row) {
      return String(row.branch_id || '');
    })
  );

  const tables = {};

  DATA_RETENTION_CLEANUP_CONFIG.CLEANABLE_SHEETS
    .forEach(function(name) {
      tables[name] = dataRetentionCleanupRead_(
        ss,
        name,
        true
      );
    });

  const orders = dataRetentionCleanupRead_(
    ss,
    'Orders',
    true
  ).rows.filter(function(row) {
    return (
      String(row.restaurant_id || '') === restaurantId &&
      branchIds.has(String(row.branch_id || ''))
    );
  });

  const payments = dataRetentionCleanupRead_(
    ss,
    'Payments',
    true
  ).rows;

  const refunds = dataRetentionCleanupRead_(
    ss,
    'Refunds',
    true
  ).rows;

  const tickets = tables.KitchenTickets.rows;

  const items = tables.OrderItems.rows;

  const orderIds = new Set();
  const paymentIds = new Set();
  const itemIds = new Set();
  const sessionIds = new Set();

  const requiredPeriods = new Set();
  const blockedOrders = [];

  const orderById = {};

  orders.forEach(function(order) {
    orderById[String(order.order_id || '')] = order;
  });

  // Validate each old order and every dependent transaction.
  orders.forEach(function(order) {
    const orderId = String(order.order_id || '');

    if (!orderId) return;

    const status = String(
      order.order_status || ''
    ).trim().toUpperCase();

    if (
      DATA_RETENTION_CLEANUP_CONFIG
        .ORDER_TERMINAL_STATUSES.indexOf(status) < 0
    ) {
      return;
    }

    const orderDate = dataRetentionDateText_(
      order.created_at
    );

    if (!orderDate || orderDate >= cutoffDate) {
      return;
    }

    if (
      status !== 'CANCELLED' &&
      Number(order.balance_due || 0) > 0
    ) {
      blockedOrders.push({
        orderId: orderId,
        reason: 'ยังมียอดค้างชำระ'
      });

      return;
    }

    if (status === 'CANCELLED') {
      const cancelReference = order.created_at;

      if (
        !dataRetentionIsOlderThan_(
          cancelReference,
          cutoffDate
        )
      ) {
        return;
      }

    } else if (
      !dataRetentionIsOlderThan_(
        order.closed_at,
        cutoffDate
      )
    ) {
      blockedOrders.push({
        orderId: orderId,
        reason: 'วันที่ปิดออเดอร์ยังไม่เก่ากว่าเกณฑ์'
      });

      return;
    }

    const orderPayments = payments.filter(function(p) {
      return String(p.order_id || '') === orderId;
    });

    const orderRefunds = refunds.filter(function(r) {
      return String(r.order_id || '') === orderId;
    });

    const orderTickets = tickets.filter(function(t) {
      return String(t.order_id || '') === orderId;
    });

    let valid = true;

    orderPayments.forEach(function(payment) {
      const paymentStatus = String(
        payment.payment_status || ''
      ).trim().toUpperCase();

      const paymentDate = dataRetentionDateText_(
        payment.paid_at
      );

      if (
        paymentStatus !== 'COMPLETED' ||
        !paymentDate ||
        paymentDate >= cutoffDate
      ) {
        valid = false;

      } else {
        requiredPeriods.add(
          paymentDate.substring(0, 7)
        );

        paymentIds.add(
          String(payment.payment_id || '')
        );
      }
    });

    orderRefunds.forEach(function(refund) {
      const refundStatus = String(
        refund.refund_status || ''
      ).trim().toUpperCase();

      const refundDate = dataRetentionDateText_(
        refund.completed_at
      );

      if (
        refundStatus !== 'COMPLETED' ||
        !refundDate ||
        refundDate >= cutoffDate
      ) {
        valid = false;

      } else {
        requiredPeriods.add(
          refundDate.substring(0, 7)
        );
      }
    });

    orderTickets.forEach(function(ticket) {
      const ticketStatus = String(
        ticket.ticket_status || ''
      ).trim().toUpperCase();

      if (
        DATA_RETENTION_CLEANUP_CONFIG
          .KITCHEN_TERMINAL_STATUSES
          .indexOf(ticketStatus) < 0
      ) {
        valid = false;
      }
    });

    if (!valid) {
      blockedOrders.push({
        orderId: orderId,
        reason:
          'พบรายการชำระเงิน คืนเงิน หรือรายการครัวที่ยังไม่สิ้นสุด'
      });

      return;
    }

    orderIds.add(orderId);

    requiredPeriods.add(
      orderDate.substring(0, 7)
    );

    if (order.closed_at) {
      const closedDate = dataRetentionDateText_(
        order.closed_at
      );

      if (closedDate) {
        requiredPeriods.add(
          closedDate.substring(0, 7)
        );
      }
    }

    items.forEach(function(item) {
      if (String(item.order_id || '') === orderId) {
        itemIds.add(
          String(item.order_item_id || '')
        );
      }
    });

    if (order.table_session_id) {
      sessionIds.add(
        String(order.table_session_id)
      );
    }
  });


  const rowsToDelete = {};

  function addRows(sheetName, predicate) {
    const table = tables[sheetName];

    if (!table || !table.sheet) {
      rowsToDelete[sheetName] = [];
      return;
    }

    rowsToDelete[sheetName] = table.rows
      .filter(predicate)
      .map(function(row) {
        return row.__rowNumber;
      });
  }


  // Order-related records.
  addRows('OrderItemModifiers', function(row) {
    return itemIds.has(
      String(row.order_item_id || '')
    );
  });

  addRows('KitchenTickets', function(row) {
    return orderIds.has(
      String(row.order_id || '')
    );
  });

  addRows('OrderRounds', function(row) {
    return orderIds.has(
      String(row.order_id || '')
    );
  });

  addRows('PaymentAllocations', function(row) {
    return paymentIds.has(
      String(row.payment_id || '')
    );
  });

  addRows('Refunds', function(row) {
    return orderIds.has(
      String(row.order_id || '')
    );
  });

  addRows('Payments', function(row) {
    return orderIds.has(
      String(row.order_id || '')
    );
  });

  addRows('TableSessionOrders', function(row) {
    return orderIds.has(
      String(row.order_id || '')
    );
  });

  addRows('OrderItems', function(row) {
    return orderIds.has(
      String(row.order_id || '')
    );
  });

  addRows('Orders', function(row) {
    return orderIds.has(
      String(row.order_id || '')
    );
  });


  // Expenses: only ACTIVE entries are included in monthly reports.
  const expenseTable = dataRetentionCleanupRead_(
    ss,
    'Expenses',
    true
  );

  const expensesToDelete = expenseTable.rows.filter(
    function(row) {
      if (
        String(row.restaurant_id || '') !== restaurantId ||
        !branchIds.has(String(row.branch_id || '')) ||
        String(row.expense_status || 'ACTIVE').toUpperCase() !== 'ACTIVE'
      ) {
        return false;
      }

      const date = dataRetentionDateText_(
        row.expense_date
      );

      if (!date || date >= cutoffDate) return false;

      requiredPeriods.add(
        date.substring(0, 7)
      );

      return true;
    }
  );

  rowsToDelete.Expenses = expensesToDelete.map(
    function(row) {
      return row.__rowNumber;
    }
  );


  // Stock movement history.
  const movementTable = dataRetentionCleanupRead_(
    ss,
    'StockMovements',
    true
  );

  const movementsToDelete = movementTable.rows.filter(
    function(row) {
      if (
        !branchIds.has(String(row.branch_id || ''))
      ) {
        return false;
      }

      const date = dataRetentionDateText_(
        row.created_at
      );

      if (!date || date >= cutoffDate) return false;

      requiredPeriods.add(
        date.substring(0, 7)
      );

      return true;
    }
  );

  rowsToDelete.StockMovements = movementsToDelete.map(
    function(row) {
      return row.__rowNumber;
    }
  );


  // Completed queues.
  addRows('Queues', function(row) {
    const status = String(
      row.queue_status || ''
    ).toUpperCase();

    const date = dataRetentionDateText_(
      row.completed_at || row.created_at
    );

    if (
      !branchIds.has(String(row.branch_id || '')) ||
      DATA_RETENTION_CLEANUP_CONFIG
        .QUEUE_TERMINAL_STATUSES.indexOf(status) < 0 ||
      !date ||
      date >= cutoffDate
    ) {
      return false;
    }

    requiredPeriods.add(
      date.substring(0, 7)
    );

    return true;
  });


  // Old notifications.
  addRows('Notifications', function(row) {
    const date = dataRetentionDateText_(
      row.created_at
    );

    if (
      !branchIds.has(String(row.branch_id || '')) ||
      !date ||
      date >= cutoffDate
    ) {
      return false;
    }

    requiredPeriods.add(
      date.substring(0, 7)
    );

    return true;
  });


  // Closed table sessions only when all linked orders are included.
  const sessionOrders = dataRetentionCleanupRead_(
    ss,
    'TableSessionOrders',
    true
  ).rows;

  const sessionsTable = dataRetentionCleanupRead_(
    ss,
    'TableSessions',
    true
  );

  const sessionsToDelete = sessionsTable.rows.filter(
    function(row) {
      const sessionId = String(
        row.table_session_id || ''
      );

      const status = String(
        row.session_status || ''
      ).toUpperCase();

      const date = dataRetentionDateText_(
        row.closed_at
      );

      if (
        !branchIds.has(String(row.branch_id || '')) ||
        status === 'OPEN' ||
        !date ||
        date >= cutoffDate
      ) {
        return false;
      }

      const linkedOrders = sessionOrders.filter(
        function(link) {
          return String(
            link.table_session_id || ''
          ) === sessionId;
        }
      );

      return linkedOrders.every(function(link) {
        return orderIds.has(
          String(link.order_id || '')
        );
      });
    }
  );

  rowsToDelete.TableSessions = sessionsToDelete.map(
    function(row) {
      const date = dataRetentionDateText_(
        row.closed_at
      );

      if (date) {
        requiredPeriods.add(
          date.substring(0, 7)
        );
      }

      return row.__rowNumber;
    }
  );


  // Verify all required monthly archives.
  const archiveCheck = dataRetentionVerifyArchives_(
    ss,
    restaurantId,
    Array.from(requiredPeriods)
  );

  const candidates = DATA_RETENTION_CLEANUP_CONFIG
    .CLEANABLE_SHEETS.map(function(name) {
      const table = tables[name] || {
        rows: [],
        sheet: null
      };

      return {
        sheetName: name,
        totalRows: table.rows.length,
        cleanupRows: (rowsToDelete[name] || []).length
      };
    });

  const totalRows = candidates.reduce(
    function(sum, item) {
      return sum + item.cleanupRows;
    },
    0
  );

  const ready =
    archiveCheck.missing.length === 0 &&
    blockedOrders.length === 0 &&
    totalRows > 0;

  return {
    policy: {
      retentionMonths:
        DATA_RETENTION_CLEANUP_CONFIG.RETENTION_MONTHS,
      timezone:
        DATA_RETENTION_CLEANUP_CONFIG.TIMEZONE,
      today: today,
      cutoffDate: cutoffDate
    },

    summary: {
      branchCount: branches.length,
      eligibleOrders: orderIds.size,
      requiredArchiveMonths: requiredPeriods.size,
      missingArchiveMonths: archiveCheck.missing.length,
      blockedOrders: blockedOrders.length,
      candidateRows: totalRows
    },

    candidates: candidates,
    missingArchivePeriods: archiveCheck.missing,
    blockedOrders: blockedOrders,

    protected: [
      'Users',
      'Roles',
      'Permissions',
      'RolePermissions',
      'Restaurants',
      'Branches',
      'Menus',
      'Categories',
      'Ingredients',
      'IngredientLots',
      'Recipes',
      'RecipeItems',
      'Units',
      'SystemSettings',
      'SystemLogs',
      'BackupHistory',
      'StockCounts',
      'StockCountItems'
    ],

    rowsToDelete: rowsToDelete,
    readyToDelete: ready
  };
}


/**
 * READ SHEET WITH ORIGINAL ROW NUMBERS.
 */
function dataRetentionCleanupRead_(
  ss,
  sheetName,
  required
) {
  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    if (required) {
      throw new Error(
        'ไม่พบชีต ' + sheetName
      );
    }

    return {
      sheet: null,
      rows: []
    };
  }

  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();

  if (lastRow < 2 || lastColumn < 1) {
    return {
      sheet: sheet,
      rows: []
    };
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

  const rows = values.slice(1).map(
    function(valuesRow, index) {
      const row = {
        __rowNumber: index + 2
      };

      headers.forEach(function(header, col) {
        if (header) {
          row[header] = valuesRow[col];
        }
      });

      return row;
    }
  ).filter(function(row) {
    return Object.keys(row).some(function(key) {
      return (
        key !== '__rowNumber' &&
        row[key] !== '' &&
        row[key] !== null &&
        row[key] !== undefined
      );
    });
  });

  return {
    sheet: sheet,
    rows: rows
  };
}


/**
 * VERIFY MONTHLY ARCHIVES.
 *
 * BackupHistory:
 * - backup_type = MONTHLY_ARCHIVE
 * - backup_status = VERIFIED
 * - file_id = Excel file ID
 * - notes contains Period=YYYY-MM and PDF=<file ID>
 */
function dataRetentionVerifyArchives_(
  ss,
  restaurantId,
  periods
) {
  const history = dataRetentionCleanupRead_(
    ss,
    'BackupHistory',
    true
  ).rows;

  const missing = [];

  periods.forEach(function(period) {
    const matching = history.filter(function(row) {
      const notes = String(row.notes || '');

      return (
        String(row.backup_type || '') === 'MONTHLY_ARCHIVE' &&
        String(row.backup_status || '').toUpperCase() === 'VERIFIED' &&
        notes.indexOf('Period=' + period) >= 0 &&
        notes.indexOf('Restaurant=' + restaurantId) >= 0
      );
    });

    let verified = false;

    matching.forEach(function(row) {
      if (verified) return;

      const notes = String(row.notes || '');

      const pdfMatch = notes.match(
        /PDF=([A-Za-z0-9_-]+)/
      );

      const excelId = String(
        row.file_id || ''
      ).trim();

      const pdfId = pdfMatch ? pdfMatch[1] : '';

      if (!excelId || !pdfId) return;

      try {
        const excelFile = DriveApp.getFileById(
          excelId
        );

        const pdfFile = DriveApp.getFileById(
          pdfId
        );

        if (
          excelFile.isTrashed() ||
          pdfFile.isTrashed()
        ) {
          return;
        }

        const result = monthlyArchiveVerifyFiles_(
          excelFile,
          pdfFile
        );

        verified = !!(
          result &&
          result.success === true
        );

      } catch (error) {
        verified = false;
      }
    });

    if (!verified) {
      missing.push(period);
    }
  });

  return {
    success: missing.length === 0,
    missing: missing
  };
}


/**
 * DELETE ROWS BOTTOM-UP.
 * Groups adjacent row numbers to reduce Spreadsheet calls.
 */
function dataRetentionDeleteRows_(
  sheet,
  rowNumbers
) {
  const rows = Array.from(
    new Set(rowNumbers)
  ).filter(function(row) {
    return Number.isInteger(row) && row >= 2;
  }).sort(function(a, b) {
    return b - a;
  });

  if (!rows.length) return 0;

  let deleted = 0;
  let start = rows[0];
  let count = 1;

  for (let i = 1; i < rows.length; i++) {
    if (rows[i] === start - 1) {
      start = rows[i];
      count++;

    } else {
      sheet.deleteRows(start, count);
      deleted += count;

      start = rows[i];
      count = 1;
    }
  }

  sheet.deleteRows(start, count);
  deleted += count;

  return deleted;
}


/**
 * WRITE CLEANUP AUDIT LOG.
 *
 * Every call creates a new record:
 * STARTED / PROGRESS / SUCCESS / PARTIAL / FAILED
 */
function dataRetentionWriteCleanupLog_(
  ss,
  session,
  restaurantId,
  plan,
  deleted,
  totalDeleted,
  status
) {
  const sheet = ss.getSheetByName(
    'SystemLogs'
  );

  if (!sheet) {
    throw new Error(
      'ไม่พบชีต SystemLogs'
    );
  }

  const lastColumn = sheet.getLastColumn();

  if (lastColumn < 1) {
    throw new Error(
      'ชีต SystemLogs ไม่มีหัวคอลัมน์'
    );
  }

  const headers = sheet.getRange(
    1,
    1,
    1,
    lastColumn
  ).getValues()[0].map(function(value) {
    return String(value || '').trim();
  });

  const record = {
    log_id: Utilities.getUuid(),

    event_type: 'DATA_RETENTION_CLEANUP',

    module_name: 'DATA_RETENTION',

    reference_id: restaurantId,

    message: JSON.stringify({
      status: status,

      cutoffDate: plan
        ? plan.policy.cutoffDate
        : '',

      totalDeleted: totalDeleted,

      deleted: deleted
    }),

    created_at: new Date(),

    actor_user_id: String(
      session.user.userId ||
      session.user.username ||
      ''
    )
  };

  const values = headers.map(function(header) {
    return Object.prototype.hasOwnProperty.call(
      record,
      header
    ) ? record[header] : '';
  });

  sheet.appendRow(values);

  SpreadsheetApp.flush();
}


/**
 * E-MENU — DATA RETENTION DRY RUN
 * Version 1.0
 *
 * READ ONLY:
 * - Does not delete rows.
 * - Does not modify business data.
 * - Does not create archive files.
 * - Does not change backup history.
 */


/**
 * E-MENU — DATA RETENTION DRY RUN
 * Version 1.1
 *
 * READ ONLY — NEVER DELETE OR MODIFY DATA.
 */

function runDataRetentionDryRun(token) {
  const session = requireUserPermission(
    token,
    DATA_RETENTION_CLEANUP_CONFIG.REQUIRED_PERMISSION
  );

  const restaurantId = String(
    session.user.restaurantId || ''
  ).trim();

  if (!restaurantId) {
    throw new Error('ไม่พบรหัสร้านอาหาร');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ss = getRestaurantSetupSpreadsheet_();

    const plan = dataRetentionBuildCleanupPlan_(
      restaurantId
    );

    const details = [];
    const errors = [];

    let candidateRows = 0;
    let currentRows = 0;
    let verifiedSheets = 0;

    const protectedNames = new Set(
      plan.protected || []
    );

    DATA_RETENTION_CLEANUP_CONFIG.CLEANABLE_SHEETS
      .forEach(function(sheetName) {

        if (protectedNames.has(sheetName)) {
          errors.push(
            'พบชีตที่ถูกป้องกันอยู่ในรายการลบ: ' +
            sheetName
          );
          return;
        }

        const sheet = ss.getSheetByName(sheetName);

        if (!sheet) {
          errors.push(
            'ไม่พบชีต ' + sheetName
          );
          return;
        }

        const rows = Array.from(
          new Set(
            plan.rowsToDelete[sheetName] || []
          )
        );

        const total = Math.max(
          0,
          sheet.getLastRow() - 1
        );

        let valid = true;

        rows.forEach(function(rowNumber) {
          if (
            !Number.isInteger(rowNumber) ||
            rowNumber < 2 ||
            rowNumber > sheet.getLastRow()
          ) {
            valid = false;
          }
        });

        if (rows.length > total) {
          valid = false;
        }

        if (!valid) {
          errors.push(
            'ตรวจสอบหมายเลขแถวไม่ผ่าน: ' +
            sheetName
          );
          return;
        }

        details.push({
          sheetName: sheetName,
          totalRows: total,
          cleanupRows: rows.length,
          remainingRows: total - rows.length,
          status: 'CHECKED'
        });

        currentRows += total;
        candidateRows += rows.length;
        verifiedSheets++;
      });

    const missingArchives =
      plan.missingArchivePeriods || [];

    const blockedOrders =
      plan.blockedOrders || [];

    const archivePassed =
      missingArchives.length === 0;

    const ordersPassed =
      blockedOrders.length === 0;

    const structurePassed =
      errors.length === 0 &&
      verifiedSheets ===
        DATA_RETENTION_CLEANUP_CONFIG.CLEANABLE_SHEETS.length;

    const checksPassed =
      structurePassed &&
      archivePassed &&
      ordersPassed;

    const hasCandidates =
      candidateRows > 0;

    const canDelete =
      checksPassed &&
      hasCandidates &&
      plan.readyToDelete === true;

    let status;

    let message;

    if (!checksPassed) {
      status = 'BLOCKED';
      message =
        'ไม่ผ่านการตรวจสอบ กรุณาแก้ไขข้อผิดพลาดก่อน';

    } else if (!hasCandidates) {
      status = 'NO_CANDIDATES';
      message =
        'ตรวจสอบโครงสร้างและไฟล์สำรองผ่าน แต่ยังไม่มีข้อมูลเก่าที่เข้าเกณฑ์ลบ';

    } else if (canDelete) {
      status = 'READY_FOR_REVIEW';
      message =
        'Dry Run ผ่านเบื้องต้น ต้องตรวจสอบและอนุมัติขั้นตอนลบอีกครั้ง';

    } else {
      status = 'BLOCKED';
      message =
        'ยังไม่ผ่านเงื่อนไขอนุญาตให้ลบข้อมูล';
    }

    return {
      success: true,
      mode: 'DRY_RUN',

      readOnly: true,
      deleted: false,
      modified: false,

      status: status,
      allChecksPassed: checksPassed,

      policy: plan.policy,

      summary: {
        totalSheets:
          DATA_RETENTION_CLEANUP_CONFIG.CLEANABLE_SHEETS.length,

        verifiedSheets: verifiedSheets,

        totalRows: currentRows,

        candidateRows: candidateRows,

        remainingRows: currentRows - candidateRows,

        blockedOrders: blockedOrders.length,

        missingArchivePeriods: missingArchives.length,

        errorCount: errors.length,

        archivePassed: archivePassed,

        structurePassed: structurePassed,

        checksPassed: checksPassed,

        canProceed: canDelete
      },

      details: details,

      blockedOrders: blockedOrders,

      missingArchivePeriods: missingArchives,

      errors: errors,

      protectedSheets: plan.protected || [],

      message: message
    };

  } finally {
    lock.releaseLock();
  }
}


