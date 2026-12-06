/* ================= cloud sync (Firestore REST, no SDK) =================
   trips/{key}            meta doc  {j: JSON of trip settings + people, u: updatedAt}
   trips/{key}/x/{id}     one doc per expense {j: JSON, u: updatedAt}  ({deleted:true} = removed)
   trips/{key}/inbox/{id} Apple Pay payments posted by an iPhone Shortcut
   Locally each user is "me"; in the cloud each user has a stable id (t.sync.selfId).
   Only what involves another person is shared. An expense that is mine alone never leaves this phone
   (pushTrip sends a delete in its place), and the budget stays per person. */
const CFG = window.TW_CONFIG || {};
const syncReady = () => !!(CFG.projectId && CFG.apiKey);
const FSBASE = () => `https://firestore.googleapis.com/v1/projects/${CFG.projectId}/databases/(default)/documents`;
const FSNAME = path => `projects/${CFG.projectId}/databases/(default)/documents/${path}`;
let syncTimer = null, syncing = false, syncErr = null, lastSync = null;
async function fsReq(method, path, body){
  const url = (path.startsWith("http") ? path : `${FSBASE()}/${path}`);
  const r = await fetch(url + (url.includes("?") ? "&" : "?") + "key=" + encodeURIComponent(CFG.apiKey),
    { method, headers: body ? {"Content-Type":"application/json"} : {}, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 404) return null;
  if (!r.ok){ let m = ""; try { m = (await r.json()).error.message; } catch(e){} throw new Error(`${r.status} ${m}`); }
  return r.status === 204 ? {} : r.json();
}
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), b => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
function idMap(t, dir){ // "out": local → cloud ids, "in": cloud → local ids
  const self = t.sync.selfId;
  return dir === "out" ? {me:self} : {[self]:"me"};
}
function mapExp(e, map){
  const m = id => map[id] ?? id, mo = o => { if (!o) return o; const r = {}; for (const [k,v] of Object.entries(o)) r[m(k)] = v; return r; };
  const c = JSON.parse(JSON.stringify(e));
  if (c.paidBy) c.paidBy = m(c.paidBy); if (c.among) c.among = c.among.map(m); if (c.from) c.from = m(c.from); if (c.to) c.to = m(c.to);
  c.splitV = mo(c.splitV); c.payers = mo(c.payers);
  return c;
}
// true when the row involves someone besides me (a split, a payment for someone, a transfer)
const isShared = e => [e.paidBy, e.from, e.to, ...(e.among||[]), ...Object.keys(e.payers||{})].some(id => id && id !== "me");
function metaOut(t){
  const self = t.sync.selfId;
  return { tid:t.id, name:t.name, start:t.start, end:t.end, home:t.home, local:t.local, country:t.country,
    cats:t.cats||[],
    people:t.people.map(p => p.id === "me" ? {id:self, name:S.myName || "חבר"} : p) };
}
function metaIn(t, m, u){
  for (const k of ["name","start","end","home","local","country","cats"]) if (m[k] !== undefined) t[k] = m[k];
  const self = t.sync.selfId;
  (m.people||[]).forEach(p => {
    if (p.id === self) return;
    const local = t.people.find(x => x.id === p.id);
    if (local) local.name = p.name; else t.people.push({id:p.id, name:p.name});
  });
  t.metaU = u;
}
/* End-to-end encryption. The trip key (in the join link, never sent to the server) yields two unrelated values:
   path = SHA-256("tw-path:"+key) → the document address in the cloud (also what the Apple Pay Shortcut knows)
   ck   = SHA-256("tw-enc:"+key)  → AES-256-GCM key; only the phones that have the link can read the data.
   The server stores only ciphertext (field c), plus the edit time (u) and server time (s) needed for syncing. */
const TE = new TextEncoder(), TD = new TextDecoder(), tcCache = {};
const b64 = a => { let s = ""; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function tc(t){
  const key = t.sync.key;
  if (!tcCache[key]){
    const h = async s => new Uint8Array(await crypto.subtle.digest("SHA-256", TE.encode(s)));
    const path = Array.from((await h("tw-path:" + key)).slice(0,16), b => b.toString(16).padStart(2,"0")).join("");
    const ck = await crypto.subtle.importKey("raw", await h("tw-enc:" + key), "AES-GCM", false, ["encrypt","decrypt"]);
    tcCache[key] = {path, ck};
  }
  t.sync.path = tcCache[key].path;
  return tcCache[key];
}
async function seal(ck, obj, id){ // id is bound in, so a ciphertext cannot be moved to another document
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM", iv, additionalData:TE.encode(id)}, ck, TE.encode(JSON.stringify(obj))));
  const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12); return b64(all);
}
async function unseal(ck, s, id){
  try { const a = unb64(s); return JSON.parse(TD.decode(await crypto.subtle.decrypt({name:"AES-GCM", iv:a.slice(0,12), additionalData:TE.encode(id)}, ck, a.slice(12)))); }
  catch(e){ return null; } // wrong key or tampered: ignore
}
// s = server time of the write; pulls ask only for docs with s >= last seen (keeps reads tiny on the free tier)
const wr = async (ck, path, id, obj, u) => ({ update:{ name:FSNAME(path), fields:{ c:{stringValue:await seal(ck, obj, id)}, u:{integerValue:String(u)} } },
  updateTransforms:[{ fieldPath:"s", setToServerValue:"REQUEST_TIME" }] });
async function pushTrip(t){
  const s = t.sync, started = Date.now(), since = s.pushedAt || 0, writes = [], {path:P, ck} = await tc(t);
  if ((t.metaU||0) >= since || !since) writes.push(await wr(ck, `trips/${P}`, "meta", metaOut(t), t.metaU || started));
  const out = idMap(t,"out");
  const firstPrivate = !s.privV; // once: remove personal rows that older versions already uploaded
  for (const e of t.expenses.filter(e => (e.updatedAt||e.createdAt||0) >= since || !since || (firstPrivate && !isShared(e)))){
    const u = e.updatedAt || e.createdAt || started;
    if (!isShared(e)){ writes.push(await wr(ck, `trips/${P}/x/${e.id}`, e.id, {deleted:true}, u)); continue; }
    const c = mapExp(e,out); c.photo = false;
    writes.push(await wr(ck, `trips/${P}/x/${e.id}`, e.id, c, u)); }
  for (const id of (t.tomb||[])) writes.push(await wr(ck, `trips/${P}/x/${id}`, id, {deleted:true}, started));
  for (let i = 0; i < writes.length; i += 400) await fsReq("POST", `${FSBASE()}:commit`, {writes:writes.slice(i,i+400)});
  s.pushedAt = started; s.privV = 1; t.tomb = [];
  return writes.length;
}
// "…:05.12Z" and "…:05.123456Z" must compare correctly as text: pad the fraction to 9 digits
const normTs = v => String(v).replace(/(\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z$/, (m, hms, f) => `${hms}.${(f||"").padEnd(9,"0")}Z`);
async function pullTrip(t){
  const s = t.sync; let changed = false; const {path:P, ck} = await tc(t);
  const meta = await fsReq("GET", `trips/${P}`);
  if (meta && meta.fields && meta.fields.c){ const u = +meta.fields.u.integerValue;
    if (u > (t.metaU||0)){ const m = await unseal(ck, meta.fields.c.stringValue, "meta"); if (m){ metaIn(t, m, u); changed = true; } } }
  const inMap = idMap(t,"in");
  const q = { structuredQuery:{ from:[{collectionId:"x"}], orderBy:[{field:{fieldPath:"s"}}] } };
  if (s.lastS) q.structuredQuery.where = { fieldFilter:{ field:{fieldPath:"s"}, op:"GREATER_THAN_OR_EQUAL", value:{timestampValue:s.lastS} } };
  const res = await fsReq("POST", `${FSBASE()}/trips/${P}:runQuery`, q);
  const docs = (res || []).map(x => x.document).filter(Boolean);
  {
    for (const d of docs){
      if (d.fields.s && d.fields.s.timestampValue){ const ts = normTs(d.fields.s.timestampValue); if (!s.lastS || ts > normTs(s.lastS)) s.lastS = ts; }
      const id = d.name.split("/").pop(), u = +d.fields.u.integerValue, data = d.fields.c ? await unseal(ck, d.fields.c.stringValue, id) : null;
      if (!data) continue;
      const i = t.expenses.findIndex(x => x.id === id);
      if (data.deleted){ if (i >= 0 && isShared(t.expenses[i]) && (t.expenses[i].updatedAt||0) <= u){ t.expenses.splice(i,1); changed = true; } continue; }
      if ((t.tomb||[]).includes(id)) continue;
      const e = mapExp(data, inMap); e.id = id; e.updatedAt = u;
      if (i < 0){ t.expenses.push(e); changed = true; }
      else if (u > (t.expenses[i].updatedAt||0)){ e.photo = t.expenses[i].photo; t.expenses[i] = e; changed = true; }
    }
  }
  // Apple Pay inbox → expenses (id derived from the inbox doc, so two phones never double-add)
  const ib = await fsReq("GET", `trips/${P}/inbox?pageSize=100`);
  for (const d of ((ib && ib.documents) || [])){
    const did = d.name.split("/").pop(), id = "ap_" + did, f = d.fields || {};
    const val = k => (f[k] && (f[k].stringValue ?? f[k].doubleValue ?? f[k].integerValue)) ?? "";
    if (val("by") && inMap[val("by")] !== "me") continue; // another member's payment: their own phone adds it
    if (!t.expenses.some(x => x.id === id) && !(t.tomb||[]).includes(id)){
      const money = parseMoney(String(val("amount")), t);
      if (money){
        const by = inMap[val("by")] || (t.people.some(p => p.id === val("by")) ? val("by") : "me");
        const when = d.createTime ? ymd(new Date(d.createTime)) : today();
        const rate = money.cur === t.home ? 1 : rateTo(money.cur, t.home), merchant = String(val("merchant")).trim();
        const la = parseFloat(String(val("lat")).replace(",", ".")), ln = parseFloat(String(val("lng")).replace(",", "."));
        const apLoc = isFinite(la) && isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 && (la || ln) ? {lat:rnd4(la), lng:rnd4(ln)} : null;
        t.expenses.push({ id, type:"expense", createdAt:Date.now(), updatedAt:Date.now(), date:when, desc:merchant || "Apple Pay", cat:guessMerchant(t, merchant),
          cur:money.cur, amount:money.amount, rate, hv:r2(money.amount*rate), paidBy:by, among:[by], splitMode:"equal", paid:"paid", due:"", pay:"apple",
          days:1, excl:false, country:t.country||"", notes:val("card") ? `כרטיס ${val("card")}` : "", ap:true, loc:apLoc, apNew: others(t).length > 0 });
        changed = true;
        if (apLoc){ const ne = t.expenses.at(-1); geoGet(apLoc).then(info => onPlace(ne, info)); }
      }
    }
    await fsReq("DELETE", `trips/${P}/inbox/${did}`).catch(()=>{});
  }
  s.pulledAt = Date.now();
  return changed;
}
function parseMoney(str, t){
  let s = String(str).replace(/ /g," ").trim(); if (!s) return null;
  const syms = [["R$","BRL"],["US$","USD"],["NT$","TWD"],["A$","AUD"],["C$","CAD"],["€","EUR"],["₪","ILS"],["£","GBP"],["¥","JPY"],["฿","THB"],["₹","INR"],["₺","TRY"],["₾","GEL"],["₩","KRW"],["₫","VND"],["₱","PHP"],["$","$"]];
  let cur = null;
  for (const [k,v] of syms) if (s.includes(k)){ cur = v; break; }
  const code = s.match(/\b([A-Z]{3})\b/); if (code && (S.rates.r[code[1]] || FALLBACK[code[1]])) cur = code[1];
  if (cur === "$") cur = ["ARS","MXN","COP","CLP","AUD","CAD","NZD","SGD","HKD","TWD","USD"].includes(t.local) ? t.local : "USD";
  const m = s.match(/\d[\d.,\s]*\d|\d/); if (!m) return null;
  let n = m[0].replace(/\s/g,"");
  const last = Math.max(n.lastIndexOf("."), n.lastIndexOf(","));
  if (last >= 0 && n.length - last - 1 <= 2) n = n.slice(0,last).replace(/[.,]/g,"") + "." + n.slice(last+1); else n = n.replace(/[.,]/g,"");
  const amount = parseFloat(n);
  return amount > 0 ? {amount, cur: cur || t.local || t.home} : null;
}
function guessMerchant(t, m){
  const d = m.toLowerCase();
  const rules = [["תחבורה",/uber|99app|99 |bolt|cabify|lyft|taxi|metro|metrô|transit|bus|train|rail|gas|posto|shell|ipiranga|petrobras/],
    ["אוכל",/restaurant|restaurante|cafe|café|coffee|starbucks|bar|pizza|burger|mcdonald|bk |kfc|subway|padaria|lanchonete|supermerc|market|mercado|food|ifood|açaí|acai|sorvete/],
    ["לינה",/hotel|hostel|pousada|airbnb|booking|inn|resort/],
    ["קניות",/shop|store|loja|zara|h&m|nike|adidas|mall|shopping|renner|riachuelo/],
    ["אטרקציות",/museum|museu|ticket|ingresso|tour|park|parque|cinema|show/],
    ["תקשורת",/vivo|claro|tim |airalo|esim/],
    ["ביטוח ובריאות",/pharma|farmacia|farmácia|drogaria|drogasil|clinic|hospital/]];
  for (const [c,re] of rules) if (re.test(d)) return c;
  return guessCat(t, m) || "אחר";
}
let syncAgain = false;
async function syncAll(manual){
  if (!syncReady()) return;
  if (syncing){ syncAgain = true; return; }
  const ts = S.trips.filter(t => t.sync && t.sync.key && t.sync.selfId);
  if (!ts.length) return;
  syncing = true; setSyncIcon();
  let changed = false;
  try {
    for (const t of ts){ await pushTrip(t); if (await pullTrip(t)){ changed = true; await pushTrip(t); } }
    syncErr = null; lastSync = Date.now();
    try { localStorage.setItem(KEY2, JSON.stringify(S)); } catch(e){}
    if (changed) render();
    if (manual) toast("☁️ מסונכרן");
  } catch(e){ syncErr = navigator.onLine === false ? "אין חיבור לאינטרנט" : e.message; if (manual) toast("סנכרון נכשל: " + syncErr); }
  syncing = false; setSyncIcon();
  if ($("#syncSheet").classList.contains("open")) renderSync();
  if (syncAgain){ syncAgain = false; setTimeout(syncAll, 50); }
}
function scheduleSync(){ if (!syncReady() || !S.trips.some(t => t.sync)) return; clearTimeout(syncTimer); syncTimer = setTimeout(syncAll, 1500); }
function setSyncIcon(){
  const t = trip(), b = $("#syncBtn");
  if (t.sync) b.dataset.s = syncing ? "busy" : syncErr ? "err" : "ok"; else delete b.dataset.s;
  b.title = !t.sync ? "סנכרון ושיתוף" : syncErr ? "בעיית סנכרון: " + syncErr : "מסונכרן";
}
function joinLink(t){ return location.origin + location.pathname + "#join=" + t.sync.key; }
function renderSync(){
  const t = trip(), el = $("#syncBody");
  if (!syncReady()){ el.innerHTML = `<div class="card" style="line-height:1.7">השרת עוד לא חובר לאפליקציה.<br><span class="note" style="margin:0">צריך פעם אחת להגדיר פרויקט Firebase ולמלא את הקובץ config.js.</span></div>`; return; }
  if (!t.sync){
    el.innerHTML = `<div class="card" style="line-height:1.7;margin-bottom:8px">כשמפעילים סנכרון, הטיול "<b>${esc(t.name)}</b>" נשמר בענן:
      <br>• הוצאות משותפות (חלוקה, החזרים, מי שילם על מי) מתעדכנות לבד אצל כל מי שבטיול<br>• הוצאה שהיא רק שלך נשארת רק בטלפון שלך, וגם התקציב של כל אחד אישי
      <br>• אפשר לחבר Apple Pay כך שכל תשלום ייכנס לבד
      <br>• ההוצאות המשותפות לא הולכות לאיבוד אם הטלפון מתחלף
      <br><span class="note" style="margin:0">🔒 הכל מוצפן בטלפון לפני שהוא יוצא ממנו. רק מי שיש לו את קישור ההצטרפות יכול לקרוא את הטיול – גם לא השרת. אל תפרסם את הקישור בקבוצות. תמונות קבלות נשארות רק במכשיר.</span></div>
      <div class="field"><label>השם שלך (כך יראו אותך החברים)</label><input id="syName" value="${esc(S.myName||"")}" placeholder="השם שלך"></div>
      <button class="primary" id="syOn">☁️ הפעלת סנכרון לטיול הזה</button>`;
    $("#syOn").onclick = async () => {
      const n = $("#syName").value.trim(); if (!n){ toast("נא לכתוב שם"); $("#syName").focus(); return; }
      S.myName = n; t.sync = {key:newKey(), selfId:"u_" + S.devId, pushedAt:0}; touchMeta(t); t.expenses.forEach(e => { e.updatedAt = e.updatedAt || e.createdAt || Date.now(); });
      save(); renderSync(); await syncAll(true); renderSync(); };
    return;
  }
  const keyCard = `<div class="card keycard" style="margin-bottom:8px">
      <div style="font-weight:700;margin-bottom:4px">🔑 שמור את קישור הטיול</div>
      <div style="font-size:13.5px;line-height:1.6">הקישור הוא גם המפתח שפותח את ההצפנה. אם הטלפון יאבד – פותחים אותו בטלפון חדש, בוחרים את השם שלך, וההוצאות המשותפות חוזרות. הוצאות אישיות שמורות רק בטלפון, ולהן יש "גיבוי מלא" בתפריט.
      <b>בלי הקישור אי אפשר לשחזר את הטיול</b> – גם לא אנחנו. שמור אותו ב-Notes / בהודעה לעצמך, ואל תפרסם אותו בקבוצות.</div>
      <div class="row2" style="margin-top:10px"><button class="small-btn" id="syKeyCopy">📋 העתקה</button><button class="small-btn" id="syKeyShare">📤 שליחה לעצמי</button></div>
      ${t.sync.saved ? "" : `<button class="small-btn alt" id="syKeyOk" style="width:100%;margin-top:8px">שמרתי ✓</button>`}</div>`;
  el.innerHTML = (t.sync.saved ? "" : keyCard) + `<div class="card" style="margin-bottom:8px"><div class="lbl">מצב</div><div style="font-weight:500;margin-top:2px">${syncing ? "🔄 מסנכרן…" : syncErr ? "⚠️ " + esc(syncErr) : "✅ מסונכרן"}</div>
      <div class="hint">${lastSync ? "סנכרון אחרון " + new Date(lastSync).toLocaleTimeString("he-IL",{hour:"2-digit",minute:"2-digit"}) : ""} · ${t.people.length} משתתפים</div></div>
    <button class="menu-btn" id="syInvite">🤝<span>הזמנת חבר לטיול<small>שולח קישור – החבר פותח, בוחר מי הוא, ומתחיל להוסיף</small></span></button>
    <button class="menu-btn" id="syAp">🍏<span>חיבור Apple Pay<small>כל תשלום באייפון / שעון נכנס לבד</small></span></button>
    <button class="menu-btn" id="syNow">🔄<span>סנכרון עכשיו</span></button>
    ${t.sync.saved ? `<button class="menu-btn" id="syKey">🔑<span>קישור הטיול (לשחזור)<small>פותחים אותו בטלפון חדש כדי לקבל את הטיול בחזרה</small></span></button>` : ""}
    <button class="menu-btn" id="syOff">⛔<span>ניתוק המכשיר הזה מהסנכרון<small>הטיול נשאר במכשיר ובענן, רק מפסיק להתעדכן כאן</small></span></button>`;
  $("#syInvite").onclick = () => shareText(`הצטרף לטיול "${t.name}" בארנק טיולים 👇\n${joinLink(t)}`);
  $("#syNow").onclick = () => syncAll(true);
  const keyCopy = async () => { try { await navigator.clipboard.writeText(joinLink(t)); toast("הקישור הועתק ✓"); } catch(e){ prompt("העתק:", joinLink(t)); } };
  if ($("#syKeyCopy")){
    $("#syKeyCopy").onclick = keyCopy;
    $("#syKeyShare").onclick = () => shareText(`🔑 קישור שחזור לטיול "${t.name}" (ארנק טיולים) – לא לשתף:\n${joinLink(t)}`);
  }
  if ($("#syKeyOk")) $("#syKeyOk").onclick = () => { t.sync.saved = true; save(); renderSync(); toast("👍 מעולה"); };
  if ($("#syKey")) $("#syKey").onclick = () => { delete t.sync.saved; save(); renderSync(); };
  $("#syAp").onclick = openApplePay;
  $("#syOff").onclick = () => { if (!confirm("לנתק את המכשיר הזה מהסנכרון של הטיול?")) return; delete t.sync; save(); setSyncIcon(); renderSync(); };
}
$("#syncBtn").onclick = () => { renderSync(); openSheet("#syncSheet"); };

/* ---------- joining a trip from a link ---------- */
async function handleJoin(){
  const m = location.hash.match(/join=([a-z0-9]{16,})/); if (!m || handleJoin.busy === m[1]) return;
  handleJoin.busy = m[1]; setTimeout(() => { handleJoin.busy = null; }, 3000);
  try { history.replaceState(null, "", location.pathname + location.search); } catch(e){ try { location.hash = ""; } catch(e2){} }
  const key = m[1], have = S.trips.find(t => t.sync && t.sync.key === key);
  if (have){ selectTrip(have.id); syncAll(); return; }
  if (!syncReady()){ toast("הסנכרון לא מוגדר באפליקציה"); return; }
  $("#joinBody").innerHTML = `<div class="empty">טוען את הטיול…</div>`; openSheet("#joinSheet");
  let meta;
  try { const {path, ck} = await tc({sync:{key}}); const d = await fsReq("GET", `trips/${path}`); if (!d || !d.fields.c) throw new Error("הטיול לא נמצא");
    meta = await unseal(ck, d.fields.c.stringValue, "meta"); if (!meta) throw new Error("הקישור לא תקין"); }
  catch(e){ $("#joinBody").innerHTML = `<div class="empty">לא הצלחתי לטעון את הטיול<br><small>${esc(e.message)}</small></div>`; return; }
  $("#joinTitle").textContent = `הצטרפות ל"${meta.name}"`;
  $("#joinBody").innerHTML = `<div class="note">מי אתה ברשימה?</div><div class="chips">${meta.people.map(p => `<button class="chip" data-who="${esc(p.id)}">${esc(p.name)}</button>`).join("")}</div>
    <div class="lbl2">לא ברשימה?</div><div class="add-row"><input id="joinName" placeholder="השם שלך" value="${esc(S.myName||"")}"><button class="small-btn" id="joinNew">הצטרפות</button></div>`;
  const finish = async (selfId, name) => {
    if (name) S.myName = name;
    const t = { id: S.trips.some(x => x.id === meta.tid) ? uid() : meta.tid, name:meta.name, people:[{id:"me", name:"אני"}], budget:0, budgetMode:"mine", cats:[], catBudgets:{}, expenses:[], tomb:[],
      sync:{key, selfId, pushedAt:Date.now()} };
    metaIn(t, meta, 0);
    if (name){ touchMeta(t); t.sync.pushedAt = 0; }
    S.trips.push(t); S.current = t.id; delete S.fresh;
    save(); closeSheets(); fillCurSelects(); render(); await syncAll(); toast(`🤝 הצטרפת ל"${t.name}"`);
  };
  $$("#joinBody [data-who]").forEach(b => b.onclick = () => finish(b.dataset.who, meta.people.find(p => p.id === b.dataset.who).name));
  $("#joinNew").onclick = () => { const n = $("#joinName").value.trim(); if (!n){ toast("נא לכתוב שם"); return; } finish("u_" + S.devId, n); };
}

/* ---------- Apple Pay via iPhone Shortcuts ---------- */
async function openApplePay(){
  const t = trip(), {path:P} = await tc(t), url = `${FSBASE()}/trips/${P}/inbox?key=${CFG.apiKey}`;
  const body = `{"fields":{"amount":{"stringValue":"AMOUNT"},"merchant":{"stringValue":"MERCHANT"},"card":{"stringValue":"CARD"},"lat":{"stringValue":"LAT"},"lng":{"stringValue":"LNG"},"by":{"stringValue":"${t.sync.selfId}"}}}`;
  $("#apBody").innerHTML = `
    <div class="note" style="line-height:1.6">מגדירים פעם אחת באפליקציית <b>קיצורים</b> באייפון. מאותו רגע כל תשלום ב-Apple Pay (בהצמדה לקופה) נשלח לטיול "<b>${esc(t.name)}</b>" ונכנס לרשימה עם הסימון 🍏, על שמך. אחר כך אפשר לפתוח ולשנות חלוקה.</div>
    <div class="card" style="line-height:1.9;font-size:14px;margin-bottom:8px">
      <b>1.</b> פתח את <b>קיצורים</b> ← לשונית <b>אוטומציה</b> ← <b>＋</b><br>
      <b>2.</b> בחר <b>עסקה</b> (Transaction) ← סמן את הכרטיסים ב-Wallet ← <b>הפעל מיד</b> ← הבא<br>
      <b>3.</b> <b>אוטומציה ריקה חדשה</b> ← הוסף פעולה <b>קבל מיקום נוכחי</b> (Get Current Location), ואחריה פעולה <b>טקסט</b> – והדבק בה את "תבנית" (כפתור למטה)<br>
      <b>4.</b> בטקסט: סמן את המילה AMOUNT והחלף במשתנה <b>סכום</b> (Amount), את MERCHANT ב<b>סוחר</b> (Merchant), ואת CARD ב<b>כרטיס</b> (Card). את LAT החלף במשתנה <b>מיקום נוכחי</b>, לחץ עליו ובחר <b>קו רוחב</b> (Latitude), ואת LNG באותו משתנה עם <b>קו אורך</b> (Longitude) – כך כל תשלום נכנס עם המקום שבו שילמת<br>
      <b>5.</b> הוסף פעולה <b>קבל תוכן של URL</b> (Get Contents of URL) והדבק את "כתובת" (כפתור למטה)<br>
      <b>6.</b> לחץ על החץ ליד הכתובת: שיטה <b>POST</b> · כותרת: <span class="num">Content-Type</span> = <span class="num">application/json</span> · גוף הבקשה: <b>קובץ</b> ← בחר את המשתנה <b>טקסט</b><br>
      <b>7.</b> שמור. זהו!
    </div>
    <div class="row2"><button class="primary" id="apCopyBody" style="margin:0">📋 העתק תבנית</button><button class="primary" id="apCopyUrl" style="margin:0">📋 העתק כתובת</button></div>
    <button class="menu-btn" id="apTest" style="margin-top:8px">🧪<span>בדיקה: שליחת תשלום ניסיון<small>מדמה תשלום של R$ 12.50 ב-"Test Café" – יופיע ברשימה ואפשר למחוק</small></span></button>
    <div class="note">🔒 הכתובת הזו מאפשרת רק לשלוח תשלומים לטיול – היא לא מאפשרת לקרוא את ההוצאות. האפליקציה לא מקבלת שום גישה ל-Apple Pay או לכרטיס: נשלחים רק סכום, שם העסק ושם הכרטיס.</div>
    <div class="note">כל משתתף מגדיר את זה בטלפון שלו – התבנית שלו כוללת את השם שלו. אפל מפעילה את זה רק על תשלום בהצמדה (לא על קניות באינטרנט), ולפעמים זה מתעכב – כדאי להשוות לפירוט האשראי מדי פעם.</div>`;
  const copy = async (txt, what) => { try { await navigator.clipboard.writeText(txt); toast(`${what} הועתקה ✓`); } catch(e){ prompt("העתק:", txt); } };
  $("#apCopyBody").onclick = () => copy(body, "התבנית");
  $("#apCopyUrl").onclick = () => copy(url, "הכתובת");
  $("#apTest").onclick = async () => {
    try { await fsReq("POST", `trips/${P}/inbox`, JSON.parse(body.replace("AMOUNT","R$ 12,50").replace("MERCHANT","Test Café").replace("CARD","Test"))); await syncAll(); closeSheets(); toast("🍏 תשלום הניסיון התקבל ונוסף לרשימה"); }
    catch(e){ toast("הבדיקה נכשלה: " + e.message); }
  };
  openSheet("#apSheet");
}
