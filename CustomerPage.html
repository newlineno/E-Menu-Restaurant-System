
<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<base target="_top">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>E-Menu</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f5f6f8;color:#263445;font-family:Arial,Tahoma,sans-serif}
.header{background:white;text-align:center;padding:20px 15px;border-bottom:1px solid #e9edf2}
.restaurant-name{margin:0;font-size:23px;color:#183153}
.branch-name{font-size:13px;color:#7b8797}
.table-info{display:inline-block;padding:7px 15px;border-radius:20px;background:#edf5ff;color:#2878c8;font-size:13px}
.logo{width:65px;height:65px;object-fit:contain;display:none;margin:auto}
.container{max-width:650px;margin:auto;padding:16px 14px 100px}
.category-list{display:flex;gap:8px;overflow-x:auto;padding-bottom:15px}
.category-button{flex-shrink:0;border:1px solid #dce3eb;background:white;padding:9px 16px;border-radius:22px;color:#526174}
.category-button.active{background:#2878c8;color:white}
.section-title{font-size:17px}
.menu-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.menu-card{background:white;border:1px solid #e8edf2;border-radius:13px;overflow:hidden;cursor:pointer}
.menu-image,.image-placeholder{width:100%;aspect-ratio:1.25;object-fit:cover;display:block;background:#edf0f3}
.image-placeholder{display:flex;align-items:center;justify-content:center;color:#9aa5b1}
.menu-detail{padding:11px}
.menu-name{font-size:14px;margin:0;line-height:1.5}
.menu-description{font-size:11px;color:#84909e;min-height:18px}
.menu-price{color:#2878c8;font-weight:bold;font-size:16px}
.loading,.error{text-align:center;padding:30px}
.error{color:#b42318;display:none}
.empty{background:white;padding:30px;text-align:center;color:#84909e;border-radius:12px}
.cart-bar{position:fixed;bottom:0;left:0;right:0;background:white;border-top:1px solid #e5e9ef;padding:12px 15px;z-index:50;display:none}
.cart-bar-inner{max-width:620px;margin:auto;display:flex;align-items:center;gap:12px}
.cart-summary{flex:1;min-width:0}
.cart-count{font-size:13px;color:#64748b}
.cart-total{font-size:17px;font-weight:bold;color:#183153}
.cart-open{border:0;background:#2878c8;color:white;border-radius:10px;padding:13px 20px;font-weight:bold;font-size:14px}
.modal-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.55);display:none;align-items:flex-end;justify-content:center;z-index:1000;padding:0}
.modal-backdrop.open{display:flex}
.modal{width:100%;max-width:560px;max-height:92vh;overflow-y:auto;background:#fff;border-radius:18px 18px 0 0;padding:20px 17px 25px}
.modal-header{display:flex;justify-content:space-between;align-items:center;position:sticky;top:-20px;background:white;padding:4px 0 12px;z-index:2}
.modal-title{font-size:19px;margin:0}
.close-button{border:0;background:#edf0f3;border-radius:50%;width:35px;height:35px;font-size:20px}
.modal-description{font-size:13px;color:#84909e}
.modifier-group{border-top:1px solid #edf0f3;padding:15px 0}
.modifier-title{font-size:15px;font-weight:bold;margin-bottom:5px}
.required-label{font-size:11px;color:#d97706}
.option-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 0;border-bottom:1px solid #f1f3f5;cursor:pointer}
.option-left{display:flex;align-items:center;gap:10px;min-width:0}
.option-left input{width:19px;height:19px;accent-color:#2878c8}
.option-name{font-size:14px}
.option-price{font-size:13px;color:#2878c8;white-space:nowrap}
.quantity-area{padding:15px 0}
.quantity-controls{display:flex;align-items:center;gap:17px;margin-top:10px}
.quantity-controls button{width:36px;height:36px;border:1px solid #dce3eb;background:white;border-radius:9px;font-size:20px}
.quantity-number{font-weight:bold}
.note-input{width:100%;padding:12px;border:1px solid #dce3eb;border-radius:9px;font-size:14px;margin-top:8px}
.total-row{display:flex;justify-content:space-between;font-size:17px;font-weight:bold;padding:15px 0}
.add-button{width:100%;padding:15px;background:#2878c8;color:white;border:0;border-radius:11px;font-size:16px;font-weight:bold}
.validation-error{color:#b42318;font-size:13px;margin:8px 0}
.cart-list{display:flex;flex-direction:column;gap:12px}
.cart-item{border:1px solid #e8edf2;border-radius:12px;padding:12px;background:#fff}
.cart-item-top{display:flex;justify-content:space-between;gap:10px}
.cart-item-name{font-weight:bold;font-size:14px}
.cart-item-detail{font-size:12px;color:#84909e;margin-top:5px;line-height:1.6}
.cart-item-price{font-weight:bold;color:#2878c8;white-space:nowrap}
.cart-item-actions{display:flex;align-items:center;gap:8px;margin-top:12px;flex-wrap:wrap}
.small-button{border:1px solid #dce3eb;background:#fff;border-radius:8px;padding:7px 11px;font-size:12px}
.small-button.danger{color:#c0392b}
.cart-quantity{font-weight:bold;min-width:20px;text-align:center}
.cart-note{margin-top:16px}
.cart-note label{font-weight:bold;font-size:14px}
.cart-grand-total{border-top:1px solid #e8edf2;margin-top:15px;padding-top:15px;display:flex;justify-content:space-between;font-size:19px;font-weight:bold}
.checkout-placeholder{width:100%;margin-top:16px;padding:15px;background:#2878c8;color:white;border:0;border-radius:11px;font-weight:bold;font-size:15px}
.checkout-placeholder:disabled{background:#aab5c2;cursor:not-allowed}

/* รายการอาหารที่สั่งแล้ว */
.table-orders-card{background:white;border:1px solid #e8edf2;border-radius:13px;padding:15px;margin:18px 0 22px}
.table-orders-header{display:flex;justify-content:space-between;align-items:center;gap:8px}
.table-orders-title{font-size:17px;margin:0;color:#183153}
.refresh-status{font-size:11px;color:#16a34a;white-space:nowrap}
.table-order-item{padding:12px 0;border-bottom:1px solid #edf0f3}
.table-order-top{display:flex;justify-content:space-between;gap:10px}
.table-order-name{font-size:14px;font-weight:bold}
.table-order-price{font-size:14px;font-weight:bold;color:#2878c8;white-space:nowrap}
.table-order-detail{font-size:12px;color:#84909e;line-height:1.7;margin-top:5px}
.table-order-status{display:inline-block;font-size:11px;padding:4px 8px;border-radius:20px;background:#edf5ff;color:#2878c8;margin-top:6px}
.table-order-status.cancelled{background:#fff0f0;color:#c0392b}
.table-order-status.ready{background:#e9f8ef;color:#16834a}
.table-order-status.served{background:#f0f1f3;color:#64748b}
.table-order-number{font-size:11px;color:#84909e;margin-bottom:4px}
.table-orders-summary{border-top:1px solid #e8edf2;margin-top:12px;padding-top:12px}
.summary-row{display:flex;justify-content:space-between;gap:10px;padding:5px 0;font-size:13px}
.summary-row.balance{font-size:16px;font-weight:bold;color:#183153;padding-top:10px}
.table-orders-empty{padding:20px 8px;text-align:center;color:#84909e;font-size:13px}
.table-orders-error{font-size:12px;color:#b42318;padding:10px 0}
@media(min-width:600px){.modal-backdrop{align-items:center;padding:20px}.modal{border-radius:18px}}
</style>
</head>
<body>

<div id="loading" class="loading">กำลังโหลดรายการอาหาร...</div>
<div id="error" class="error"></div>

<div id="customerContent" style="display:none">
<header class="header">
<img id="restaurantLogo" class="logo" alt="โลโก้ร้าน">
<h1 id="restaurantName" class="restaurant-name"></h1>
<p id="branchName" class="branch-name"></p>
<div id="tableInfo" class="table-info"></div>
</header>

<main class="container">
<p><b>ยินดีต้อนรับครับ เลือกอาหารที่ต้องการได้เลย</b></p>

<!-- รายการอาหารที่สั่งแล้วของโต๊ะ -->
<section class="table-orders-card">
 <div class="table-orders-header">
  <h2 class="table-orders-title">รายการที่สั่งแล้ว</h2>
  <span id="orderRefreshStatus" class="refresh-status">กำลังโหลด...</span>
 </div>

 <div id="tableOrdersList">
  <div class="table-orders-empty">กำลังโหลดรายการอาหาร...</div>
 </div>

 <div id="tableOrdersSummary" class="table-orders-summary" style="display:none">
  <div class="summary-row">
   <span>ยอดรวมอาหาร</span>
   <b id="tableOrdersSubtotal">0 บาท</b>
  </div>
  <div class="summary-row">
   <span>ชำระแล้ว</span>
   <span id="tableOrdersPaid">0 บาท</span>
  </div>
  <div class="summary-row balance">
   <span>ยอดคงเหลือ</span>
   <b id="tableOrdersBalance">0 บาท</b>
  </div>
 </div>
</section>

<nav id="categoryList" class="category-list"></nav>
<h2 id="sectionTitle" class="section-title">รายการอาหารทั้งหมด</h2>
<div id="menuGrid" class="menu-grid"></div>
<div id="emptyMessage" class="empty" style="display:none">ยังไม่มีรายการอาหารในหมวดหมู่นี้</div>
</main>
</div>

<div id="modalBackdrop" class="modal-backdrop" onclick="backdropClick(event,'modalBackdrop')">
<section class="modal">
<div class="modal-header">
<h2 id="modalTitle" class="modal-title">เลือกอาหาร</h2>
<button class="close-button" onclick="closeModal()">×</button>
</div>
<p id="modalDescription" class="modal-description"></p>
<div id="modifierContainer"></div>
<div class="quantity-area">
<b>จำนวน</b>
<div class="quantity-controls">
<button onclick="changeQuantity(-1)">−</button>
<span id="quantityNumber" class="quantity-number">1</span>
<button onclick="changeQuantity(1)">+</button>
</div>
</div>
<div>
<b>หมายเหตุเพิ่มเติม</b>
<textarea id="itemNote" class="note-input" rows="2" placeholder="เช่น ไม่ใส่ผัก ไม่ใส่พริก"></textarea>
</div>
<div id="validationError" class="validation-error"></div>
<div class="total-row"><span>รวม</span><span id="totalPrice">0 บาท</span></div>
<button class="add-button" id="addButton" onclick="addSelection()">เพิ่มลงตะกร้า</button>
</section>
</div>

<div id="cartBackdrop" class="modal-backdrop" onclick="backdropClick(event,'cartBackdrop')">
<section class="modal">
<div class="modal-header">
<h2 class="modal-title">ตะกร้าสินค้า</h2>
<button class="close-button" onclick="closeCart()">×</button>
</div>
<div id="cartList" class="cart-list"></div>
<div id="cartEmpty" class="empty" style="display:none">ยังไม่มีอาหารในตะกร้า<br>เลือกอาหารจากหน้ารายการอาหารได้เลย</div>
<div class="cart-note">
<label for="orderNote">หมายเหตุสำหรับออเดอร์ทั้งหมด</label>
<textarea id="orderNote" class="note-input" rows="2" placeholder="เช่น ขอช้อนเพิ่ม"></textarea>
</div>
<div class="cart-grand-total"><span>ยอดรวมทั้งหมด</span><span id="cartGrandTotal">0 บาท</span></div>
<button class="checkout-placeholder" id="checkoutButton" disabled onclick="showCheckoutNotice()">ยืนยันคำสั่งซื้อ</button>
<p style="font-size:11px;color:#84909e;text-align:center">เมื่อยืนยันแล้ว รายการจะถูกส่งไปยังระบบครัวทันที</p>
</section>
</div>

<div id="cartBar" class="cart-bar">
<div class="cart-bar-inner">
<div class="cart-summary">
<div id="cartCount" class="cart-count">0 รายการ</div>
<div id="cartBarTotal" class="cart-total">0 บาท</div>
</div>
<button class="cart-open" onclick="openCart()">ดูตะกร้า</button>
</div>
</div>

<script>
'use strict';

const CUSTOMER_TOKEN=<?!= JSON.stringify(CUSTOMER_TOKEN) ?>;

let customerData=null;
let modifierData={};
let modifiersLoaded=false;
let selectedCategoryId='ALL';
let currentMenu=null;
let quantity=1;
let selectedOptions={};
let cartItems=[];
let editingCartIndex=-1;
let tableOrdersTimer=null;
let tableOrdersLoading=false;

document.addEventListener('DOMContentLoaded',loadCustomerMenu);

function loadCustomerMenu(){
 if(!CUSTOMER_TOKEN){
  showError('ไม่พบรหัสโต๊ะ กรุณาสแกน QR Code ใหม่');
  return;
 }

 google.script.run
 .withSuccessHandler(function(data){
  if(!data||!data.success){
   showError('ไม่สามารถโหลดเมนูได้');
   return;
  }

  customerData=data;
  renderHeader(data);
  renderCategories(data.categories||[]);
  renderMenus();

  document.getElementById('loading').style.display='none';
  document.getElementById('customerContent').style.display='block';

  loadModifiers();

  // โหลดรายการอาหารของโต๊ะทันที
  loadCustomerTableOrders();

  // อัปเดตรายการทุก 5 วินาที
  if(tableOrdersTimer)clearInterval(tableOrdersTimer);
  tableOrdersTimer=setInterval(loadCustomerTableOrders,5000);
 })
 .withFailureHandler(function(e){
  showError(e.message||'เกิดข้อผิดพลาด');
 })
 .getCustomerMenuData(CUSTOMER_TOKEN);
}

/* โหลดรายการอาหารที่สั่งแล้วของ Table Session ปัจจุบัน */
function loadCustomerTableOrders(){
 if(!CUSTOMER_TOKEN||tableOrdersLoading)return;

 tableOrdersLoading=true;
 setOrderRefreshStatus('กำลังอัปเดต...');

 google.script.run
 .withSuccessHandler(function(result){
  tableOrdersLoading=false;

  if(!result||!result.success){
   showTableOrdersError(
    result&&result.message?result.message:'ไม่สามารถโหลดรายการที่สั่งแล้วได้'
   );
   return;
  }

  renderCustomerTableOrders(result);
  setOrderRefreshStatus('อัปเดตล่าสุด '+new Date().toLocaleTimeString('th-TH'));
 })
 .withFailureHandler(function(error){
  tableOrdersLoading=false;
  showTableOrdersError(
   error&&error.message?error.message:'ไม่สามารถเชื่อมต่อข้อมูลรายการอาหารได้'
  );
 })
 .getCustomerTableOrders(CUSTOMER_TOKEN);
}

function renderCustomerTableOrders(data){
 const list=document.getElementById('tableOrdersList');
 const summary=document.getElementById('tableOrdersSummary');

 list.innerHTML='';

 const items=Array.isArray(data.items)?data.items:[];

 if(!data.active||items.length===0){
  const empty=document.createElement('div');
  empty.className='table-orders-empty';
  empty.textContent='ยังไม่มีรายการอาหารที่สั่งในโต๊ะนี้';
  list.appendChild(empty);
  summary.style.display='none';
  return;
 }

 items.forEach(function(item){
  const card=document.createElement('div');
  card.className='table-order-item';

  const orderNumber=document.createElement('div');
  orderNumber.className='table-order-number';
  orderNumber.textContent=item.orderNumber?'ออเดอร์ '+item.orderNumber:'รายการอาหาร';

  const top=document.createElement('div');
  top.className='table-order-top';

  const name=document.createElement('div');
  name.className='table-order-name';
  name.textContent=item.menuName||item.menu_name_snapshot||'รายการอาหาร';

  const price=document.createElement('div');
  price.className='table-order-price';
  price.textContent=formatMoney(
   item.lineTotal!=null?item.lineTotal:
   item.line_total!=null?item.line_total:
   item.totalPrice!=null?item.totalPrice:0
  )+' บาท';

  top.append(name,price);

  const detail=document.createElement('div');
  detail.className='table-order-detail';

  const qty=Number(item.quantity||1);
  let detailText='จำนวน '+qty+'';

  const modifiers=Array.isArray(item.modifiers)?item.modifiers:[];
  if(modifiers.length){
   detailText+=' · '+modifiers.map(function(m){
    return m.optionName||m.modifierName||m.option_name_snapshot||m.modifier_name_snapshot||'';
   }).filter(Boolean).join(', ');
  }

  const note=item.note||item.itemNote||item.item_note||'';
  if(note)detailText+=' · หมายเหตุ: '+note;

  detail.textContent=detailText;

  const status=document.createElement('span');
  const statusValue=String(
   item.status||item.itemStatus||item.item_status||item.ticketStatus||'PENDING'
  ).toUpperCase();

  status.className='table-order-status';
  status.textContent=getCustomerItemStatus(statusValue);

  if(statusValue==='CANCELLED'||statusValue==='VOID'){
   status.classList.add('cancelled');
  }else if(statusValue==='READY'){
   status.classList.add('ready');
  }else if(statusValue==='SERVED'||statusValue==='COMPLETED'){
   status.classList.add('served');
  }

  card.append(orderNumber,top,detail,status);
  list.appendChild(card);
 });

 const subtotal=Number(
  data.subtotal!=null?data.subtotal:
  data.grandTotal!=null?data.grandTotal:0
 );
 const paid=Number(data.paidTotal||data.paid||0);
 const balance=Number(
  data.balanceDue!=null?data.balanceDue:
  Math.max(0,subtotal-paid)
 );

 document.getElementById('tableOrdersSubtotal').textContent=formatMoney(subtotal)+' บาท';
 document.getElementById('tableOrdersPaid').textContent=formatMoney(paid)+' บาท';
 document.getElementById('tableOrdersBalance').textContent=formatMoney(balance)+' บาท';

 summary.style.display='block';
}

function getCustomerItemStatus(status){
 const labels={
  NEW:'รอครัวรับออเดอร์',
  PENDING:'รอครัวรับออเดอร์',
  RECEIVED:'ครัวรับออเดอร์แล้ว',
  ACCEPTED:'ครัวรับออเดอร์แล้ว',
  PREPARING:'กำลังปรุงอาหาร',
  COOKING:'กำลังปรุงอาหาร',
  READY:'อาหารพร้อมเสิร์ฟ',
  COMPLETED:'เสร็จสิ้น',
  SERVED:'เสิร์ฟแล้ว',
  CANCELLED:'ยกเลิกรายการ',
  VOID:'ยกเลิกรายการ'
 };
 return labels[status]||'กำลังดำเนินการ';
}

function setOrderRefreshStatus(message){
 const el=document.getElementById('orderRefreshStatus');
 if(el)el.textContent=message;
}

function showTableOrdersError(message){
 const list=document.getElementById('tableOrdersList');
 list.innerHTML='';

 const error=document.createElement('div');
 error.className='table-orders-error';
 error.textContent=message;
 list.appendChild(error);

 setOrderRefreshStatus('อัปเดตไม่สำเร็จ');
}

function loadModifiers(){
 google.script.run
 .withSuccessHandler(function(result){
  if(result&&result.success)modifierData=result.menuModifiers||{};
  modifiersLoaded=true;
 })
 .withFailureHandler(function(e){
  console.error('Modifier loading error:',e);
  modifiersLoaded=true;
 })
 .getCustomerMenuModifiers(CUSTOMER_TOKEN);
}

function renderHeader(data){
 const r=data.restaurant||{},b=data.branch||{},t=data.table||{};
 document.getElementById('restaurantName').textContent=r.name||'ร้านอาหาร';
 document.getElementById('branchName').textContent=b.name||'';
 document.getElementById('tableInfo').textContent='โต๊ะ '+(t.code||'-')+(t.name?' · '+t.name:'');

 if(r.logoUrl){
  const logo=document.getElementById('restaurantLogo');
  logo.src=r.logoUrl;
  logo.style.display='block';
  logo.onerror=function(){logo.style.display='none';};
 }
}

function renderCategories(categories){
 const nav=document.getElementById('categoryList');
 nav.innerHTML='';
 nav.appendChild(createCategoryButton('ALL','ทั้งหมด'));
 categories.forEach(function(c){
  nav.appendChild(createCategoryButton(c.categoryId,c.categoryName));
 });
 updateCategoryButtons();
}

function createCategoryButton(id,name){
 const button=document.createElement('button');
 button.type='button';
 button.className='category-button';
 button.textContent=name;
 button.dataset.categoryId=id;
 button.onclick=function(){
  selectedCategoryId=id;
  updateCategoryButtons();
  renderMenus();
 };
 return button;
}

function updateCategoryButtons(){
 document.querySelectorAll('.category-button').forEach(function(b){
  b.classList.toggle('active',b.dataset.categoryId===selectedCategoryId);
 });
}

function renderMenus(){
 const grid=document.getElementById('menuGrid');
 const empty=document.getElementById('emptyMessage');
 grid.innerHTML='';

 const menus=(customerData.menus||[]).filter(function(m){
  return selectedCategoryId==='ALL'||m.categoryId===selectedCategoryId;
 });

 document.getElementById('sectionTitle').textContent=
  selectedCategoryId==='ALL'?'รายการอาหารทั้งหมด':
  (menus[0]?menus[0].categoryName:'รายการอาหาร');

 empty.style.display=menus.length?'none':'block';

 menus.forEach(function(menu){
  const card=document.createElement('article');
  card.className='menu-card';
  card.onclick=function(){openMenu(menu);};

  if(menu.imageUrl){
   const image=document.createElement('img');
   image.className='menu-image';
   image.src=menu.imageUrl;
   image.alt=menu.menuName;
   image.loading='lazy';
   image.onerror=function(){
    const p=document.createElement('div');
    p.className='image-placeholder';
    p.textContent='ไม่มีรูปภาพ';
    image.replaceWith(p);
   };
   card.appendChild(image);
  }else{
   const p=document.createElement('div');
   p.className='image-placeholder';
   p.textContent='ไม่มีรูปภาพ';
   card.appendChild(p);
  }

  const detail=document.createElement('div');
  detail.className='menu-detail';

  const name=document.createElement('h3');
  name.className='menu-name';
  name.textContent=menu.menuName;

  const desc=document.createElement('p');
  desc.className='menu-description';
  desc.textContent=menu.description||'';

  const price=document.createElement('div');
  price.className='menu-price';
  price.textContent=formatMoney(menu.price)+' บาท';

  detail.append(name,desc,price);
  card.appendChild(detail);
  grid.appendChild(card);
 });
}

function openMenu(menu,index){
 if(!modifiersLoaded){
  alert('กำลังโหลดตัวเลือกอาหาร กรุณารอสักครู่แล้วลองใหม่');
  return;
 }

 currentMenu=menu;
 editingCartIndex=typeof index==='number'?index:-1;
 quantity=editingCartIndex>=0?cartItems[editingCartIndex].quantity:1;
 selectedOptions={};

 document.getElementById('modalTitle').textContent=
  editingCartIndex>=0?'แก้ไขรายการอาหาร':'เลือกอาหาร';

 document.getElementById('modalDescription').textContent=menu.description||'';
 document.getElementById('quantityNumber').textContent=quantity;

 document.getElementById('itemNote').value=
  editingCartIndex>=0?cartItems[editingCartIndex].note||'':'';

 document.getElementById('validationError').textContent='';

 if(editingCartIndex>=0){
  const old=cartItems[editingCartIndex];
  (old.modifiers||[]).forEach(function(option){
   if(!selectedOptions[option.modifierId])selectedOptions[option.modifierId]=[];
   selectedOptions[option.modifierId].push(option);
  });
 }

 renderModifiers();
 restoreSelections();
 updateTotal();

 document.getElementById('addButton').textContent=
  editingCartIndex>=0?'บันทึกการแก้ไข':'เพิ่มลงตะกร้า';

 document.getElementById('modalBackdrop').classList.add('open');
}

function renderModifiers(){
 const container=document.getElementById('modifierContainer');
 container.innerHTML='';

 const groups=modifierData[currentMenu.menuId]||[];

 if(!groups.length){
  const p=document.createElement('p');
  p.className='modal-description';
  p.textContent='เมนูนี้ไม่มีตัวเลือกเพิ่มเติม';
  container.appendChild(p);
  return;
 }

 groups.forEach(function(group){
  const section=document.createElement('section');
  section.className='modifier-group';

  const title=document.createElement('div');
  title.className='modifier-title';
  title.textContent=group.modifierName;

  const hint=document.createElement('div');
  hint.className='required-label';
  hint.textContent=group.isRequired?'จำเป็นต้องเลือก':'เลือกได้ตามต้องการ';

  section.append(title,hint);

  (group.options||[]).forEach(function(option){
   const row=document.createElement('label');
   row.className='option-row';

   const left=document.createElement('span');
   left.className='option-left';

   const input=document.createElement('input');
   input.type=group.selectionType==='MULTIPLE'?'checkbox':'radio';
   input.name='modifier_'+group.modifierId;
   input.value=option.optionId;
   input.onchange=function(){
    selectOption(group,option,input.checked);
   };

   const name=document.createElement('span');
   name.className='option-name';
   name.textContent=option.optionName;

   left.append(input,name);

   const price=document.createElement('span');
   price.className='option-price';
   price.textContent=
    Number(option.priceDelta)>0?'+'+formatMoney(option.priceDelta)+' บาท':
    Number(option.priceDelta)<0?formatMoney(option.priceDelta)+' บาท':
    'ไม่เพิ่มราคา';

   row.append(left,price);
   section.appendChild(row);
  });

  container.appendChild(section);
 });
}

function selectOption(group,option,checked){
 const id=group.modifierId;
 if(!selectedOptions[id])selectedOptions[id]=[];

 if(group.selectionType==='SINGLE'){
  selectedOptions[id]=checked?[option]:[];
 }else{
  if(checked){
   if(selectedOptions[id].length>=group.maxSelect){
    document.getElementById('validationError').textContent=
     'เลือก '+group.modifierName+' ได้ไม่เกิน '+group.maxSelect+' รายการ';
    renderModifiers();
    restoreSelections();
    return;
   }
   selectedOptions[id].push(option);
  }else{
   selectedOptions[id]=selectedOptions[id].filter(function(x){
    return x.optionId!==option.optionId;
   });
  }
 }

 document.getElementById('validationError').textContent='';
 updateTotal();
}

function restoreSelections(){
 Object.keys(selectedOptions).forEach(function(id){
  selectedOptions[id].forEach(function(option){
   const input=document.querySelector(
    'input[name="modifier_'+id+'"][value="'+option.optionId+'"]'
   );
   if(input)input.checked=true;
  });
 });
}

function changeQuantity(amount){
 quantity=Math.max(1,Math.min(99,quantity+amount));
 document.getElementById('quantityNumber').textContent=quantity;
 updateTotal();
}

function calculateUnitPrice(){
 let total=Number(currentMenu.price||0);

 Object.keys(selectedOptions).forEach(function(id){
  selectedOptions[id].forEach(function(option){
   total+=Number(option.priceDelta||0);
  });
 });

 return total;
}

function updateTotal(){
 if(!currentMenu)return;
 document.getElementById('totalPrice').textContent=
  formatMoney(calculateUnitPrice()*quantity)+' บาท';
}

function addSelection(){
 if(!currentMenu)return;

 const groups=modifierData[currentMenu.menuId]||[];

 for(const group of groups){
  const count=(selectedOptions[group.modifierId]||[]).length;
  const min=group.isRequired?Math.max(1,group.minSelect):group.minSelect;

  if(count<min){
   document.getElementById('validationError').textContent=
    'กรุณาเลือก '+group.modifierName+' อย่างน้อย '+min+' รายการ';
   return;
  }

  if(count>group.maxSelect){
   document.getElementById('validationError').textContent=
    'เลือก '+group.modifierName+' ได้ไม่เกิน '+group.maxSelect+' รายการ';
   return;
  }
 }

 const choices=[];

 Object.keys(selectedOptions).forEach(function(id){
  selectedOptions[id].forEach(function(option){
   choices.push({
    modifierId:id,
    optionId:option.optionId,
    optionName:option.optionName,
    priceDelta:Number(option.priceDelta||0)
   });
  });
 });

 const unitPrice=calculateUnitPrice();

 const item={
  menuId:currentMenu.menuId,
  menuName:currentMenu.menuName,
  imageUrl:currentMenu.imageUrl||'',
  basePrice:Number(currentMenu.price||0),
  quantity:quantity,
  note:document.getElementById('itemNote').value.trim(),
  modifiers:choices,
  unitPrice:unitPrice,
  totalPrice:unitPrice*quantity
 };

 if(editingCartIndex>=0)cartItems[editingCartIndex]=item;
 else cartItems.push(item);

 closeModal();
 renderCartBar();
}

function renderCartBar(){
 const bar=document.getElementById('cartBar');
 const count=cartItems.reduce(function(sum,item){
  return sum+item.quantity;
 },0);

 const total=cartItems.reduce(function(sum,item){
  return sum+item.totalPrice;
 },0);

 bar.style.display=cartItems.length?'block':'none';
 document.getElementById('cartCount').textContent=count+' รายการอาหาร';
 document.getElementById('cartBarTotal').textContent=formatMoney(total)+' บาท';
}

function openCart(){
 renderCart();
 document.getElementById('cartBackdrop').classList.add('open');
}

function renderCart(){
 const list=document.getElementById('cartList');
 const empty=document.getElementById('cartEmpty');

 list.innerHTML='';
 empty.style.display=cartItems.length?'none':'block';

 document.getElementById('checkoutButton').disabled=!cartItems.length;

 let grandTotal=0;

 cartItems.forEach(function(item,index){
  grandTotal+=item.totalPrice;

  const card=document.createElement('div');
  card.className='cart-item';

  const top=document.createElement('div');
  top.className='cart-item-top';

  const info=document.createElement('div');

  const name=document.createElement('div');
  name.className='cart-item-name';
  name.textContent=item.menuName;

  const detail=document.createElement('div');
  detail.className='cart-item-detail';

  const modifierText=(item.modifiers||[]).map(function(x){
   return x.optionName+
    (Number(x.priceDelta)>0?' (+'+formatMoney(x.priceDelta)+' บาท)':'');
  }).join(', ');

  detail.textContent=
   (modifierText?modifierText+' | ':'')+
   (item.note?'หมายเหตุ: '+item.note:'');

  info.append(name,detail);

  const price=document.createElement('div');
  price.className='cart-item-price';
  price.textContent=formatMoney(item.totalPrice)+' บาท';

  top.append(info,price);

  const actions=document.createElement('div');
  actions.className='cart-item-actions';

  const minus=document.createElement('button');
  minus.className='small-button';
  minus.textContent='−';
  minus.onclick=function(){changeCartQuantity(index,-1);};

  const qty=document.createElement('span');
  qty.className='cart-quantity';
  qty.textContent=item.quantity;

  const plus=document.createElement('button');
  plus.className='small-button';
  plus.textContent='+';
  plus.onclick=function(){changeCartQuantity(index,1);};

  const edit=document.createElement('button');
  edit.className='small-button';
  edit.textContent='แก้ไข';
  edit.onclick=function(){
   closeCart();
   const menu=(customerData.menus||[]).find(function(m){
    return m.menuId===item.menuId;
   });
   if(menu)openMenu(menu,index);
  };

  const remove=document.createElement('button');
  remove.className='small-button danger';
  remove.textContent='ลบ';
  remove.onclick=function(){removeCartItem(index);};

  actions.append(minus,qty,plus,edit,remove);
  card.append(top,actions);
  list.appendChild(card);
 });

 document.getElementById('cartGrandTotal').textContent=
  formatMoney(grandTotal)+' บาท';

 renderCartBar();
}

function changeCartQuantity(index,amount){
 if(!cartItems[index])return;

 const item=cartItems[index];
 item.quantity=Math.max(0,item.quantity+amount);

 if(item.quantity===0)cartItems.splice(index,1);
 else item.totalPrice=item.unitPrice*item.quantity;

 renderCart();
}

function removeCartItem(index){
 if(!cartItems[index])return;
 cartItems.splice(index,1);
 renderCart();
}

/**
 * ส่งคำสั่งซื้อจาก QR เข้าครัวทันที
 * ลูกค้าไม่มีสิทธิ์ยกเลิกออเดอร์
 */
function showCheckoutNotice(){
 if(!cartItems.length){
  alert('กรุณาเพิ่มอาหารก่อนยืนยัน');
  return;
 }

 const button=document.getElementById('checkoutButton');
 if(button.disabled)return;

 const total=cartItems.reduce(function(sum,item){
  return sum+Number(item.totalPrice||0);
 },0);

 const payload={
  note:document.getElementById('orderNote').value.trim(),
  items:cartItems.map(function(item){
   return {
    menuId:item.menuId,
    quantity:item.quantity,
    note:item.note||'',
    modifiers:(item.modifiers||[]).map(function(option){
     return {
      modifierId:option.modifierId,
      optionId:option.optionId,
      quantity:1
     };
    })
   };
  })
 };

 const itemCount=cartItems.reduce(function(sum,item){
  return sum+Number(item.quantity||0);
 },0);

 const confirmed=confirm(
  'ยืนยันสั่งอาหารหรือไม่?\n\n'+
  'จำนวน '+itemCount+' รายการ\n'+
  'ยอดรวม '+formatMoney(total)+' บาท'
 );

 if(!confirmed)return;

 button.disabled=true;
 button.textContent='กำลังส่งคำสั่งซื้อ...';

 google.script.run
 .withSuccessHandler(function(result){
  if(!result||!result.success){
   button.disabled=false;
   button.textContent='ยืนยันคำสั่งซื้อ';
   alert(result&&result.message?result.message:'ไม่สามารถบันทึกคำสั่งซื้อได้');
   return;
  }

  cartItems=[];
  document.getElementById('orderNote').value='';
  renderCart();
  renderCartBar();
  closeCart();

  alert(
   'สั่งอาหารเรียบร้อยแล้ว\n\n'+
   'เลขที่ออเดอร์: '+(result.orderNumber||'-')+'\n'+
   'ยอดรวม: '+formatMoney(result.grandTotal)+' บาท\n\n'+
   'รายการอาหารถูกส่งเข้าครัวแล้ว กรุณารอสักครู่'
  );

  button.disabled=true;
  button.textContent='ส่งคำสั่งซื้อแล้ว';

  // โหลดรายการสั่งอาหารใหม่ทันทีหลังสั่งสำเร็จ
  loadCustomerTableOrders();

  // คืนปุ่มให้พร้อมสั่งครั้งต่อไป
  setTimeout(function(){
   button.disabled=true;
   button.textContent='ยืนยันคำสั่งซื้อ';
  },1500);
 })
 .withFailureHandler(function(error){
  button.disabled=false;
  button.textContent='ยืนยันคำสั่งซื้อ';

  alert(
   'ไม่สามารถส่งคำสั่งซื้อได้\n\n'+
   (error&&error.message?error.message:'กรุณาลองใหม่อีกครั้ง')
  );
 })
 .submitCustomerOrder(CUSTOMER_TOKEN,payload);
}

function closeModal(){
 document.getElementById('modalBackdrop').classList.remove('open');
 editingCartIndex=-1;
}

function closeCart(){
 document.getElementById('cartBackdrop').classList.remove('open');
}

function backdropClick(event,id){
 if(event.target===document.getElementById(id)){
  document.getElementById(id).classList.remove('open');
  if(id==='modalBackdrop')editingCartIndex=-1;
 }
}

function formatMoney(value){
 return Number(value||0).toLocaleString('th-TH',{
  minimumFractionDigits:0,
  maximumFractionDigits:2
 });
}

function showError(message){
 document.getElementById('loading').style.display='none';
 const box=document.getElementById('error');
 box.textContent=message;
 box.style.display='block';
}
</script>
</body>
</html>
