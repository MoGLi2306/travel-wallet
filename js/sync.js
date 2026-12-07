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
    cats:t.cats||[], code:t.code||"", segs:t.segs||[],
    people:t.people.map(p => p.id === "me" ? {id:self, name:S.myName || "חבר"} : p) };
}
function metaIn(t, m, u){
  for (const k of ["name","start","end","home","local","country","cats","code","segs"]) if (m[k] !== undefined) t[k] = m[k];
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
  if (await ingestInbox(t, P, inMap)) changed = true;
  s.pulledAt = Date.now();
  return changed;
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
