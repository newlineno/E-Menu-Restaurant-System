
/**
 * E-MENU — DAILY ORDER NUMBERING
 *
 * รูปแบบ: A001, A002, A003 ...
 * ใช้ลำดับร่วมกันทุกประเภทออเดอร์
 * เริ่มใหม่เมื่อเปลี่ยนวันตาม Asia/Bangkok
 *
 * หมายเหตุ:
 * ฟังก์ชันผู้เรียกต้องทำงานภายใต้ ScriptLock
 * เพื่อป้องกันการสร้างเลขซ้ำเมื่อมีหลายออเดอร์พร้อมกัน
 */

function generateDailyOrderNumber_(ss, now) {

  if (!ss) {
    throw new Error('ไม่พบฐานข้อมูลสำหรับสร้างเลขออเดอร์');
  }

  const orderSheet = ss.getSheetByName('Orders');

  if (!orderSheet) {
    throw new Error('ไม่พบชีต Orders');
  }

  const currentDate = now instanceof Date
    ? now
    : new Date(now || new Date());

  if (isNaN(currentDate.getTime())) {
    throw new Error('วันที่สำหรับสร้างเลขออเดอร์ไม่ถูกต้อง');
  }

  const timezone = 'Asia/Bangkok';

  const today = Utilities.formatDate(
    currentDate,
    timezone,
    'yyyy-MM-dd'
  );

  const lastRow = orderSheet.getLastRow();
  const lastColumn = orderSheet.getLastColumn();

  if (lastRow < 2 || lastColumn < 1) {
    return 'A001';
  }

  const headers = orderSheet
    .getRange(1, 1, 1, lastColumn)
    .getDisplayValues()[0]
    .map(function(header) {
      return String(header || '').trim();
    });

  const orderNumberIndex = headers.indexOf('order_number');
  const createdAtIndex = headers.indexOf('created_at');

  if (orderNumberIndex < 0) {
    throw new Error('ไม่พบคอลัมน์ order_number ในชีต Orders');
  }

  if (createdAtIndex < 0) {
    throw new Error('ไม่พบคอลัมน์ created_at ในชีต Orders');
  }

  const rows = orderSheet
    .getRange(2, 1, lastRow - 1, lastColumn)
    .getValues();

  let highestNumber = 0;

  rows.forEach(function(row) {

    const orderNumber = String(
      row[orderNumberIndex] || ''
    ).trim().toUpperCase();

    const createdAt = row[createdAtIndex];

    if (!orderNumber || !createdAt) {
      return;
    }

    const orderDate = createdAt instanceof Date
      ? createdAt
      : new Date(createdAt);

    if (isNaN(orderDate.getTime())) {
      return;
    }

    const rowDate = Utilities.formatDate(
      orderDate,
      timezone,
      'yyyy-MM-dd'
    );

    if (rowDate !== today) {
      return;
    }

    const match = orderNumber.match(/^A(\d+)$/);

    if (!match) {
      return;
    }

    const number = Number(match[1]);

    if (
      Number.isInteger(number) &&
      number > highestNumber
    ) {
      highestNumber = number;
    }

  });

  const nextNumber = highestNumber + 1;

  return 'A' + String(nextNumber).padStart(3, '0');
}
