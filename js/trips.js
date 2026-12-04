/* ================= trips ================= */
const COUNTRY_CUR = {"ישראל":"ILS","ברזיל":"BRL","ארגנטינה":"ARS","צ'ילה":"CLP","פרו":"PEN","קולומביה":"COP","מקסיקו":"MXN","ארצות הברית":"USD","קנדה":"CAD",
  "תאילנד":"THB","וייטנאם":"VND","יפן":"JPY","הודו":"INR","סרי לנקה":"LKR","פיליפינים":"PHP","אינדונזיה":"IDR","בריטניה":"GBP","צרפת":"EUR","איטליה":"EUR",
  "ספרד":"EUR","פורטוגל":"EUR","גרמניה":"EUR","הולנד":"EUR","יוון":"EUR","קפריסין":"EUR","טורקיה":"TRY","גאורגיה":"GEL","הונגריה":"HUF","צ'כיה":"CZK",
  "פולין":"PLN","רומניה":"RON","אוסטריה":"EUR","שווייץ":"CHF","איחוד האמירויות":"AED","מרוקו":"MAD","מצרים":"EGP","ירדן":"JOD","אוסטרליה":"AUD",
  "ניו זילנד":"NZD","דרום אפריקה":"ZAR","קוסטה ריקה":"CRC","קובה":"CUP","סין":"CNY","הונג קונג":"HKD","סינגפור":"SGD","מלזיה":"MYR","קוריאה":"KRW",
  "דרום קוריאה":"KRW","איסלנד":"ISK","דנמרק":"DKK","שוודיה":"SEK","נורווגיה":"NOK","בולגריה":"BGN","אירלנד":"EUR","בלגיה":"EUR","קרואטיה":"EUR","מונטנגרו":"EUR"};
let localTouched = false;
$("#tLocal").addEventListener("change", () => { localTouched = true; });
$("#tCountry").addEventListener("input", () => {
  const c = COUNTRY_CUR[$("#tCountry").value.trim()], sel = $("#tLocal");
  if (!c || localTouched || ![...sel.options].some(o => o.value === c)) return;
  if (sel.value !== c){ sel.value = c; sel.classList.add("flash"); setTimeout(() => sel.classList.remove("flash"), 900); }
});
let editingTrip = null;
function openTrip(t){
  editingTrip = t || null; localTouched = false;
  fillCurSelects();
  $("#tripTitle").textContent = t ? "הגדרות הטיול" : "טיול חדש";
  $("#tName").value = t ? t.name : ""; $("#tStart").value = t ? t.start : ""; $("#tEnd").value = t ? t.end : "";
  $("#tBudget").value = t && t.budget ? t.budget : ""; $("#tMode").value = t ? t.budgetMode || "mine" : "mine";
  $("#tHome").value = t ? t.home : (trip().home || "ILS"); $("#tLocal").value = t ? t.local : "USD"; $("#tCountry").value = t ? t.country || "" : "";
  $("#tPeopleWrap").hidden = !!t && !S.fresh; $("#tPeople").value = "";
  $("#delTrip").hidden = !t || S.trips.length < 2;
  openSheet("#tripSheet");
}
$("#saveTrip").onclick = () => {
  const d = { name:$("#tName").value.trim() || "טיול חדש", start:$("#tStart").value, end:$("#tEnd").value, budget:parseFloat($("#tBudget").value) || 0,
    budgetMode:$("#tMode").value, home:$("#tHome").value || "ILS", local:$("#tLocal").value || "USD", country:$("#tCountry").value.trim() };
  if (d.start && d.end && d.end < d.start){ toast("תאריך הסיום לפני ההתחלה"); return; }
  if ((d.start && !d.end) || (!d.start && d.end)){ toast("צריך גם תאריך התחלה וגם תאריך סיום"); return; }
  if (editingTrip){
    if (editingTrip.home !== d.home && editingTrip.expenses.length){
      if (!confirm(`להמיר את כל ההוצאות ל-${d.home} לפי השערים הנוכחיים?`)) return;
      editingTrip.expenses.forEach(e => { e.rate = rateTo(e.cur, d.home); e.hv = r2(e.amount * e.rate); e.updatedAt = Date.now(); });
      if (editingTrip.budget && d.budget === editingTrip.budget) d.budget = r2(d.budget * rateTo(editingTrip.home, d.home));
    }
    if (S.fresh) $("#tPeople").value.split(/[,،]/).map(s=>s.trim()).filter(Boolean).forEach(n => editingTrip.people.push({id:uid(), name:n}));
    Object.assign(editingTrip, d); touchMeta(editingTrip); delete S.fresh;
  } else {
    const id = uid();
    const people = [{id:"me",name:"אני"}, ...$("#tPeople").value.split(/[,،]/).map(s=>s.trim()).filter(Boolean).map(n => ({id:uid(), name:n}))];
    S.trips.push({ id, ...d, people, cats:[], catBudgets:{}, expenses:[] }); S.current = id; delete S.fresh;
  }
  save(); closeSheets(); fillCurSelects(); render();
};
$("#delTrip").onclick = () => {
  if (!confirm(`למחוק את "${editingTrip.name}" ואת כל ההוצאות שלו? אי אפשר לבטל.`)) return;
  editingTrip.expenses.forEach(e => { if (e.photo) idb.del(e.id).catch(()=>{}); });
  S.trips = S.trips.filter(t => t !== editingTrip); S.current = S.trips[0].id; save(); closeSheets(); render();
};
function selectTrip(id){ S.current = id; Object.assign(F,{cat:"",person:""}); save(); fillCurSelects(); render(); }
$("#tripSel").onchange = ev => { if (ev.target.value === "__new"){ ev.target.value = S.current; openTrip(); return; } selectTrip(ev.target.value); };
$("#editTripBtn").onclick = () => openTrip(trip());
$("#mTrips").onclick = () => {
  const rows = S.trips.map(t => ({t, st:stats(t)})).sort((a,b) => (b.t.start||"").localeCompare(a.t.start||""));
  const grand = {}; rows.forEach(({t,st}) => grand[t.home] = (grand[t.home]||0) + st.total);
  $("#tripsList").innerHTML = rows.map(({t,st}) => {
    const days = st.tdays || st.elapsed || 0, perDay = days ? st.total / days : 0;
    return `<div class="trip-card ${t.id===S.current?"cur":""}" data-trip="${t.id}"><div class="top2"><b>${esc(t.name)}</b><b class="num">${fmt(st.total,t.home)}</b></div>
      <div class="note" style="margin:4px 0 0">${t.start ? `${heDate(t.start,{day:"numeric",month:"short",year:"2-digit"})} · ${st.tdays} ימים · ` : ""}${t.expenses.filter(isExp).length} הוצאות${perDay ? ` · ${fmt(perDay,t.home)} ליום` : ""}${t.budget ? ` · ${Math.round(st.total/t.budget*100)}% מהתקציב` : ""}</div>
      ${t.budget ? `<div class="mini"><i style="width:${Math.min(st.total/t.budget*100,100)}%;background:${st.total>t.budget?"var(--bad)":"var(--brand)"}"></i></div>` : ""}</div>`; }).join("") +
    `<div class="note" style="margin-top:10px">סה"כ בכל הטיולים: ${Object.entries(grand).map(([c,v]) => `<b class="num">${fmt(v,c)}</b>`).join(" + ")}</div>`;
  $$("[data-trip]").forEach(c => c.onclick = () => { selectTrip(c.dataset.trip); closeSheets(); });
  openSheet("#tripsSheet");
};

/* ================= sharing a trip between phones (merge) ================= */
function remapTrip(t, map){
  const m = id => map[id] ?? id, mo = o => { if (!o) return o; const r = {}; for (const [k,v] of Object.entries(o)) r[m(k)] = (r[m(k)]||0) + v; return r; };
  t.people = t.people.map(p => ({...p, id:m(p.id)}));
  t.expenses.forEach(e => { if (e.paidBy) e.paidBy = m(e.paidBy); if (e.among) e.among = e.among.map(m); if (e.from) e.from = m(e.from); if (e.to) e.to = m(e.to); e.splitV = mo(e.splitV); e.payers = mo(e.payers); });
  return t;
}
$("#mShareTrip").onclick = async () => {
  const t = JSON.parse(JSON.stringify(trip()));
  const myId = "u_" + S.devId;
  remapTrip(t, {me: myId});
  t.people = t.people.map(p => p.id === myId ? {...p, name:S.myName || "חבר"} : p);
  t.expenses.forEach(e => { e.photo = false; });
  if (!S.myName){ const n = prompt("איך החברים קוראים לך? (יופיע אצלם ברשימה)"); if (n && n.trim()){ S.myName = n.trim(); save(); t.people = t.people.map(p => p.id === myId ? {...p, name:S.myName} : p); } }
  const file = new File([JSON.stringify({kind:"trip", from:S.myName || "", trip:t})], `${trip().name}.json`, {type:"application/json"});
  if (navigator.canShare && navigator.canShare({files:[file]})){ try { await navigator.share({files:[file], title:trip().name, text:`הטיול "${trip().name}" – פתח בארנק טיולים: ☰ ← פתיחת קובץ`}); return; } catch(e){ if (e.name === "AbortError") return; } }
  download(file.name, file); toast("הקובץ ירד – שלח אותו לחבר בוואטסאפ");
};
async function importTrip(d){
  const inc = d.trip, myId = "u_" + S.devId;
  if (!inc || !inc.people || !inc.expenses) throw 0;
  // who am I in the incoming trip?
  let meId = inc.people.some(p => p.id === myId) ? myId : null;
  if (!meId){
    const cand = inc.people.filter(p => p.id !== "me");
    const guess = cand.find(p => S.myName && p.name.trim() === S.myName.trim());
    if (guess) meId = guess.id;
    else {
      const ans = prompt(`מי אתה ברשימה של הטיול "${inc.name}"?\n` + cand.map((p,i) => `${i+1}. ${p.name}`).join("\n") + `\n0. אני לא ברשימה (להוסיף אותי)`, "1");
      if (ans === null) return false;
      const i = parseInt(ans) - 1; meId = cand[i] ? cand[i].id : null;
    }
  }
  if (meId) remapTrip(inc, {[meId]:"me"});
  inc.people = inc.people.filter(p => p.id !== "me"); inc.people.unshift({id:"me", name:"אני"});
  const local = S.trips.find(x => x.id === inc.id);
  if (!local){ inc.cats = inc.cats || []; inc.catBudgets = inc.catBudgets || {}; S.trips.push(inc); S.current = inc.id; return `הטיול "${inc.name}" נוסף (${inc.expenses.length} הוצאות)`; }
  // merge: same people by id or by name, expenses by id (newer edit wins)
  const map = {};
  inc.people.forEach(p => { if (p.id === "me" || local.people.some(x => x.id === p.id)) return;
    const same = local.people.find(x => x.id !== "me" && x.name.trim() === p.name.trim()); if (same) map[p.id] = same.id; });
  remapTrip(inc, map);
  inc.people.forEach(p => { if (!local.people.some(x => x.id === p.id)) local.people.push(p); });
  let added = 0, updated = 0;
  inc.expenses.forEach(e => { const i = local.expenses.findIndex(x => x.id === e.id);
    if (i < 0){ local.expenses.push(e); added++; }
    else if ((e.updatedAt||0) > (local.expenses[i].updatedAt||0)){ e.photo = local.expenses[i].photo; local.expenses[i] = e; updated++; } });
  S.current = local.id;
  return `מוזג: ${added} הוצאות חדשות, ${updated} עודכנו`;
}
