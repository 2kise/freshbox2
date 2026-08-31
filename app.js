
const STORAGE_KEY = "freshbox-items-v3";
const HISTORY_KEY = "freshbox-history-v3";
const RECEIPT_KEY = "freshbox-receipts-v1";

let items = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
let history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
let receipts = JSON.parse(localStorage.getItem(RECEIPT_KEY) || "[]");
let currentFilter = "all";
let receiptRows = [];
let receiptImageData = "";
let ocrRawText = "";

const $ = id => document.getElementById(id);
const ingredientDialog = $("ingredientDialog");
const receiptDialog = $("receiptDialog");
const form = $("ingredientForm");

function todayISO(){
  const d=new Date();
  const local=new Date(d.getTime()-d.getTimezoneOffset()*60000);
  return local.toISOString().slice(0,10);
}
function dayDiff(expiry){
  const today=new Date(todayISO()+"T00:00:00");
  const end=new Date(expiry+"T00:00:00");
  return Math.ceil((end-today)/86400000);
}
function getStatus(expiry){
  const d=dayDiff(expiry);
  if(d<0)return{key:"expired",label:`만료 ${Math.abs(d)}일`};
  if(d===0)return{key:"today",label:"오늘까지"};
  if(d<=3)return{key:"soon",label:`D-${d}`};
  return{key:"normal",label:`D-${d}`};
}
function storageLabel(v){return{fridge:"냉장",freezer:"냉동",room:"실온"}[v]||v}
function filterLabel(v){return{all:"전체 식재료",fridge:"냉장 식재료",freezer:"냉동 식재료",room:"실온 식재료",soon:"소비기한 임박",expired:"소비기한 만료"}[v]||"전체 식재료"}
function money(n){return new Intl.NumberFormat("ko-KR").format(Number(n)||0)+"원"}
function save(){
  localStorage.setItem(STORAGE_KEY,JSON.stringify(items));
  localStorage.setItem(HISTORY_KEY,JSON.stringify(history));
  localStorage.setItem(RECEIPT_KEY,JSON.stringify(receipts));
}

let toastTimer;
function showToast(msg){
  const t=$("toast"); t.textContent=msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove("show"),1800);
}
function escapeHtml(str){
  return String(str??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[ch]));
}

function openDialog(item=null){
  $("dialogTitle").textContent=item?"식재료 수정":"식재료 등록";
  $("ingredientId").value=item?.id||"";
  $("nameInput").value=item?.name||"";
  $("storageInput").value=item?.storage||"fridge";
  $("quantityInput").value=item?.quantity||1;
  $("purchaseDateInput").value=item?.purchaseDate||todayISO();
  $("expiryDateInput").value=item?.expiryDate||todayISO();
  $("categoryInput").value=item?.category||"기타";
  $("memoInput").value=item?.memo||"";
  ingredientDialog.showModal();
}
function closeDialog(){ingredientDialog.close()}

function openReceiptDialog(){
  resetReceiptDialog();
  receiptDialog.showModal();
}
function closeReceiptDialog(){receiptDialog.close()}
function resetReceiptDialog(){
  receiptRows=[]; receiptImageData=""; ocrRawText="";
  $("receiptCameraInput").value="";
  $("receiptGalleryInput").value="";
  $("receiptPreviewWrap").classList.add("hidden");
  $("receiptPreview").removeAttribute("src");
  $("receiptPurchaseDate").value=todayISO();
  $("receiptStoreName").value="";
  $("ocrProgress").classList.add("hidden");
  $("ocrRawText").classList.add("hidden");
  $("ocrRawText").textContent="";
  setOcrState("idle","영수증 사진을 선택해주세요.","사진을 선택한 뒤 '영수증 인식 시작'을 누르면 상품명과 가격을 자동으로 읽습니다.");
  if(location.protocol==="file:"){
    $("localOcrNotice")?.classList.remove("hidden");
  }else{
    $("localOcrNotice")?.classList.add("hidden");
  }
  showReceiptStep(1);
}
function showReceiptStep(step){
  [1,2,3].forEach(n=>{
    $(`receiptStep${n}`).classList.toggle("hidden",n!==step);
    document.querySelector(`.step[data-step="${n}"]`)?.classList.toggle("active",n===step);
  });
}

function addHistory(item,action){
  history.unshift({id:crypto.randomUUID(),name:item.name,action,createdAt:new Date().toLocaleString("ko-KR")});
  history=history.slice(0,50);
}
function removeItem(id,action=null){
  const item=items.find(x=>x.id===id); if(!item)return;
  if(action){addHistory(item,action);showToast(`${item.name} · ${action}`)}else showToast(`${item.name} 삭제 완료`);
  items=items.filter(x=>x.id!==id); save(); render();
}

function setFilter(filter){
  currentFilter=filter;
  document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x.dataset.filter===filter));
  $("mobileFilterLabel").textContent=filterLabel(filter);
  renderItems();
  $("ingredientSection").scrollIntoView({behavior:"smooth",block:"start"});
}

function filteredItems(){
  const q=$("searchInput").value.trim().toLowerCase();
  let result=items.filter(i=>i.name.toLowerCase().includes(q));
  if(["fridge","freezer","room"].includes(currentFilter))result=result.filter(i=>i.storage===currentFilter);
  else if(currentFilter==="soon")result=result.filter(i=>{const d=dayDiff(i.expiryDate);return d>=0&&d<=3});
  else if(currentFilter==="expired")result=result.filter(i=>dayDiff(i.expiryDate)<0);

  switch($("sortSelect").value){
    case"expiryDesc":result.sort((a,b)=>new Date(b.expiryDate)-new Date(a.expiryDate));break;
    case"nameAsc":result.sort((a,b)=>a.name.localeCompare(b.name,"ko"));break;
    case"createdDesc":result.sort((a,b)=>b.createdAt-a.createdAt);break;
    default:result.sort((a,b)=>new Date(a.expiryDate)-new Date(b.expiryDate));
  }
  return result;
}

function renderSummary(){
  $("countAll").textContent=items.length;
  $("countFridge").textContent=items.filter(x=>x.storage==="fridge").length;
  $("countFreezer").textContent=items.filter(x=>x.storage==="freezer").length;
  $("countRoom").textContent=items.filter(x=>x.storage==="room").length;
  $("countSoon").textContent=items.filter(x=>{const d=dayDiff(x.expiryDate);return d>=0&&d<=3}).length;
  $("countExpired").textContent=items.filter(x=>dayDiff(x.expiryDate)<0).length;
}
function renderQuickSpend(){
  const now=new Date();
  const y=now.getFullYear(),m=now.getMonth()+1;
  const monthReceipts=receipts.filter(r=>{
    const [ry,rm]=(r.purchaseDate||"").split("-").map(Number);
    return ry===y&&rm===m;
  });
  $("monthSpend").textContent=money(monthReceipts.reduce((s,r)=>s+(r.total||0),0));
  if(receipts.length){
    const r=receipts[0];
    $("latestStore").textContent=r.storeName||"매장명 없음";
    $("latestPurchaseMeta").textContent=`${r.purchaseDate} · ${r.products.length}개 · ${money(r.total)}`;
  }else{
    $("latestStore").textContent="기록 없음";
    $("latestPurchaseMeta").textContent="영수증을 등록해보세요.";
  }
}
function renderItems(){
  const list=$("ingredientList"),data=filteredItems(); list.innerHTML="";
  $("emptyState").classList.toggle("hidden",data.length>0);
  data.forEach(item=>{
    const status=getStatus(item.expiryDate),card=document.createElement("article");
    card.className="ingredient-card";
    card.innerHTML=`
      <div class="card-top">
        <div>
          <h3>${escapeHtml(item.name)}</h3>
          <span class="badge">${storageLabel(item.storage)} · ${escapeHtml(item.category||"기타")}</span>
          ${item.price?`<span class="price-tag">${money(item.price)}</span>`:""}
        </div>
        <span class="badge ${status.key}">${status.label}</span>
      </div>
      <div class="meta">
        <div class="meta-row"><span>수량</span><strong>${item.quantity||1}개</strong></div>
        <div class="meta-row"><span>구매일</span><strong>${item.purchaseDate}</strong></div>
        <div class="meta-row"><span>소비기한</span><strong>${item.expiryDate}</strong></div>
      </div>
      <div class="memo">${item.memo?escapeHtml(item.memo):(item.fromReceipt?"영수증으로 등록":"메모 없음")}</div>
      <div class="card-actions">
        <button class="consume" data-action="consume" data-id="${item.id}">먹었어요</button>
        <button class="discard" data-action="discard" data-id="${item.id}">버렸어요</button>
        <button class="edit" data-action="edit" data-id="${item.id}">수정</button>
        <button class="delete" data-action="delete" data-id="${item.id}">삭제</button>
      </div>`;
    list.appendChild(card);
  });
}
function renderHistory(){
  const list=$("historyList");list.innerHTML="";
  if(!history.length){list.innerHTML=`<div class="history-item"><span>아직 처리 기록이 없습니다.</span></div>`;return}
  history.forEach(h=>{
    const el=document.createElement("div");el.className="history-item";
    el.innerHTML=`<span><strong>${escapeHtml(h.name)}</strong> · ${escapeHtml(h.action)}</span><span>${h.createdAt}</span>`;
    list.appendChild(el);
  });
}
function renderReceiptHistory(){
  const list=$("receiptHistoryList"); list.innerHTML="";
  if(!receipts.length){list.innerHTML=`<div class="history-item"><span>아직 등록된 영수증이 없습니다.</span></div>`;return}
  receipts.forEach(r=>{
    const card=document.createElement("article");card.className="receipt-history-card";
    card.innerHTML=`
      <div class="receipt-history-top">
        <div><h3>${escapeHtml(r.storeName||"구매 영수증")}</h3><p>${r.purchaseDate} · 상품 ${r.products.length}개</p></div>
        <strong>${money(r.total)}</strong>
      </div>
      <div class="receipt-products">
        ${r.products.slice(0,8).map(p=>`<span class="receipt-product-chip">${escapeHtml(p.name)} ${money(p.price)}</span>`).join("")}
        ${r.products.length>8?`<span class="receipt-product-chip">+${r.products.length-8}개</span>`:""}
      </div>`;
    list.appendChild(card);
  });
}
function render(){renderSummary();renderQuickSpend();renderItems();renderHistory();renderReceiptHistory()}

/* ---------- 영수증 OCR ---------- */
function imageToDataUrl(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=reject;
    reader.readAsDataURL(file);
  });
}

function setOcrState(type,title,message){
  const box=$("ocrStateBox");
  if(!box)return;
  box.classList.remove("ready","running","success","error");
  if(type&&type!=="idle")box.classList.add(type);
  $("ocrStateTitle").textContent=title;
  $("ocrStateMessage").textContent=message;
}

async function prepareImageForOcr(file){
  const original=await imageToDataUrl(file);
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>{
      try{
        const maxW=1800;
        const scale=Math.min(1,maxW/img.width);
        const w=Math.max(1,Math.round(img.width*scale));
        const h=Math.max(1,Math.round(img.height*scale));
        const canvas=document.createElement("canvas");
        canvas.width=w;canvas.height=h;
        const ctx=canvas.getContext("2d",{willReadFrequently:true});
        ctx.drawImage(img,0,0,w,h);

        const imageData=ctx.getImageData(0,0,w,h);
        const d=imageData.data;
        for(let i=0;i<d.length;i+=4){
          const gray=.299*d[i]+.587*d[i+1]+.114*d[i+2];
          const contrasted=Math.max(0,Math.min(255,(gray-128)*1.35+128));
          d[i]=d[i+1]=d[i+2]=contrasted;
        }
        ctx.putImageData(imageData,0,0);
        resolve(canvas.toDataURL("image/jpeg",.92));
      }catch(err){reject(err)}
    };
    img.onerror=reject;
    img.src=original;
  });
}

function loadExternalScript(src){
  return new Promise((resolve,reject)=>{
    const existing=[...document.scripts].find(s=>s.src===src);
    if(existing){
      if(typeof Tesseract!=="undefined")return resolve();
      existing.addEventListener("load",resolve,{once:true});
      existing.addEventListener("error",reject,{once:true});
      return;
    }
    const s=document.createElement("script");
    s.src=src;s.async=true;
    s.onload=resolve;s.onerror=()=>reject(new Error("OCR 스크립트 로딩 실패"));
    document.head.appendChild(s);
  });
}

async function ensureTesseract(){
  if(typeof Tesseract!=="undefined")return Tesseract;
  const sources=[
    "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",
    "https://unpkg.com/tesseract.js@5/dist/tesseract.min.js"
  ];
  let lastError;
  for(const src of sources){
    try{
      await loadExternalScript(src);
      if(typeof Tesseract!=="undefined")return Tesseract;
    }catch(err){lastError=err}
  }
  throw lastError||new Error("OCR 엔진을 불러오지 못했습니다.");
}
function normalizePrice(s){
  const digits=String(s||"").replace(/[^\d]/g,"");
  return digits?Number(digits):0;
}
function parseReceiptText(text){
  const rawLines=text.split(/\r?\n/).map(s=>s.replace(/\s+/g," ").trim()).filter(Boolean);
  const ignored=/^(합계|총액|받을금액|결제금액|부가세|과세|면세|카드|현금|거스름|승인|사업자|대표|전화|주소|영수증|감사|합 계|TOTAL|VAT)/i;
  const rows=[];
  for(const line of rawLines){
    if(ignored.test(line))continue;

    // 끝부분의 3~7자리 금액을 우선 추출
    let m=line.match(/(.+?)\s+([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{3,7})\s*$/);
    if(!m) m=line.match(/(.+?)[^\d]([0-9]{3,7})\s*$/);
    if(!m)continue;

    let name=m[1]
      .replace(/^\d+\s*/,"")
      .replace(/[*#@]/g,"")
      .replace(/\s{2,}/g," ")
      .trim();
    const price=normalizePrice(m[2]);

    // 너무 짧거나 비현실적인 금액 제외
    if(name.length<2||price<100||price>1000000)continue;
    if(/(소계|합계|금액|승인|카드|현금|부가세|과세|면세|할인)/i.test(name))continue;

    rows.push({name,price,expiryDate:"",storage:"fridge"});
  }

  // 중복 줄 제거
  const seen=new Set();
  const unique=rows.filter(r=>{
    const k=(r.name+"|"+r.price).toLowerCase();
    if(seen.has(k))return false; seen.add(k); return true;
  });
  return unique.slice(0,30);
}
function guessStoreName(text){
  const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const banned=/(영수증|사업자|대표|전화|주소|승인|카드|매출)/;
  const candidate=lines.slice(0,6).find(s=>s.length>=2&&s.length<=30&&!banned.test(s));
  return candidate||"";
}
async function runOcr(){
  if(!receiptImageData){
    setOcrState("error","사진이 선택되지 않았습니다.","먼저 영수증 사진을 촬영하거나 업로드해주세요.");
    showToast("먼저 영수증 사진을 선택해주세요.");
    return;
  }

  const runBtn=$("runOcrBtn");
  runBtn.disabled=true;
  runBtn.textContent="인식 중...";
  $("ocrProgress").classList.remove("hidden");
  $("ocrProgressBar").style.width="3%";
  $("ocrProgressText").textContent="OCR 엔진을 불러오는 중...";
  setOcrState("running","영수증을 읽고 있습니다.","첫 실행은 OCR 파일을 내려받느라 10~40초 정도 걸릴 수 있습니다.");

  let worker=null;
  try{
    const engine=await ensureTesseract();
    const logger=m=>{
      const status=m.status||"";
      const pct=Math.max(1,Math.round((m.progress||0)*100));
      if(status.includes("recognizing")){
        $("ocrProgressBar").style.width=pct+"%";
        $("ocrProgressText").textContent=`상품명과 가격을 읽는 중... ${pct}%`;
      }else if(status.includes("loading")||status.includes("initializing")){
        $("ocrProgressText").textContent="OCR 언어 데이터를 준비하는 중...";
      }
    };

    // Tesseract.js v5 권장 방식
    try{
      const oem=engine.OEM?.LSTM_ONLY ?? 1;
      worker=await engine.createWorker("kor+eng",oem,{logger});
      const result=await worker.recognize(receiptImageData);
      ocrRawText=result?.data?.text||"";
    }catch(workerErr){
      console.warn("createWorker 실패, recognize 방식으로 재시도:",workerErr);
      if(worker){try{await worker.terminate()}catch(_){}} worker=null;
      const result=await engine.recognize(receiptImageData,"kor+eng",{logger});
      ocrRawText=result?.data?.text||"";
    }

    if(worker){try{await worker.terminate()}catch(_){}}

    if(!ocrRawText.trim())throw new Error("영수증에서 글자를 읽지 못했습니다.");

    $("ocrRawText").textContent=ocrRawText;
    receiptRows=parseReceiptText(ocrRawText);

    if(!$("receiptStoreName").value.trim()){
      $("receiptStoreName").value=guessStoreName(ocrRawText);
    }

    if(!receiptRows.length){
      receiptRows=[{name:"",price:0,expiryDate:"",storage:"fridge"}];
      setOcrState("success","글자는 읽었지만 상품 자동 분리가 어려웠습니다.","OCR 원문을 참고해 상품명과 가격을 직접 입력해주세요.");
      showToast("OCR 완료 · 상품은 직접 확인해주세요.");
    }else{
      setOcrState("success",`${receiptRows.length}개 항목을 찾았습니다.`,"상품명과 가격을 확인한 뒤 소비기한만 입력해주세요.");
      showToast(`OCR 완료 · ${receiptRows.length}개 항목`);
    }

    renderReceiptRows();
    $("ocrProgressBar").style.width="100%";
    $("ocrProgressText").textContent="인식 완료";
    setTimeout(()=>showReceiptStep(2),350);

  }catch(err){
    console.error("OCR ERROR:",err);
    if(worker){try{await worker.terminate()}catch(_){}}
    const localHint=location.protocol==="file:"
      ?" 현재 파일을 더블클릭해 실행 중이라면 GitHub Pages 또는 로컬 서버에서 열어주세요."
      :"";
    setOcrState("error","OCR 실행에 실패했습니다.",(err?.message||"OCR 엔진 오류")+"."+localHint);
    $("ocrProgressText").textContent="OCR 실행 실패";
    alert(
      "영수증 OCR 실행에 실패했습니다.\n\n"+
      "1) 인터넷 연결을 확인하고\n"+
      "2) GitHub Pages로 배포한 주소에서 다시 실행해주세요.\n"+
      "3) 급하면 '직접 입력'을 사용할 수 있습니다."
    );
  }finally{
    runBtn.disabled=false;
    runBtn.textContent="영수증 인식 시작";
    setTimeout(()=>$("ocrProgress").classList.add("hidden"),1200);
  }
}
function manualReceipt(){
  receiptRows=[
    {name:"",price:0,expiryDate:"",storage:"fridge"},
    {name:"",price:0,expiryDate:"",storage:"fridge"}
  ];
  renderReceiptRows(); showReceiptStep(2);
}
function renderReceiptRows(){
  const wrap=$("receiptItemsEditor");wrap.innerHTML="";
  receiptRows.forEach((row,index)=>{
    const el=document.createElement("div");el.className="receipt-item-row";
    el.innerHTML=`
      <label>상품명
        <input data-rindex="${index}" data-field="name" value="${escapeHtml(row.name)}" placeholder="예: 서울우유 1L" />
      </label>
      <label>가격
        <input data-rindex="${index}" data-field="price" type="number" min="0" inputmode="numeric" value="${row.price||""}" placeholder="2800" />
      </label>
      <label class="expiry-field">소비기한
        <input data-rindex="${index}" data-field="expiryDate" type="date" value="${row.expiryDate||""}" />
      </label>
      <label class="storage-field">보관
        <select data-rindex="${index}" data-field="storage">
          <option value="fridge" ${row.storage==="fridge"?"selected":""}>냉장</option>
          <option value="freezer" ${row.storage==="freezer"?"selected":""}>냉동</option>
          <option value="room" ${row.storage==="room"?"selected":""}>실온</option>
        </select>
      </label>
      <button type="button" class="remove-receipt-row" data-remove-index="${index}" aria-label="항목 삭제">×</button>`;
    wrap.appendChild(el);
  });
  updateReceiptTotal();
}
function updateReceiptTotal(){
  $("receiptTotalPrice").textContent=money(receiptRows.reduce((s,r)=>s+(Number(r.price)||0),0));
}
function saveReceiptItems(){
  syncReceiptRowsFromDom();
  const valid=receiptRows.filter(r=>r.name.trim());
  if(!valid.length){alert("등록할 상품을 한 개 이상 입력해주세요.");return}
  const missing=valid.filter(r=>!r.expiryDate);
  if(missing.length){alert("모든 상품의 소비기한을 입력해주세요.");return}

  const purchaseDate=$("receiptPurchaseDate").value||todayISO();
  const storeName=$("receiptStoreName").value.trim();
  const receiptId=crypto.randomUUID();

  const products=valid.map(r=>({
    name:r.name.trim(),
    price:Number(r.price)||0,
    expiryDate:r.expiryDate,
    storage:r.storage||"fridge"
  }));

  products.forEach(p=>{
    items.push({
      id:crypto.randomUUID(),
      receiptId,
      name:p.name,
      storage:p.storage,
      quantity:1,
      purchaseDate,
      expiryDate:p.expiryDate,
      category:"기타",
      memo:"",
      price:p.price,
      fromReceipt:true,
      createdAt:Date.now()
    });
  });

  const total=products.reduce((s,p)=>s+p.price,0);
  receipts.unshift({
    id:receiptId,
    storeName,
    purchaseDate,
    products,
    total,
    createdAt:Date.now()
  });

  save();render();
  $("receiptSuccessText").textContent=`${products.length}개 상품, 총 ${money(total)}이 등록되었습니다.`;
  showReceiptStep(3);
}
function syncReceiptRowsFromDom(){
  document.querySelectorAll("#receiptItemsEditor [data-rindex]").forEach(el=>{
    const i=Number(el.dataset.rindex),field=el.dataset.field;
    if(!receiptRows[i])return;
    receiptRows[i][field]=field==="price"?Number(el.value||0):el.value;
  });
}

/* ---------- 이벤트 ---------- */
$("openAddBtn").addEventListener("click",()=>openDialog());
$("mobileAddBtn").addEventListener("click",()=>openDialog());
$("emptyAddBtn").addEventListener("click",()=>openDialog());
$("closeDialogBtn").addEventListener("click",closeDialog);
$("cancelBtn").addEventListener("click",closeDialog);

["openReceiptBtn","quickReceiptBtn","emptyReceiptBtn"].forEach(id=>$(id)?.addEventListener("click",openReceiptDialog));
$("closeReceiptBtn").addEventListener("click",closeReceiptDialog);
$("finishReceiptBtn").addEventListener("click",()=>{closeReceiptDialog();setFilter("all")});
$("goReceiptsBtn").addEventListener("click",()=>$("receiptHistorySection").scrollIntoView({behavior:"smooth"}));

form.addEventListener("submit",e=>{
  e.preventDefault();
  const purchaseDate=$("purchaseDateInput").value,expiryDate=$("expiryDateInput").value;
  if(expiryDate<purchaseDate){alert("소비기한은 구매일보다 빠를 수 없습니다.");return}
  const id=$("ingredientId").value;
  const old=id?items.find(x=>x.id===id):null;
  const data={
    id:id||crypto.randomUUID(),
    name:$("nameInput").value.trim(),storage:$("storageInput").value,
    quantity:Number($("quantityInput").value),purchaseDate,expiryDate,
    category:$("categoryInput").value,memo:$("memoInput").value.trim(),
    createdAt:old?.createdAt||Date.now(),
    price:old?.price||0,receiptId:old?.receiptId||null,fromReceipt:old?.fromReceipt||false
  };
  if(id)items=items.map(x=>x.id===id?data:x);else items.push(data);
  save();closeDialog();render();showToast(`${data.name} ${id?"수정":"등록"} 완료`);
});

$("filterTabs").addEventListener("click",e=>{const b=e.target.closest(".tab");if(b)setFilter(b.dataset.filter)});
document.querySelectorAll(".filter-summary").forEach(b=>b.addEventListener("click",()=>setFilter(b.dataset.filter)));
$("searchInput").addEventListener("input",renderItems);
$("sortSelect").addEventListener("change",renderItems);
$("mobileSearchToggle").addEventListener("click",()=>{$("toolbarActions").classList.toggle("mobile-open");if($("toolbarActions").classList.contains("mobile-open"))$("searchInput").focus()});

$("ingredientList").addEventListener("click",e=>{
  const b=e.target.closest("button[data-action]");if(!b)return;
  const item=items.find(x=>x.id===b.dataset.id);if(!item)return;
  const a=b.dataset.action;
  if(a==="edit")openDialog(item);
  if(a==="delete"&&confirm(`${item.name}을(를) 삭제할까요?`))removeItem(item.id);
  if(a==="consume"&&confirm(`${item.name}을(를) 소비 완료 처리할까요?`))removeItem(item.id,"먹었어요");
  if(a==="discard"&&confirm(`${item.name}을(를) 폐기 처리할까요?`))removeItem(item.id,"버렸어요");
});

$("clearHistoryBtn").addEventListener("click",()=>{if(history.length&&confirm("처리 기록을 모두 삭제할까요?")){history=[];save();renderHistory();showToast("기록을 삭제했습니다.")}});
$("clearReceiptsBtn").addEventListener("click",()=>{if(receipts.length&&confirm("구매 내역만 삭제할까요? 식재료 목록은 유지됩니다.")){receipts=[];save();render();showToast("구매 내역을 삭제했습니다.")}});

async function handleReceiptImageSelection(input){
  const file=input.files?.[0];
  if(!file){
    setOcrState("idle","영수증 사진을 선택해주세요.","새로 촬영하거나 앨범에서 기존 영수증 사진을 선택해주세요.");
    return;
  }

  try{
    setOcrState("running","사진을 준비하는 중...","OCR에 적합하도록 이미지를 처리하고 있습니다.");
    receiptImageData=await prepareImageForOcr(file);
    $("receiptPreview").src=receiptImageData;
    $("receiptPreviewWrap").classList.remove("hidden");
    setOcrState("ready","사진 준비 완료","'영수증 인식 시작'을 누르면 상품명과 가격을 자동으로 읽습니다.");

    // 같은 파일을 다시 선택할 수 있도록 반대쪽 입력은 초기화
    if(input.id==="receiptCameraInput"){
      $("receiptGalleryInput").value="";
    }else{
      $("receiptCameraInput").value="";
    }
  }catch(err){
    console.error(err);
    setOcrState("error","이미지를 불러오지 못했습니다.","다른 사진을 선택해서 다시 시도해주세요.");
  }
}

$("receiptCameraInput").addEventListener("change",e=>handleReceiptImageSelection(e.target));
$("receiptGalleryInput").addEventListener("change",e=>handleReceiptImageSelection(e.target));
$("runOcrBtn").addEventListener("click",runOcr);
$("manualReceiptBtn").addEventListener("click",manualReceipt);
$("backReceiptStepBtn").addEventListener("click",()=>showReceiptStep(1));
$("addReceiptRowBtn").addEventListener("click",()=>{syncReceiptRowsFromDom();receiptRows.push({name:"",price:0,expiryDate:"",storage:"fridge"});renderReceiptRows()});
$("receiptItemsEditor").addEventListener("input",e=>{
  const el=e.target.closest("[data-rindex]");if(!el)return;
  const i=Number(el.dataset.rindex),field=el.dataset.field;
  receiptRows[i][field]=field==="price"?Number(el.value||0):el.value;updateReceiptTotal();
});
$("receiptItemsEditor").addEventListener("change",e=>{
  const el=e.target.closest("[data-rindex]");if(!el)return;
  const i=Number(el.dataset.rindex),field=el.dataset.field;
  receiptRows[i][field]=field==="price"?Number(el.value||0):el.value;
});
$("receiptItemsEditor").addEventListener("click",e=>{
  const b=e.target.closest("[data-remove-index]");if(!b)return;
  syncReceiptRowsFromDom();receiptRows.splice(Number(b.dataset.removeIndex),1);
  if(!receiptRows.length)receiptRows.push({name:"",price:0,expiryDate:"",storage:"fridge"});
  renderReceiptRows();
});
$("saveReceiptItemsBtn").addEventListener("click",saveReceiptItems);
$("toggleRawTextBtn").addEventListener("click",()=>{
  $("ocrRawText").classList.toggle("hidden");
  $("toggleRawTextBtn").textContent=$("ocrRawText").classList.contains("hidden")?"OCR 원문 보기":"OCR 원문 닫기";
});

document.querySelectorAll(".bottom-nav-item").forEach(btn=>btn.addEventListener("click",()=>{
  document.querySelectorAll(".bottom-nav-item").forEach(x=>x.classList.remove("active"));btn.classList.add("active");
  const nav=btn.dataset.mobileNav;
  if(nav==="items"){setFilter("all")}
  else if(nav==="soon"){setFilter("soon")}
  else if(nav==="receipt"){openReceiptDialog()}
  else if(nav==="history"){$("historySection").scrollIntoView({behavior:"smooth",block:"start"})}
}));

if(!items.length){
  const addDays=n=>{const d=new Date();d.setDate(d.getDate()+n);const x=new Date(d.getTime()-d.getTimezoneOffset()*60000);return x.toISOString().slice(0,10)};
  items=[
    {id:crypto.randomUUID(),name:"우유",storage:"fridge",quantity:1,purchaseDate:todayISO(),expiryDate:addDays(2),category:"유제품",memo:"개봉 후 빠르게 섭취",createdAt:Date.now(),price:0},
    {id:crypto.randomUUID(),name:"냉동만두",storage:"freezer",quantity:2,purchaseDate:todayISO(),expiryDate:addDays(30),category:"가공식품",memo:"",createdAt:Date.now()-1000,price:0}
  ];
  save();
}

render();
