/**
 * E-MENU — WEB APP ENTRY
 * Stage 3.3
 *
 * เป็นจุดเริ่มต้นของ Web App
 */

function doGet(e) {
  return HtmlService
    .createHtmlOutputFromFile('Login')
    .setTitle('E-Menu — เข้าสู่ระบบ')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}