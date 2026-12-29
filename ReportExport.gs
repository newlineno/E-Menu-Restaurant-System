
/**
 * E-MENU — REPORT EXPORT SERVICE
 * Export stock, food cost, expenses and profit/loss reports.
 *
 * ใช้ข้อมูลจาก API เดิม ไม่สร้างข้อมูลจำลอง
 */

const REPORT_EXPORT_CONFIG = Object.freeze({
  TIMEZONE: 'Asia/Bangkok',
  MIME_TYPE:
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
});


/**
 * รายงานสต็อกสินค้า
 */
function exportStockReportExcel(token, filters) {
  const report = getStockManagementData(token);

  return reportExportCreateExcel_(
    'Stock_Report',
    'รายงานสต็อกสินค้า',
    report,
    filters
  );
}


/**
 * รายงานต้นทุนอาหาร
 */
function exportFoodCostReportExcel(token, filters) {
  const report = getRecipeCostingData(token);

  return reportExportCreateExcel_(
    'Food_Cost_Report',
    'รายงานต้นทุนอาหาร',
    report,
    filters
  );
}


/**
 * รายงานค่าใช้จ่าย
 */
function exportExpenseReportExcel(token, filters) {
  filters = reportExportNormalizeFilters_(filters);

  const report = getExpenseManagementData(token, {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
    status: 'ALL'
  });

  return reportExportCreateExcel_(
    'Expense_Report',
    'รายงานค่าใช้จ่าย',
    report,
    filters
  );
}


/**
 * รายงานกำไรและขาดทุน
 */
function exportProfitLossReportExcel(token, filters) {
  filters = reportExportNormalizeFilters_(filters);

  const report = getProfitLossReportData(token, {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo
  });

  return reportExportCreateExcel_(
    'Profit_Loss_Report',
    'รายงานกำไรและขาดทุน',
    report,
    filters
  );
}


/**
 * Normalize date filters.
 * รองรับทั้ง dateFrom/dateTo และ startDate/endDate
 */
function reportExportNormalizeFilters_(filters) {
  filters = filters && typeof filters === 'object'
    ? filters
    : {};

  const dateFrom = reportExportCleanDate_(
    filters.dateFrom || filters.startDate || ''
  );

  const dateTo = reportExportCleanDate_(
    filters.dateTo || filters.endDate || ''
  );

  if (!dateFrom || !dateTo) {
    throw new Error(
      'กรุณาระบุวันที่เริ่มต้นและวันที่สิ้นสุด'
    );
  }

  if (dateFrom > dateTo) {
    throw new Error(
      'วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด'
    );
  }

  return {
    dateFrom: dateFrom,
    dateTo: dateTo
  };
}


/**
 * Create Excel workbook from existing report data.
 */
function reportExportCreateExcel_(
  filePrefix,
  reportTitle,
  report,
  filters
) {
  if (!report || report.success !== true) {
    throw new Error(
      'ไม่พบข้อมูลสำหรับสร้าง' + reportTitle
    );
  }

  filters = filters || {};

  const timestamp = Utilities.formatDate(
    new Date(),
    REPORT_EXPORT_CONFIG.TIMEZONE,
    'yyyyMMdd_HHmmss'
  );

  const temp = SpreadsheetApp.create(
    'TEMP_' + filePrefix + '_' + timestamp
  );

  try {
    const firstSheet = temp.getSheets()[0];

    firstSheet.setName('สรุปรายงาน');

    const summaryRows = [
      [reportTitle],
      ['วันที่สร้างรายงาน', Utilities.formatDate(
        new Date(),
        REPORT_EXPORT_CONFIG.TIMEZONE,
        'dd/MM/yyyy HH:mm:ss'
      )]
    ];

    if (filters.dateFrom) {
      summaryRows.push(['วันที่เริ่มต้น', filters.dateFrom]);
    }

    if (filters.dateTo) {
      summaryRows.push(['วันที่สิ้นสุด', filters.dateTo]);
    }

    if (report.branchName) {
      summaryRows.push(['สาขา', report.branchName]);
    }

    summaryRows.push([]);
    summaryRows.push(['หัวข้อ', 'ข้อมูล']);

    if (report.summary && typeof report.summary === 'object') {
      Object.keys(report.summary).forEach(function(key) {
        summaryRows.push([
          reportExportLabel_(key),
          reportExportCellValue_(report.summary[key])
        ]);
      });
    }

    if (report.note) {
      summaryRows.push([]);
      summaryRows.push(['หมายเหตุ', String(report.note)]);
    }

    reportExportWriteSheet_(
      firstSheet,
      summaryRows
    );

    // Export each top-level array as a separate worksheet.
    Object.keys(report).forEach(function(key) {
      const value = report[key];

      if (!Array.isArray(value) || value.length === 0) {
        return;
      }

      const sheetName = reportExportSafeSheetName_(
        reportExportLabel_(key)
      );

      const sheet = temp.insertSheet(
        reportExportUniqueSheetName_(temp, sheetName)
      );

      const rows = reportExportArrayToRows_(value);

      reportExportWriteSheet_(sheet, rows);
    });

    SpreadsheetApp.flush();

    const url =
      'https://docs.google.com/spreadsheets/d/' +
      temp.getId() +
      '/export?format=xlsx';

    const response = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: {
        Authorization:
          'Bearer ' + ScriptApp.getOAuthToken()
      },
      muteHttpExceptions: true
    });

    if (response.getResponseCode() !== 200) {
      throw new Error(
        'ไม่สามารถสร้างไฟล์ Excel ได้ HTTP ' +
        response.getResponseCode()
      );
    }

    const fileName =
      filePrefix + '_' + timestamp + '.xlsx';

    const blob = response.getBlob().setName(fileName);

    return {
      success: true,
      fileName: fileName,
      mimeType: REPORT_EXPORT_CONFIG.MIME_TYPE,
      base64: Utilities.base64Encode(blob.getBytes())
    };

  } finally {
    DriveApp.getFileById(temp.getId()).setTrashed(true);
  }
}


/**
 * Convert array of objects to worksheet rows.
 */
function reportExportArrayToRows_(items) {
  if (!items || !items.length) {
    return [['ไม่มีข้อมูล']];
  }

  const headers = [];

  items.forEach(function(item) {
    if (!item || typeof item !== 'object') return;

    Object.keys(item).forEach(function(key) {
      if (headers.indexOf(key) < 0) {
        headers.push(key);
      }
    });
  });

  if (!headers.length) {
    return [['ข้อมูล'], [String(items[0])]];
  }

  const rows = [
    headers.map(reportExportLabel_)
  ];

  items.forEach(function(item) {
    rows.push(headers.map(function(header) {
      return reportExportCellValue_(
        item ? item[header] : ''
      );
    }));
  });

  return rows;
}


/**
 * Write worksheet.
 */
function reportExportWriteSheet_(sheet, rows) {
  if (!rows || !rows.length) {
    rows = [['ไม่มีข้อมูล']];
  }

  const columnCount = rows.reduce(function(max, row) {
    return Math.max(max, row.length);
  }, 1);

  const values = rows.map(function(row) {
    const result = row.slice();

    while (result.length < columnCount) {
      result.push('');
    }

    return result;
  });

  sheet.getRange(
    1,
    1,
    values.length,
    columnCount
  ).setValues(values);

  sheet.setFrozenRows(1);

  sheet.getRange(
    1,
    1,
    1,
    columnCount
  )
    .setFontWeight('bold')
    .setBackground('#183153')
    .setFontColor('#ffffff');

  sheet.getDataRange()
    .setVerticalAlignment('middle');

  sheet.autoResizeColumns(1, columnCount);

  for (let col = 1; col <= columnCount; col++) {
    const width = sheet.getColumnWidth(col);

    if (width > 350) {
      sheet.setColumnWidth(col, 350);
    }

    if (width < 100) {
      sheet.setColumnWidth(col, 100);
    }
  }
}


/**
 * Convert nested values to Excel-friendly values.
 */
function reportExportCellValue_(value) {
  if (value === null || value === undefined) {
    return '';
  }

  if (value instanceof Date) {
    return Utilities.formatDate(
      value,
      REPORT_EXPORT_CONFIG.TIMEZONE,
      'yyyy-MM-dd HH:mm:ss'
    );
  }

  if (Array.isArray(value) || typeof value === 'object') {
    return JSON.stringify(value);
  }

  return value;
}


/**
 * Friendly Thai labels for report fields.
 */
function reportExportLabel_(key) {
  const labels = {
    date: 'วันที่',
    orders: 'จำนวนออเดอร์',
    sales: 'ยอดขาย',
    refunds: 'ยอดคืนเงิน',
    netSales: 'ยอดขายสุทธิ',
    totalSales: 'ยอดขายรวม',
    totalRefunds: 'ยอดคืนเงินรวม',
    foodCost: 'ต้นทุนอาหาร',
    grossProfit: 'กำไรขั้นต้น',
    expenses: 'ค่าใช้จ่าย',
    netProfit: 'กำไรสุทธิ',
    totalAmount: 'ยอดรวม',
    totalCount: 'จำนวนรายการ',
    voidCount: 'จำนวนรายการยกเลิก',
    ingredientCount: 'จำนวนวัตถุดิบ',
    lowStockCount: 'จำนวนวัตถุดิบสต็อกต่ำ',
    recipeCount: 'จำนวนสูตรอาหาร',
    completeCount: 'สูตรที่มีต้นทุนครบ',
    incompleteCount: 'สูตรที่มีต้นทุนไม่ครบ',
    estimatedCount: 'สูตรที่ใช้ต้นทุนประมาณการ',
    branchName: 'สาขา',
    ingredientName: 'ชื่อวัตถุดิบ',
    quantity: 'จำนวน',
    unitName: 'หน่วย',
    menuName: 'ชื่อเมนู',
    amount: 'จำนวนเงิน',
    category: 'หมวดหมู่',
    description: 'รายละเอียด',
    expenseDate: 'วันที่ค่าใช้จ่าย',
    paymentMethod: 'วิธีชำระเงิน',
    vendorName: 'ผู้ขาย',
    status: 'สถานะ'
  };

  return labels[key] || key;
}


/**
 * Safe worksheet name.
 */
function reportExportSafeSheetName_(name) {
  let result = String(name || 'ข้อมูล')
    .replace(/[\\\/\?\*\[\]\:]/g, '_')
    .trim();

  if (!result) result = 'ข้อมูล';

  return result.substring(0, 90);
}


/**
 * Ensure worksheet name is unique.
 */
function reportExportUniqueSheetName_(spreadsheet, baseName) {
  let name = baseName;
  let counter = 2;

  while (spreadsheet.getSheetByName(name)) {
    name = baseName.substring(0, 85) + '_' + counter;
    counter++;
  }

  return name;
}


/**
 * Date validator.
 */
function reportExportCleanDate_(value) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return '';
  }

  let result = '';

  if (value instanceof Date) {
    result = Utilities.formatDate(
      value,
      REPORT_EXPORT_CONFIG.TIMEZONE,
      'yyyy-MM-dd'
    );
  } else {
    result = String(value).trim();

    if (
      result.indexOf('T') >= 0 ||
      result.indexOf(' ') >= 0
    ) {
      result = result.substring(0, 10);
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) {
    return '';
  }

  return result;
}
