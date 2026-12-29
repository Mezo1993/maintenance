const { useState, useEffect, useRef } = React;

function makeIcon(emoji){
  return function IconComp({ size = 16, style, ...rest }) {
    return <span style={{ fontSize:size, lineHeight:1, display:"inline-block", ...style }} {...rest}>{emoji}</span>;
  };
}
const IconWrench = makeIcon("🔧");
const IconDash = makeIcon("📊");
const IconList = makeIcon("📋");
const IconBox = makeIcon("📦");
const IconLogout = makeIcon("🚪");
const IconPlus = makeIcon("➕");
const IconX = makeIcon("✕");
const IconCal = makeIcon("🗓️");
const IconSearch = makeIcon("🔍");
const IconSwap = makeIcon("🔁");
const IconReport = makeIcon("📈");
const IconCopy = makeIcon("🗒️");
const IconUsers = makeIcon("👥");
const IconParts = makeIcon("🔩");
const IconLog = makeIcon("📝");
const IconSite = makeIcon("🏭");
const IconPredict = makeIcon("📡");
const IconCatalog = makeIcon("📚");
const IconAcc = makeIcon("🎛️");

const FN = "/.netlify/functions/data";
const AUTH_FN = "/.netlify/functions/auth";
// رمز الجلسة في الذاكرة فقط (لا localStorage): يُفقد بتحديث الصفحة كما كان سلوك الدخول سابقًا
let SESSION_TOKEN = "";
function authHeaders(extra){ return SESSION_TOKEN ? { ...(extra || {}), Authorization: "Bearer " + SESSION_TOKEN } : (extra || {}); }
function sessionExpired(){
  SESSION_TOKEN = "";
  try{ window.dispatchEvent(new Event("session-expired")); }catch{}
  return new Error("انتهت الجلسة. سجّل الدخول من جديد.");
}

// أقسام فشل تحميلها من الخادم: يُمنع الحفظ فيها حتى لا تُمسح البيانات الموجودة بقائمة فارغة
const FAILED_KEYS = new Set();
const LOAD_ERRORS = {};
// بصمة آخر نسخة حمّلناها أو حفظناها لكل قسم: تمنع الكتابة فوق بيانات أحدث على الخادم
const LOADED_SIG = {};
function canonSort(v){
  if(Array.isArray(v)) return v.map(canonSort);
  if(v && typeof v === "object"){
    const o = {};
    Object.keys(v).sort().forEach(k => { o[k] = canonSort(v[k]); });
    return o;
  }
  return v;
}
function listSig(list){
  const s = JSON.stringify(canonSort(list || []));
  let h = 0;
  for(let i = 0; i < s.length; i++){ h = (h * 31 + s.charCodeAt(i)) | 0; }
  return s.length + ":" + h;
}
async function fetchServerList(key){
  const r = await fetch(`${FN}?key=${encodeURIComponent(key)}&t=${Date.now()}`, { cache:"no-store", headers: authHeaders() });
  if(r.status === 401) throw sessionExpired();
  if(!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json();
  return Array.isArray(j.value) ? j.value : [];
}

async function loadImage(key){
  const l = await fetchServerList(key);
  return l && l[0] ? l[0] : null;
}

async function loadList(key){
  let lastErr = "";
  for(let attempt = 0; attempt < 3; attempt++){
    try{
      const list = await fetchServerList(key);
      FAILED_KEYS.delete(key);
      LOADED_SIG[key] = listSig(list);
      return list;
    }catch(e){ lastErr = e && e.message ? e.message : String(e); }
    await new Promise(res => setTimeout(res, 600 * (attempt + 1)));
  }
  FAILED_KEYS.add(key); LOAD_ERRORS[key] = lastErr;
  return [];
}
async function assertFresh(key){
  if(LOADED_SIG[key] === undefined) return;
  let current;
  try{ current = await fetchServerList(key); }
  catch(e){ throw new Error("تعذر التحقق من نسخة الخادم قبل الحفظ (" + (e && e.message ? e.message : e) + ") — الإنترنت ضعيف؟ لم يُحفظ شيء."); }
  if(listSig(current) !== LOADED_SIG[key]){
    throw new Error("بيانات هذا القسم على الخادم تغيّرت منذ فتحت الصفحة (من جهاز أو مستخدم آخر، أو أن صفحتك قديمة). لم يُحفظ شيء حتى لا تُمسح بيانات أحدث. أعد تحميل الصفحة ثم كرّر التعديل.");
  }
}

async function saveList(key, list, force){
  if(!force && FAILED_KEYS.has(key)){
    throw new Error("لم تُحمَّل بيانات هذا القسم من الخادم، لذا أُوقف الحفظ لحماية بياناتك. أعد تحميل الصفحة.");
  }
  if(!force) await assertFresh(key);
  const approx = JSON.stringify(list).length;
  if(approx > 5400000){
    throw new Error(`حجم هذا القسم (${(approx/1e6).toFixed(1)} مليون حرف) تجاوز الحد الآمن للخادم (5.4 مليون). افتح لوحة التحكم ← "نقل صور الفواتير" لتخفيف الحجم.`);
  }
  const r = await fetch(FN, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ key, value: list }),
  });
  if(r.status === 401) throw sessionExpired();
  if(r.status === 403){ throw new Error("ليست لديك صلاحية لهذا الإجراء (رفض الخادم). لم يُحفظ شيء."); }
  if(r.status === 409){ throw new Error("تعارض: عدّل مستخدم آخر هذه البيانات للتو. أعد تحميل الصفحة وكرّر العملية. لم يُحفظ شيء."); }
  if(!r.ok){
    const t = await r.text();
    throw new Error(`فشل الحفظ (HTTP ${r.status}) ${t || ""}`);
  }
  // تحقق فعلي: قراءة القسم من الخادم بعد الحفظ والتأكد من العدد
  let got = null, srv = null;
  try{
    const c = await fetch(`${FN}?key=${encodeURIComponent(key)}&t=${Date.now()}`, { cache:"no-store", headers: authHeaders() });
    if(c.ok){ const j = await c.json(); got = Array.isArray(j.value) ? j.value.length : -1; if(Array.isArray(j.value)) srv = j.value; }
  }catch{}
  if(got !== null && got !== list.length){
    throw new Error(`لم يتأكد الحفظ على الخادم (المحفوظ ${got} من ${list.length}). لا تغلق الصفحة وأبلغني.`);
  }
  FAILED_KEYS.delete(key);
  LOADED_SIG[key] = listSig(srv || list);
  return list;
}

// Stock writes send ONLY the records being created/changed (`partial`), each with its op_id. The server validates every record against the
// current data (balances, revisions, state machine), so there is no "my page is out of date" guard to trip over, and a retry after a lost
// reply is recognised by op_id. Nothing here can delete or overwrite a record the user did not touch.
const STOCK_ERRORS = {
  insufficient_stock:"الرصيد لا يكفي لهذه الكمية. أعد تحميل الأرصدة وحاول مجددًا.", stale_item_revision:"عدّل مستخدم آخر هذا الصنف للتو. أعد التحميل ثم كرّر التعديل.",
  negative_ledger_not_allowed:"النقص يُسجَّل كحركة نقص/إتلاف وليس كحركة سالبة.", reason_required:"السبب مطلوب.", already_reversed:"هذه الحركة سبق عكسها.",
  forbidden_transition:"تغيّرت حالة هذا الطلب (ربما نفّذه مستخدم آخر). أعد التحميل.", concurrent_change:"ازدحام على البيانات الآن. أعد المحاولة بعد لحظات (لم يتكرر أي تنفيذ).",
  invalid_lines:"الأصناف غير صالحة (قد يكون الصنف مؤرشفًا أو غير موجود).",
};
async function savePartial(key, records){
  const r = await fetch(FN, { method:"POST", headers: authHeaders({ "Content-Type":"application/json" }), body: JSON.stringify({ key, value: records, partial: true }) });
  if(r.status === 401) throw sessionExpired();
  if(!r.ok){
    let code = ""; try{ code = (await r.json()).error || ""; }catch{}
    if(code === "item_archived") throw new Error("أُرشف هذا الصنف أثناء إرسال الطلب، فأُلغي الطلب تلقائيًا. لم تُخصم أي كمية.");
    if(STOCK_ERRORS[code]) throw new Error(STOCK_ERRORS[code] + " لم يُحفظ شيء.");
    if(r.status === 403) throw new Error("ليست لديك صلاحية لهذا الإجراء (رفض الخادم). لم يُحفظ شيء.");
    throw new Error(`فشل الحفظ (HTTP ${r.status}${code ? " — " + code : ""}). إن انقطع الاتصال فأعد المحاولة: لن يتكرر التنفيذ.`);
  }
  return true;
}

const ROLE_RANK = { "فني":0, "مشرف صيانة":0, "مسؤول صيانة":1, "مهندس صيانة":2, "مدير الصيانة":3, "أدمن":4, "أمين المستودع":1 };
function rankOf(user){ return ROLE_RANK[user && user.role_name] ?? 0; }

const SECTION_LABELS = { equipment:"معدات", workorders:"أوامر عمل", pmplans:"صيانة وقائية", purchaserequests:"طلبات شراء", transfers:"نقل", spareparts:"قطع غيار", users:"مستخدمون", sites:"محطات", invoices:"فواتير", accessories:"ملحقات", readings:"قراءات حالة" };
const FAULT_CATEGORIES = [
  { code:"HYD", label:"هيدروليك" },
  { code:"MEC", label:"ميكانيكا" },
  { code:"ELE", label:"كهرباء" },
  { code:"PNT", label:"دهان" },
  { code:"BLK", label:"حدادة" },
  { code:"ENG", label:"مكينة أو جيربوكس" },
];
const FAULT_CATEGORY_MAP = Object.fromEntries(FAULT_CATEGORIES.map(f => [f.code, f.label]));
const FAULT_CATEGORY_OPTION_PAIRS = FAULT_CATEGORIES.map(f => ({ value:f.code, label:`${f.code} (${f.label})` }));
function renderFaultCategory(code){
  if(!code) return "—";
  const label = FAULT_CATEGORY_MAP[code];
  return label ? (<span>{code} <span style={{ color:"var(--muted)" }}>({label})</span></span>) : code;
}
function faultText(code){
  if(!code) return "";
  const label = FAULT_CATEGORY_MAP[code];
  return label ? `${code} (${label})` : code;
}

const PRIORITIES = ["عاجل","عالي","عادي","منخفض"];
const PR_STATUSES = ["مقدم","تم الموافقة","تم التسليم","مكتمل","ملغي"];
const PR_CLOSED = ["مكتمل","تم التسليم","ملغي"];
const EQUIPMENT_STATUSES = ["يعمل","متوقف","تحت الصيانة","مفتوح","سكراب"];

function todayStr(){
  const d = new Date(); const p = n => String(n).padStart(2,"0");
  return d.getFullYear() + "-" + p(d.getMonth()+1) + "-" + p(d.getDate());
}
function fmtDate(d){
  if(!d) return "—";
  const x = new Date(d);
  return isNaN(x.getTime()) ? "—" : x.toISOString().slice(0,10);
}
function dTxt(d){ const x = fmtDate(d); return x === "—" ? "" : x; }
const VAT_RATE = 0.15;
function round2(n){ return Math.round((n + Number.EPSILON) * 100) / 100; }
function lineAmounts(qty, price){
  const q = Number(qty) || 0, p = Number(price) || 0;
  const sub = round2(q * p);
  const vat = round2(sub * VAT_RATE);
  return { sub, vat, total: round2(sub + vat) };
}
function money(n){ return Number(n || 0).toLocaleString("en-US", { minimumFractionDigits:2, maximumFractionDigits:2 }); }
const STATUS_ICON = { "يعمل":"🟢", "متوقف":"🔴", "تحت الصيانة":"🟠", "مفتوح":"🟡", "سكراب":"⚫" };
function numOrNull(v){
  if(v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return isFinite(n) ? n : null;
}
// يحذف بادئة eq من رمز المعدة (للعرض خارج صفحة المعدات)
function stripEq(v){ return String(v ?? "").replace(/^\s*eq[-_\s]*/i, ""); }

function computeKPI(list){
  const total = list.length;
  const completed = list.filter(w => w.status === "مكتمل");
  const completionRate = total ? Math.round(completed.length/total*100) : 0;
  const durations = completed
    .filter(w => w.opened_at && w.closed_at)
    .map(w => (new Date(w.closed_at) - new Date(w.opened_at)) / 86400000)
    .filter(d => isFinite(d) && d >= 0);
  const avgDays = durations.length ? (durations.reduce((a,b)=>a+b,0)/durations.length).toFixed(1) : null;
  return { total, completedCount:completed.length, openCount: total - completed.length, completionRate, avgDays };
}

// ---- طلبات الشراء: مدة الطلب القصوى 3 أشهر ----
function prInfo(pr){
  const start = pr.request_date || (pr.last_modified_at ? String(pr.last_modified_at).slice(0,10) : null);
  if(!start) return null;
  const s = new Date(start);
  if(isNaN(s.getTime())) return null;
  const expiry = new Date(s.getTime());
  expiry.setMonth(expiry.getMonth() + 3);
  const daysLeft = Math.ceil((expiry.getTime() - Date.now()) / 86400000);
  return { start, expiry, daysLeft };
}
function prAlertLevel(pr){
  if(PR_CLOSED.includes(pr.status)) return null;
  const i = prInfo(pr);
  if(!i) return null;
  if(i.daysLeft < 0) return "expired";
  if(i.daysLeft <= 14) return "soon";
  return null;
}
function prExpiryText(pr){
  if(PR_CLOSED.includes(pr.status)) return "—";
  const i = prInfo(pr);
  if(!i) return "—";
  return i.daysLeft < 0 ? `منتهي منذ ${-i.daysLeft} يوم` : `${i.daysLeft} يوم`;
}

// ---- كتالوج القطع (مشتق من الطلبات والمشتريات) ----
function buildCatalog(spareparts, purchaserequests, invoiceMap){
  const map = {};
  const norm = s => String(s || "").trim().toLowerCase();
  const get = (name) => {
    const k = norm(name);
    if(!k) return null;
    if(!map[k]) map[k] = { key:k, part_name:String(name).trim(), part_no:"", brand:"", country:"", requests:[], purchases:[], equipment:new Set(), last_price:null, last_price_date:"" };
    return map[k];
  };
  purchaserequests.forEach(r => {
    const c = get(r.part_name); if(!c) return;
    c.requests.push(r);
    if(r.part_no) c.part_no = r.part_no;
    if(r.equipment_id) c.equipment.add(r.equipment_id);
  });
  spareparts.forEach(p => {
    const c = get(p.part_name); if(!c) return;
    c.purchases.push(p);
    if(p.part_no) c.part_no = p.part_no;
    if(p.brand) c.brand = p.brand;
    if(p.country) c.country = p.country;
    if(p.equipment_id) c.equipment.add(p.equipment_id);
    const inv = invoiceMap[p.invoice_id];
    const d = p.received_date || (inv && inv.date) || "";
    if(numOrNull(p.price) !== null && (c.last_price === null || d >= c.last_price_date)){ c.last_price = p.price; c.last_price_date = d; }
  });
  return Object.values(map).map(c => ({
    ...c,
    equipment: Array.from(c.equipment),
    request_count: c.requests.length,
    total_qty: c.purchases.reduce((s,p) => s + (Number(p.qty)||0), 0),
  })).sort((a,b) => a.part_name.localeCompare(b.part_name, "ar"));
}

// ---- الصيانة التنبؤية ----
const READING_PARAMS = ["ساعات التشغيل","عداد المسافة (كم)","درجة حرارة المحرك (°C)","ضغط زيت المحرك (bar)","الاهتزاز (mm/s)","ضغط النظام الهيدروليكي (bar)","درجة حرارة الزيت الهيدروليكي (°C)","تيار المحرك (A)","جزيئات الزيت (ppm)","سُمك البطانات (mm)"];
const DIR_PAIRS = [{ value:"high", label:"ارتفاع القيمة = خطر" }, { value:"low", label:"انخفاض القيمة = خطر" }];
const LEVEL_LABEL = { high:"مرتفع", mid:"متوسط", low:"منخفض" };

function analyzeSeries(rs){
  const pts = rs
    .map(r => ({ t:new Date(r.date).getTime()/86400000, v:numOrNull(r.value), r }))
    .filter(p => isFinite(p.t) && p.v !== null)
    .sort((a,b) => a.t - b.t);
  if(!pts.length) return null;
  const last = pts[pts.length-1];
  const warn = numOrNull(last.r.warn_limit), crit = numOrNull(last.r.crit_limit);
  const low = last.r.direction === "low";
  const beyond = (v, lim) => lim === null ? false : (low ? v <= lim : v >= lim);
  const level = beyond(last.v, crit) ? 2 : beyond(last.v, warn) ? 1 : 0;
  let slope = null;
  const recent = pts.slice(-10);
  if(recent.length >= 3){
    const x0 = recent[0].t, n = recent.length;
    const xs = recent.map(p => p.t - x0), ys = recent.map(p => p.v);
    const mx = xs.reduce((a,b)=>a+b,0)/n, my = ys.reduce((a,b)=>a+b,0)/n;
    const den = xs.reduce((s,x)=> s + (x-mx)*(x-mx), 0);
    if(den > 0) slope = xs.reduce((s,x,i)=> s + (x-mx)*(ys[i]-my), 0) / den;
  }
  const limitUsed = crit !== null ? crit : warn;
  let predicted = null, daysFromNow = null;
  if(slope !== null && slope !== 0 && limitUsed !== null && !beyond(last.v, limitUsed)){
    const towards = low ? slope < 0 : slope > 0;
    if(towards){
      const d = (limitUsed - last.v) / slope;
      if(d >= 0 && isFinite(d)){
        predicted = new Date((last.t + d) * 86400000);
        daysFromNow = Math.max(0, (predicted.getTime() - Date.now()) / 86400000);
      }
    }
  }
  return { n:pts.length, last:last.v, lastDate:last.r.date, warn, crit, low, level, slope, limitUsed, predicted, daysFromNow };
}

function buildSeriesList(list){
  const seriesMap = {};
  list.forEach(r => {
    if(!r.equipment_id || !r.parameter) return;
    const k = r.equipment_id + "||" + r.parameter;
    (seriesMap[k] = seriesMap[k] || []).push(r);
  });
  return Object.entries(seriesMap).map(([k,rs]) => {
    const a = analyzeSeries(rs);
    if(!a) return null;
    const idx = k.indexOf("||");
    return { eid:k.slice(0,idx), param:k.slice(idx+2), ...a };
  }).filter(Boolean);
}

function failureStats(eqId, wos){
  const now = Date.now();
  const fails = wos
    .filter(w => w.equipment_id === eqId && w.opened_at && !/وقائ/.test(String(w.type || "")))
    .map(w => ({ ...w, _t:new Date(w.opened_at).getTime() }))
    .filter(w => isFinite(w._t))
    .sort((a,b) => a._t - b._t);
  const f90 = fails.filter(w => (now - w._t)/86400000 <= 90).length;
  let mtbf = null;
  if(fails.length >= 2){
    const gaps = [];
    for(let i=1;i<fails.length;i++) gaps.push((fails[i]._t - fails[i-1]._t)/86400000);
    mtbf = gaps.reduce((a,b)=>a+b,0)/gaps.length;
  }
  const last = fails.length ? fails[fails.length-1] : null;
  const sinceLast = last ? (now - last._t)/86400000 : null;
  const nextExpected = (mtbf !== null && last) ? new Date(last._t + mtbf*86400000) : null;
  const closed = fails.filter(w => w.closed_at && isFinite(new Date(w.closed_at).getTime()));
  const mttr = closed.length ? closed.reduce((s,w) => s + (new Date(w.closed_at).getTime() - w._t)/3600000, 0)/closed.length : null;
  const cats = {};
  fails.forEach(w => { if(w.fault_category) cats[w.fault_category] = (cats[w.fault_category]||0) + 1; });
  const topCat = Object.entries(cats).sort((a,b) => b[1]-a[1])[0] || null;
  return { count:fails.length, f90, mtbf, sinceLast, lastDate: last ? last._t : null, nextExpected, mttr, topCat };
}

function riskScore(fs, ser, eq){
  let score = 0; const reasons = []; const recs = [];
  if(fs.f90 > 0){ score += Math.min(40, fs.f90*10); reasons.push(`${fs.f90} عطل خلال 90 يومًا`); }
  if(fs.mtbf && fs.sinceLast !== null){
    const ratio = fs.sinceLast / fs.mtbf;
    if(ratio >= 1){ score += 30; reasons.push("تجاوز متوسط الفترة بين الأعطال"); recs.push("جدولة صيانة وقائية عاجلة وتجهيز قطع الغيار الحرجة"); }
    else if(ratio >= 0.8){ score += 20; reasons.push("اقترب من موعد العطل المتوقع"); recs.push("جدولة فحص وقائي خلال أسبوع"); }
  }
  const worst = ser.reduce((m,s) => Math.max(m, s.level), 0);
  if(worst === 2){ score += 30; reasons.push("قراءة حالة في المنطقة الحرجة"); recs.unshift("فحص فوري وإصدار أمر عمل تصحيحي"); }
  else if(worst === 1){ score += 15; reasons.push("قراءة تجاوزت حد التحذير"); recs.push("زيادة وتيرة المراقبة"); }
  const soon = ser.filter(s => s.daysFromNow !== null && s.daysFromNow <= 30);
  if(soon.length){
    score += 15;
    const m = Math.min(...soon.map(s => s.daysFromNow));
    reasons.push(`الاتجاه يشير لبلوغ الحد خلال ${Math.round(m)} يومًا`);
    recs.push("التدخل قبل بلوغ الحد المتوقع");
  }
  const year = Number(eq.purchaseYear);
  if(year > 1950){
    const age = new Date().getFullYear() - year;
    if(age >= 10){ score += 10; reasons.push(`عمر المعدة ${age} سنة`); }
    else if(age >= 5){ score += 5; }
  }
  if(fs.topCat && fs.topCat[1] >= 3) recs.push(`تحليل السبب الجذري للعطل المتكرر (${fs.topCat[0]})`);
  score = Math.min(100, score);
  const level = score >= 60 ? "high" : score >= 30 ? "mid" : "low";
  if(!recs.length) recs.push(score >= 30 ? "متابعة وزيادة وتيرة الفحص" : "الاستمرار على الجدول الوقائي الحالي");
  return { score, level, reasons, recs, worst };
}

// قرار المالك 2026-12-09: الحذف لمدير الصيانة فقط (تطبيق في الواجهة؛ الخادم لا يفرضه بعد)
const DELETE_ROLE = "مدير الصيانة";
let PENDING_INV = null;
function uid(prefix){ return prefix + "-" + Math.random().toString(36).slice(2,9).toUpperCase(); }

function distinctValues(list, key){
  const s = new Set();
  list.forEach(it => { if(it[key]) s.add(it[key]); });
  return Array.from(s);
}

function escHtml(s){
  return String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function cellText(c, row){
  const v = c.text ? c.text(row) : row[c.key];
  return v === undefined || v === null ? "" : v;
}

function safeCsvCell(v){
  const t = String(v === undefined || v === null ? "" : v);
  return typeof v === "string" && /^[\s\u0000-\u001F\u007F-\u009F]*[=+\-@＝＋－＠]/.test(t) ? "'" + t : t;
}
function toCSV(columns, rows){
  const header = columns.map(c => '"' + String(safeCsvCell(c.label)).replace(/"/g,'""') + '"').join(",");
  const lines = rows.map(row =>
    columns.map(c => '"' + String(safeCsvCell(cellText(c,row))).replace(/"/g,'""') + '"').join(",")
  );
  return "﻿" + [header, ...lines].join("\r\n");
}

function downloadCSV(filename, csvContent){
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function printTable(title, columns, rows){
  const win = window.open("", "_blank");
  if(!win) return;
  const headRow = columns.map(c => `<th>${escHtml(c.label)}</th>`).join("");
  const bodyRows = rows.map(row =>
    `<tr>${columns.map(c => `<td>${escHtml(cellText(c,row))}</td>`).join("")}</tr>`
  ).join("");
  win.document.write(`
    <!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8">
    <title>${escHtml(title)}</title>
    <style>
      body{ font-family:Tahoma,Arial,sans-serif; padding:20px; direction:rtl; }
      h2{ margin-bottom:4px; }
      .meta{ color:#666; font-size:12px; margin-bottom:16px; }
      table{ width:100%; border-collapse:collapse; font-size:12px; }
      th,td{ border:1px solid #999; padding:6px 8px; text-align:right; }
      th{ background:#eee; }
    </style></head><body>
    <h2>${escHtml(title)}</h2>
    <div class="meta">تاريخ الطباعة: ${new Date().toLocaleString("en-US")} — عدد السجلات: ${rows.length}</div>
    <table><thead><tr>${headRow}</tr></thead><tbody>${bodyRows}</tbody></table>
    <script>window.onload = function(){ window.print(); }<\/script>
    </body></html>
  `);
  win.document.close();
}

function compressImage(file, maxDim, quality){
  maxDim = maxDim || 1000; quality = quality || 0.7;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        if(w > maxDim || h > maxDim){
          if(w > h){ h = Math.round(h * maxDim / w); w = maxDim; }
          else { w = Math.round(w * maxDim / h); h = maxDim; }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}


// ---- دمج معدات من ملف: يضيف الناقص فقط ولا يغيّر أي قيمة موجودة (يملأ الفراغ ويصلح الحروف التالفة فقط) ----
function MergeEquipmentPanel({ equipment, sites, setEquipment, setSites, onLog }){
  const [open,setOpen] = useState(false);
  const [plan,setPlan] = useState(null);
  const [status,setStatus] = useState("");
  const [busy,setBusy] = useState(false);
  const nk = (v) => stripEq(String(v ?? "")).replace(/^022-/,"").trim().toUpperCase();
  const bad = (v) => typeof v === "string" && v.indexOf("�") !== -1;
  const empty = (v) => v === undefined || v === null || v === "";

  const buildPlan = (data) => {
    const siteList = sites.map(x => ({ ...x }));
    const siteName = (x) => String(x.site_name || x.name || "").trim();
    const siteIdFor = {};
    const newSites = [];
    for(const sp of (data.sites || [])){
      const names = [sp.site_name, ...(sp.aliases || [])].map(x => String(x).trim().toLowerCase());
      let found = sp.site_id ? siteList.find(x => String(x.site_id) === String(sp.site_id)) : null;
      if(!found) found = siteList.find(x => names.includes(siteName(x).toLowerCase()));
      if(found){ siteIdFor[sp.site_name] = found.site_id; }
      else {
        const rec = { site_id: sp.site_id || uid("site"), site_name: sp.site_name };
        siteList.push(rec); newSites.push(rec); siteIdFor[sp.site_name] = rec.site_id;
      }
    }
    const byName = {};
    equipment.forEach((e,i) => { byName[nk(e.name || e.equipment_id)] = i; });
    const next = equipment.map(e => ({ ...e }));
    const added = []; let filled = 0, fixed = 0, touched = 0;
    const stamp = { last_modified_by: "استيراد الأصول", last_modified_at: new Date().toISOString() };
    for(const r of (data.equipment || [])){
      const key = nk(r.name);
      if(!key) continue;
      const idx = byName[key];
      if(idx === undefined){
        const rec = { ...r, site_id: siteIdFor[r.site_name] || "", ...stamp };
        delete rec.site_name;
        next.push(rec); byName[key] = next.length - 1; added.push(rec);
      } else {
        const cur = next[idx]; let changed = false;
        for(const f of ["desc","type","model","plate","purchaseYear","purchaseValue","asset_no","barcode"]){
          if(empty(cur[f]) && !empty(r[f])){ cur[f] = r[f]; filled++; changed = true; }
          else if(bad(cur[f]) && !empty(r[f])){ cur[f] = r[f]; fixed++; changed = true; }
        }
        // حذف البادئة 022- من الرمز المعروض (المعرّف الداخلي equipment_id لا يتغير حتى لا تنكسر الروابط)
        for(const f of ["name","barcode"]){
          if(typeof cur[f] === "string" && /^\s*022-/.test(cur[f])){ cur[f] = cur[f].replace(/^\s*022-/,""); fixed++; changed = true; }
        }
        if(bad(cur.status)){ cur.status = "يعمل"; fixed++; changed = true; }
        if(bad(cur.condition)){ cur.condition = "غير محدد"; fixed++; changed = true; }
        if(bad(cur.last_modified_by)){ cur.last_modified_by = "حمزة السفياني"; fixed++; changed = true; }
        if(changed) touched++;
      }
    }
    const perSite = {};
    added.forEach(a => { const n = (siteList.find(x => String(x.site_id) === String(a.site_id)) || {}).site_name || "؟"; perSite[n] = (perSite[n] || 0) + 1; });
    return { next, siteList, newSites, added, filled, fixed, touched, perSite, total: next.length };
  };

  const onFile = async (e) => {
    setStatus(""); setPlan(null);
    const f = e.target.files && e.target.files[0];
    if(!f) return;
    try{
      const data = JSON.parse(await f.text());
      if(!Array.isArray(data.equipment)) throw new Error("الملف لا يحتوي قائمة معدات");
      setPlan(buildPlan(data));
    }catch(err){ setStatus("تعذر قراءة الملف: " + (err && err.message ? err.message : err)); }
  };

  const apply = async () => {
    if(!plan) return;
    setBusy(true); setStatus("");
    try{
      if(plan.newSites.length){ await saveList("sites", plan.siteList); setSites(plan.siteList); }
      await saveList("equipment", plan.next); setEquipment(plan.next);
      onLog("دمج معدات", "equipment", `+${plan.added.length}`);
      setStatus(`تم الدمج ✓ أُضيفت ${plan.added.length} معدة وأصبح الإجمالي ${plan.total}.`);
      setPlan(null);
    }catch(err){ setStatus("لم يتم الدمج: " + (err && err.message ? err.message : err)); }
    setBusy(false);
  };

  if(!open) return (
    <div style={{ marginBottom:10 }}>
      <button type="button" className="icon-btn" onClick={()=>setOpen(true)}>📥 دمج معدات من ملف (إضافة الناقص فقط)</button>
    </div>
  );
  return (
    <div className="card" style={{ marginBottom:10 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
        <h3 style={{ margin:0 }}>📥 دمج المعدات من الملف</h3>
        <button className="icon-btn" onClick={()=>{ setOpen(false); setPlan(null); }}><IconX size={14}/></button>
      </div>
      <p style={{ fontSize:13, color:"var(--muted)" }}>اختر ملف الدمج (equipment-merge.json). يعرض النظام ملخصًا أولًا ولا يحفظ شيئًا حتى تضغط "تنفيذ الدمج". المعدات الموجودة لا تتغير قيمها، ويُملأ فقط الفارغ ويُصلح التالف.</p>
      <input type="file" accept=".json,application/json" onChange={onFile} />
      {plan && (
        <div style={{ marginTop:10 }}>
          <div><span className="stat"><b>{plan.added.length}</b>معدة جديدة</span>
            <span className="stat"><b>{plan.touched}</b>معدة موجودة سيُكمَّل نقصها ({plan.filled} حقل فارغ، {plan.fixed} تالف)</span>
            <span className="stat"><b>{plan.newSites.length}</b>محطة جديدة</span>
            <span className="stat"><b>{plan.total}</b>الإجمالي بعد الدمج</span></div>
          {plan.newSites.length > 0 && <p style={{ fontSize:13 }}>محطات ستُضاف: {plan.newSites.map(x => x.site_name).join("، ")}</p>}
          <p style={{ fontSize:13 }}>توزيع الجديد: {Object.entries(plan.perSite).map(([k,v]) => `${k} (${v})`).join("، ")}</p>
          <button type="button" className="btn" style={{ width:"auto", padding:"10px 16px" }} disabled={busy} onClick={apply}>{busy ? "جارٍ الحفظ..." : "تنفيذ الدمج"}</button>
        </div>
      )}
      {status && <p className={status.startsWith("تم") ? "ok-msg" : "error"}>{status}</p>}
    </div>
  );
}

function LoadBanner({ text }){
  if(!text) return null;
  return (
    <div className="card" style={{ borderColor:"var(--err)", textAlign:"right" }}>
      <p className="error" style={{ marginTop:0 }}>⚠️ {text}</p>
      <button type="button" className="btn-secondary" onClick={()=>window.location.reload()}>إعادة المحاولة</button>
    </div>
  );
}

function LoginScreen({ onLogin, loadErr, notice }){
  const [username,setUsername] = useState("");
  const [password,setPassword] = useState("");
  const [err,setErr] = useState(notice || "");
  const [busy,setBusy] = useState(false);

  const submit = async () => {
    if(busy) return;
    setErr("");
    if(!username.trim() || !password){ setErr("أدخل اسم المستخدم وكلمة المرور"); return; }
    setBusy(true);
    try{
      const r = await fetch(AUTH_FN, { method:"POST", headers:{ "Content-Type":"application/json" }, body: JSON.stringify({ username: username.trim(), password }) });
      if(r.status === 401){ setErr("اسم المستخدم أو كلمة المرور غير صحيحة"); }
      else if(r.status === 429){ setErr("محاولات كثيرة. انتظر عدة دقائق ثم أعد المحاولة."); }
      else if(!r.ok){ setErr("تعذر تسجيل الدخول الآن (" + r.status + "). أعد المحاولة."); }
      else{
        const j = await r.json();
        SESSION_TOKEN = j.token;
        onLogin(j.user);
      }
    }catch{
      setErr("تعذر الاتصال بالخادم. تحقق من الإنترنت وأعد المحاولة.");
    }
    setBusy(false);
  };

  return (
    <div className="login-wrap">
      <div className="logo">🔧</div>
      <h2>نظام صيانة الورشة المركزية</h2>
      <p style={{ color:"var(--muted)" }}>سجّل الدخول للمتابعة</p>
      <LoadBanner text={loadErr} />
      <div className="login-form">
        <div className="field">
          <label>اسم المستخدم</label>
          <input value={username} onChange={e=>setUsername(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter") submit(); }} />
        </div>
        <div className="field">
          <label>كلمة المرور</label>
          <input type="password" value={password} onChange={e=>setPassword(e.target.value)} onKeyDown={e=>{ if(e.key==="Enter") submit(); }} />
        </div>
        {err && <p className="error">خطأ: {err}</p>}
        <button type="button" className="btn" onClick={submit} disabled={busy}>{busy ? "جارٍ الدخول…" : "دخول"}</button>
      </div>
    </div>
  );
}

function ConfirmInline({ text, onYes, onNo }){
  return (
    <div className="card" style={{ borderColor:"var(--err)" }}>
      <p>{text}</p>
      <div className="row-actions">
        <button className="btn-danger" onClick={onYes}>نعم، تأكيد</button>
        <button className="btn-secondary" onClick={onNo}>إلغاء</button>
      </div>
    </div>
  );
}

function Dashboard({ equipmentCount, scrapCount, equipment, workorders, pmplans, purchaserequests, currentUser, sites, siteName, onGoto }){
  const rank = rankOf(currentUser);
  const openWO = workorders.filter(w => w.status !== "مكتمل").length;
  const pendingPR = purchaserequests.filter(p => !PR_CLOSED.includes(p.status)).length;
  const kpi = computeKPI(workorders);

  const alerts = purchaserequests
    .map(p => ({ p, level: prAlertLevel(p), info: prInfo(p) }))
    .filter(a => a.level)
    .sort((a,b) => a.info.daysLeft - b.info.daysLeft);
  const expiredCount = alerts.filter(a => a.level === "expired").length;

  return (
    <div>
      {alerts.length > 0 && (
        <div className="card" style={{ borderColor: expiredCount ? "var(--err)" : "var(--accent)" }}>
          <div className="topbar" style={{ marginBottom:6 }}>
            <h3 style={{ margin:0 }}>⚠️ تنبيهات طلبات الشراء ({alerts.length})</h3>
            <button className="btn-secondary" onClick={()=>onGoto("pr")}>فتح طلبات الشراء</button>
          </div>
          <div className="hint" style={{ marginBottom:6 }}>أقصى مدة للطلب 3 أشهر من تاريخ الطلب، وبعدها يُلغى. {expiredCount ? `منتهي: ${expiredCount}` : ""}</div>
          {alerts.slice(0,10).map(({ p, level, info }) => (
            <div className="alert-row" key={p.pr_id}>
              <span><b>{p.part_name || "—"}</b>{p.po_number ? <span style={{ color:"var(--muted)" }}> (P.O {p.po_number})</span> : null}</span>
              <span style={{ color:"var(--muted)" }}>{info.start}</span>
              <span className={`badge ${level === "expired" ? "high" : "mid"}`}>
                {level === "expired" ? `انتهت المدة منذ ${-info.daysLeft} يوم — يُلغى` : `تنتهي خلال ${info.daysLeft} يوم`}
              </span>
            </div>
          ))}
          {alerts.length > 10 && <div className="hint">و {alerts.length - 10} طلبات أخرى...</div>}
        </div>
      )}

      <div className="card">
        <h3>نظرة عامة</h3>
        <div>
          <span className="stat"><b>{equipmentCount}</b>معدات</span>
          <span className="stat"><b>{openWO}</b>أوامر عمل مفتوحة</span>
          <span className="stat"><b>{pmplans.length}</b>خطط صيانة وقائية</span>
          <span className="stat"><b>{pendingPR}</b>طلبات شراء معلقة</span>
          {scrapCount > 0 && <span className="stat"><b>{scrapCount}</b>معدات سكراب</span>}
        </div>
      </div>

      <div className="card">
        <h3>مؤشرات الأداء {rank < 3 ? "(محطتي)" : "(عام لكل المحطات)"}</h3>
        <div>
          <span className="stat"><b>{kpi.completionRate}%</b>نسبة إنجاز أوامر العمل</span>
          <span className="stat"><b>{kpi.completedCount}</b>أوامر مكتملة</span>
          <span className="stat"><b>{kpi.openCount}</b>أوامر مفتوحة</span>
          <span className="stat"><b>{kpi.avgDays !== null ? kpi.avgDays : "—"}</b>متوسط أيام الإغلاق</span>
        </div>
      </div>

      {rank >= 3 && sites.length > 0 && (
        <div className="card">
          <h3>مؤشرات الأداء حسب المحطة</h3>
          <div style={{ overflowX:"auto" }}>
            <table>
              <thead><tr>
                <th>المحطة</th><th>معدات</th><th>أوامر عمل</th><th>نسبة الإنجاز</th><th>متوسط أيام الإغلاق</th>
              </tr></thead>
              <tbody>
                {sites.map(s => {
                  const siteEquip = equipment.filter(e => String(e.site_id) === String(s.site_id));
                  const siteEqIds = new Set(siteEquip.map(e => e.equipment_id));
                  const siteWO = workorders.filter(w => siteEqIds.has(w.equipment_id));
                  const sKpi = computeKPI(siteWO);
                  return (
                    <tr key={s.site_id}>
                      <td>{siteName(s.site_id)}</td>
                      <td>{siteEquip.filter(e => e.status !== "سكراب").length}</td>
                      <td>{sKpi.total}</td>
                      <td>{sKpi.completionRate}%</td>
                      <td>{sKpi.avgDays !== null ? sKpi.avgDays : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function GenericTable({ title, items, columns, onAdd=()=>{}, onEdit=()=>{}, onDelete=()=>{}, canEdit, canDelete=false, idField, canExport, dateField, resolveSite, sitePairs, addLabel, extraActions, exportColumns }){
  const [confirmId,setConfirmId] = useState(null);
  const [q,setQ] = useState("");
  const [dateFrom,setDateFrom] = useState("");
  const [dateTo,setDateTo] = useState("");
  const [siteFilter,setSiteFilter] = useState("");

  let filtered = q.trim()
    ? items.filter(it => columns.some(c => String(cellText(c,it)).toLowerCase().includes(q.toLowerCase())))
    : items;

  if(dateField && dateFrom){
    filtered = filtered.filter(it => it[dateField] && String(it[dateField]).slice(0,10) >= dateFrom);
  }
  if(dateField && dateTo){
    filtered = filtered.filter(it => it[dateField] && String(it[dateField]).slice(0,10) <= dateTo);
  }
  if(resolveSite && siteFilter){
    filtered = filtered.filter(it => String(resolveSite(it)) === String(siteFilter));
  }

  const showActions = !!canEdit || !!extraActions;
  const doExport = () => downloadCSV(`${title}.csv`, toCSV(exportColumns || columns, filtered));
  const doPrint = () => printTable(title, columns, filtered);

  return (
    <div className="card">
      <div className="topbar">
        <h3>{title} ({items.length})</h3>
        {canEdit && <button className="btn-secondary" onClick={onAdd}><IconPlus size={13}/> {addLabel || "إضافة"}</button>}
      </div>
      <div className="search-box">
        <input placeholder="بحث..." value={q} onChange={e=>setQ(e.target.value)} />
      </div>
      {canExport && (
        <div className="card" style={{ background:"var(--surface-2)", padding:10, marginBottom:10 }}>
          <div style={{ display:"flex", gap:8, flexWrap:"wrap", alignItems:"flex-end" }}>
            {dateField && (
              <React.Fragment>
                <div className="field" style={{ margin:0, minWidth:130 }}>
                  <label>من تاريخ</label>
                  <input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} />
                </div>
                <div className="field" style={{ margin:0, minWidth:130 }}>
                  <label>إلى تاريخ</label>
                  <input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)} />
                </div>
              </React.Fragment>
            )}
            {resolveSite && (
              <div className="field" style={{ margin:0, minWidth:150 }}>
                <label>المحطة</label>
                <select value={siteFilter} onChange={e=>setSiteFilter(e.target.value)}>
                  <option value="">كل المحطات</option>
                  {sitePairs.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            )}
            <button className="btn-secondary" onClick={doExport}>تصدير Excel (كل البيانات)</button>
            <button className="btn-secondary" onClick={doPrint}>🖨️ طباعة</button>
          </div>
        </div>
      )}
      <div style={{ overflowX:"auto" }}>
        <table>
          <thead><tr>
            {columns.map(c => <th key={c.key}>{c.label}</th>)}
            {showActions && <th>إجراءات</th>}
          </tr></thead>
          <tbody>
            {filtered.map(item => (
              <tr key={item[idField]}>
                {columns.map(c => <td key={c.key}>{c.render ? c.render(item) : String(item[c.key] ?? "")}</td>)}
                {showActions && (
                  <td>
                    <div className="row-actions">
                      {extraActions && extraActions(item)}
                      {canEdit && <button className="icon-btn" onClick={()=>onEdit(item)}>تعديل</button>}
                      {canEdit && canDelete && <button className="btn-danger" onClick={()=>setConfirmId(item[idField])}>حذف</button>}
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={columns.length + (showActions ? 1 : 0)} style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد بيانات</td></tr>}
          </tbody>
        </table>
      </div>
      {confirmId && (
        <ConfirmInline text="هل أنت متأكد من الحذف؟" onYes={()=>{ onDelete(confirmId); setConfirmId(null); }} onNo={()=>setConfirmId(null)} />
      )}
    </div>
  );
}

// حقل بحث + قائمة منسدلة: اكتب حرفًا لتصفية القائمة ثم اختر منها
function SearchSelect({ value, options, onChange, fallbackLabel }){
  const [q,setQ] = useState("");
  const qq = q.trim().toLowerCase();
  const filtered = qq
    ? options.filter(o => String(o.label).toLowerCase().includes(qq) || String(o.value).toLowerCase().includes(qq))
    : options;
  const known = options.some(o => String(o.value) === String(value));
  return (
    <div>
      <input placeholder="اكتب للبحث..." value={q} onChange={e=>setQ(e.target.value)} />
      <select value={value || ""} onChange={e=>onChange(e.target.value)}
        size={qq ? Math.min(6, Math.max(2, filtered.length + 1)) : 1} style={{ marginTop:6 }}>
        <option value="">— اختر —</option>
        {value && !known && <option value={value}>{fallbackLabel ? fallbackLabel(value) : value}</option>}
        {filtered.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {qq && filtered.length === 0 && <div className="hint">لا توجد نتائج مطابقة</div>}
    </div>
  );
}

function EditModal({ title, fields, values, onChange, onSave, onClose, error }){
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <div className="topbar"><h3>{title}</h3><button className="icon-btn" onClick={onClose}><IconX size={14}/></button></div>
        {fields.map(f => (
          <div className="field" key={f.key}>
            <label>{f.label}</label>

            {f.type === "select" && (
              <select value={values[f.key] || ""} onChange={e=>onChange(f.key, e.target.value)}>
                <option value="">اختر</option>
                {(f.optionPairs || (f.options||[]).map(o=>({value:o,label:o}))).map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            )}

            {f.type === "search" && (
              <SearchSelect value={values[f.key] || ""} options={f.optionPairs || []} fallbackLabel={f.fallbackLabel}
                onChange={v=>onChange(f.key, v)} />
            )}

            {f.type === "combo" && (
              <div>
                <select value={values[f.key] || ""} onChange={e=>onChange(f.key, e.target.value)} style={{ marginBottom:6 }}>
                  <option value="">— اختر من القائمة —</option>
                  {(f.optionPairs || (f.options||[]).map(o=>({value:o,label:o}))).map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <input list={`dl-${f.key}`} placeholder="أو اكتب للبحث السريع..." value={values[f.key] || ""} onChange={e=>onChange(f.key, e.target.value)} />
                <datalist id={`dl-${f.key}`}>
                  {(f.optionPairs || (f.options||[]).map(o=>({value:o,label:o}))).map(o => (
                    <option key={o.value} value={o.value} label={o.label !== o.value ? o.label : undefined} />
                  ))}
                </datalist>
                <div className="hint">اختر من القائمة المنسدلة أعلاه، أو اكتب حرفًا للبحث السريع في الحقل تحتها</div>
              </div>
            )}

            {(!f.type || f.type === "text" || f.type === "number" || f.type === "date" || f.type === "password") && (
              <input type={f.type || "text"} autoComplete={f.type === "password" ? "new-password" : undefined} placeholder={f.placeholder || ""} value={values[f.key] || ""} onChange={e=>onChange(f.key, e.target.value)} />
            )}

            {f.extra && f.extra(values)}
          </div>
        ))}
        {error && <p className="error">{error}</p>}
        <button type="button" className="btn" onClick={onSave}>حفظ</button>
      </div>
    </div>
  );
}

function SectionTable({ title, storageKey, idField, idPrefix, data, setData, canEdit, fieldsDef, columns, defaultsOnAdd, currentUser, onLog, canExport, dateField, resolveSite, sitePairs, onBeforeSave, onAfterSave, viewFilter, extraActions, prefill, onPrefillUsed, validate, addLabel, exportColumns }){
  const [modal,setModal] = useState(null);
  const [err,setErr] = useState("");

  useEffect(() => {
    if(prefill){ setErr(""); setModal(prefill); if(onPrefillUsed) onPrefillUsed(); }
  }, [prefill]);

  // العرض يُفلتر حسب المحطة، أما الحفظ فيتم دائمًا على القائمة الكاملة
  const items = viewFilter ? data.filter(viewFilter) : data;

  const canDeleteRecords = !!currentUser && currentUser.role_name === DELETE_ROLE;
  const getDefaults = () => typeof defaultsOnAdd === "function" ? defaultsOnAdd() : (defaultsOnAdd || {});

  const save = async () => {
    setErr("");
    if(validate){ const m = validate(modal); if(m){ setErr(m); return; } }
    try{
      let record = { ...modal };
      const isNew = !record[idField];
      if(isNew){ record = { ...getDefaults(), ...record, [idField]: uid(idPrefix) }; }
      if(typeof onBeforeSave === "function"){ record = onBeforeSave(record, isNew) || record; }
      record.last_modified_by = currentUser.full_name;
      record.last_modified_at = new Date().toISOString();

      const next = isNew ? [...data, record] : data.map(d => d[idField] === record[idField] ? record : d);
      await saveList(storageKey, next);
      setData(next);
      if(onLog) onLog(isNew ? "إضافة" : "تعديل", storageKey, record[idField]);
      if(onAfterSave) await onAfterSave(record, isNew);
      setModal(null);
    }catch(e){
      setErr("تعذر الحفظ: " + (e && e.message ? e.message : String(e)));
    }
  };
  const del = async (id) => {
    if(!canDeleteRecords){ alert("الحذف متاح لمدير الصيانة فقط."); return; }
    try{
      const next = data.filter(d => d[idField] !== id);
      await saveList(storageKey, next);
      setData(next);
      if(onLog) onLog("حذف", storageKey, id);
    }catch(e){
      alert("تعذر الحذف: " + (e && e.message ? e.message : String(e)));
    }
  };

  return (
    <div>
      <GenericTable title={title} items={items} columns={columns} canEdit={canEdit} canDelete={canDeleteRecords} idField={idField}
        canExport={canExport} dateField={dateField} resolveSite={resolveSite} sitePairs={sitePairs}
        addLabel={addLabel} extraActions={extraActions} exportColumns={exportColumns}
        onAdd={()=>{ setErr(""); setModal({ ...Object.fromEntries(fieldsDef.map(f=>[f.key,""])), ...getDefaults() }); }}
        onEdit={(item)=>{ setErr(""); setModal(item); }} onDelete={del} />
      {modal && (
        <EditModal title={modal[idField] ? "تعديل" : "إضافة"} fields={fieldsDef} error={err}
          values={modal} onChange={(k,v)=>setModal({...modal,[k]:v})} onSave={save} onClose={()=>{ setModal(null); setErr(""); }} />
      )}
    </div>
  );
}

// ---- نافذة فاتورة واحدة بعدة قطع ----
function InvoiceModal({ onClose, onSave, equipmentOptionPairs, eqText, partNames, brands, countries, sitePairs, showSite, defaultSite }){
  const blankLine = (eq) => ({ part_name:"", part_no:"", qty:"", price:"", brand:"", country:"", equipment_id:eq || "" });
  const [inv,setInv] = useState({ invoice_no:"", supplier:"", date:todayStr(), image:"", site_id:defaultSite || "", equipment_id:"" });
  const [lines,setLines] = useState([blankLine("")]);
  const [err,setErr] = useState("");
  const [busy,setBusy] = useState(false);

  const setLine = (i,k,v) => setLines(lines.map((l,idx) => idx === i ? { ...l, [k]:v } : l));
  const setDefaultEq = (v) => {
    setInv({ ...inv, equipment_id:v });
    setLines(lines.map(l => l.equipment_id ? l : { ...l, equipment_id:v }));
  };
  const totals = lines.reduce((t,l) => {
    const a = lineAmounts(l.qty, l.price);
    return { sub:t.sub + a.sub, vat:t.vat + a.vat, total:t.total + a.total };
  }, { sub:0, vat:0, total:0 });
  const validEq = (id) => equipmentOptionPairs.some(o => String(o.value) === String(id));

  const submit = async () => {
    setErr("");
    if(!inv.invoice_no.trim()){ setErr("أدخل رقم الفاتورة"); return; }
    for(let i=0;i<lines.length;i++){
      const l = lines[i];
      const touched = String(l.part_name).trim() || String(l.qty).trim() || String(l.price).trim();
      if(touched && (!String(l.part_name).trim() || !(Number(l.qty) > 0))){
        setErr(`القطعة رقم ${i+1}: الاسم والعدد (أكبر من صفر) مطلوبان`); return;
      }
      if(touched && !validEq(l.equipment_id)){
        setErr(`القطعة رقم ${i+1}: اختر المعدة من القائمة (إجباري)`); return;
      }
    }
    const valid = lines.filter(l => String(l.part_name).trim());
    if(!valid.length){ setErr("أضف قطعة واحدة على الأقل"); return; }
    setBusy(true);
    try{
      await onSave(inv, valid);
      onClose();
    }catch(e){
      setErr("تعذر الحفظ: " + (e && e.message ? e.message : String(e)));
      setBusy(false);
    }
  };

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal wide" onClick={e=>e.stopPropagation()}>
        <div className="topbar"><h3>🧾 فاتورة بعدة قطع</h3><button className="icon-btn" onClick={onClose}><IconX size={14}/></button></div>

        <div className="grid2">
          <div className="field"><label>رقم الفاتورة</label>
            <input value={inv.invoice_no} onChange={e=>setInv({ ...inv, invoice_no:e.target.value })} /></div>
          <div className="field"><label>المورّد</label>
            <input value={inv.supplier} onChange={e=>setInv({ ...inv, supplier:e.target.value })} /></div>
          <div className="field"><label>تاريخ الفاتورة / الاستلام</label>
            <input type="date" value={inv.date} onChange={e=>setInv({ ...inv, date:e.target.value })} /></div>
          {showSite && (
            <div className="field"><label>المحطة</label>
              <select value={inv.site_id} onChange={e=>setInv({ ...inv, site_id:e.target.value })}>
                <option value="">اختر</option>
                {sitePairs.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select></div>
          )}
        </div>
        <div className="field"><label>معدة افتراضية للفاتورة (اختياري — تُطبَّق على كل القطع ويمكن تغييرها لكل قطعة)</label>
          <SearchSelect value={inv.equipment_id} options={equipmentOptionPairs} fallbackLabel={eqText} onChange={setDefaultEq} /></div>
        <datalist id="inv-parts">{partNames.map(n => <option key={n} value={n} />)}</datalist>
        <datalist id="inv-brands">{brands.map(n => <option key={n} value={n} />)}</datalist>
        <datalist id="inv-countries">{countries.map(n => <option key={n} value={n} />)}</datalist>

        <h4 style={{ margin:"6px 0 8px" }}>قطع الفاتورة ({lines.length})</h4>
        {lines.map((l,i) => {
          const a = lineAmounts(l.qty, l.price);
          return (
            <div className="line-box" key={i}>
              <div className="topbar" style={{ marginBottom:6 }}>
                <b style={{ fontSize:13 }}>قطعة {i+1}</b>
                {lines.length > 1 && <button className="icon-btn" onClick={()=>setLines(lines.filter((_,idx)=>idx!==i))}>حذف السطر</button>}
              </div>
              <div className="grid2">
                <div className="field"><label>اسم القطعة</label>
                  <input list="inv-parts" value={l.part_name} onChange={e=>setLine(i,"part_name",e.target.value)} /></div>
                <div className="field"><label>رقم القطعة</label>
                  <input value={l.part_no} onChange={e=>setLine(i,"part_no",e.target.value)} /></div>
                <div className="field"><label>العدد</label>
                  <input type="number" min="0" value={l.qty} onChange={e=>setLine(i,"qty",e.target.value)} /></div>
                <div className="field"><label>سعر الوحدة (قبل الضريبة)</label>
                  <input type="number" min="0" value={l.price} onChange={e=>setLine(i,"price",e.target.value)} /></div>
                <div className="field"><label>الماركة</label>
                  <input list="inv-brands" value={l.brand} onChange={e=>setLine(i,"brand",e.target.value)} /></div>
                <div className="field"><label>بلد الصنع</label>
                  <input list="inv-countries" value={l.country} onChange={e=>setLine(i,"country",e.target.value)} /></div>
              </div>
              {a.sub > 0 && (
                <div className="info" style={{ marginBottom:10 }}>
                  المجموع: <b>{money(a.sub)}</b> — الضريبة {VAT_RATE*100}%: <b>{money(a.vat)}</b> — الإجمالي شامل الضريبة: <b>{money(a.total)}</b>
                </div>
              )}
              <div className="field" style={{ marginBottom:0 }}><label>المعدة (إجباري — من القائمة)</label>
                <SearchSelect value={l.equipment_id} options={equipmentOptionPairs} fallbackLabel={eqText}
                  onChange={v=>setLine(i,"equipment_id",v)} /></div>
            </div>
          );
        })}
        <button type="button" className="btn-secondary" style={{ marginBottom:12 }} onClick={()=>setLines([...lines, blankLine(inv.equipment_id)])}>
          <IconPlus size={13}/> إضافة قطعة أخرى لنفس الفاتورة
        </button>
        <div className="grid3">
          <div className="info"><span>المجموع قبل الضريبة</span>{money(totals.sub)}</div>
          <div className="info"><span>ضريبة القيمة المضافة {VAT_RATE*100}%</span>{money(totals.vat)}</div>
          <div className="info"><span>الإجمالي شامل الضريبة</span><b>{money(totals.total)}</b></div>
        </div>
        {err && <p className="error">{err}</p>}
        <button type="button" className="btn" onClick={submit} disabled={busy}>{busy ? "جارٍ الحفظ..." : "حفظ الفاتورة وكل القطع"}</button>
      </div>
    </div>
  );
}

// ---- نبذة مختصرة عن المعدة (تظهر عند الضغط على رمزها) ----
function EquipmentSummaryModal({ item, workorders, pmplans, spareparts, accessories, transfers, readings, siteName, onClose }){
  const id = item.equipment_id;
  const wos = workorders.filter(w => w.equipment_id === id);
  const openCount = wos.filter(w => w.status !== "مكتمل").length;
  const lastWo = wos.filter(w => w.opened_at).sort((a,b) => String(b.opened_at).localeCompare(String(a.opened_at)))[0];
  const parts = spareparts.filter(p => p.equipment_id === id);
  const partsQty = parts.reduce((s,p) => s + (Number(p.qty)||0), 0);
  const accs = accessories.filter(a => a.equipment_id === id);
  const pmCount = pmplans.filter(p => p.equipment_id === id).length;
  const lastTr = transfers.filter(t => t.equipment_id === id)
    .sort((a,b) => String(b.transfer_date || "").localeCompare(String(a.transfer_date || "")))[0];
  const fs = failureStats(id, workorders);
  const ser = buildSeriesList(readings.filter(r => r.equipment_id === id));
  const risk = riskScore(fs, ser, item);
  const hasData = fs.count > 0 || ser.length > 0;
  const year = Number(item.purchaseYear);
  const age = year > 1950 ? new Date().getFullYear() - year : null;
  const icon = STATUS_ICON[item.status] || "⚪";

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal wide" onClick={e=>e.stopPropagation()}>
        <div className="topbar">
          <h3 style={{ margin:0 }}>{icon} {item.name || id}</h3>
          <button className="icon-btn" onClick={onClose}><IconX size={14}/></button>
        </div>
        <p style={{ color:"var(--muted)", fontSize:13, marginTop:0 }}>{item.desc || "—"}</p>

        <div className="grid3">
          <div className="info"><span>الحالة التشغيلية</span>{icon} {item.status || "—"}</div>
          <div className="info"><span>🛠️ الحالة الفنية</span>{item.condition || "—"}</div>
          <div className="info"><span>المحطة</span>{siteName(item.site_id)}</div>
          <div className="info"><span>النوع</span>{item.type || "—"}</div>
          <div className="info"><span>الموديل / اللوحة</span>{item.model || "—"} / {item.plate || "—"}</div>
          <div className="info"><span>سنة الشراء</span>{item.purchaseYear || "—"}{age !== null ? ` (${age} سنة)` : ""}</div>
        </div>

        <h4 style={{ margin:"6px 0" }}>نظرة سريعة</h4>
        <div style={{ marginBottom:8 }}>
          <span className="stat"><b>{wos.length}</b>أوامر العمل</span>
          <span className="stat"><b style={{ color: openCount ? "var(--err)" : "var(--ok)" }}>{openCount}</b>مفتوحة</span>
          <span className="stat"><b>{fs.f90}</b>أعطال 90 يوم</span>
          <span className="stat"><b>{fs.mtbf !== null ? fs.mtbf.toFixed(0) : "—"}</b>MTBF (يوم)</span>
          <span className="stat">
            <b>{hasData ? <span className={`badge ${risk.level}`}>{LEVEL_LABEL[risk.level]}</span> : "—"}</b>مستوى الخطر
          </span>
        </div>
        <div className="grid2" style={{ gap:8 }}>
          <div className="info"><span>آخر أمر عمل</span>{lastWo ? `${fmtDate(lastWo.opened_at)} — ${lastWo.fault_category ? faultText(lastWo.fault_category) + " — " : ""}${lastWo.description || ""}` : "لا يوجد"}</div>
          <div className="info"><span>الصيانة الوقائية</span>{pmCount} خطة</div>
          <div className="info"><span>قطع غيار مرتبطة</span>{parts.length} بند ({partsQty} قطعة)</div>
          <div className="info"><span>ملحقات مرتبطة</span>{accs.length ? accs.map(a => a.name).join("، ") : "لا يوجد"}</div>
          <div className="info" style={{ gridColumn:"1 / -1" }}><span>آخر تحويل</span>{lastTr ? `${lastTr.transfer_date || ""} — من ${siteName(lastTr.from_site_id)} إلى ${siteName(lastTr.to_site_id)}` : "لا يوجد"}</div>
        </div>
        {hasData && <p className="hint" style={{ marginTop:8 }}>التوصية: {risk.recs.join("؛ ")}</p>}
      </div>
    </div>
  );
}

// ---- صفحة القطعة في الكتالوج ----
function CatalogModal({ part, onClose, onReorder, canEdit, eqText, invoiceMap, showPrice }){
  const reqs = [...part.requests].sort((a,b) => String(b.request_date||"").localeCompare(String(a.request_date||"")));
  const buys = [...part.purchases].sort((a,b) => String(b.received_date||"").localeCompare(String(a.received_date||"")));
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal wide" onClick={e=>e.stopPropagation()}>
        <div className="topbar"><h3>📚 {part.part_name}</h3><button className="icon-btn" onClick={onClose}><IconX size={14}/></button></div>
        <div className="grid3">
          <div className="info"><span>رقم القطعة</span>{part.part_no || "—"}</div>
          <div className="info"><span>الماركة</span>{part.brand || "—"}</div>
          <div className="info"><span>بلد الصنع</span>{part.country || "—"}</div>
          {showPrice && <div className="info"><span>آخر سعر للوحدة</span>{part.last_price !== null ? Number(part.last_price).toLocaleString("en-US") : "—"}</div>}
          <div className="info"><span>إجمالي المشتريات (عدد)</span>{part.total_qty}</div>
          <div className="info"><span>عدد الطلبات</span>{part.request_count}</div>
        </div>
        <div className="info" style={{ marginBottom:12 }}><span>المعدات المرتبطة</span>{part.equipment.length ? part.equipment.map(eqText).join("، ") : "—"}</div>

        <h4 style={{ margin:"8px 0" }}>سجل الطلبات ({reqs.length})</h4>
        <div style={{ overflowX:"auto", marginBottom:12 }}>
          <table>
            <thead><tr><th>التاريخ</th><th>P.O</th><th>الكمية</th><th>الأولوية</th><th>الحالة</th></tr></thead>
            <tbody>
              {reqs.map(r => <tr key={r.pr_id}><td>{r.request_date || "—"}</td><td>{r.po_number || "—"}</td><td>{r.quantity || "—"}</td><td>{r.priority || "—"}</td><td>{r.status || "—"}</td></tr>)}
              {reqs.length === 0 && <tr><td colSpan="5" style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد طلبات</td></tr>}
            </tbody>
          </table>
        </div>

        <h4 style={{ margin:"8px 0" }}>سجل الشراء والاستلام ({buys.length})</h4>
        <div style={{ overflowX:"auto", marginBottom:14 }}>
          <table>
            <thead><tr><th>التاريخ</th><th>العدد</th>{showPrice && <th>سعر الوحدة</th>}<th>الفاتورة</th><th>الماركة</th></tr></thead>
            <tbody>
              {buys.map(p => {
                const inv = invoiceMap[p.invoice_id];
                return <tr key={p.part_id}><td>{p.received_date || (inv && inv.date) || "—"}</td><td>{p.qty || "—"}</td>{showPrice && <td>{p.price || "—"}</td>}<td>{inv ? (inv.invoice_no || inv.invoice_id) : "—"}</td><td>{p.brand || "—"}</td></tr>;
              })}
              {buys.length === 0 && <tr><td colSpan="5" style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد مشتريات مسجلة</td></tr>}
            </tbody>
          </table>
        </div>
        {canEdit && <button type="button" className="btn" onClick={()=>onReorder(part)}>🛒 طلب هذه القطعة مرة أخرى</button>}
      </div>
    </div>
  );
}

// ---- الصيانة التنبؤية ----
function Predictive({ equipment, workorders, readings, setReadings, canEdit, currentUser, onLog, equipmentOptionPairs, eqText, inScope, canExport, exportColumns }){
  const [sub,setSub] = useState("risk");
  const eqList = equipment.filter(e => e.status !== "سكراب");
  const scopedReadings = readings.filter(inScope);

  const seriesList = buildSeriesList(scopedReadings);

  const rows = eqList.map(e => {
    const fs = failureStats(e.equipment_id, workorders);
    const ser = seriesList.filter(s => s.eid === e.equipment_id);
    const risk = riskScore(fs, ser, e);
    const hasData = fs.count > 0 || ser.length > 0;
    return { e, fs, ser, risk, hasData };
  }).sort((a,b) => b.risk.score - a.risk.score);

  const highCount = rows.filter(r => r.risk.level === "high").length;
  const alertCount = seriesList.filter(s => s.level > 0).length;
  const soonCount = rows.filter(r => (r.fs.nextExpected && (r.fs.nextExpected.getTime() - Date.now())/86400000 <= 30) || r.ser.some(s => s.daysFromNow !== null && s.daysFromNow <= 30)).length;
  const noData = rows.filter(r => !r.hasData).length;

  const levelBadge = (lvl) => lvl === 2 ? <span className="badge high">خطر</span> : lvl === 1 ? <span className="badge mid">تحذير</span> : <span className="badge low">طبيعي</span>;

  return (
    <div>
      <div className="tabs">
        <button className={`tab ${sub==="risk"?"active":""}`} onClick={()=>setSub("risk")}>تقييم المخاطر</button>
        <button className={`tab ${sub==="trend"?"active":""}`} onClick={()=>setSub("trend")}>اتجاه القراءات والتنبؤ</button>
        <button className={`tab ${sub==="readings"?"active":""}`} onClick={()=>setSub("readings")}>قراءات الحالة (إدخال)</button>
      </div>

      {sub === "risk" && (
        <div>
          <div className="card">
            <h3>الصيانة التنبؤية — ملخص</h3>
            <div>
              <span className="stat"><b style={{ color:"var(--err)" }}>{highCount}</b>معدات عالية الخطر</span>
              <span className="stat"><b>{alertCount}</b>قراءات في التحذير/الخطر</span>
              <span className="stat"><b>{soonCount}</b>عطل متوقع خلال 30 يومًا</span>
              <span className="stat"><b style={{ color:"var(--muted)" }}>{noData}</b>معدات بلا بيانات كافية</span>
            </div>
            <p className="hint" style={{ marginTop:8 }}>
              يعتمد التقييم على سجل الأعطال (أوامر العمل غير الوقائية): عدد الأعطال خلال 90 يومًا، متوسط الفترة بين الأعطال MTBF (بالأيام التقويمية)،
              متوسط زمن الإصلاح MTTR (بالساعات)، وعلى قراءات الحالة واتجاهها وعمر المعدة. تزداد الدقة كلما زادت البيانات المسجلة.
            </p>
          </div>

          <div className="card">
            <h3>ترتيب المعدات حسب درجة الخطر</h3>
            <div style={{ overflowX:"auto" }}>
              <table>
                <thead><tr>
                  <th>المعدة</th><th>الخطر</th><th>أعطال 90 يوم</th><th>MTBF (يوم)</th><th>MTTR (ساعة)</th>
                  <th>آخر عطل</th><th>العطل المتوقع</th><th>أسباب التقييم</th><th>التوصية</th>
                </tr></thead>
                <tbody>
                  {rows.map(({ e, fs, risk, hasData }) => (
                    <tr key={e.equipment_id}>
                      <td>{eqText(e.equipment_id)}{e.desc ? <div className="hint">{e.desc}</div> : null}</td>
                      <td>{hasData ? <span className={`badge ${risk.level}`}>{LEVEL_LABEL[risk.level]} ({risk.score})</span> : <span style={{ color:"var(--muted)" }}>لا بيانات</span>}</td>
                      <td>{fs.f90}</td>
                      <td>{fs.mtbf !== null ? fs.mtbf.toFixed(0) : "—"}</td>
                      <td>{fs.mttr !== null ? fs.mttr.toFixed(1) : "—"}</td>
                      <td>{fs.lastDate ? fmtDate(fs.lastDate) : "—"}</td>
                      <td>{fs.nextExpected ? fmtDate(fs.nextExpected) : "—"}</td>
                      <td style={{ fontSize:12 }}>{risk.reasons.length ? risk.reasons.join("، ") : "—"}</td>
                      <td style={{ fontSize:12 }}>{hasData ? risk.recs.join("؛ ") : "سجّل أوامر عمل وقراءات حالة لبدء التحليل"}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && <tr><td colSpan="9" style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد معدات</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {sub === "trend" && (
        <div className="card">
          <h3>اتجاه القراءات والتنبؤ ببلوغ الحدود</h3>
          <p className="hint" style={{ marginBottom:8 }}>التنبؤ بالانحدار الخطي لآخر 10 قراءات (يتطلب 3 قراءات على الأقل مع تحديد حد الخطر أو التحذير).</p>
          <div style={{ overflowX:"auto" }}>
            <table>
              <thead><tr>
                <th>المعدة</th><th>المؤشر</th><th>آخر قيمة</th><th>تاريخها</th><th>حد التحذير</th><th>حد الخطر</th><th>الحالة</th><th>الاتجاه (لكل 30 يوم)</th><th>بلوغ الحد المتوقع</th>
              </tr></thead>
              <tbody>
                {[...seriesList].sort((a,b) => (b.level - a.level) || ((a.daysFromNow ?? 1e9) - (b.daysFromNow ?? 1e9))).map(s => (
                  <tr key={s.eid + s.param}>
                    <td>{eqText(s.eid)}</td>
                    <td>{s.param}</td>
                    <td>{s.last}</td>
                    <td>{fmtDate(s.lastDate)}</td>
                    <td>{s.warn !== null ? s.warn : "—"}</td>
                    <td>{s.crit !== null ? s.crit : "—"}</td>
                    <td>{levelBadge(s.level)}</td>
                    <td>{s.slope === null ? "—" : (s.slope*30 > 0 ? "▲ " : s.slope*30 < 0 ? "▼ " : "● ") + Math.abs(s.slope*30).toFixed(2)}</td>
                    <td>{s.predicted ? `${fmtDate(s.predicted)} (بعد ${Math.round(s.daysFromNow)} يوم)` : "—"}</td>
                  </tr>
                ))}
                {seriesList.length === 0 && <tr><td colSpan="9" style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد قراءات — أضفها من تبويب "قراءات الحالة"</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sub === "readings" && (
        <SectionTable title="قراءات الحالة" storageKey="readings" idField="reading_id" idPrefix="RD"
          data={readings} setData={setReadings} viewFilter={inScope} canEdit={canEdit} currentUser={currentUser} onLog={onLog}
          canExport={canExport} exportColumns={exportColumns} dateField="date"
          defaultsOnAdd={() => ({ date: todayStr(), direction:"high" })}
          validate={(m) => {
            if(!m.equipment_id) return "اختر المعدة";
            if(!m.parameter || !String(m.parameter).trim()) return "اختر أو اكتب المؤشر";
            if(numOrNull(m.value) === null) return "أدخل قيمة القراءة";
            if(!m.date) return "أدخل التاريخ";
            return "";
          }}
          columns={[
            { key:"date", label:"التاريخ" },
            { key:"equipment_id", label:"المعدة", render:r=>eqText(r.equipment_id), text:r=>eqText(r.equipment_id) },
            { key:"parameter", label:"المؤشر" },
            { key:"value", label:"القيمة" },
            { key:"warn_limit", label:"حد التحذير" },
            { key:"crit_limit", label:"حد الخطر" },
            { key:"direction", label:"اتجاه الخطر", render:r=> r.direction === "low" ? "انخفاض" : "ارتفاع", text:r=> r.direction === "low" ? "انخفاض" : "ارتفاع" },
          ]}
          fieldsDef={[
            { key:"equipment_id", label:"المعدة", type:"search", optionPairs:equipmentOptionPairs, fallbackLabel:eqText },
            { key:"date", label:"تاريخ القراءة", type:"date" },
            { key:"parameter", label:"المؤشر", type:"combo", options:Array.from(new Set([...READING_PARAMS, ...distinctValues(readings,"parameter")])) },
            { key:"value", label:"القيمة", type:"number" },
            { key:"warn_limit", label:"حد التحذير (اختياري)", type:"number" },
            { key:"crit_limit", label:"حد الخطر (اختياري)", type:"number" },
            { key:"direction", label:"اتجاه الخطر", type:"select", optionPairs:DIR_PAIRS },
            { key:"notes", label:"ملاحظات" },
          ]}
        />
      )}
    </div>
  );
}

function Reports({ equipment, workorders, pmplans, purchaserequests, transfers, users, spareparts, accessories, readings, invoices, sites, activitylog, canExportPrint, isManager, exportSets, invoiceRows }){
  const [copied,setCopied] = useState("");
  const exportAll = async () => {
    setCopied("جارٍ تجهيز النسخة…");
    try{
      const safeUsers = (users || []).map(u => { const { password, password_hash, passwordHash, ...rest } = u || {}; return rest; });
      const keys = Array.from(new Set([...(invoices || []), ...(spareparts || [])].map(r => r && r.image_key).filter(Boolean)));
      const images = {}; const missing = [];
      for(const k of keys){
        try{ const img = await loadImage(k); if(img) images[k] = img; else missing.push(k); }catch{ missing.push(k); }
      }
      const payload = { _meta:{ format:"maintenance-backup", version:2, at:new Date().toISOString(), passwords:"excluded", images:Object.keys(images).length, missing_images:missing.length },
        equipment, workorders, pmplans, purchaserequests, transfers, users:safeUsers, spareparts, accessories, readings, invoices, sites, activitylog:activitylog || [], images };
      const blob = new Blob([JSON.stringify(payload)], { type:"application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "maintenance-backup-" + new Date().toISOString().slice(0,10) + ".json";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setCopied(`تم تنزيل النسخة ✓ (${Object.keys(images).length} صورة${missing.length ? "، تعذر جلب " + missing.length : ""}؛ بدون كلمات المرور)`);
    }catch(e){ setCopied("تعذر تجهيز النسخة: " + (e && e.message ? e.message : e)); }
  };

  const SECTIONS = [
    { title:"المعدات", data:equipment, columns:exportSets.equipment },
    { title:"أوامر العمل", data:workorders, columns:exportSets.workorders },
    { title:"الصيانة الوقائية", data:pmplans, columns:exportSets.pm },
    { title:"طلبات الشراء", data:purchaserequests, columns:exportSets.pr },
    { title:"قطع الغيار", data:spareparts, columns:exportSets.parts },
    { title:"الفواتير", data:invoiceRows, columns:exportSets.invoices },
    { title:"الملحقات", data:accessories, columns:exportSets.accessories },
    { title:"النقل", data:transfers, columns:exportSets.transfers },
    { title:"قراءات الحالة", data:readings, columns:exportSets.readings },
  ];

  return (
    <div>
      {isManager && (
        <div className="card">
          <h3>نسخة احتياطية كاملة</h3>
          <button className="btn-secondary" onClick={exportAll}><IconCopy size={13}/> تصدير نسخة كاملة (نسخ للحافظة)</button>
          {copied && <p className="ok-msg">{copied}</p>}
          <p style={{ color:"var(--muted)", fontSize:13 }}>احتفظ بهذه النسخة أسبوعيًا كخط رجعة إضافي.</p>
        </div>
      )}

      {canExportPrint && (
        <div className="card">
          <h3>تصدير وطباعة حسب القسم (كل البيانات بالحالة الفنية)</h3>
          <p style={{ color:"var(--muted)", fontSize:13, marginBottom:10 }}>لتصفية حسب تاريخ أو محطة معينة، افتح الصفحة المطلوبة مباشرة — خيارات التصفية والتصدير متاحة في أعلى كل صفحة.</p>
          <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
            {SECTIONS.map(s => (
              <div key={s.title} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", borderBottom:"1px solid var(--border)", paddingBottom:8 }}>
                <span>{s.title} ({s.data.length})</span>
                <div className="row-actions">
                  <button className="icon-btn" onClick={()=>downloadCSV(`${s.title}.csv`, toCSV(s.columns, s.data))}>تصدير Excel</button>
                  <button className="icon-btn" onClick={()=>printTable(s.title, s.columns, s.data)}>🖨️ طباعة</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ===================== المستودع وصرف القطع + التنبيهات =====================
const STORE_ROLE_NAME = "أمين المستودع";
const ISSUE_LABELS = { requested:"بانتظار الاعتماد", approved:"معتمد — بانتظار الصرف", rejected:"مرفوض", cancelled:"ملغي", issued:"تم الصرف", closed:"مغلق (بعد الإرجاع)" };
const ISSUE_COLORS = { requested:"#d9a400", approved:"#3a8fd9", rejected:"var(--err)", cancelled:"var(--muted)", issued:"#2f9e5b", closed:"var(--muted)" };
function stockBalances(ledger, issues){
  const b = {};
  const add = (id, q) => { b[id] = (b[id] || 0) + q; };
  (ledger || []).forEach(m => { if(m && typeof m.qty === "number") add(m.item_id, m.qty); });
  (issues || []).forEach(i => (i.lines || []).forEach(l => { add(l.item_id, -(Number(l.issued_qty) || 0)); add(l.item_id, Number(l.returned_qty) || 0); }));
  return b;
}
// op_id: created once per user action (when its form opens / when the button is first pressed) and re-sent unchanged on every retry,
// so a retry after a lost reply is recognised by the server as the same operation and applied once.
const newOp = () => {
  try{ const a = new Uint8Array(10); crypto.getRandomValues(a); return "op-" + Array.from(a, b => b.toString(16).padStart(2, "0")).join(""); }
  catch{ return "op-" + Date.now().toString(36) + Math.random().toString(36).slice(2,12); }
};
function fmtDT(s){ try{ return new Date(s).toLocaleString("ar-SA-u-nu-latn", { dateStyle:"short", timeStyle:"short" }); }catch{ return String(s || ""); } }

const PUSH_FN = "/.netlify/functions/push";
function b64uToBytes(b){ const pad = "=".repeat((4 - b.length % 4) % 4); const raw = atob((b + pad).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, c => c.charCodeAt(0)); }
function PushToggle(){
  const [st,setSt] = useState("loading");
  const [err,setErr] = useState("");
  const supported = typeof navigator !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent || "");
  const standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone;
  const refresh = async () => {
    if(!supported){ setSt(isIOS && !standalone ? "needs-install" : "unsupported"); return; }
    try{
      const r = await fetch(PUSH_FN, { cache:"no-store", headers: authHeaders() });
      const j = r.ok ? await r.json() : null;
      if(!j || !j.enabled){ setSt("disabled"); return; }
      if(Notification.permission === "denied"){ setSt("denied"); return; }
      const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
      setSt(sub && j.subscribed ? "on" : "off");
    }catch{ setSt("unsupported"); }
  };
  useEffect(() => { refresh(); }, []);
  const enable = async () => {
    setErr("");
    try{
      const perm = await Notification.requestPermission();
      if(perm !== "granted"){ setSt(perm === "denied" ? "denied" : "off"); return; }
      const j = await (await fetch(PUSH_FN, { cache:"no-store", headers: authHeaders() })).json();
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if(!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey: b64uToBytes(j.publicKey) });
      const r = await fetch(PUSH_FN, { method:"POST", headers: authHeaders({ "Content-Type":"application/json" }), body: JSON.stringify({ subscription: sub.toJSON() }) });
      if(!r.ok) throw new Error("HTTP " + r.status);
      setSt("on");
    }catch(e){ setErr(e && e.message ? e.message : String(e)); }
  };
  const disable = async () => {
    try{
      const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
      if(sub){ await fetch(PUSH_FN, { method:"POST", headers: authHeaders({ "Content-Type":"application/json" }), body: JSON.stringify({ unsubscribe: sub.endpoint }) }); await sub.unsubscribe(); }
      setSt("off");
    }catch(e){ setErr(e && e.message ? e.message : String(e)); }
  };
  const label = { loading:"…", disabled:"إشعارات الجوال غير مفعّلة على الخادم بعد", unsupported:"هذا المتصفح لا يدعم إشعارات الجوال",
    "needs-install":"في الآيفون: ثبّت النظام أولًا (مشاركة ← إضافة إلى الشاشة الرئيسية) ثم افتحه من الأيقونة لتفعيل الإشعارات", denied:"الإشعارات محجوبة من إعدادات المتصفح لهذا الموقع", on:"إشعارات الجوال مفعّلة على هذا الجهاز", off:"إشعارات الجوال متوقفة على هذا الجهاز" }[st];
  return (
    <div style={{ fontSize:12, padding:"4px 0 8px", color:"var(--muted)" }}>
      <div>{label}</div>
      {st === "off" && <button type="button" className="btn-secondary" style={{ marginTop:4 }} onClick={enable}>تفعيل الإشعارات على هذا الجهاز</button>}
      {st === "on" && <button type="button" className="icon-btn" style={{ marginTop:4 }} onClick={disable}>إيقاف على هذا الجهاز</button>}
      {err && <div style={{ color:"var(--err)" }}>{err}</div>}
    </div>
  );
}

function NotificationBell({ notes, onOpen, onReadAll, me }){
  const [open,setOpen] = useState(false);
  const unread = notes.filter(n => !(n.read_by || []).includes(me));
  return (
    <div style={{ position:"relative" }}>
      <button type="button" className="btn-secondary" aria-label="التنبيهات" onClick={()=>setOpen(!open)}>
        🔔{unread.length > 0 && <span style={{ background:"var(--err)", color:"#fff", borderRadius:10, padding:"0 6px", marginRight:4, fontSize:12 }}>{unread.length}</span>}
      </button>
      {open && (
        <div className="card" style={{ position:"absolute", left:0, top:"110%", width:320, maxHeight:380, overflowY:"auto", zIndex:50, textAlign:"right" }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
            <b>التنبيهات</b>
            {unread.length > 0 && <button type="button" className="icon-btn" onClick={onReadAll}>تعليم الكل كمقروء</button>}
          </div>
          <PushToggle />
          {notes.length === 0 && <div style={{ color:"var(--muted)" }}>لا توجد تنبيهات</div>}
          {notes.slice(0, 30).map(n => {
            const isNew = !(n.read_by || []).includes(me);
            return (
              <div key={n.note_id} onClick={()=>{ setOpen(false); onOpen(n); }} style={{ cursor:"pointer", padding:"8px 6px", borderTop:"1px solid var(--border)", background:isNew ? "var(--surface-2)" : "transparent" }}>
                <div style={{ fontWeight:isNew ? 700 : 400 }}>{n.title}</div>
                <div style={{ fontSize:12, color:"var(--muted)" }}>{n.body}</div>
                <div style={{ fontSize:11, color:"var(--muted)" }}>{fmtDT(n.created_at)}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StockPage({ currentUser, items, ledger, issues, workorders, eqText, siteName, isManager, mySite, onChange, prefillWo, onPrefillUsed, focusIssue }){
  const role = currentUser.role_name;
  const isStore = role === STORE_ROLE_NAME;
  const rank = rankOf(currentUser);
  const canApprove = role === "مهندس صيانة" || role === "مدير الصيانة" || role === "أدمن";
  const canStock = isStore || role === "مدير الصيانة" || role === "أدمن";
  const myWh = currentUser.workshop || "";
  const [whFilter,setWhFilter] = useState(myWh);
  const [sub,setSub] = useState("requests");
  const [msg,setMsg] = useState("");
  const [busy,setBusy] = useState(false);
  const [form,setForm] = useState(null);       // نموذج طلب جديد
  const [act,setAct] = useState(null);         // { id, kind, values, reason }
  const [itemForm,setItemForm] = useState(null);
  const [moveForm,setMoveForm] = useState(null);
  const [filter,setFilter] = useState("active");
  const bal = stockBalances(ledger, issues);
  const itemName = Object.fromEntries(items.map(i => [i.item_id, i.name + (i.unit ? " (" + i.unit + ")" : "")]));
  const whOf = (x) => WORKSHOPS.includes(x && x.warehouse) ? x.warehouse : "الميكانيكا";
  const myItems = items.filter(i => i.active !== false && (isManager || String(i.site_id) === mySite));
  const openWOs = workorders.filter(w => w.status !== "مكتمل");

  useEffect(() => {
    if(prefillWo){ const w = workorders.find(x => x.wo_id === prefillWo); setForm({ wo_id:prefillWo, warehouse: myWh || "الميكانيكا", site_id: w ? (w._site ?? mySite) : mySite, lines:[{ item_id:"", qty:"" }], note:"", op_id:newOp() }); setSub("requests"); onPrefillUsed(); }
  }, [prefillWo]);

  const run = async (fn) => {
    setBusy(true); setMsg("");
    try{ await fn(); await onChange(); }catch(e){ setMsg(e && e.message ? e.message : String(e)); await onChange().catch(()=>{}); }
    setBusy(false);
  };
  const submitRequest = () => run(async () => {
    const lines = form.lines.filter(l => l.item_id).map(l => ({ item_id:l.item_id, qty:Number(l.qty) }));
    if(!form.wo_id) throw new Error("اختر أمر العمل.");
    if(!lines.length || lines.some(l => !(l.qty > 0))) throw new Error("أضف قطعة واحدة على الأقل بكمية صحيحة.");
    const w = workorders.find(x => x.wo_id === form.wo_id);
    const site = w && w._site !== undefined ? w._site : form.site_id;
    const rec = { issue_id: uid("ISS"), wo_id: form.wo_id, site_id: String(site), status:"requested", lines, note: form.note || "", op_id: form.op_id || newOp(), updated_at: new Date().toISOString() };
    await savePartial("stockissues", [rec]);
    setForm(null);
  });
  const pendingOps = useRef({});
  const apply = (issue, patch) => run(async () => {
    const k = issue.issue_id + ":" + patch.status;
    const op = pendingOps.current[k] || (pendingOps.current[k] = newOp());
    const changed = { ...issue, ...patch, op_id: op, updated_at: new Date().toISOString() };
    await savePartial("stockissues", [changed]);
    delete pendingOps.current[k];
    setAct(null);
  });
  const startIssue = (i) => setAct({ id:i.issue_id, kind:"issue", values: i.lines.map(l => Math.max(0, Math.min(l.qty, bal[l.item_id] || 0))) });
  const startReturn = (i) => setAct({ id:i.issue_id, kind:"return", values: i.lines.map(() => 0) });

  const saveItem = () => run(async () => {
    const f = itemForm; if(!String(f.name || "").trim()) throw new Error("اسم الصنف مطلوب.");
    const site = isManager ? f.site_id : mySite; if(!site) throw new Error("اختر الموقع.");
    const rec = { item_id: f.item_id || uid("ITM"), site_id:String(site), warehouse:f.warehouse || "الميكانيكا", name:f.name.trim(), unit:f.unit || "", part_no:f.part_no || "", location:f.location || "", min_qty:Number(f.min_qty) || 0, active:true, rev:f.rev, op_id:f.op_id || newOp() };
    const next = f.item_id ? items.map(i => i.item_id === f.item_id ? rec : i) : [...items, rec];
    await savePartial("stockitems", [rec]); setItemForm(null);
  });
  const saveMove = () => run(async () => {
    const f = moveForm; const it = items.find(i => i.item_id === f.item_id); if(!it) throw new Error("اختر الصنف.");
    let q = Number(f.qty); if(!Number.isFinite(q) || q === 0) throw new Error("أدخل كمية صحيحة.");
    if(f.type === "receipt" && q < 0) throw new Error("كمية الاستلام موجبة.");
    if(f.type === "adjust" && !String(f.note || "").trim()) throw new Error("التسوية تتطلب سببًا.");
    const op = f.op_id || newOp();
    if(q < 0){ // a reduction is NOT a ledger line: it is a closed write-off record (the ledger only ever grows)
      const wo = { issue_id: uid("WOF"), kind:"writeoff", status:"closed", site_id:String(it.site_id), lines:[{ item_id:it.item_id, qty:-q }], reason:String(f.note || "").trim(), op_id:op, updated_at:new Date().toISOString() };
      await savePartial("stockissues", [wo]); setMoveForm(null); return;
    }
    const rec = { move_id: uid("MV"), item_id:it.item_id, site_id:it.site_id, type:f.type, qty:q, note:f.note || "", ref:f.ref || "", op_id:op, at:new Date().toISOString() };
    await savePartial("stockledger", [rec]); setMoveForm(null);
  });

  const shown = issues.filter(i => i.kind !== "writeoff" && i.kind !== "reversal").filter(i => !whFilter || whOf(i) === whFilter).filter(i => filter === "all" ? true : filter === "mine" ? i.requested_by === currentUser.user_id : !["closed","rejected","cancelled"].includes(i.status))
    .sort((a,b) => String(b.updated_at || b.requested_at).localeCompare(String(a.updated_at || a.requested_at)));
  const linesText = (i) => i.lines.map(l => `${itemName[l.item_id] || l.item_id} ×${l.qty}${l.issued_qty ? ` (صُرف ${l.issued_qty}${l.returned_qty ? `، مُرجع ${l.returned_qty}` : ""})` : ""}`).join("، ");

  return (
    <div>
      <div className="card">
        <div className="tabs" style={{ marginBottom:8 }}>
          {[["requests","طلبات الصرف"],["items","المخزون والأرصدة"],["moves","سجل الحركات"]].map(([k,l]) => <button key={k} type="button" className={`tab ${sub===k?"active":""}`} onClick={()=>setSub(k)}>{l}</button>)}
        </div>
        {msg && <div style={{ color:"var(--err)", marginBottom:8 }}>{msg}</div>}
      </div>

      {sub === "requests" && (
        <div className="card">
          <div className="topbar"><h3>طلبات صرف القطع ({shown.length})</h3>
            <button type="button" className="btn-secondary" onClick={()=>setForm({ wo_id:"", warehouse: myWh || "الميكانيكا", site_id:mySite, lines:[{ item_id:"", qty:"" }], note:"", op_id:newOp() })}>＋ طلب صرف جديد</button></div>
          <div style={{ display:"flex", gap:8, marginBottom:8, flexWrap:"wrap" }}>
            <select value={whFilter} onChange={e=>setWhFilter(e.target.value)}><option value="">كل المستودعات</option>{WORKSHOPS.map(w => <option key={w}>{w}</option>)}</select>
            {[["active","الجارية"],["mine","طلباتي"],["all","الكل"]].map(([k,l]) => <button key={k} type="button" className={filter===k ? "btn" : "btn-secondary"} style={{ width:"auto", padding:"4px 12px" }} onClick={()=>setFilter(k)}>{l}</button>)}
          </div>
          {form && (
            <div className="card" style={{ background:"var(--surface-2)" }}>
              <b>طلب صرف جديد</b>
              <label>أمر العمل
                <select value={form.wo_id} onChange={e=>setForm({ ...form, wo_id:e.target.value })}>
                  <option value="">— اختر —</option>
                  {openWOs.map(w => <option key={w.wo_id} value={w.wo_id}>{w.wo_id} — {eqText(w.equipment_id)}</option>)}
                </select></label>
              <label>المستودع (الورشة)<select value={form.warehouse} onChange={e=>setForm({ ...form, warehouse:e.target.value, lines:[{ item_id:"", qty:"" }] })}>{WORKSHOPS.map(w => <option key={w}>{w}</option>)}</select></label>
              {form.lines.map((l,idx) => (
                <div key={idx} style={{ display:"flex", gap:6, marginTop:6 }}>
                  <select style={{ flex:3 }} value={l.item_id} onChange={e=>{ const lines=[...form.lines]; lines[idx]={ ...l, item_id:e.target.value }; setForm({ ...form, lines }); }}>
                    <option value="">— الصنف —</option>
                    {myItems.filter(i => whOf(i) === form.warehouse).filter(i => !form.wo_id || !workorders.find(w => w.wo_id === form.wo_id) || String(i.site_id) === String(workorders.find(w => w.wo_id === form.wo_id)._site)).map(i => <option key={i.item_id} value={i.item_id}>{i.name} — المتاح {bal[i.item_id] || 0}</option>)}
                  </select>
                  <input style={{ flex:1 }} type="number" min="0" step="any" placeholder="الكمية" value={l.qty} onChange={e=>{ const lines=[...form.lines]; lines[idx]={ ...l, qty:e.target.value }; setForm({ ...form, lines }); }} />
                  {form.lines.length > 1 && <button type="button" className="icon-btn" onClick={()=>setForm({ ...form, lines:form.lines.filter((_,j)=>j!==idx) })}>✕</button>}
                </div>
              ))}
              <button type="button" className="icon-btn" style={{ marginTop:6 }} onClick={()=>setForm({ ...form, lines:[...form.lines, { item_id:"", qty:"" }] })}>＋ إضافة صنف</button>
              <label>ملاحظة<input value={form.note} onChange={e=>setForm({ ...form, note:e.target.value })} /></label>
              <div style={{ display:"flex", gap:8, marginTop:8 }}>
                <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={submitRequest}>{busy ? "جارٍ الإرسال…" : "إرسال الطلب"}</button>
                <button type="button" className="btn-secondary" onClick={()=>setForm(null)}>إلغاء</button>
              </div>
              {myItems.length === 0 && <div style={{ color:"var(--muted)", marginTop:6 }}>لا توجد أصناف في مخزون موقعك بعد. يضيفها أمين المستودع من «المخزون والأرصدة».</div>}
            </div>
          )}
          <div style={{ overflowX:"auto" }}>
            <table>
              <thead><tr><th>الطلب</th><th>المستودع</th><th>أمر العمل / المعدة</th><th>القطع</th><th>الحالة</th><th>الطالب</th><th>إجراءات</th></tr></thead>
              <tbody>
                {shown.map(i => {
                  const wo = workorders.find(w => w.wo_id === i.wo_id);
                  const a = act && act.id === i.issue_id ? act : null;
                  return (
                    <tr key={i.issue_id} style={focusIssue === i.issue_id ? { outline:"2px solid var(--accent)" } : undefined}>
                      <td>{i.issue_id}<div style={{ fontSize:11, color:"var(--muted)" }}>{fmtDT(i.requested_at)}</div></td>
                      <td>{whOf(i)}</td>
                      <td>{i.wo_id}<div style={{ fontSize:12, color:"var(--muted)" }}>{wo ? eqText(wo.equipment_id) : ""}{isManager ? " — " + siteName(i.site_id) : ""}</div></td>
                      <td>{linesText(i)}{i.note ? <div style={{ fontSize:12, color:"var(--muted)" }}>{i.note}</div> : null}{i.reject_reason ? <div style={{ fontSize:12, color:"var(--err)" }}>سبب الرفض: {i.reject_reason}</div> : null}</td>
                      <td><span style={{ color:ISSUE_COLORS[i.status] }}>{ISSUE_LABELS[i.status] || i.status}</span>
                        {i.decided_by_name && <div style={{ fontSize:11, color:"var(--muted)" }}>اعتمد: {i.decided_by_name}</div>}
                        {i.issued_by_name && <div style={{ fontSize:11, color:"var(--muted)" }}>صرف: {i.issued_by_name}</div>}</td>
                      <td>{i.requested_by_name || i.requested_by}</td>
                      <td>
                        <div className="row-actions" style={{ flexDirection:"column", alignItems:"stretch" }}>
                          {i.status === "requested" && canApprove && !a && <>
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={()=>apply(i, { status:"approved" })}>اعتماد</button>
                            <button type="button" className="btn-danger" onClick={()=>setAct({ id:i.issue_id, kind:"reject", reason:"" })}>رفض</button></>}
                          {i.status === "requested" && (i.requested_by === currentUser.user_id || canApprove) && !a && <button type="button" className="icon-btn" onClick={()=>apply(i, { status:"cancelled" })}>إلغاء الطلب</button>}
                          {i.status === "approved" && canApprove && !a && <button type="button" className="icon-btn" onClick={()=>apply(i, { status:"cancelled" })}>إلغاء</button>}
                          {i.status === "approved" && canStock && !a && <button type="button" className="btn" style={{ width:"auto" }} onClick={()=>startIssue(i)}>صرف القطع</button>}
                          {i.status === "issued" && canStock && !a && <button type="button" className="btn-secondary" onClick={()=>startReturn(i)}>تسجيل الإرجاع وإغلاق</button>}
                          {a && a.kind === "reject" && <>
                            <input placeholder="سبب الرفض (مطلوب)" value={a.reason} onChange={e=>setAct({ ...a, reason:e.target.value })} />
                            <button type="button" className="btn-danger" disabled={busy || !a.reason.trim()} onClick={()=>apply(i, { status:"rejected", reject_reason:a.reason.trim() })}>تأكيد الرفض</button>
                            <button type="button" className="icon-btn" onClick={()=>setAct(null)}>تراجع</button></>}
                          {a && (a.kind === "issue" || a.kind === "return") && <>
                            {i.lines.map((l, idx) => (
                              <label key={idx} style={{ fontSize:12 }}>{itemName[l.item_id] || l.item_id} — {a.kind === "issue" ? `المطلوب ${l.qty} / المتاح ${bal[l.item_id] || 0}` : `المصروف ${l.issued_qty}`}
                                <input type="number" min="0" step="any" value={a.values[idx]} onChange={e=>{ const v=[...a.values]; v[idx]=e.target.value; setAct({ ...a, values:v }); }} /></label>
                            ))}
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={() => apply(i, a.kind === "issue"
                              ? { status:"issued", lines:i.lines.map((l,idx) => ({ ...l, issued_qty:Number(a.values[idx]) || 0 })) }
                              : { status:"closed", lines:i.lines.map((l,idx) => ({ ...l, returned_qty:Number(a.values[idx]) || 0 })) })}>{a.kind === "issue" ? "تأكيد الصرف" : "تأكيد الإرجاع"}</button>
                            <button type="button" className="icon-btn" onClick={()=>setAct(null)}>تراجع</button></>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 && <tr><td colSpan={7} style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد طلبات</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sub === "items" && (
        <div className="card">
          <div className="topbar"><h3>المخزون والأرصدة ({items.length})</h3>
            <select value={whFilter} onChange={e=>setWhFilter(e.target.value)}><option value="">كل المستودعات</option>{WORKSHOPS.map(w => <option key={w}>{w}</option>)}</select>
            {canStock && <div style={{ display:"flex", gap:6 }}>
              <button type="button" className="btn-secondary" onClick={()=>setItemForm({ name:"", unit:"", part_no:"", location:"", min_qty:"", site_id:mySite, warehouse: myWh || "الميكانيكا", op_id:newOp() })}>＋ صنف جديد</button>
              <button type="button" className="btn-secondary" onClick={()=>setMoveForm({ type:"receipt", item_id:"", qty:"", note:"", ref:"", op_id:newOp() })}>＋ استلام / تسوية رصيد</button></div>}
          </div>
          {itemForm && (
            <div className="card" style={{ background:"var(--surface-2)" }}>
              <b>{itemForm.item_id ? "تعديل صنف" : "صنف جديد"}</b>
              {[["name","اسم الصنف"],["part_no","رقم القطعة"],["unit","الوحدة"],["location","موقع التخزين (رف/خزانة)"],["min_qty","حد إعادة الطلب"]].map(([k,l]) => <label key={k}>{l}<input type={k==="min_qty"?"number":"text"} value={itemForm[k] ?? ""} onChange={e=>setItemForm({ ...itemForm, [k]:e.target.value })} /></label>)}
              <label>المستودع (الورشة)<select value={itemForm.warehouse || "الميكانيكا"} disabled={!!itemForm.item_id} onChange={e=>setItemForm({ ...itemForm, warehouse:e.target.value })}>{WORKSHOPS.map(w => <option key={w}>{w}</option>)}</select></label>
              {isManager && !itemForm.item_id && <label>الموقع<select value={itemForm.site_id || ""} onChange={e=>setItemForm({ ...itemForm, site_id:e.target.value })}><option value="">— اختر —</option>{Array.from(new Set(items.map(i=>i.site_id).concat([mySite]))).filter(Boolean).map(s => <option key={s} value={s}>{siteName(s)}</option>)}</select></label>}
              <div style={{ display:"flex", gap:8, marginTop:8 }}><button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={saveItem}>حفظ</button><button type="button" className="btn-secondary" onClick={()=>setItemForm(null)}>إلغاء</button></div>
            </div>
          )}
          {moveForm && (
            <div className="card" style={{ background:"var(--surface-2)" }}>
              <b>حركة مخزون</b>
              <label>النوع<select value={moveForm.type} onChange={e=>setMoveForm({ ...moveForm, type:e.target.value })}><option value="receipt">استلام (إضافة للرصيد)</option><option value="adjust">تسوية جرد (+/−، السبب مطلوب)</option></select></label>
              <label>الصنف<select value={moveForm.item_id} onChange={e=>setMoveForm({ ...moveForm, item_id:e.target.value })}><option value="">— اختر —</option>{items.map(i => <option key={i.item_id} value={i.item_id}>{i.name}{isManager ? " — " + siteName(i.site_id) : ""}</option>)}</select></label>
              <label>الكمية{moveForm.type === "adjust" ? " (سالب للنقص)" : ""}<input type="number" step="any" value={moveForm.qty} onChange={e=>setMoveForm({ ...moveForm, qty:e.target.value })} /></label>
              <label>مرجع (فاتورة/طلب شراء)<input value={moveForm.ref} onChange={e=>setMoveForm({ ...moveForm, ref:e.target.value })} /></label>
              <label>{moveForm.type === "adjust" ? "السبب (مطلوب)" : "ملاحظة"}<input value={moveForm.note} onChange={e=>setMoveForm({ ...moveForm, note:e.target.value })} /></label>
              <div style={{ display:"flex", gap:8, marginTop:8 }}><button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={saveMove}>تسجيل</button><button type="button" className="btn-secondary" onClick={()=>setMoveForm(null)}>إلغاء</button></div>
            </div>
          )}
          <div style={{ overflowX:"auto" }}>
            <table>
              <thead><tr><th>الصنف</th><th>المستودع</th><th>رقم القطعة</th><th>الموقع</th><th>الرصيد</th><th>الحد الأدنى</th>{canStock && <th>إجراءات</th>}</tr></thead>
              <tbody>
                {items.filter(i => !whFilter || whOf(i) === whFilter).map(i => { const b = bal[i.item_id] || 0; const low = i.min_qty > 0 && b <= i.min_qty;
                  return (<tr key={i.item_id}><td>{i.name}{i.unit ? " (" + i.unit + ")" : ""}</td><td>{whOf(i)}</td><td>{i.part_no}</td><td>{i.location}{isManager ? " — " + siteName(i.site_id) : ""}</td>
                    <td style={{ color: low ? "var(--err)" : undefined, fontWeight:700 }}>{b}{low ? " ⚠" : ""}</td><td>{i.min_qty || "—"}</td>
                    {canStock && <td><button type="button" className="icon-btn" onClick={()=>setItemForm({ ...i, op_id:newOp() })}>تعديل</button></td>}</tr>); })}
                {items.length === 0 && <tr><td colSpan={7} style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد أصناف. {canStock ? "ابدأ بإضافة الأصناف ثم سجّل الرصيد الافتتاحي كاستلام." : ""}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sub === "moves" && (
        <div className="card">
          <h3>سجل الحركات</h3>
          <div style={{ overflowX:"auto" }}>
            <table>
              <thead><tr><th>التاريخ</th><th>الصنف</th><th>الحركة</th><th>الكمية</th><th>المرجع / الملاحظة</th></tr></thead>
              <tbody>
                {[
                  ...ledger.map(m => ({ at:m.at, item:m.item_id, kind:m.type === "receipt" ? "استلام" : "تسوية جرد", qty:m.qty, ref:[m.ref, m.note].filter(Boolean).join(" — ") })),
                  ...issues.filter(i => i.kind === "writeoff" || i.kind === "reversal").flatMap(i => i.lines.map(l => ({ at:i.closed_at || i.updated_at, item:l.item_id, kind:i.kind === "writeoff" ? "نقص / إتلاف (مسجّل)" : "عكس حركة", qty:-l.issued_qty, ref:i.reason || "" }))),
                  ...issues.filter(i => i.kind !== "writeoff" && i.kind !== "reversal").flatMap(i => i.lines.flatMap(l => [
                    ...(l.issued_qty ? [{ at:i.issued_at, item:l.item_id, kind:"صرف", qty:-l.issued_qty, ref:`${i.wo_id} (${i.issue_id})` }] : []),
                    ...(l.returned_qty ? [{ at:i.closed_at, item:l.item_id, kind:"إرجاع", qty:l.returned_qty, ref:`${i.wo_id} (${i.issue_id})` }] : []),
                  ])),
                ].sort((a,b) => String(b.at).localeCompare(String(a.at))).slice(0, 300).map((m,idx) => (
                  <tr key={idx}><td>{fmtDT(m.at)}</td><td>{itemName[m.item] || m.item}</td><td>{m.kind}</td><td style={{ color:m.qty < 0 ? "var(--err)" : "#2f9e5b" }}>{m.qty > 0 ? "+" : ""}{m.qty}</td><td>{m.ref}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ===================== لوحة المالك (مدير النظام فقط) =====================
function OwnerPage(){
  const [st, setSt] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true); setErr("");
    try { const r = await loadList("ownerstats"); setSt(r && r[0] ? r[0] : null); if(!r || !r[0]) setErr("لا توجد بيانات"); }
    catch(e){ setErr("تعذّر تحميل الإحصائيات"); }
    setBusy(false);
  };
  useEffect(()=>{ load(); }, []);
  const fmtKB = (b) => b >= 1048576 ? (b/1048576).toFixed(2)+" MB" : Math.round(b/1024)+" KB";
  const lvl = { high:"#b3261e", medium:"#a15c00" };
  return (
    <div className="card" data-testid="owner-page">
      <div className="topbar"><h3>لوحة المالك</h3>
        <button className="btn" onClick={load} disabled={busy}>{busy ? "جارٍ التحديث..." : "تحديث"}</button></div>
      {err && <div className="muted">{err}</div>}
      {st && <>
        <div className="muted">آخر تحديث: {new Date(st.generated_at).toLocaleString("ar")}</div>
        <h4>تنبيهات</h4>
        {st.warnings.length === 0 ? <div>✅ لا توجد تنبيهات حالياً</div> :
          <ul>{st.warnings.map((w,i)=><li key={i} style={{color:lvl[w.level]}}>{w.text}</li>)}</ul>}
        <h4>النشاط</h4>
        <div>آخر 24 ساعة: <b>{st.activity.last_24h}</b> عملية — آخر 7 أيام: <b>{st.activity.last_7d}</b> عملية</div>
        <h4>المستخدمون حسب الدور</h4>
        <ul>{Object.keys(st.roles).map(r=><li key={r}>{r}: {st.roles[r].total}{st.roles[r].disabled ? " (معطّل: "+st.roles[r].disabled+")" : ""}</li>)}</ul>
        <h4>حجم البيانات (الحد الأقصى لكل قسم 5.4 مليون حرف)</h4>
        <div className="table-wrap"><table><thead><tr><th>القسم</th><th>السجلات</th><th>الحجم</th><th>النسبة من الحد</th><th>آخر تعديل</th></tr></thead>
          <tbody>{st.collections.map(c=><tr key={c.key}><td>{c.key}</td><td>{c.count}</td><td>{fmtKB(c.bytes)}</td>
            <td>{c.percent}%</td><td>{c.updated_at ? new Date(c.updated_at).toLocaleString("ar") : "—"}</td></tr>)}</tbody></table></div>
        <h4>النسخ الاحتياطي واستهلاك الخدمات</h4>
        <ul>
          <li>النسخة الاحتياطية الأسبوعية التلقائية: تُحفظ مشفّرة في GitHub (Actions → Weekly backup).</li>
          <li><a href="https://app.netlify.com/" target="_blank" rel="noreferrer">استهلاك Netlify</a> — <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">استهلاك Supabase</a></li>
        </ul>
      </>}
    </div>
  );
}

// ===================== المحركات والجيربوكسات (ورشة العمرات) =====================
const WORKSHOPS = ["الميكانيكا", "العمرات", "التبريد"];
const COMP_KINDS = ["محرك", "جيربوكس"];
const COMP_WRITERS = ["مسؤول صيانة", "مهندس صيانة", "مدير الصيانة", "أدمن"];
const COMP_COLORS = { "في الورشة":"#d9a400", "جاهز":"#3a8fd9", "مركّب":"#2f9e5b", "مستبعد":"var(--muted)" };
const HIST_LABELS = { created:"تسجيل", received:"استلام في الورشة", ready:"جاهز للتركيب", reopened:"أُعيد للورشة", installed:"تركيب", scrapped:"استبعاد", part_swap:"تبديل قطعة", note:"ملاحظة" };

function ComponentsPage({ currentUser, comps, equipIndex, siteName, workorders, onCreateWO, onChange }){
  const canWrite = COMP_WRITERS.includes(currentUser.role_name);
  const [kind,setKind] = useState("");
  const [status,setStatus] = useState("");
  const [q,setQ] = useState("");
  const [msg,setMsg] = useState("");
  const [busy,setBusy] = useState(false);
  const [form,setForm] = useState(null);
  const [act,setAct] = useState(null);      // { id, kind:"install"|"receive"|"scrap"|"swap", ... }
  const [openHist,setOpenHist] = useState({});
  const eqById = Object.fromEntries((equipIndex || []).map(e => [e.equipment_id, e]));
  const eqLabel = (id) => { if(!id) return "—"; const e = eqById[id]; return e ? stripEq(e.name || id) + (e.site_id ? " — " + siteName(e.site_id) : "") : id; };
  const busyEq = (k) => new Set(comps.filter(c => c.status === "مركّب" && c.kind === k).map(c => c.equipment_id));
  const shown = comps.filter(c => (!kind || c.kind === kind) && (!status || c.status === status) &&
    (!q.trim() || [c.serial, c.model, eqLabel(c.equipment_id), eqLabel(c.last_equipment_id)].join(" ").toLowerCase().includes(q.toLowerCase())))
    .sort((a,b) => String(b.history[b.history.length-1].at).localeCompare(String(a.history[a.history.length-1].at)));

  const run = async (fn) => { setBusy(true); setMsg(""); try{ await fn(); await onChange(); setAct(null); }catch(e){ setMsg(e && e.message ? e.message : String(e)); await onChange().catch(()=>{}); } setBusy(false); };
  const withEntry = (c, patch, entry) => ({ ...c, ...patch, history:[...c.history, { ...entry }] });
  const apply = (c, patch, entry) => run(async () => { await saveList("components", comps.map(x => x.comp_id === c.comp_id ? withEntry(c, patch, entry) : x)); });

  const create = () => run(async () => {
    const f = form;
    if(!COMP_KINDS.includes(f.kind)) throw new Error("اختر النوع.");
    if(String(f.serial || "").trim().length < 2) throw new Error("أدخل الرقم التسلسلي.");
    if(f.status === "مركّب" && !f.equipment_id) throw new Error("اختر المعدة المركّب عليها.");
    const rec = { comp_id: uid("CMP"), kind:f.kind, serial:f.serial.trim(), model:f.model || "", status:f.status, site_id:String(currentUser.site_id || ""),
      equipment_id: f.status === "مركّب" ? f.equipment_id : "", notes:f.notes || "", history:[{ type:"created", note:f.notes || "" }] };
    await saveList("components", [...comps, rec]); setForm(null);
  });
  const openOverhaul = (c) => run(async () => {
    const srcEq = c.last_equipment_id || c.equipment_id;
    const wo = { wo_id: uid("WO"), equipment_id:"", component_id:c.comp_id, type:"عمرة", workshop:"العمرات", status:"مفتوح", priority:"عادي",
      description:`عمرة ${c.kind} ${c.serial}${srcEq ? " (من المعدة " + eqLabel(srcEq) + ")" : ""}`, site_id:String(currentUser.site_id || ""), opened_at:new Date().toISOString() };
    await onCreateWO(wo);
    await saveList("components", comps.map(x => x.comp_id === c.comp_id ? withEntry(c, {}, { type:"note", note:"فُتح أمر عمرة " + wo.wo_id, wo_id:wo.wo_id }) : x));
  });
  const doSwap = (c) => run(async () => {
    const a = act; const other = comps.find(x => x.comp_id === a.to);
    if(!other) throw new Error("اختر المكوّن الآخر."); if(!String(a.part || "").trim()) throw new Error("اكتب اسم القطعة.");
    const detail = { part:a.part.trim(), part_serial:a.part_serial || "", qty:Number(a.qty) > 0 ? Number(a.qty) : 1, from_comp:c.comp_id, to_comp:other.comp_id };
    const entry = { type:"part_swap", note:a.note || "", detail };
    await saveList("components", comps.map(x => x.comp_id === c.comp_id || x.comp_id === other.comp_id ? withEntry(x, {}, entry) : x));
  });
  const woOf = (c) => workorders.filter(w => w.component_id === c.comp_id);

  return (
    <div>
      <div className="card">
        <div className="topbar"><h3>المحركات والجيربوكسات ({comps.length})</h3>
          {canWrite && <button type="button" className="btn-secondary" onClick={()=>setForm({ kind:"محرك", serial:"", model:"", status:"في الورشة", equipment_id:"", notes:"" })}>＋ تسجيل محرك / جيربوكس</button>}</div>
        <div style={{ color:"var(--muted)", fontSize:13, marginBottom:8 }}>كل محرك أو جيربوكس يُتتبَّع برقمه التسلسلي مهما انتقل بين المعدات، وسجله لا يُحذف ولا يُعدَّل.</div>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
          <select value={kind} onChange={e=>setKind(e.target.value)}><option value="">كل الأنواع</option>{COMP_KINDS.map(k => <option key={k}>{k}</option>)}</select>
          <select value={status} onChange={e=>setStatus(e.target.value)}><option value="">كل الحالات</option>{["في الورشة","جاهز","مركّب","مستبعد"].map(k => <option key={k}>{k}</option>)}</select>
          <input placeholder="بحث بالرقم التسلسلي / المعدة" value={q} onChange={e=>setQ(e.target.value)} style={{ flex:1, minWidth:180 }} />
        </div>
        {msg && <div style={{ color:"var(--err)", marginTop:8 }}>{msg}</div>}
        {form && (
          <div className="card" style={{ background:"var(--surface-2)", marginTop:8 }}>
            <b>تسجيل مكوّن جديد</b>
            <label>النوع<select value={form.kind} onChange={e=>setForm({ ...form, kind:e.target.value })}>{COMP_KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
            <label>الرقم التسلسلي<input value={form.serial} onChange={e=>setForm({ ...form, serial:e.target.value })} /></label>
            <label>الموديل<input value={form.model} onChange={e=>setForm({ ...form, model:e.target.value })} /></label>
            <label>الحالة الحالية<select value={form.status} onChange={e=>setForm({ ...form, status:e.target.value })}>{["في الورشة","جاهز","مركّب"].map(k => <option key={k}>{k}</option>)}</select></label>
            {form.status === "مركّب" && <label>المعدة المركّب عليها<select value={form.equipment_id} onChange={e=>setForm({ ...form, equipment_id:e.target.value })}><option value="">— اختر —</option>
              {equipIndex.filter(e => !busyEq(form.kind).has(e.equipment_id)).map(e => <option key={e.equipment_id} value={e.equipment_id}>{eqLabel(e.equipment_id)}</option>)}</select></label>}
            <label>ملاحظات<input value={form.notes} onChange={e=>setForm({ ...form, notes:e.target.value })} /></label>
            <div style={{ display:"flex", gap:8, marginTop:8 }}><button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={create}>حفظ</button><button type="button" className="btn-secondary" onClick={()=>setForm(null)}>إلغاء</button></div>
          </div>
        )}
      </div>
      <div className="card">
        <div style={{ overflowX:"auto" }}>
          <table>
            <thead><tr><th>النوع</th><th>الرقم التسلسلي</th><th>الحالة</th><th>المعدة الحالية</th><th>آخر معدة سابقة</th><th>أوامر العمل</th><th>إجراءات</th></tr></thead>
            <tbody>
              {shown.map(c => {
                const a = act && act.id === c.comp_id ? act : null;
                return (
                  <React.Fragment key={c.comp_id}>
                    <tr>
                      <td>{c.kind}{c.model ? <div style={{ fontSize:12, color:"var(--muted)" }}>{c.model}</div> : null}</td>
                      <td style={{ fontWeight:700 }}>{c.serial}</td>
                      <td><span style={{ color:COMP_COLORS[c.status] }}>{c.status}</span><div style={{ fontSize:11, color:"var(--muted)" }}>{siteName(c.site_id)}</div></td>
                      <td>{eqLabel(c.equipment_id)}</td><td>{eqLabel(c.last_equipment_id)}</td>
                      <td>{woOf(c).map(w => <div key={w.wo_id} style={{ fontSize:12 }}>{w.wo_id} ({w.status})</div>)}</td>
                      <td>
                        <div className="row-actions" style={{ flexDirection:"column", alignItems:"stretch" }}>
                          <button type="button" className="icon-btn" onClick={()=>setOpenHist({ ...openHist, [c.comp_id]: !openHist[c.comp_id] })}>{openHist[c.comp_id] ? "إخفاء السجل" : "السجل (" + c.history.length + ")"}</button>
                          {canWrite && !a && c.status === "مركّب" && <button type="button" className="btn-secondary" onClick={()=>setAct({ id:c.comp_id, kind:"receive", note:"" })}>استلام في الورشة (فك)</button>}
                          {canWrite && !a && c.status === "في الورشة" && <>
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={()=>openOverhaul(c)}>فتح أمر عمرة</button>
                            <button type="button" className="btn-secondary" onClick={()=>setAct({ id:c.comp_id, kind:"swap", to:"", part:"", part_serial:"", qty:1, note:"" })}>تبديل قطعة مع مكوّن آخر</button>
                            <button type="button" className="btn-secondary" disabled={busy} onClick={()=>apply(c, { status:"جاهز" }, { type:"ready" })}>جاهز للتركيب</button></>}
                          {canWrite && !a && c.status === "جاهز" && <>
                            <button type="button" className="btn" style={{ width:"auto" }} onClick={()=>setAct({ id:c.comp_id, kind:"install", equipment_id:"", note:"" })}>تركيب على معدة</button>
                            <button type="button" className="btn-secondary" disabled={busy} onClick={()=>apply(c, { status:"في الورشة" }, { type:"reopened" })}>إعادة للورشة</button></>}
                          {canWrite && !a && c.status !== "مستبعد" && <button type="button" className="btn-danger" onClick={()=>setAct({ id:c.comp_id, kind:"scrap", note:"" })}>استبعاد</button>}
                          {a && a.kind === "receive" && <>
                            <input placeholder="سبب الفك / العطل" value={a.note} onChange={e=>setAct({ ...a, note:e.target.value })} />
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={()=>apply(c, { status:"في الورشة", site_id:String(currentUser.site_id || "") }, { type:"received", note:a.note })}>تأكيد الاستلام</button></>}
                          {a && a.kind === "install" && <>
                            <select value={a.equipment_id} onChange={e=>setAct({ ...a, equipment_id:e.target.value })}><option value="">— المعدة —</option>
                              {equipIndex.map(e => <option key={e.equipment_id} value={e.equipment_id} disabled={busyEq(c.kind).has(e.equipment_id)}>{eqLabel(e.equipment_id)}{busyEq(c.kind).has(e.equipment_id) ? " (مشغولة)" : ""}</option>)}</select>
                            <input placeholder="ملاحظة (اختياري)" value={a.note} onChange={e=>setAct({ ...a, note:e.target.value })} />
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy || !a.equipment_id} onClick={()=>apply(c, { status:"مركّب", equipment_id:a.equipment_id }, { type:"installed", note:a.note })}>تأكيد التركيب</button></>}
                          {a && a.kind === "scrap" && <>
                            <input placeholder="سبب الاستبعاد (مطلوب)" value={a.note} onChange={e=>setAct({ ...a, note:e.target.value })} />
                            <button type="button" className="btn-danger" disabled={busy || !a.note.trim()} onClick={()=>apply(c, { status:"مستبعد" }, { type:"scrapped", note:a.note })}>تأكيد الاستبعاد</button></>}
                          {a && a.kind === "swap" && <>
                            <select value={a.to} onChange={e=>setAct({ ...a, to:e.target.value })}><option value="">— إلى المكوّن —</option>{comps.filter(x => x.comp_id !== c.comp_id && x.status !== "مستبعد").map(x => <option key={x.comp_id} value={x.comp_id}>{x.kind} {x.serial}</option>)}</select>
                            <input placeholder="اسم القطعة" value={a.part} onChange={e=>setAct({ ...a, part:e.target.value })} />
                            <input placeholder="رقم القطعة (اختياري)" value={a.part_serial} onChange={e=>setAct({ ...a, part_serial:e.target.value })} />
                            <input type="number" min="1" value={a.qty} onChange={e=>setAct({ ...a, qty:e.target.value })} />
                            <input placeholder="ملاحظة" value={a.note} onChange={e=>setAct({ ...a, note:e.target.value })} />
                            <button type="button" className="btn" style={{ width:"auto" }} disabled={busy} onClick={()=>doSwap(c)}>تسجيل التبديل (ينتقل من هذا إلى الآخر)</button></>}
                          {a && <button type="button" className="icon-btn" onClick={()=>setAct(null)}>تراجع</button>}
                        </div>
                      </td>
                    </tr>
                    {openHist[c.comp_id] && (
                      <tr><td colSpan={7} style={{ background:"var(--surface-2)" }}>
                        {c.history.slice().reverse().map((h, i) => (
                          <div key={i} style={{ fontSize:13, padding:"3px 0" }}>
                            <b>{HIST_LABELS[h.type] || h.type}</b> — {fmtDT(h.at)} — {h.by_name || h.by}
                            {h.equipment_id ? " — على " + eqLabel(h.equipment_id) : ""}{h.from_equipment_id ? " — من " + eqLabel(h.from_equipment_id) : ""}
                            {h.detail ? ` — ${h.detail.part}${h.detail.part_serial ? " (" + h.detail.part_serial + ")" : ""} ×${h.detail.qty}: ${(comps.find(x => x.comp_id === h.detail.from_comp) || {}).serial || "؟"} ← ${(comps.find(x => x.comp_id === h.detail.to_comp) || {}).serial || "؟"}` : ""}
                            {h.wo_id ? " — " + h.wo_id : ""}{h.note ? " — " + h.note : ""}
                          </div>
                        ))}
                      </td></tr>
                    )}
                  </React.Fragment>
                );
              })}
              {shown.length === 0 && <tr><td colSpan={7} style={{ textAlign:"center", color:"var(--muted)" }}>لا توجد مكوّنات</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function App(){
  const [users,setUsers] = useState(null);
  const [equipment,setEquipment] = useState([]);
  const [workorders,setWorkorders] = useState([]);
  const [pmplans,setPmplans] = useState([]);
  const [purchaserequests,setPurchaserequests] = useState([]);
  const [transfers,setTransfers] = useState([]);
  const [spareparts,setSpareparts] = useState([]);
  const [sites,setSites] = useState([]);
  const [activitylog,setActivitylog] = useState([]);
  const [invoices,setInvoices] = useState([]);
  const [accessories,setAccessories] = useState([]);
  const [readings,setReadings] = useState([]);
  const [stockitems,setStockitems] = useState([]);
  const [stockledger,setStockledger] = useState([]);
  const [stockissues,setStockissues] = useState([]);
  const [notifications,setNotifications] = useState([]);
  const [comps,setComps] = useState([]);
  const [equipIndex,setEquipIndex] = useState([]);
  const [stockPrefill,setStockPrefill] = useState(null);
  const [focusIssue,setFocusIssue] = useState(null);
  const [closeAsk,setCloseAsk] = useState(null);
  const [closeBusy,setCloseBusy] = useState(false);
  const [closeMsg,setCloseMsg] = useState("");
  const [currentUser,setCurrentUser] = useState(null);
  const [tab,setTab] = useState("dashboard");
  const [loading,setLoading] = useState(false);
  const [notice,setNotice] = useState("");
  const [loadErr,setLoadErr] = useState("");
  const [prPrefill,setPrPrefill] = useState(null);
  const [catalogView,setCatalogView] = useState(null);
  const [invoiceOpen,setInvoiceOpen] = useState(false);
  const [viewImage,setViewImage] = useState(null);
  const [equipSummaryId,setEquipSummaryId] = useState(null);
  const [sizes,setSizes] = useState({ inv:0, parts:0 });
  const [migStatus,setMigStatus] = useState("");

  useEffect(() => {
    const onExpired = () => { setCurrentUser(null); setLoading(false); setNotice("انتهت الجلسة. سجّل الدخول من جديد."); };
    window.addEventListener("session-expired", onExpired);
    return () => window.removeEventListener("session-expired", onExpired);
  }, []);

  // البيانات تُحمَّل بعد الدخول فقط (الخادم يرفض أي طلب بلا جلسة، ويعيد لكل مستخدم ما يخص محطته)
  useEffect(() => {
    if(!currentUser) return;
    let cancelled = false;
    (async () => {
      setLoadErr("");
      FAILED_KEYS.clear(); Object.keys(LOAD_ERRORS).forEach(k => delete LOAD_ERRORS[k]); Object.keys(LOADED_SIG).forEach(k => delete LOADED_SIG[k]);
      try{
        const canUsers = rankOf(currentUser) >= 3;
        const [u,e,w,p,pr,t,s,sp,log,inv,acc,rd,sti,stl,sts,nts,cps,eqi] = await Promise.all([
          canUsers ? loadList("users") : Promise.resolve([]), loadList("equipment"), loadList("workorders"),
          loadList("pmplans"), loadList("purchaserequests"), loadList("transfers"),
          loadList("sites"), loadList("spareparts"), loadList("activitylog"),
          loadList("invoices"), loadList("accessories"), loadList("readings"),
          loadList("stockitems"), loadList("stockledger"), loadList("stockissues"), loadList("notifications"), loadList("components"),
          COMP_WRITERS.includes(currentUser.role_name) ? loadList("equipmentindex") : Promise.resolve([]),
        ]);
        if(cancelled) return;
        setUsers(u);
        setEquipment(e); setWorkorders(w); setPmplans(p); setPurchaserequests(pr);
        setTransfers(t); setSites(s); setSpareparts(sp); setActivitylog(log);
        setInvoices(inv); setAccessories(acc); setReadings(rd);
        setStockitems(sti); setStockledger(stl); setStockissues(sts); setNotifications(nts); setComps(cps); setEquipIndex(eqi);
        const failed = Object.keys(LOAD_ERRORS).filter(k => FAILED_KEYS.has(k));
        if(failed.length){
          setLoadErr(`تعذر تحميل بيانات من الخادم: ${failed.map(k => k + " (" + LOAD_ERRORS[k] + ")").join("، ")}. أُوقف الحفظ لهذه الأقسام حتى لا تُمسح بياناتك — بياناتك غالبًا ما زالت محفوظة على الخادم. أعد المحاولة، وإن تكرر الخطأ فالمشكلة في الخادم/قاعدة البيانات وليست في بياناتك.`);
        }
      }catch(err){
        if(cancelled) return;
        setLoadErr("تعذر تحميل البيانات: " + (err && err.message ? err.message : String(err)));
        setUsers([]);
      }
      if(!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [currentUser]);

  useEffect(() => {
    if(!currentUser) return;
    const tick = async () => { if(document.visibilityState !== "visible") return; try{ const n = await fetchServerList("notifications"); setNotifications(n); }catch{} };
    const id = setInterval(tick, 120000);
    const vis = () => { if(document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [currentUser]);
  useEffect(() => {
    const n = currentUser ? notifications.filter(x => !(x.read_by || []).includes(currentUser.user_id)).length : 0;
    document.title = (n ? "(" + n + ") " : "") + "نظام صيانة الورشة المركزية";
  }, [notifications, currentUser]);

  useEffect(() => {
    setSizes({ inv: JSON.stringify(invoices).length, parts: JSON.stringify(spareparts).length });
  }, [invoices, spareparts]);

  if(!currentUser){ return <LoginScreen onLogin={(u) => { setNotice(""); setLoading(true); setCurrentUser(u); }} loadErr={loadErr} notice={notice} />; }
  if(loading) return <div className="app" style={{ textAlign:"center", paddingTop:60 }}>جارٍ التحميل...</div>;

  const rank = rankOf(currentUser);
  const isStoreUser = currentUser.role_name === STORE_ROLE_NAME;
  const canEdit = rank >= 1 && !isStoreUser;
  const isManager = rank >= 3;       // مدير الصيانة والأدمن يرون كل المحطات
  const isAdmin = rank >= 4;
  const canSeeUsers = isManager;
  const canExportPrint = rank >= 2;
  const mySite = String(currentUser.site_id);

  const siteMap = Object.fromEntries(sites.map(s => [s.site_id, s.site_name || s.name || s.site_id]));
  const siteName = (id) => siteMap[id] || id || "—";
  const sitePairs = sites.map(s => ({ value: s.site_id, label: s.site_name || s.name || s.site_id }));

  const equipmentSiteMap = Object.fromEntries(equipment.map(e => [e.equipment_id, e.site_id]));
  const eqNameMap = Object.fromEntries(equipment.map(e => [e.equipment_id, e.name]));
  const equipmentById = Object.fromEntries(equipment.map(e => [e.equipment_id, e]));
  // رمز المعدة للعرض في باقي الصفحات: بدون بادئة eq
  const eqText = (id) => {
    if(!id) return "—";
    const t = stripEq(eqNameMap[id] || id);
    return t || String(id);
  };
  const accMap = Object.fromEntries(accessories.map(a => [a.acc_id, a]));
  const accText = (id) => id ? ((accMap[id] && accMap[id].name) || id) : "—";
  const invoiceMap = Object.fromEntries(invoices.map(i => [i.invoice_id, i]));

  // ---- نطاق البيانات حسب محطة المستخدم (الأدمن ومدير الصيانة يرون الكل) ----
  const siteOfItem = (it) => {
    const es = it.equipment_id ? equipmentSiteMap[it.equipment_id] : undefined;
    if(es !== undefined && es !== null && es !== "") return es;
    return it.site_id;
  };
  const inScope = (it) => isManager || String(siteOfItem(it)) === mySite;
  const accInScope = (a) => isManager || String(a.site_id) === mySite;
  const transferInScope = (t) => isManager || [t.from_site_id, t.to_site_id, equipmentSiteMap[t.equipment_id], accMap[t.accessory_id] && accMap[t.accessory_id].site_id]
    .some(s => s !== undefined && s !== null && s !== "" && String(s) === mySite);
  const equipmentInScope = (e) => isManager || String(e.site_id) === mySite;
  const resolveSiteForManager = isManager ? siteOfItem : null;

  const visibleEquipment = equipment.filter(equipmentInScope);
  const selectableEquipment = visibleEquipment.filter(e => e.status !== "سكراب");
  const scopedWO = workorders.filter(inScope);
  const scopedPM = pmplans.filter(inScope);
  const scopedPR = purchaserequests.filter(inScope);
  const scopedParts = spareparts.filter(inScope);
  const scopedAcc = accessories.filter(accInScope);
  const scopedTransfers = transfers.filter(transferInScope);
  const scopedReadings = readings.filter(inScope);

  const equipmentOptionPairs = selectableEquipment.map(e => ({ value: e.equipment_id, label: `${stripEq(e.name || e.equipment_id)}${e.desc ? " - "+e.desc : ""}` }));
  const accessoryOptionPairs = scopedAcc.map(a => ({ value:a.acc_id, label:`${a.name || a.acc_id}${a.serial ? " - "+a.serial : ""}` }));

  const eqCol = (key, label) => {
    const k = key || "equipment_id";
    return { key:k, label: label || "المعدة",
      render:it => it[k] && equipmentById[it[k]]
        ? <button type="button" className="link-btn" title="نبذة عن المعدة" onClick={()=>setEquipSummaryId(it[k])}>{eqText(it[k])}</button>
        : eqText(it[k]),
      text:it=>eqText(it[k]) };
  };
  const siteCol = (key, label) => ({ key, label, render:it=>siteName(it[key]), text:it=>siteName(it[key]) });

  // Financial visibility comes from the server (login `caps`). Missing caps (old session) = hidden. The server never sends the values anyway.
  const caps = (currentUser && currentUser.caps) || {};
  const finView = !!caps.finance_view, finReceipt = !!caps.finance_receipt_prices;
  const dropCols = (cols, keys, allowed) => allowed ? cols : cols.filter(c => !keys.includes(c.key));

  const catalog = buildCatalog(spareparts, purchaserequests, invoiceMap);
  const catalogByName = (name) => catalog.find(c => c.key === String(name || "").trim().toLowerCase());
  const partNameOptions = catalog.map(c => c.part_name);

  // ---- أعمدة التصدير الكاملة (تشمل الحالة الفنية للمعدة) ----
  // مطابقة بالمعرّف، وإن لم يوجد فبالرمز (مع تجاهل بادئة eq والحالة) حتى لا تبقى الأعمدة فارغة
  const equipmentByName = Object.fromEntries(equipment.map(e => [stripEq(e.name || e.equipment_id).toLowerCase(), e]));
  const eqRec = (id) => equipmentById[id] || equipmentByName[stripEq(String(id || "")).toLowerCase()] || null;
  const eqDesc = (id) => (eqRec(id) && eqRec(id).desc) || "";
  const eqCond = (id) => (eqRec(id) && eqRec(id).condition) || "";
  const eqStat = (id) => (eqRec(id) && eqRec(id).status) || "";
  const eqSiteTxt = (id) => eqRec(id) ? siteName(eqRec(id).site_id) : "";
  const expEq = (key) => [
    { key:"_c1", label:"رمز المعدة", text:it=>it[key] ? eqText(it[key]) : "" },
    { key:"_c2", label:"وصف المعدة", text:it=>it[key] && !eqRec(it[key]) ? "(معدة غير موجودة في قائمة المعدات)" : eqDesc(it[key]) },
    { key:"_c3", label:"الحالة التشغيلية للمعدة", text:it=>eqStat(it[key]) },
    { key:"_c4", label:"الحالة الفنية للمعدة", text:it=>eqCond(it[key]) },
    { key:"_c5", label:"محطة المعدة", text:it=>eqSiteTxt(it[key]) },
  ];
  const lastMod = [
    { key:"_m1", label:"آخر تعديل بواسطة", text:it=>it.last_modified_by || "" },
    { key:"_m2", label:"تاريخ آخر تعديل", text:it=>dTxt(it.last_modified_at) },
  ];
  const T = (key,label) => ({ key, label, text:it => it[key] === undefined || it[key] === null ? "" : String(it[key]) });
  const D = (key,label) => ({ key, label, text:it => dTxt(it[key]) });
  const partTotals = (p) => lineAmounts(p.qty, p.price);
  const invoiceRows = invoices.filter(i => isManager || String(i.site_id) === mySite).map(i => {
    const ps = spareparts.filter(p => p.invoice_id === i.invoice_id);
    const eqIds = Array.from(new Set([...(i.equipment_ids || []), ...ps.map(p => p.equipment_id)].filter(Boolean)));
    const sub = ps.reduce((a,p) => a + partTotals(p).sub, 0);
    const vat = ps.reduce((a,p) => a + partTotals(p).vat, 0);
    return { ...i, _parts:ps, _eq:eqIds, _sub:round2(sub), _vat:round2(vat), _total:round2(sub+vat) };
  });
  const exportSets = {
    equipment: [
      T("name","رمز المعدة"), T("desc","الوصف"), T("type","النوع"), T("model","الموديل"), T("plate","رقم اللوحة"),
      T("barcode","الباركود"), T("status","الحالة التشغيلية"), T("condition","الحالة الفنية"),
      { key:"_s", label:"المحطة", text:it=>siteName(it.site_id) }, T("purchaseYear","سنة الشراء"), { key:"_pv", label:"قيمة الشراء", text:it=>it.purchaseValue === undefined || it.purchaseValue === null ? "" : money(it.purchaseValue) }, T("asset_no","رقم الأصل"), ...lastMod,
    ],
    workorders: [
      T("wo_id","رقم الأمر"), ...expEq("equipment_id"),
      { key:"_t", label:"النوع", text:it=>it.type || "" },
      { key:"_f", label:"تصنيف العطل", text:it=>it.fault_category ? faultText(it.fault_category) : "" },
      T("description","الوصف"), T("status","حالة الأمر"), T("priority","الأولوية"),
      D("opened_at","تاريخ الفتح"), D("closed_at","تاريخ الإغلاق"),
      { key:"_ws", label:"المحطة", text:it=>siteName(siteOfItem(it)) }, ...lastMod,
    ],
    pm: [
      T("pm_id","الرقم"), ...expEq("equipment_id"), T("notes","ملاحظات"),
      { key:"_ps", label:"المحطة", text:it=>siteName(siteOfItem(it)) }, ...lastMod,
    ],
    pr: [
      T("pr_id","الرقم"), T("po_number","P.O"), T("part_name","الصنف"), T("part_no","رقم القطعة"), T("quantity","الكمية"),
      T("priority","الأولوية"), T("status","حالة الطلب"), ...expEq("equipment_id"),
      D("request_date","تاريخ الطلب"), { key:"_x", label:"المتبقي من مدة الطلب", text:it=>prExpiryText(it) },
      T("notes","ملاحظات"), { key:"_prs", label:"المحطة", text:it=>siteName(siteOfItem(it)) }, ...lastMod,
    ],
    parts: [
      T("part_name","اسم القطعة"), T("part_no","رقم القطعة"), T("qty","العدد"),
      { key:"_up", label:"سعر الوحدة (قبل الضريبة)", text:it=>it.price === undefined || it.price === "" ? "" : money(it.price) },
      { key:"_sb", label:"الإجمالي قبل الضريبة", text:it=>money(partTotals(it).sub) },
      { key:"_vt", label:"ضريبة القيمة المضافة 15%", text:it=>money(partTotals(it).vat) },
      { key:"_tt", label:"الإجمالي شامل الضريبة", text:it=>money(partTotals(it).total) },
      T("brand","الماركة"), T("country","بلد الصنع"), ...expEq("equipment_id"),
      { key:"_in", label:"رقم الفاتورة", text:it=>{ const v = invoiceMap[it.invoice_id]; return v ? (v.invoice_no || v.invoice_id) : ""; } },
      { key:"_sp", label:"المورد", text:it=>{ const v = invoiceMap[it.invoice_id]; return v ? (v.supplier || "") : ""; } },
      D("received_date","تاريخ الاستلام"), T("notes","ملاحظات"),
      { key:"_pss", label:"المحطة", text:it=>siteName(siteOfItem(it)) }, ...lastMod,
    ],
    invoices: [
      T("invoice_no","رقم الفاتورة"), T("supplier","المورد"), D("date","التاريخ"),
      { key:"_ie", label:"المعدات (الرمز)", text:it=>it._eq.map(id => eqText(id)).join("، ") },
      { key:"_ied", label:"الحالة الفنية للمعدات", text:it=>it._eq.map(id => eqText(id) + ": " + (eqCond(id) || "—")).join("، ") },
      { key:"_ip", label:"القطع", text:it=>it._parts.map(p => `${p.part_name} ×${p.qty}`).join("، ") },
      { key:"_is", label:"الإجمالي قبل الضريبة", text:it=>money(it._sub) },
      { key:"_iv", label:"ضريبة القيمة المضافة 15%", text:it=>money(it._vat) },
      { key:"_it", label:"الإجمالي شامل الضريبة", text:it=>money(it._total) },
      { key:"_ist", label:"المحطة", text:it=>siteName(it.site_id) }, ...lastMod,
    ],
    accessories: [
      T("name","الملحق"), T("serial","الرقم التسلسلي"), ...expEq("equipment_id"),
      { key:"_as", label:"المحطة الحالية", text:it=>siteName(it.site_id) }, T("status","حالة الملحق"), T("notes","ملاحظات"), ...lastMod,
    ],
    transfers: [
      ...expEq("equipment_id"),
      { key:"_ta", label:"الملحق", text:it=>it.accessory_id ? accText(it.accessory_id) : "" },
      { key:"_tf", label:"من محطة", text:it=>siteName(it.from_site_id) },
      { key:"_tt2", label:"إلى محطة", text:it=>siteName(it.to_site_id) },
      D("transfer_date","التاريخ"), T("reason","السبب"), ...lastMod,
    ],
    readings: [
      ...expEq("equipment_id"),
      D("date","التاريخ"), T("parameter","المؤشر"), T("value","القيمة"), T("warn_limit","حد التحذير"), T("crit_limit","حد الخطر"),
      { key:"_rd", label:"اتجاه الخطر", text:r=> r.direction === "low" ? "انخفاض" : "ارتفاع" },
      T("notes","ملاحظات"), ...lastMod,
    ],
  };
  exportSets.equipment = dropCols(exportSets.equipment, ["_pv"], finView);
  exportSets.parts = dropCols(exportSets.parts, ["_up","_sb","_vt","_tt"], finReceipt);
  exportSets.invoices = dropCols(exportSets.invoices, ["_is","_iv","_it"], finReceipt);

  const onLog = async (action, section, recordId) => {
    const entry = { id: uid("log"), at: new Date().toISOString(), by: currentUser.username, by_name: currentUser.full_name, section, action, record: recordId };
    const next = [entry, ...activitylog].slice(0, 500);
    setActivitylog(next);
    try{ await saveList("activitylog", next, true); }catch{}
  };

  // إغلاق أمر العمل إجراء مخصص على الخادم: يغيّر حقول الإغلاق فقط ويسجّل المنفّذ والوقت من الخادم
  const doClose = async (woId, ack) => {
    setCloseBusy(true); setCloseMsg("");
    try{
      const r = await fetch(FN, { method:"POST", headers: authHeaders({ "Content-Type":"application/json" }), body: JSON.stringify({ op:"close_workorder", wo_id:woId, acknowledge_open_issues: !!ack }) });
      if(r.status === 401) throw sessionExpired();
      const j = await r.json().catch(() => ({}));
      if(r.status === 409 && j.error === "open_issue_requests"){ setCloseAsk({ wo_id:woId, open_issues:j.open_issues || [] }); setCloseBusy(false); return; }
      if(!r.ok){
        const known = { already_closed:"أمر العمل مغلق مسبقًا.", work_order_not_found:"أمر العمل غير موجود أو خارج نطاقك.", forbidden:"ليست لديك صلاحية إغلاق أوامر العمل.", concurrent_change:"تعارض: عدّل مستخدم آخر البيانات للتو. أعد المحاولة." };
        throw new Error(known[j.error] || ("فشل الإغلاق (HTTP " + r.status + ")"));
      }
      setCloseAsk(null);
      setWorkorders(await loadList("workorders"));
      setActivitylog(await loadList("activitylog"));
    }catch(e){ setCloseAsk(null); setCloseMsg(e && e.message ? e.message : String(e)); }
    setCloseBusy(false);
  };

  const startReorder = (base) => {
    setPrPrefill({
      part_name: base.part_name || "", part_no: base.part_no || "", quantity: base.quantity || "",
      equipment_id: base.equipment_id || "", priority: base.priority || "عادي",
      request_date: todayStr(), status: "مقدم", po_number: "", notes: "",
      ...(isManager ? {} : { site_id: currentUser.site_id }),
    });
    setCatalogView(null);
    setTab("pr");
  };

  const openImage = (src, key) => {
    if(src){ setViewImage({ src }); return; }
    setViewImage({ loading:true });
    loadImage(key)
      .then(s => setViewImage(s ? { src:s } : { error:"الصورة غير موجودة على الخادم" }))
      .catch(e => setViewImage({ error:"تعذر تحميل الصورة: " + (e && e.message ? e.message : e) }));
  };

  const hasLegacyImages = invoices.some(i => i.image && String(i.image).startsWith("data:")) ||
    spareparts.some(p => p.invoice_image && String(p.invoice_image).startsWith("data:"));

  // ينقل كل صورة من داخل قائمة الفواتير/القطع إلى مفتاح مستقل، ويتحقق من كل صورة قبل حذفها من القائمة
  const migrateImages = async () => {
    try{
      setMigStatus("جارٍ النقل... لا تغلق الصفحة");
      let moved = 0;
      const moveOne = async (key, dataUrl) => {
        await saveList(key, [dataUrl], true);
        const back = await fetchServerList(key);
        if(!back[0] || back[0].length !== dataUrl.length) throw new Error("لم يتأكد حفظ إحدى الصور، أُوقف النقل ولم تُحذف أي صورة من مكانها");
        moved++; setMigStatus(`تم نقل ${moved} صورة... لا تغلق الصفحة`);
      };
      const newInvs = [];
      for(const inv of invoices){
        if(inv.image && String(inv.image).startsWith("data:")){
          const key = "invimg-" + inv.invoice_id;
          await moveOne(key, inv.image);
          newInvs.push({ ...inv, image:"", image_key:key });
        } else newInvs.push(inv);
      }
      const newParts = [];
      for(const p of spareparts){
        if(p.invoice_image && String(p.invoice_image).startsWith("data:")){
          const key = "spimg-" + p.part_id;
          await moveOne(key, p.invoice_image);
          newParts.push({ ...p, invoice_image:"", image_key:key });
        } else newParts.push(p);
      }
      if(moved === 0){ setMigStatus("لا توجد صور تحتاج نقلًا ✓"); return; }
      await saveList("invoices", newInvs); setInvoices(newInvs);
      await saveList("spareparts", newParts); setSpareparts(newParts);
      setMigStatus(`اكتمل ✓ نُقلت ${moved} صورة وصار حجم الفواتير صغيرًا`);
    }catch(e){
      setMigStatus("تعذر النقل: " + (e && e.message ? e.message : String(e)));
    }
  };

  const migrationCard = false ? (
    <div className="card" style={{ borderColor: sizes.inv > 4500000 ? "var(--err)" : "var(--accent)" }}>
      <h3 style={{ marginTop:0 }}>🗂️ نقل صور الفواتير (مهم)</h3>
      <p style={{ fontSize:13, margin:"4px 0 8px" }}>
        حجم الفواتير الآن {(sizes.inv/1e6).toFixed(1)} مليون حرف وقطع الغيار {(sizes.parts/1e6).toFixed(1)} مليون، والحد الآمن للخادم نحو 5.4 مليون.
        عند تجاوزه يتوقف الحفظ والتحميل. النقل يضع كل صورة في مكان مستقل ويتحقق منها قبل التخفيف، ولا يحذف أي بيانات.
      </p>
      {hasLegacyImages && <button type="button" className="btn" style={{ width:"auto", padding:"10px 16px" }} onClick={migrateImages} disabled={!!migStatus && migStatus.startsWith("جارٍ")}>نقل الصور الآن</button>}
      {migStatus && <p className={migStatus.startsWith("تعذر") ? "error" : "ok-msg"}>{migStatus}</p>}
    </div>
  ) : null;

  const saveInvoice = async (inv, lines) => {
    const stamp = { last_modified_by: currentUser.full_name, last_modified_at: new Date().toISOString() };
    // معرّفات ثابتة عند إعادة محاولة نفس الفاتورة بعد فشل: لا فاتورة ثانية ولا صورة يتيمة جديدة
    const sig = JSON.stringify([inv.invoice_no, inv.supplier, inv.date, inv.site_id || "", (inv.image || "").length, lines]);
    if(!PENDING_INV || PENDING_INV.sig !== sig){ PENDING_INV = { sig, invId: uid("INV"), spIds: lines.map(() => uid("SP")) }; }
    const invId = PENDING_INV.invId;
    const siteId = isManager ? (inv.site_id || "") : currentUser.site_id;
    let imageKey = "";
    if(inv.image){
      imageKey = "invimg-" + invId;
      await saveList(imageKey, [inv.image], true);
    }
    const amounts = lines.map(l => lineAmounts(l.qty, l.price));
    const sub = round2(amounts.reduce((a,x) => a + x.sub, 0));
    const vat = round2(amounts.reduce((a,x) => a + x.vat, 0));
    const equipmentIds = Array.from(new Set(lines.map(l => l.equipment_id).filter(Boolean)));
    const invRecord = { invoice_id:invId, invoice_no:inv.invoice_no.trim(), supplier:inv.supplier, date:inv.date, image:"", image_key:imageKey, site_id:siteId,
      equipment_ids:equipmentIds, subtotal:sub, vat, total:round2(sub+vat), ...stamp };
    const partRecords = lines.map((l,i) => ({ ...l, part_name:l.part_name.trim(), part_id:PENDING_INV.spIds[i], invoice_id:invId, received_date:inv.date, site_id:siteId, vat:amounts[i].vat, total:amounts[i].total, ...stamp }));
    const nextInv = [...invoices, invRecord];
    const nextParts = [...spareparts, ...partRecords];
    await assertFresh("invoices");
    await assertFresh("spareparts");
    await saveList("invoices", nextInv);
    await saveList("spareparts", nextParts);
    setInvoices(nextInv); setSpareparts(nextParts);
    PENDING_INV = null;
    onLog("إضافة", "invoices", invRecord.invoice_no || invId);
  };

  // عند حفظ تحويل جديد: تنتقل المعدة/الملحق فعليًا إلى المحطة الجديدة
  const applyTransfer = async (rec, isNew) => {
    if(!isNew || !rec.to_site_id) return;
    if(rec.equipment_id && equipment.some(e => e.equipment_id === rec.equipment_id)){
      const next = equipment.map(e => e.equipment_id === rec.equipment_id ? { ...e, site_id: rec.to_site_id } : e);
      await saveList("equipment", next); setEquipment(next);
    }
    if(rec.accessory_id && accessories.some(a => a.acc_id === rec.accessory_id)){
      const next = accessories.map(a => a.acc_id === rec.accessory_id ? { ...a, site_id: rec.to_site_id } : a);
      await saveList("accessories", next); setAccessories(next);
    }
  };

  const TABS = [
    { key:"dashboard", label:"لوحة التحكم", icon:IconDash },
    { key:"equipment", label:"المعدات", icon:IconBox },
    { key:"workorders", label:"أوامر العمل", icon:IconList },
    { key:"pm", label:"الصيانة الوقائية", icon:IconCal },
    { key:"predictive", label:"الصيانة التنبؤية", icon:IconPredict },
    { key:"pr", label:"طلبات الشراء", icon:IconSearch },
    { key:"parts", label:"قطع الغيار", icon:IconParts },
    { key:"stock", label:"المستودع وصرف القطع", icon:IconBox },
    { key:"components", label:"المحركات والجيربوكسات", icon:IconWrench },
    { key:"catalog", label:"كتالوج القطع", icon:IconCatalog },
    { key:"accessories", label:"الملحقات", icon:IconAcc },
    { key:"transfers", label:"النقل", icon:IconSwap },
    { key:"reports", label:"التقارير", icon:IconReport },
  ];
  if(canSeeUsers){
    TABS.push({ key:"sites", label:"المحطات", icon:IconSite });
    TABS.push({ key:"users", label:"المستخدمون", icon:IconUsers });
    TABS.push({ key:"log", label:"سجل النشاط", icon:IconLog });
  }
  if(isAdmin) TABS.push({ key:"owner", label:"لوحة المالك", icon:IconDash });

  const equipmentFieldsDef = [
    { key:"name", label:"الرمز" },
    { key:"desc", label:"الوصف" },
    { key:"type", label:"النوع", type:"combo", options:distinctValues(equipment,"type") },
    { key:"model", label:"الموديل" },
    { key:"plate", label:"رقم اللوحة" },
    { key:"barcode", label:"الباركود" },
    { key:"status", label:"الحالة", type:"select", options:EQUIPMENT_STATUSES },
    { key:"condition", label:"الحالة الفنية", type:"combo", options:distinctValues(equipment,"condition") },
    ...(isManager ? [{ key:"site_id", label:"الموقع", type:"select", optionPairs:sitePairs }] : []),
    { key:"purchaseYear", label:"سنة الشراء" },
    ...(finView ? [{ key:"purchaseValue", label:"قيمة الشراء", type:"number" }] : []),
  ];

  // أدمن يستطيع تعيين دور أدمن؛ ومدير الصيانة فقط إذا لم يوجد أدمن بعد
  const hasAdminUser = (users || []).some(u => u.role_name === "أدمن");
  const roleOptions = ["فني","مشرف صيانة","مسؤول صيانة","مهندس صيانة","أمين المستودع","مدير الصيانة", ...((isAdmin || !hasAdminUser) ? ["أدمن"] : [])];

  const refreshStock = async () => {
    const [a,b,c,d] = await Promise.all([loadList("stockitems"), loadList("stockledger"), loadList("stockissues"), loadList("notifications")]);
    setStockitems(a); setStockledger(b); setStockissues(c); setNotifications(d);
  };
  const refreshComps = async () => { setComps(await loadList("components")); };
  const createWO = async (rec) => { const next = [...workorders, rec]; await saveList("workorders", next); setWorkorders(next); };
  const markRead = async (ids) => {
    const me = currentUser.user_id;
    const next = notifications.map(n => ids.includes(n.note_id) && !(n.read_by || []).includes(me) ? { ...n, read_by:[...(n.read_by || []), me] } : n);
    setNotifications(next);
    try{ await saveList("notifications", next, true); }catch{}
  };
  const scrapCount = visibleEquipment.filter(e => e.status === "سكراب").length;

  return (
    <div className="app">
      <div className="topbar">
        <div><IconWrench size={20}/> نظام صيانة الورشة المركزية</div>
        <div style={{ display:"flex", alignItems:"center", gap:10 }}>
          <NotificationBell notes={notifications} me={currentUser.user_id}
            onReadAll={() => markRead(notifications.map(n => n.note_id))}
            onOpen={(n) => { markRead([n.note_id]); if(n.link && n.link.section === "stock"){ setFocusIssue(n.link.id || null); setTab("stock"); } }} />
          <span style={{ color:"var(--muted)", fontSize:13 }}>{currentUser.full_name} ({currentUser.role_name || "—"}{!isManager ? " — " + siteName(currentUser.site_id) : ""})</span>
          <button className="btn-secondary" onClick={()=>{ SESSION_TOKEN = ""; setNotice(""); setCurrentUser(null); }}><IconLogout size={13}/> خروج</button>
        </div>
      </div>
      <LoadBanner text={loadErr} />
      <div className="tabs">
        {TABS.map(t => (
          <button key={t.key} className={`tab ${tab===t.key?"active":""}`} onClick={()=>setTab(t.key)}>
            <t.icon size={13}/> {t.label}
          </button>
        ))}
      </div>

      {(tab === "dashboard" || tab === "reports") && migrationCard}

      {tab === "dashboard" && (
        <Dashboard equipmentCount={selectableEquipment.length} scrapCount={scrapCount} equipment={isManager ? equipment : visibleEquipment} workorders={scopedWO}
          pmplans={scopedPM} purchaserequests={scopedPR} currentUser={currentUser}
          sites={sites} siteName={siteName} onGoto={setTab} />
      )}

      {tab === "equipment" && (
        <div>
        {isManager && <MergeEquipmentPanel equipment={equipment} sites={sites} setEquipment={setEquipment} setSites={setSites} onLog={onLog} />}
        <SectionTable title="المعدات" storageKey="equipment" idField="equipment_id" idPrefix="eq"
          data={equipment} setData={setEquipment} viewFilter={equipmentInScope} canEdit={canEdit} currentUser={currentUser} onLog={onLog}
          canExport={canExportPrint} exportColumns={exportSets.equipment} resolveSite={isManager ? (it=>it.site_id) : null} sitePairs={sitePairs}
          defaultsOnAdd={() => isManager ? { status:"يعمل" } : { site_id: currentUser.site_id, status:"يعمل" }}
          columns={[
            { key:"name", label:"الرمز (اضغط للنبذة)",
              render:item=><button type="button" className="link-btn" title="نبذة عن المعدة" onClick={()=>setEquipSummaryId(item.equipment_id)}>{item.name || item.equipment_id}</button>,
              text:item=>item.name || item.equipment_id },
            { key:"desc", label:"الوصف" },
            { key:"type", label:"النوع" },
            { key:"status", label:"الحالة", render:item=> `${STATUS_ICON[item.status] || "⚪"} ${item.status || ""}`, text:item=>item.status || "" },
            { key:"condition", label:"الحالة الفنية" },
            { key:"site_id", label:"الموقع", render:item=>siteName(item.site_id), text:item=>siteName(item.site_id) },
          ]}
          fieldsDef={equipmentFieldsDef}
        />
        </div>
      )}

      {tab === "workorders" && closeMsg && <p className="error">{closeMsg}</p>}
      {tab === "workorders" && closeAsk && (
        <div className="card" role="alert" style={{ borderColor:"var(--err)" }}>
          <p style={{ marginTop:0 }}>⚠️ على أمر العمل {closeAsk.wo_id} طلبات صرف قطع غير منفذة ({closeAsk.open_issues.length}). الإغلاق مسموح، لكن الطلبات <b>لن تُلغى تلقائيًا</b> وستبقى مفتوحة في المستودع حتى يعالجها المختصون.</p>
          <div style={{ display:"flex", gap:8 }}>
            <button type="button" className="btn" style={{ width:"auto" }} disabled={closeBusy} onClick={() => doClose(closeAsk.wo_id, true)}>إغلاق الأمر مع المتابعة</button>
            <button type="button" className="btn-secondary" onClick={() => setCloseAsk(null)}>إلغاء</button>
          </div>
        </div>
      )}
      {tab === "workorders" && (
        <SectionTable title="أوامر العمل" storageKey="workorders" idField="wo_id" idPrefix="WO"
          data={workorders} setData={setWorkorders} viewFilter={inScope} canEdit={canEdit} currentUser={currentUser} onLog={onLog}
          canExport={canExportPrint} exportColumns={exportSets.workorders} dateField="opened_at" resolveSite={resolveSiteForManager} sitePairs={sitePairs}
          defaultsOnAdd={() => isManager ? {} : { site_id: currentUser.site_id }}
          extraActions={(item) => item.status !== "مكتمل" ? (
            <span>
              <button type="button" className="icon-btn" onClick={() => { setStockPrefill(item.wo_id); setTab("stock"); }}>طلب قطع</button>
              {currentUser.caps && currentUser.caps.workorder_close && <button type="button" className="icon-btn" disabled={closeBusy} onClick={() => doClose(item.wo_id, false)}>إغلاق الأمر</button>}
            </span>
          ) : null}
          validate={(m) => m.equipment_id ? "" : "اختر المعدة"}
          onBeforeSave={(record) => {
            if(record.status === "مكتمل" && !record.closed_at){ record.closed_at = new Date().toISOString(); }
            else if(record.status !== "مكتمل"){ delete record.closed_at; }
            if(!record.opened_at){ record.opened_at = new Date().toISOString(); }
            return record;
          }}
          columns={[
            { key:"wo_id", label:"الرقم" },
            eqCol("equipment_id","المعدة"),
            { key:"fault_category", label:"تصنيف العطل", render:item=>renderFaultCategory(item.fault_category), text:item=>faultText(item.fault_category) },
            { key:"description", label:"الوصف" },
            { key:"status", label:"الحالة" },
          ]}
          fieldsDef={[
            { key:"equipment_id", label:"المعدة", type:"search", optionPairs:equipmentOptionPairs, fallbackLabel:eqText },
            { key:"type", label:"النوع", type:"combo", options:distinctValues(workorders,"type") },
            { key:"fault_category", label:"تصنيف العطل", type:"select", optionPairs:FAULT_CATEGORY_OPTION_PAIRS },
            { key:"description", label:"الوصف" },
            { key:"status", label:"الحالة", type:"select", options:["مفتوح","قيد التنفيذ","مكتمل","معلق"] },
            { key:"priority", label:"الأولوية", type:"select", options:PRIORITIES },
            { key:"workshop", label:"الورشة المنفذة", type:"select", optionPairs:[{ value:"", label:"— غير محددة —" }, ...WORKSHOPS.map(w => ({ value:w, label:w }))] },
          ]}
        />
      )}

      {tab === "pm" && (
        <SectionTable title="خطط الصيانة الوقائية" storageKey="pmplans" idField="pm_id" idPrefix="PM"
          data={pmplans} setData={setPmplans} viewFilter={inScope} canEdit={canEdit} currentUser={currentUser} onLog={onLog}
          canExport={canExportPrint} exportColumns={exportSets.pm} resolveSite={resolveSiteForManager} sitePairs={sitePairs}
          defaultsOnAdd={() => isManager ? {} : { site_id: currentUser.site_id }}
          validate={(m) => m.equipment_id ? "" : "اختر المعدة"}
          columns={[
            { key:"pm_id", label:"الرقم" },
            eqCol("equipment_id","المعدة"),
            { key:"notes", label:"ملاحظات" },
          ]}
          fieldsDef={[
            { key:"equipment_id", label:"المعدة", type:"search", optionPairs:equipmentOptionPairs, fallbackLabel:eqText },
            { key:"notes", label:"ملاحظات" },
          ]}
        />
      )}

      {tab === "predictive" && (
        <Predictive equipment={visibleEquipment} workorders={scopedWO} readings={readings} setReadings={setReadings}
          canEdit={canEdit} currentUser={currentUser} onLog={onLog}
          equipmentOptionPairs={equipmentOptionPairs} eqText={eqText} inScope={inScope}
          canExport={canExportPrint} exportColumns={exportSets.readings} />
      )}

      {tab === "pr" && (
        <SectionTable title="طلبات الشراء" storageKey="purchaserequests" idField="pr_id" idPrefix="PR"
          data={purchaserequests} setData={setPurchaserequests} viewFilter={inScope} canEdit={canEdit} currentUser={currentUser} onLog={onLog}
          canExport={canExportPrint} exportColumns={exportSets.pr} dateField="request_date" resolveSite={resolveSiteForManager} sitePairs={sitePairs}
          prefill={prPrefill} onPrefillUsed={()=>setPrPrefill(null)}
          defaultsOnAdd={() => ({ request_date: todayStr(), status:"مقدم", priority:"عادي", ...(isManager ? {} : { site_id: currentUser.site_id }) })}
          validate={(m) => !String(m.part_name || "").trim() ? "أدخل اسم الصنف" : (!(Number(m.quantity) > 0) ? "أدخل الكمية" : "")}
          onBeforeSave={(record) => {
            if(!record.request_date) record.request_date = todayStr();
            if(!record.part_no){ const c = catalogByName(record.part_name); if(c && c.part_no) record.part_no = c.part_no; }
            return record;
          }}
          extraActions={(item)=>(
            <React.Fragment>
              {catalogByName(item.part_name) && <button className="icon-btn" title="صفحة القطعة في الكتالوج" onClick={()=>setCatalogView(catalogByName(item.part_name))}>📚</button>}
              {canEdit && <button className="icon-btn" title="طلب نفس القطعة مرة أخرى" onClick={()=>startReorder(item)}>إعادة طلب</button>}
            </React.Fragment>
          )}
          columns={[
            { key:"pr_id", label:"الرقم" },
            { key:"po_number", label:"P.O" },
            { key:"part_name", label:"الصنف" },
            { key:"quantity", label:"الكمية" },
            { key:"priority", label:"الأولوية", render:item=> item.priority === "عاجل" ? <span className="badge high">عاجل</span> : (item.priority || "—") },
            { key:"status", label:"الحالة" },
            eqCol("equipment_id","المعدة"),
            { key:"request_date", label:"تاريخ الطلب" },
            { key:"expiry", label:"المتبقي من مدة الطلب (3 أشهر)",
              render:item=>{ const l = prAlertLevel(item); const t = prExpiryText(item); return l ? <span className={`badge ${l === "expired" ? "high" : "mid"}`}>{t}</span> : t; },
              text:item=>prExpiryText(item) },
          ]}
          fieldsDef={[
            { key:"part_name", label:"الصنف", type:"combo", options:partNameOptions,
              extra:(v)=>{ const c = catalogByName(v.part_name); return c ? (
                <button type="button" className="link-btn" style={{ marginTop:6 }} onClick={()=>setCatalogView(c)}>📚 عرض صفحة القطعة في الكتالوج ({c.request_count} طلب سابق)</button>
              ) : null; } },
            { key:"part_no", label:"رقم القطعة (اختياري)" },
            { key:"quantity", label:"الكمية", type:"number" },
            { key:"equipment_id", label:"المعدة", type:"search", optionPairs:equipmentOptionPairs, fallbackLabel:eqText },
            { key:"po_number", label:"رقم P.O" },
            { key:"priority", label:"الأولوية", type:"select", options:PRIORITIES },
            { key:"request_date", label:"تاريخ الطلب", type:"date" },
            { key:"status", label:"الحالة", type:"select", options:PR_STATUSES },
            { key:"notes", label:"ملاحظات" },
          ]}
        />
      )}

      {tab === "parts" && (
        <div>
          {canEdit && (
            <div className="card" style={{ display:"flex", justifyContent:"space-between", alignItems:"center", flexWrap:"wrap", gap:8 }}>
              <span style={{ fontSize:13, color:"var(--muted)" }}>للفاتورة التي تحمل أكثر من قطعة: سجّلها مرة واحدة بكل قطعها وصورتها.</span>
              <button className="btn" style={{ width:"auto", padding:"10px 16px" }} onClick={()=>setInvoiceOpen(true)}>🧾 إضافة فاتورة بعدة قطع</button>
            </div>
          )}
          <SectionTable title="قطع الغيار (المخزون)" storageKey="spareparts" idField="part_id" idPrefix="SP"
            data={spareparts} setData={setSpareparts} viewFilter={inScope} canEdit={canEdit} currentUser={currentUser} onLog={onLog}
            canExport={canExportPrint} exportColumns={exportSets.parts} dateField="received_date" resolveSite={resolveSiteForManager} sitePairs={sitePairs}
            addLabel="إضافة قطعة منفردة"
            defaultsOnAdd={() => ({ received_date: todayStr(), ...(isManager ? {} : { site_id: currentUser.site_id }) })}
            validate={(m) => !String(m.part_name || "").trim() ? "أدخل اسم القطعة" : (!(Number(m.qty) > 0) ? "أدخل العدد (أكبر من صفر)" : (!m.equipment_id || !equipmentById[m.equipment_id] ? "اختر المعدة من القائمة (إجباري)" : ""))}
            onBeforeSave={(record) => { const a = lineAmounts(record.qty, record.price); record.vat = a.vat; record.total = a.total; return record; }}
            extraActions={(item)=> catalogByName(item.part_name) ? (
              <button className="icon-btn" title="صفحة القطعة في الكتالوج" onClick={()=>setCatalogView(catalogByName(item.part_name))}>📚</button>
            ) : null}
            columns={dropCols([
              { key:"part_name", label:"اسم القطعة" },
              { key:"part_no", label:"رقم القطعة" },
              { key:"qty", label:"العدد" },
              { key:"price", label:"سعر الوحدة (قبل الضريبة)" },
              { key:"vat", label:"الضريبة 15%", render:item=>money(partTotals(item).vat), text:item=>money(partTotals(item).vat) },
              { key:"total", label:"الإجمالي شامل الضريبة", render:item=>money(partTotals(item).total), text:item=>money(partTotals(item).total) },
              { key:"brand", label:"الماركة" },
              { key:"country", label:"بلد الصنع" },
              eqCol("equipment_id","المعدة"),
              { key:"invoice_id", label:"الفاتورة",
                render:item=>{
                  const inv = invoiceMap[item.invoice_id];
                  const img = finReceipt ? (item.invoice_image || (inv && inv.image) || "") : "";
                  const imgKey = finReceipt ? (item.image_key || (inv && inv.image_key) || "") : "";
                  const no = inv ? (inv.invoice_no || inv.invoice_id) : "";
                  if(!no && !img && !imgKey) return "—";
                  return (<span>{no} {(img || imgKey) ? <button className="link-btn" onClick={()=>openImage(img, imgKey)}>عرض</button> : null}</span>);
                },
                text:item=>{ const inv = invoiceMap[item.invoice_id]; return inv ? (inv.invoice_no || inv.invoice_id) : ""; } },
            ], ["price","vat","total"], finReceipt)}
            fieldsDef={dropCols([
              { key:"part_name", label:"اسم القطعة", type:"combo", options:partNameOptions },
              { key:"part_no", label:"رقم القطعة" },
              { key:"qty", label:"العدد", type:"number" },
              { key:"price", label:"سعر الوحدة (قبل الضريبة)", type:"number",
                extra:(v)=>{ const a = lineAmounts(v.qty, v.price); return (Number(v.price) > 0) ? (
                  <div className="info" style={{ marginTop:6 }}>الإجمالي قبل الضريبة: <b>{money(a.sub)}</b> | الضريبة 15%: <b>{money(a.vat)}</b> | الإجمالي شامل الضريبة: <b>{money(a.total)}</b></div>
                ) : null; } },
              { key:"brand", label:"الماركة", type:"combo", options:distinctValues(spareparts,"brand") },
              { key:"country", label:"بلد الصنع", type:"combo", options:distinctValues(spareparts,"country") },
              { key:"equipment_id", label:"المعدة (إجباري — اختر من القائمة)", type:"search", optionPairs:equipmentOptionPairs, fallbackLabel:eqText },
              { key:"invoice_id", label:"الفاتورة", type:"select", optionPairs:invoices.filter(i => isManager || String(i.site_id) === mySite).map(i => ({ value:i.invoice_id, label:`${i.invoice_no || i.invoice_id} — ${i.date || ""}` })) },
              { key:"received_date", label:"تاريخ الاستلام", type:"date" },
              { key:"notes", label:"ملاحظات" },
            ], ["price"], finReceipt)}
          />
          <GenericTable title="الفواتير" items={invoiceRows} idField="invoice_id" canEdit={false}
            canExport={canExportPrint} exportColumns={exportSets.invoices}
            columns={dropCols([
              { key:"invoice_no", label:"رقم الفاتورة" },
              { key:"supplier", label:"المورد" },
              { key:"date", label:"التاريخ" },
              { key:"_eq", label:"المعدات", render:item=>item._eq.length ? item._eq.map(id => eqText(id)).join("، ") : "—", text:item=>item._eq.map(id => eqText(id)).join("، ") },
              { key:"_n", label:"عدد القطع", render:item=>item._parts.length, text:item=>item._parts.length },
              { key:"_sub", label:"قبل الضريبة", render:item=>money(item._sub), text:item=>money(item._sub) },
              { key:"_vat", label:"الضريبة 15%", render:item=>money(item._vat), text:item=>money(item._vat) },
              { key:"_total", label:"الإجمالي", render:item=>money(item._total), text:item=>money(item._total) },
              { key:"image", label:"الصورة", render:item=> (item.image || item.image_key) ? <button className="link-btn" onClick={()=>openImage(item.image, item.image_key)}>عرض</button> : "—", text:()=>"" },
            ], ["_sub","_vat","_total","image"], finReceipt)}
          />
        </div>
      )}

      {tab === "stock" && (
        <StockPage currentUser={currentUser} items={stockitems} ledger={stockledger} issues={stockissues}
          workorders={scopedWO.map(w => ({ ...w, _site: siteOfItem(w) }))} eqText={eqText} siteName={siteName} isManager={isManager} mySite={mySite}
          onChange={refreshStock} prefillWo={stockPrefill} onPrefillUsed={() => setStockPrefill(null)} focusIssue={focusIssue} />
      )}

      {tab === "owner" && isAdmin && <OwnerPage />}

      {tab === "components" && (
        <ComponentsPage currentUser={currentUser} comps={comps} equipIndex={equipIndex.length ? equipIndex : equipment.map(e => ({ equipment_id:e.equipment_id, name:e.name, site_id:e.site_id }))}
          siteName={siteName} workorders={workorders} onCreateWO={createWO} onChange={refreshComps} />
      )}

      {tab === "catalog" && (
        <GenericTable title="كتالوج القطع" items={catalog} idField="key" canEdit={false}
          canExport={canExportPrint}
          extraActions={(item)=>(
            <React.Fragment>
              <button className="icon-btn" onClick={()=>setCatalogView(item)}>عرض الصفحة</button>
              {canEdit && <button className="icon-btn" onClick={()=>startReorder(item)}>طلب</button>}
            </React.Fragment>
          )}
          columns={dropCols([
            { key:"part_name", label:"اسم القطعة" },
            { key:"part_no", label:"رقم القطعة" },
            { key:"brand", label:"الماركة" },
            { key:"country", label:"بلد الصنع" },
            { key:"request_count", label:"عدد الطلبات" },
            { key:"total_qty", label:"إجمالي المشتريات" },
            { key:"last_price", label:"آخر سعر" },
          ], ["last_price"], finReceipt)}
        />
      )}

      {tab === "accessories" && (
        <SectionTable title="الملحقات والقطع المتنقلة" storageKey="accessories" idField="acc_id" idPrefix="ACC"
          data={accessories} setData={setAccessories} viewFilter={accInScope} canEdit={canEdit} currentUser={currentUser} onLog={onLog}
          canExport={canExportPrint} exportColumns={exportSets.accessories} resolveSite={isManager ? (it=>it.site_id) : null} sitePairs={sitePairs}
          defaultsOnAdd={() => isManager ? { status:"يعمل" } : { site_id: currentUser.site_id, status:"يعمل" }}
          validate={(m) => String(m.name || "").trim() ? "" : "أدخل اسم الملحق"}
          columns={[
            { key:"name", label:"الملحق" },
            { key:"serial", label:"الرقم التسلسلي" },
            eqCol("equipment_id","المعدة المرتبطة"),
            siteCol("site_id","المحطة الحالية"),
            { key:"status", label:"الحالة" },
          ]}
          fieldsDef={[
            { key:"name", label:"اسم الملحق", type:"combo", options:Array.from(new Set(["ريموت تحكم","رسيفر","شاحن","بطارية", ...distinctValues(accessories,"name")])) },
            { key:"serial", label:"الرقم التسلسلي / الكود" },
            { key:"equipment_id", label:"المعدة المرتبطة (اختياري)", type:"search", optionPairs:equipmentOptionPairs, fallbackLabel:eqText },
            ...(isManager ? [{ key:"site_id", label:"المحطة الحالية", type:"select", optionPairs:sitePairs }] : []),
            { key:"status", label:"الحالة", type:"select", options:["يعمل","تالف","مفقود","في الصيانة"] },
            { key:"notes", label:"ملاحظات" },
          ]}
        />
      )}

      {tab === "transfers" && (
        <SectionTable title="حركة النقل بين المحطات" storageKey="transfers" idField="transfer_id" idPrefix="TR"
          data={transfers} setData={setTransfers} viewFilter={transferInScope} canEdit={canEdit} currentUser={currentUser} onLog={onLog}
          canExport={canExportPrint} exportColumns={exportSets.transfers} dateField="transfer_date" resolveSite={isManager ? (it=>it.to_site_id) : null} sitePairs={sitePairs}
          defaultsOnAdd={() => ({ transfer_date: todayStr(), ...(isManager ? {} : { from_site_id: currentUser.site_id }) })}
          validate={(m) => (!m.equipment_id && !m.accessory_id) ? "اختر معدة أو ملحقًا للنقل" : (!m.to_site_id ? "اختر المحطة المحول إليها" : "")}
          onBeforeSave={(rec) => {
            if(!rec.from_site_id){
              const a = rec.accessory_id && accMap[rec.accessory_id];
              const s = (a && a.site_id) || equipmentSiteMap[rec.equipment_id] || "";
              if(s) rec.from_site_id = s;
            }
            if(!rec.transfer_date) rec.transfer_date = todayStr();
            return rec;
          }}
          onAfterSave={applyTransfer}
          columns={[
            eqCol("equipment_id","المعدة"),
            { key:"accessory_id", label:"الملحق", render:item=>accText(item.accessory_id), text:item=>item.accessory_id ? accText(item.accessory_id) : "" },
            siteCol("from_site_id","من محطة"),
            siteCol("to_site_id","إلى محطة"),
            { key:"transfer_date", label:"التاريخ" },
            { key:"reason", label:"السبب" },
          ]}
          fieldsDef={[
            { key:"equipment_id", label:"المعدة (اختياري إذا كان النقل لملحق)", type:"search", optionPairs:equipmentOptionPairs, fallbackLabel:eqText },
            { key:"accessory_id", label:"الملحق (اختياري)", type:"search", optionPairs:accessoryOptionPairs, fallbackLabel:accText },
            { key:"from_site_id", label:"المحطة المحول منها", type:"select", optionPairs:sitePairs },
            { key:"to_site_id", label:"المحطة المحول إليها", type:"select", optionPairs:sitePairs },
            { key:"transfer_date", label:"تاريخ التحويل", type:"date" },
            { key:"reason", label:"السبب" },
          ]}
        />
      )}

      {tab === "reports" && <Reports equipment={visibleEquipment} workorders={scopedWO} pmplans={scopedPM} purchaserequests={scopedPR}
        transfers={scopedTransfers} users={users} spareparts={scopedParts} accessories={scopedAcc} readings={scopedReadings}
        invoices={invoices} sites={sites} activitylog={activitylog} canExportPrint={canExportPrint} isManager={isManager} exportSets={exportSets} invoiceRows={invoiceRows} />}

      {tab === "sites" && canSeeUsers && (
        <SectionTable title="المحطات" storageKey="sites" idField="site_id" idPrefix="site"
          data={sites} setData={setSites} canEdit={true} currentUser={currentUser} onLog={onLog}
          canExport={canExportPrint}
          columns={[
            { key:"site_id", label:"الرمز" },
            { key:"site_name", label:"اسم المحطة" },
          ]}
          fieldsDef={[
            { key:"site_name", label:"اسم المحطة" },
          ]}
        />
      )}

      {tab === "users" && canSeeUsers && (
        <SectionTable title="المستخدمون" storageKey="users" idField="user_id" idPrefix="user"
          data={users} setData={(l)=>setUsers(l.map(({ password, password_hash, ...r }) => r))} viewFilter={(u)=> isAdmin || rankOf(u) < 4} canEdit={true} currentUser={currentUser} onLog={onLog}
          canExport={canExportPrint} resolveSite={it=>it.site_id} sitePairs={sitePairs}
          columns={[
            { key:"username", label:"اسم المستخدم" },
            { key:"full_name", label:"الاسم الكامل" },
            { key:"role_name", label:"الصلاحية" },
            siteCol("site_id","الموقع"),
            { key:"workshop", label:"الورشة" },
          ]}
          fieldsDef={[
            { key:"username", label:"اسم المستخدم" },
            { key:"password", label:"كلمة المرور", type:"password", placeholder:"اتركها فارغة للإبقاء على الحالية (8 أحرف على الأقل عند التغيير)" },
            { key:"full_name", label:"الاسم الكامل" },
            { key:"role_name", label:"الصلاحية", type:"select", options:roleOptions },
            { key:"site_id", label:"الموقع", type:"select", optionPairs:sitePairs },
            { key:"workshop", label:"الورشة (لأمين المستودع وموظفي العمرات)", type:"select", optionPairs:[{ value:"", label:"— غير محدد —" }, ...WORKSHOPS.map(w => ({ value:w, label:w }))] },
          ]}
        />
      )}

      {tab === "log" && canSeeUsers && (
        <GenericTable title="سجل النشاط" items={activitylog} idField="id" canEdit={false}
          columns={[
            { key:"at", label:"التاريخ", render:item=> new Date(item.at).toLocaleString("en-US"), text:item=> new Date(item.at).toLocaleString("en-US") },
            { key:"by_name", label:"المستخدم" },
            { key:"section", label:"القسم", render:item=> SECTION_LABELS[item.section] || item.section, text:item=> SECTION_LABELS[item.section] || item.section },
            { key:"action", label:"الإجراء" },
            { key:"record", label:"الرقم" },
          ]}
        />
      )}

      {invoiceOpen && (
        <InvoiceModal onClose={()=>setInvoiceOpen(false)} onSave={saveInvoice}
          equipmentOptionPairs={equipmentOptionPairs} eqText={eqText}
          partNames={partNameOptions} brands={distinctValues(spareparts,"brand")} countries={distinctValues(spareparts,"country")}
          sitePairs={sitePairs} showSite={isManager} defaultSite={isManager ? "" : currentUser.site_id} />
      )}

      {viewImage && (
        <div className="modal-bg" onClick={()=>setViewImage(null)}>
          <div className="modal wide" onClick={e=>e.stopPropagation()} style={{ textAlign:"center" }}>
            <div className="topbar"><h3>صورة الفاتورة</h3><button className="icon-btn" onClick={()=>setViewImage(null)}><IconX size={14}/></button></div>
            {viewImage.loading && <p style={{ color:"var(--muted)" }}>جارٍ تحميل الصورة...</p>}
            {viewImage.error && <p className="error">{viewImage.error}</p>}
            {viewImage.src && <img src={viewImage.src} style={{ maxWidth:"100%", borderRadius:6 }} />}
          </div>
        </div>
      )}

      {equipSummaryId && equipmentById[equipSummaryId] && (
        <EquipmentSummaryModal item={equipmentById[equipSummaryId]} workorders={scopedWO} pmplans={scopedPM}
          spareparts={scopedParts} accessories={scopedAcc} transfers={scopedTransfers} readings={scopedReadings}
          siteName={siteName} onClose={()=>setEquipSummaryId(null)} />
      )}

      {catalogView && (
        <CatalogModal part={catalogView} onClose={()=>setCatalogView(null)} onReorder={startReorder}
          canEdit={canEdit} eqText={eqText} invoiceMap={invoiceMap} showPrice={finReceipt} />
      )}
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
