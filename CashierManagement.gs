
/**
 * E-MENU RESTAURANT SYSTEM
 * CASHIER MANAGEMENT
 * Phase 5.1 — Cashier Data Service
 *
 * ใช้ชีตเดิม:
 * - Branches
 * - Tables
 * - TableSessions
 * - TableSessionOrders
 * - Orders
 * - OrderItems
 *
 * ขั้นตอนนี้เป็นระบบอ่านข้อมูลสำหรับแคชเชียร์
 * ยังไม่บันทึกการชำระเงินและยังไม่ปิด Session
 */

const CASHIER_CONFIG = Object.freeze({

  PERMISSION: 'PAYMENT_VIEW',

  TABLE_HEADERS: [
    'table_id',
    'branch_id',
    'zone_id',
    'table_code',
    'table_name',
    'capacity',
    'table_status',
    'is_active'
  ],

  SESSION_HEADERS: [
    'table_session_id',
    'branch_id',
    'table_id',
    'session_status',
    'guest_count',
    'opened_at',
    'closed_at',
    'opened_by'
  ],

  ORDER_HEADERS: [
    'order_id',
    'order_number',
    'restaurant_id',
    'branch_id',
    'order_type',
    'table_session_id',
    'order_status',
    'subtotal',
    'discount_total',
    'tax_total',
    'service_charge_total',
    'grand_total',
    'paid_total',
    'balance_due',
    'created_at',
    'created_by'
  ],

  ITEM_HEADERS: [
    'order_item_id',
    'order_id',
    'round_id',
    'menu_id',
    'menu_name_snapshot',
    'quantity',
    'unit_price',
    'discount_amount',
    'line_total',
    'item_note',
    'item_status'
  ],

  SESSION_ORDER_HEADERS: [
    'id',
    'table_session_id',
    'order_id',
    'added_at'
  ]

});


/* =====================================================
   1. CASHIER MAIN DATA
===================================================== */

function getCashierData(token) {

  const auth = requireUserPermission(
    token,
    CASHIER_CONFIG.PERMISSION
  );

  const restaurantId = String(
    auth.user.restaurantId || ''
  );

  const branchId = String(
    auth.user.branchId || ''
  );

  if (!restaurantId || !branchId) {
    throw new Error('ไม่พบข้อมูลร้านหรือสาขา');
  }

  const ss = getRestaurantSetupSpreadsheet_();

  const tables = cashierReadSheet_(
    ss,
    'Tables',
    CASHIER_CONFIG.TABLE_HEADERS
  );

  const sessions = cashierReadSheet_(
    ss,
    'TableSessions',
    CASHIER_CONFIG.SESSION_HEADERS
  );

  const orders = cashierReadSheet_(
    ss,
    'Orders',
    CASHIER_CONFIG.ORDER_HEADERS
  );

  const items = cashierReadSheet_(
    ss,
    'OrderItems',
    CASHIER_CONFIG.ITEM_HEADERS
  );

  const sessionOrders = cashierReadSheet_(
    ss,
    'TableSessionOrders',
    CASHIER_CONFIG.SESSION_ORDER_HEADERS
  );

  // Session ที่ยังเปิดอยู่
  const openSessions = sessions.filter(function(row) {

    return (
      String(row.branch_id) === branchId &&
      String(row.session_status).toUpperCase() === 'OPEN'
    );

  });

  // แสดงโต๊ะทั้งหมดที่เปิดใช้งาน
  const activeTables = tables.filter(function(table) {

    return (
      String(table.branch_id) === branchId &&
      cashierIsActive_(table.is_active) &&
      String(table.table_status || '').toUpperCase()
        !== 'UNAVAILABLE'
    );

  });

  const resultTables = activeTables.map(function(table) {

    const tableId = String(table.table_id);

    const tableSession = openSessions.find(function(session) {

      return String(session.table_id) === tableId;

    });

    if (!tableSession) {

      return {
        tableId: tableId,
        tableCode: String(table.table_code || ''),
        tableName: String(
          table.table_name || table.table_code || ''
        ),
        status: 'AVAILABLE',
        tableSessionId: '',
        orderCount: 0,
        itemCount: 0,
        subtotal: 0,
        discountTotal: 0,
        serviceChargeTotal: 0,
        taxTotal: 0,
        grandTotal: 0,
        paidTotal: 0,
        balanceDue: 0,
        orders: []
      };

    }

    const sessionId = String(
      tableSession.table_session_id
    );

    const linkedOrderIds = sessionOrders
      .filter(function(link) {

        return (
          String(link.table_session_id) === sessionId
        );

      })
      .map(function(link) {

        return String(link.order_id);

      });

    // รองรับทั้ง Order ที่ผูกผ่าน TableSessionOrders
    // และ Order ที่มี table_session_id โดยตรง
    const sessionOrderRows = orders.filter(function(order) {

      const linkedDirectly =
        String(order.table_session_id || '') === sessionId;

      const linkedThroughTable =
        linkedOrderIds.indexOf(String(order.order_id)) >= 0;

      const validStatus = ![
        'CANCELLED',
        'CLOSED',
        'PAID'
      ].includes(
        String(order.order_status || '').toUpperCase()
      );

      return (
        String(order.restaurant_id) === restaurantId &&
        String(order.branch_id) === branchId &&
        validStatus &&
        (linkedDirectly || linkedThroughTable)
      );

    });

    let subtotal = 0;
    let discountTotal = 0;
    let serviceChargeTotal = 0;
    let taxTotal = 0;
    let grandTotal = 0;
    let paidTotal = 0;
    let balanceDue = 0;
    let itemCount = 0;

    const orderDetails = sessionOrderRows.map(function(order) {

      const orderId = String(order.order_id);

      const orderItems = items
        .filter(function(item) {

          return (
            String(item.order_id) === orderId &&
            String(item.item_status).toUpperCase()
              !== 'CANCELLED'
          );

        })
        .map(function(item) {

          const quantity = Number(item.quantity || 0);
          const unitPrice = Number(item.unit_price || 0);
          const discount = Number(item.discount_amount || 0);

          const lineTotal = Number(
            item.line_total != null
              ? item.line_total
              : (quantity * unitPrice - discount)
          );

          itemCount += quantity;

          return {
            orderItemId: String(item.order_item_id),
            menuId: String(item.menu_id),
            menuName: String(item.menu_name_snapshot || ''),
            quantity: quantity,
            unitPrice: unitPrice,
            discount: discount,
            lineTotal: lineTotal,
            note: String(item.item_note || ''),
            status: String(item.item_status || '')
          };

        });

      const orderSubtotal = Number(order.subtotal || 0);
      const orderDiscount = Number(order.discount_total || 0);
      const orderService = Number(
        order.service_charge_total || 0
      );
      const orderTax = Number(order.tax_total || 0);
      const orderGrandTotal = Number(order.grand_total || 0);
      const orderPaid = Number(order.paid_total || 0);
      const orderBalance = Number(
        order.balance_due != null
          ? order.balance_due
          : orderGrandTotal - orderPaid
      );

      subtotal += orderSubtotal;
      discountTotal += orderDiscount;
      serviceChargeTotal += orderService;
      taxTotal += orderTax;
      grandTotal += orderGrandTotal;
      paidTotal += orderPaid;
      balanceDue += orderBalance;

      return {
        orderId: orderId,
        orderNumber: String(order.order_number || ''),
        orderType: String(order.order_type || ''),
        status: String(order.order_status || ''),
        createdAt: cashierFormatDate_(order.created_at),
        subtotal: orderSubtotal,
        discountTotal: orderDiscount,
        serviceChargeTotal: orderService,
        taxTotal: orderTax,
        grandTotal: orderGrandTotal,
        paidTotal: orderPaid,
        balanceDue: orderBalance,
        items: orderItems
      };

    });

    let tableStatus = 'OCCUPIED';

    if (balanceDue > 0 && grandTotal > 0) {
      tableStatus = 'OCCUPIED';
    }

    return {

      tableId: tableId,

      tableCode: String(table.table_code || ''),

      tableName: String(
        table.table_name || table.table_code || ''
      ),

      status: tableStatus,

      tableSessionId: sessionId,

      guestCount: Number(
        tableSession.guest_count || 0
      ),

      openedAt: cashierFormatDate_(
        tableSession.opened_at
      ),

      orderCount: orderDetails.length,

      itemCount: itemCount,

      subtotal: subtotal,

      discountTotal: discountTotal,

      serviceChargeTotal: serviceChargeTotal,

      taxTotal: taxTotal,

      grandTotal: grandTotal,

      paidTotal: paidTotal,

      balanceDue: balanceDue,

      orders: orderDetails

    };

  });

  const summary = {

    totalTables: resultTables.length,

    availableTables: resultTables.filter(function(table) {
      return table.status === 'AVAILABLE';
    }).length,

    occupiedTables: resultTables.filter(function(table) {
      return table.status === 'OCCUPIED';
    }).length,

    totalOrders: resultTables.reduce(function(total, table) {
      return total + table.orderCount;
    }, 0),

    totalSales: resultTables.reduce(function(total, table) {
      return total + table.grandTotal;
    }, 0),

    totalPaid: resultTables.reduce(function(total, table) {
      return total + table.paidTotal;
    }, 0),

    totalBalanceDue: resultTables.reduce(function(total, table) {
      return total + table.balanceDue;
    }, 0)

  };

  return {

    success: true,

    branchId: branchId,

    restaurantId: restaurantId,

    currency: 'THB',

    tables: resultTables,

    summary: summary,

    generatedAt: new Date().toISOString()

  };

}


/* =====================================================
   2. GET ONE TABLE BILL
===================================================== */

function getCashierTableDetail(token, tableSessionId) {

  const auth = requireUserPermission(
    token,
    CASHIER_CONFIG.PERMISSION
  );

  tableSessionId = String(
    tableSessionId || ''
  ).trim();

  if (!tableSessionId) {
    throw new Error('ไม่พบรหัส Session ของโต๊ะ');
  }

  const result = getCashierData(token);

  const table = result.tables.find(function(item) {

    return (
      item.tableSessionId === tableSessionId
    );

  });

  if (!table) {
    throw new Error('ไม่พบโต๊ะหรือ Session นี้');
  }

  return {

    success: true,

    table: table,

    currency: 'THB'

  };

}


/* =====================================================
   3. READ SHEET
===================================================== */

function cashierReadSheet_(ss, sheetName, expectedHeaders) {

  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error(
      'ไม่พบชีต ' + sheetName
    );
  }

  const lastColumn = sheet.getLastColumn();

  if (lastColumn < expectedHeaders.length) {
    throw new Error(
      'โครงสร้างชีต ' + sheetName + ' ไม่ครบ'
    );
  }

  const headers = sheet.getRange(
    1,
    1,
    1,
    lastColumn
  ).getDisplayValues()[0];

  expectedHeaders.forEach(function(header) {

    if (headers.indexOf(header) < 0) {
      throw new Error(
        'ไม่พบคอลัมน์ ' + header +
        ' ในชีต ' + sheetName
      );
    }

  });

  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    return [];
  }

  const values = sheet.getRange(
    2,
    1,
    lastRow - 1,
    lastColumn
  ).getValues();

  return values.map(function(row) {

    const obj = {};

    headers.forEach(function(header, index) {

      obj[String(header)] = row[index];

    });

    return obj;

  });

}


/* =====================================================
   4. HELPERS
===================================================== */

function cashierIsActive_(value) {

  const text = String(
    value == null ? '' : value
  ).trim().toUpperCase();

  return (
    value === true ||
    text === 'TRUE' ||
    text === '1' ||
    text === 'ACTIVE' ||
    text === 'เปิดใช้งาน'
  );

}


function cashierFormatDate_(value) {

  if (!value) return '';

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (isNaN(date.getTime())) {
    return '';
  }

  return Utilities.formatDate(
    date,
    'Asia/Bangkok',
    'yyyy-MM-dd HH:mm:ss'
  );

}
