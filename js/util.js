/* ================= utilities ================= */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid = () => Math.random().toString(36).slice(2,10) + Date.now().toString(36).slice(-3);
const pad = n => String(n).padStart(2,"0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const addDays = (s,n) => { const d = new Date(s+"T12:00"); d.setDate(d.getDate()+n); return ymd(d); };
const dayDiff = (a,b) => Math.round((new Date(b+"T12:00") - new Date(a+"T12:00")) / 864e5);
const heDate = (s,o={weekday:"short",day:"numeric",month:"short"}) => new Date(s+"T12:00").toLocaleDateString("he-IL",o);
const r2 = n => Math.round(n*100)/100;
const clamp = (n,a,b) => Math.min(Math.max(n,a),b);
const sum = (arr,f=x=>x) => arr.reduce((s,x)=>s+f(x),0);
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
// "12+8*2", "1,250.5", "12,5" → number
function evalAmount(s){
  s = String(s ?? "").trim(); if (!s) return 0;
  s = s.replace(/(\d),(\d{3})(?!\d)/g,"$1$2").replace(/,/g,".").replace(/[×xX]/g,"*").replace(/÷/g,"/").replace(/−/g,"-");
  if (!/^[\d.+\-*/() ]+$/.test(s)) return NaN;
  try { const v = Function('"use strict";return (' + s + ')')(); return isFinite(v) ? v : NaN; } catch(e){ return NaN; }
}

/* ================= constants ================= */
const DEF_CATS = [
  {n:"לינה",     ic:"🛏️", c:"#3b82f6", kw:["הוסטל","airbnb","מלון","לינה","חדר","hostel","hotel","בוקינג","booking","צימר"]},
  {n:"אוכל",     ic:"🍜", c:"#16a34a", kw:["מסעדה","אוכל","שתייה","פופקורן","קפה","בר ","סופר","ארוחה","ארוחת","בירה","פיצה","מים","גלידה","המבורגר","שווארמה","coffee","food","בוקר","צהריים","ערב","קוקטייל","יין"]},
  {n:"טיסות",    ic:"✈️", c:"#ca8a04", kw:["טיסה","טיסות","flight","מזוודה","כבודה"]},
  {n:"אטרקציות", ic:"🎟️", c:"#e11d48", kw:["כרטיס","משחק","nba","כדורסל","כדורגל","טיול","סיור","מוזיאון","הופעה","פארק","קרנבל","tour","מסיבה","מועדון","שייט"]},
  {n:"קניות",    ic:"🛍️", c:"#9333ea", kw:["בגדים","גופייה","נעליים","חנות","מתנה","מזכרת","חולצה","קניון","מכנסיים"]},
  {n:"תחבורה",   ic:"🚕", c:"#ea580c", kw:["אוטובוס","מטרו","אובר","uber","טקסי","מונית","שאטל","רכבת","דלק","השכרת רכב","bolt","בולט","חניה","מעבורת"]},
  {n:"תקשורת",   ic:"📶", c:"#0891b2", kw:["סים","esim","אינטרנט","חבילת גלישה","airalo"]},
  {n:"ביטוח ובריאות", ic:"🩺", c:"#be185d", kw:["ביטוח","רופא","תרופה","בית מרקחת","פארם"]},
  {n:"עמלות",    ic:"🏧", c:"#475569", kw:["עמלה","עמלת","כספומט","atm","fee"]},
  {n:"אחר",      ic:"📦", c:"#64748b", kw:[]}
];
const CAT_COLORS = ["#0d9488","#f59e0b","#8b5cf6","#ef4444","#10b981","#6366f1","#f97316","#14b8a6"];
const PAYS = [
  {id:"card",n:"אשראי",ic:"💳"},{id:"cash",n:"מזומן",ic:"💵"},{id:"apple",n:"Apple / Google Pay",ic:"📱"},
  {id:"transfer",n:"העברה / Bit",ic:"🔁"},{id:"prepaid",n:"כרטיס נטען",ic:"🪪"}
];
const MODES = {equal:"שווה", shares:"חלקים", exact:"סכומים", percent:"אחוזים"};
const SYM = {ILS:"₪",USD:"$",EUR:"€",GBP:"£",BRL:"R$",THB:"฿",JPY:"¥",INR:"₹",TRY:"₺",GEL:"₾",KRW:"₩",VND:"₫",PHP:"₱"};
const NO_DEC = new Set(["JPY","KRW","VND","HUF","COP","CLP","IDR","PYG","ISK","UGX"]);
// units of currency per 1 ILS (used only until live rates load)
const FALLBACK = {ILS:1,USD:0.27,EUR:0.25,GBP:0.215,BRL:1.55,THB:9.4,JPY:41,ARS:270,MXN:5.4,COP:1100,PEN:1.02,CLP:255,CHF:0.24,CZK:6.3,HUF:100,PLN:1.08,TRY:9.6,GEL:0.74,AED:1.0,INR:23,VND:7000,AUD:0.42,CAD:0.38,KRW:380,PHP:15.5,IDR:4400,SGD:0.36,NZD:0.46,DKK:1.87,SEK:2.9,NOK:2.95,RON:1.25,BGN:0.49,EGP:13.3,JOD:0.19,MAD:2.6,ZAR:4.9,CNY:1.95,HKD:2.1,MYR:1.2,ISK:37};
const CUR_WORDS = {"₪":"ILS","שקל":"ILS","שקלים":"ILS",'ש"ח':"ILS","שח":"ILS","nis":"ILS","דולר":"USD","דולרים":"USD","$":"USD","יורו":"EUR","€":"EUR","ריאל":"BRL","ריאלים":"BRL","R$":"BRL","באט":"THB","בהט":"THB","ין":"JPY","פאונד":"GBP","£":"GBP","זלוטי":"PLN","פורינט":"HUF","לירה":"TRY","לארי":"GEL","דירהם":"AED","רופי":"INR","דונג":"VND","קרונה":"CZK","פרנק":"CHF","וון":"KRW","סול":"PEN"};
const COUNTRIES = ["ישראל","ברזיל","ארגנטינה","צ'ילה","פרו","קולומביה","מקסיקו","ארצות הברית","קנדה","תאילנד","וייטנאם","יפן","הודו","סרי לנקה","פיליפינים","אינדונזיה","בריטניה","צרפת","איטליה","ספרד","פורטוגל","גרמניה","הולנד","יוון","קפריסין","טורקיה","גאורגיה","הונגריה","צ'כיה","פולין","רומניה","אוסטריה","שווייץ","איחוד האמירויות","מרוקו","מצרים","ירדן","אוסטרליה","ניו זילנד","דרום אפריקה","קוסטה ריקה","קובה"];
const AV_COLORS = ["#0f766e","#7c3aed","#db2777","#ea580c","#2563eb","#65a30d","#0891b2","#b45309"];
