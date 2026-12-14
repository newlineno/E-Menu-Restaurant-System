/**
 * E-MENU — BRANCH MANAGEMENT (Stage 3.5)
 * เพิ่ม/แก้ไข/ลบสาขา โดยลบได้เมื่อไม่มีข้อมูลอื่นอ้างอิง branch_id
 */
const BRANCH_MANAGEMENT_CONFIG = Object.freeze({
  DEFAULT_TIMEZONE: 'Asia/Bangkok',
  DEFAULT_CURRENCY: 'THB',
  REQUIRED_HEADERS: ['branch_id','restaurant_id','branch_code','branch_name','phone','address','timezone','currency','status','created_at','updated_at']
});

function getBranchManagementData(token) {
  requireUserPermission(token, 'BRANCH_VIEW');
  const session = authFindAndValidateSession_(token);
  const restaurantId = String(session.user.restaurantId || '').trim();
  if (!restaurantId) throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  const ss = getBranchManagementSpreadsheet_();
  const sh = getBranchManagementSheet_(ss, 'Branches');
  const headers = getBranchManagementHeaders_(sh);
  const rows = sh.getLastRow() > 1 ? sh.getRange(2,1,sh.getLastRow()-1,headers.length).getValues() : [];
  const branches = rows.map(r => branchRowToObject_(headers,r))
    .filter(b => String(b.restaurant_id || '') === restaurantId)
    .map(b => ({
      branchId:String(b.branch_id || ''), branchCode:String(b.branch_code || ''),
      branchName:String(b.branch_name || ''), phone:String(b.phone || ''),
      address:String(b.address || ''),
      timezone:String(b.timezone || BRANCH_MANAGEMENT_CONFIG.DEFAULT_TIMEZONE),
      currency:String(b.currency || BRANCH_MANAGEMENT_CONFIG.DEFAULT_CURRENCY),
      status:String(b.status || 'ACTIVE').toUpperCase()
    }));
  return {success:true, restaurantId:restaurantId, branches:branches};
}

function saveBranchForSession(token, formData) {
  requireUserPermission(token, 'BRANCH_EDIT');
  const session = authFindAndValidateSession_(token);
  const restaurantId = String(session.user.restaurantId || '').trim();
  if (!restaurantId) throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  if (!formData || typeof formData !== 'object') throw new Error('ไม่พบข้อมูลสาขา');

  const branchId = branchManagementCleanText_(formData.branchId,100);
  const branchCode = branchManagementCleanText_(formData.branchCode,30).toUpperCase().replace(/[^A-Z0-9_-]/g,'');
  const branchName = branchManagementCleanText_(formData.branchName,150);
  const phone = branchManagementCleanText_(formData.phone,40);
  const address = branchManagementCleanText_(formData.address,1000);
  const timezone = branchManagementCleanText_(formData.timezone || 'Asia/Bangkok',80);
  const currency = branchManagementCleanText_(formData.currency || 'THB',3).toUpperCase();
  if (!branchName) throw new Error('กรุณากรอกชื่อสาขา');
  if (!branchCode) throw new Error('กรุณากรอกรหัสสาขา');
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('สกุลเงินต้องเป็นรหัส 3 ตัวอักษร เช่น THB');
  try { Utilities.formatDate(new Date(),timezone,'yyyy-MM-dd'); }
  catch(e) { throw new Error('เขตเวลาไม่ถูกต้อง เช่น Asia/Bangkok'); }

  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const ss = getBranchManagementSpreadsheet_();
    const sh = getBranchManagementSheet_(ss,'Branches');
    const headers = getBranchManagementHeaders_(sh);
    const rows = sh.getLastRow()>1 ? sh.getRange(2,1,sh.getLastRow()-1,headers.length).getValues() : [];
    let rowNumber = 0, old = null;
    rows.forEach((r,i) => {
      const b = branchRowToObject_(headers,r);
      const id = String(b.branch_id || '');
      if (branchId && id===branchId && String(b.restaurant_id || '')===restaurantId) {
        rowNumber=i+2; old=b;
      }
      if (String(b.restaurant_id || '')===restaurantId &&
          String(b.branch_code || '').trim().toUpperCase()===branchCode && id!==branchId) {
        throw new Error('รหัสสาขานี้ถูกใช้งานแล้ว กรุณาใช้รหัสอื่น');
      }
    });
    if (branchId && !rowNumber) throw new Error('ไม่พบสาขาที่ต้องการแก้ไข');
    const now=new Date(), id=branchId || branchManagementCreateId_();
    const record={
      branch_id:id, restaurant_id:restaurantId, branch_code:branchCode,
      branch_name:branchName, phone:phone, address:address, timezone:timezone,
      currency:currency, status:old ? String(old.status || 'ACTIVE') : 'ACTIVE',
      created_at:old ? old.created_at : now, updated_at:now
    };
    const output=headers.map(h => Object.prototype.hasOwnProperty.call(record,h) ? record[h] : (old ? old[h] : ''));
    if (rowNumber) sh.getRange(rowNumber,1,1,headers.length).setValues([output]);
    else sh.appendRow(output);
    SpreadsheetApp.flush();
    return {success:true, message:rowNumber?'บันทึกการแก้ไขสาขาเรียบร้อยแล้ว':'เพิ่มสาขาเรียบร้อยแล้ว', branchId:id};
  } finally { lock.releaseLock(); }
}

function deleteBranchForSession(token, branchId) {
  requireUserPermission(token,'BRANCH_EDIT');
  const session=authFindAndValidateSession_(token);
  const restaurantId=String(session.user.restaurantId || '').trim();
  branchId=branchManagementCleanText_(branchId,100);
  if (!restaurantId) throw new Error('ไม่พบรหัสร้านอาหารใน Session');
  if (!branchId) throw new Error('ไม่พบรหัสสาขาที่ต้องการลบ');

  const lock=LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const ss=getBranchManagementSpreadsheet_();
    const sh=getBranchManagementSheet_(ss,'Branches');
    const headers=getBranchManagementHeaders_(sh);
    const idCol=headers.indexOf('branch_id'), resCol=headers.indexOf('restaurant_id'), nameCol=headers.indexOf('branch_name');
    const rows=sh.getLastRow()>1 ? sh.getRange(2,1,sh.getLastRow()-1,headers.length).getValues() : [];
    const own=rows.filter(r=>String(r[resCol] || '')===restaurantId);
    let rowNumber=0, name='';
    rows.forEach((r,i)=>{
      if(String(r[idCol] || '')===branchId && String(r[resCol] || '')===restaurantId) {
        rowNumber=i+2; name=String(r[nameCol] || '');
      }
    });
    if(!rowNumber) throw new Error('ไม่พบสาขาที่ต้องการลบ');
    if(own.length<=1) throw new Error('ไม่สามารถลบสาขาสุดท้ายของร้านได้ ต้องมีอย่างน้อย 1 สาขา');
    const refs=findBranchReferences_(ss,branchId);
    if(refs.length) {
      const detail=refs.map(x=>x.sheetName+' ('+x.count+' รายการ)').join(', ');
      throw new Error('ไม่สามารถลบสาขา "'+name+'" ได้ เนื่องจากยังมีข้อมูลเชื่อมโยงอยู่: '+detail+' กรุณาจัดการข้อมูลที่เชื่อมโยงก่อน');
    }
    sh.deleteRow(rowNumber);
    const replacement=own.filter(r=>String(r[idCol] || '')!==branchId)[0];
    if(replacement) updateDefaultBranchAfterDeletion_(ss,branchId,String(replacement[idCol] || ''));
    SpreadsheetApp.flush();
    return {success:true,message:'ลบสาขา "'+name+'" เรียบร้อยแล้ว'};
  } finally { lock.releaseLock(); }
}

function findBranchReferences_(ss, branchId) {
  const refs=[];
  ss.getSheets().forEach(sh=>{
    if(sh.getName()==='Branches' || sh.getLastRow()<2 || sh.getLastColumn()<1) return;
    const headers=sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0];
    const col=headers.indexOf('branch_id');
    if(col<0) return;
    const values=sh.getRange(2,col+1,sh.getLastRow()-1,1).getDisplayValues();
    const count=values.filter(r=>String(r[0] || '').trim()===branchId).length;
    if(count) refs.push({sheetName:sh.getName(),count:count});
  });
  return refs;
}

function updateDefaultBranchAfterDeletion_(ss,deletedId,replacementId) {
  const sh=ss.getSheetByName('SystemSettings');
  if(!sh || sh.getLastRow()<2) return;
  const values=sh.getRange(2,1,sh.getLastRow()-1,2).getDisplayValues();
  for(let i=0;i<values.length;i++) {
    if(values[i][0]==='DEFAULT_BRANCH_ID' && values[i][1]===deletedId) {
      sh.getRange(i+2,2).setValue(replacementId);
      if(sh.getLastColumn()>=5) sh.getRange(i+2,5).setValue(new Date());
      return;
    }
  }
}

function getBranchManagementSpreadsheet_() {
  const id=PropertiesService.getScriptProperties().getProperty('E_MENU_DB_SPREADSHEET_ID');
  if(id) return SpreadsheetApp.openById(id);
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ss) throw new Error('ไม่พบฐานข้อมูล Google Sheets');
  return ss;
}
function getBranchManagementSheet_(ss,name) {
  const sh=ss.getSheetByName(name);
  if(!sh) throw new Error('ไม่พบชีต '+name+' กรุณาติดตั้งฐานข้อมูลก่อน');
  const headers=getBranchManagementHeaders_(sh);
  const missing=BRANCH_MANAGEMENT_CONFIG.REQUIRED_HEADERS.filter(h=>headers.indexOf(h)<0);
  if(missing.length) throw new Error('หัวตารางชีต '+name+' ไม่ครบ: '+missing.join(', '));
  return sh;
}
function getBranchManagementHeaders_(sh) {
  if(sh.getLastColumn()<1) throw new Error('ชีต '+sh.getName()+' ไม่มีหัวตาราง');
  return sh.getRange(1,1,1,sh.getLastColumn()).getDisplayValues()[0];
}
function branchRowToObject_(headers,row) {
  const obj={}; headers.forEach((h,i)=>obj[h]=row[i]); return obj;
}
function branchManagementCleanText_(value,max) {
  return String(value===undefined || value===null?'':value).trim().substring(0,max);
}
function branchManagementCreateId_() {
  return 'BR_'+Utilities.getUuid().replace(/-/g,'').substring(0,12).toUpperCase();
}
