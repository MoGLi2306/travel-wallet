/* ================= sub-trips (segments) =================
   A trip can be split into parts: countries, cities, anything with a date range (t.segs = [{id,name,start,end,local,country}]).
   Each part may have its own local currency and country: they are the defaults for new expenses on its dates.
   An expense belongs to every part whose dates contain it. Choosing a part in the header bar shows the hero,
   the strip, the feed and the Statistics tab for that part only; the Group tab always covers the whole trip,
   because debts are settled for the whole trip. The parts sync to friends; the budget of each part is personal
   (t.segBudgets) like every other budget, and so is which part is on screen (t.viewSeg). */
const segsOf = t => (t.segs || []).slice().sort((a,b) => (a.start||"").localeCompare(b.start||""));
const inSeg = (s, e) => e.date >= s.start && e.date <= s.end;
// the part that covers a date (the one that starts last, if parts overlap); while a part is on screen, a date outside every part falls back to it
const segAt = (t, d) => segsOf(t).filter(s => d >= s.start && d <= s.end).pop() || curSeg(t);
const localOf = (t, d = today()) => { const s = segAt(t, d); return s && s.local || t.local || t.home; };
const countryOf = (t, d = today()) => { const s = segAt(t, d); return s && s.country || t.country || ""; };
// "last currency used" is remembered per part, so Argentina does not start in reais
const curKey = (t, d = today()) => { const s = segAt(t, d); return s && s.local ? t.id + ":" + s.id : t.id; };
const lastCurOf = t => S.lastCur && S.lastCur[curKey(t)];
const setLastCur = (t, cur) => { S.lastCur = S.lastCur || {}; S.lastCur[curKey(t)] = cur; };
const curSeg = t => t.viewSeg && (t.segs || []).find(s => s.id === t.viewSeg) || null;
// the trip as the screen should show it: the whole trip, or one part of it (read only: never save this object)
function viewOf(t){
  const s = curSeg(t);
  if (!s) return t;
  return { ...t, name:s.name, start:s.start, end:s.end, budget:(t.segBudgets||{})[s.id] || 0, expenses:t.expenses.filter(e => inSeg(s,e)), seg:s };
}
function renderSegBar(t){
  const segs = segsOf(t), bar = $("#segBar");
  bar.hidden = !segs.length;
  if (!segs.length) return;
  const cur = curSeg(t);
  bar.innerHTML = `<button data-seg="" class="${cur ? "" : "on"}">כל הטיול</button>` +
    segs.map(s => `<button data-seg="${s.id}" class="${cur && cur.id === s.id ? "on" : ""}">${esc(s.name)}</button>`).join("") +
    `<button data-seg-edit aria-label="עריכת חלקי הטיול">✏️</button>`;
  bar.querySelectorAll("[data-seg]").forEach(b => b.onclick = () => { t.viewSeg = b.dataset.seg || ""; save(); render(); });
  bar.querySelector("[data-seg-edit]").onclick = () => openSegs();
  const on = bar.querySelector(".on"); if (on) on.scrollIntoView({inline:"center", block:"nearest"});
}
// rows for the Statistics tab: each part side by side (total, per day)
function segRows(t){
  return segsOf(t).map((s,i) => {
    const ex = t.expenses.filter(e => isExp(e) && inSeg(s,e)), v = sum(ex, e => costOf(t,e));
    const days = dayDiff(s.start, s.end) + 1, past = clamp(dayDiff(s.start, today()) + 1, 0, days);
    return { key:s.id, n:`${s.name} · ${heDate(s.start,{day:"numeric",month:"numeric"})}–${heDate(s.end,{day:"numeric",month:"numeric"})}${past ? ` · ${fmt0(v / past)} ליום` : ""}`, v, c:CAT_COLORS[i % CAT_COLORS.length] };
  });
}

/* ---------- the parts sheet ---------- */
let segDraft = [];
function openSegs(){
  const t = trip();
  segDraft = segsOf(t).map(s => ({...s, budget:(t.segBudgets||{})[s.id] || ""}));
  if (!segDraft.length) segDraft.push(newSeg(t));
  drawSegs(); openSheet("#segSheet");
}
function newSeg(t){
  const last = segDraft.length ? segDraft.reduce((a,s) => s.end > a ? s.end : a, "") : "";
  const start = last ? addDays(last, 1) : t.start || today();
  return { id:uid(), name:"", start, end:t.end && t.end >= start ? t.end : start, budget:"", local:"", country:"" };
}
function drawSegs(){
  const t = trip();
  $("#segList").innerHTML = segDraft.map((s,i) => `<div class="seg-card" data-i="${i}">
    <div class="seg-head"><div class="field"><label>שם החלק</label><input data-k="name" value="${esc(s.name)}" placeholder="מדינה, עיר…" list="countryList"></div><button class="small-btn alt" data-del aria-label="מחיקה">🗑️</button></div>
    <div class="row2"><div class="field"><label>מתאריך</label><input type="date" data-k="start" value="${s.start}"></div>
      <div class="field"><label>עד תאריך</label><input type="date" data-k="end" value="${s.end}"></div></div>
    <div class="row2"><div class="field"><label>מדינה</label><input data-k="country" value="${esc(s.country||"")}" placeholder="—" list="countryList"></div>
      <div class="field"><label>מטבע מקומי</label><select data-k="local">${curOptions([s.local || t.local, t.home])}</select></div></div>
    <div class="field"><label>תקציב לחלק הזה (רק שלי, לא חובה)</label><input type="number" inputmode="decimal" data-k="budget" value="${s.budget}" placeholder="—"></div></div>`).join("")
    || `<div class="note">אין חלקים. הטיול מוצג כולו.</div>`;
  $$("#segList .seg-card").forEach(c => {
    const s = segDraft[+c.dataset.i];
    const cur = c.querySelector("[data-k=local]"), ctry = c.querySelector("[data-k=country]");
    cur.value = s.local || t.local; s.local = cur.value;
    // typing a known country fills the currency; a part named after a country gets that country too
    const fromCountry = n => { const k = COUNTRY_CUR[n.trim()]; if (k && [...cur.options].some(o => o.value === k)){ cur.value = s.local = k; } };
    c.querySelectorAll("[data-k]").forEach(inp => inp.oninput = inp.onchange = () => {
      s[inp.dataset.k] = inp.value;
      if (inp.dataset.k === "country") fromCountry(inp.value);
      if (inp.dataset.k === "name" && COUNTRY_CUR[inp.value.trim()] && (!s.country || COUNTRY_CUR[s.country])){ ctry.value = s.country = inp.value.trim(); fromCountry(s.country); }
    });
    c.querySelector("[data-del]").onclick = () => { segDraft.splice(+c.dataset.i, 1); drawSegs(); };
  });
  $("#segAuto").hidden = !t.expenses.some(e => isExp(e) && e.country);
}
$("#segAdd").onclick = () => { segDraft.push(newSeg(trip())); drawSegs(); const l = $$("#segList .seg-card"); if (l.length) l[l.length-1].querySelector("input").focus(); };
// one part per country, from the first to the last day with an expense there
$("#segAuto").onclick = () => {
  const t = trip(), r = {};
  t.expenses.filter(e => isExp(e) && e.country).forEach(e => { const o = r[e.country] = r[e.country] || {s:e.date, e:e.date}; if (e.date < o.s) o.s = e.date; if (e.date > o.e) o.e = e.date; });
  const list = Object.entries(r).sort((a,b) => a[1].s.localeCompare(b[1].s));
  if (!list.length) return;
  if (segDraft.some(s => s.name) && !confirm("להחליף את החלקים שכאן בחלוקה לפי מדינות?")) return;
  // currency: the country's own, or else the one used most there (other than the home currency)
  const usedCur = n => { const c = {}; t.expenses.filter(e => e.country === n && e.cur !== t.home).forEach(e => c[e.cur] = (c[e.cur]||0) + 1); return Object.keys(c).sort((a,b) => c[b]-c[a])[0]; };
  segDraft = list.map(([n,o]) => ({ id:uid(), name:n, start:o.s, end:o.e, budget:"", country:n, local:COUNTRY_CUR[n] || usedCur(n) || t.local }));
  drawSegs(); toast("נוצרו חלקים לפי המדינות של ההוצאות. אפשר לתקן תאריכים");
};
$("#segSave").onclick = () => {
  const t = trip(), list = segDraft.filter(s => s.name.trim() || s.start);
  for (const s of list){
    if (!s.name.trim()){ toast("לכל חלק צריך שם"); return; }
    if (!s.start || !s.end){ toast(`"${s.name}": צריך תאריך התחלה וסיום`); return; }
    if (s.end < s.start){ toast(`"${s.name}": תאריך הסיום לפני ההתחלה`); return; }
  }
  t.segs = list.map(s => ({ id:s.id, name:s.name.trim(), start:s.start, end:s.end, local:s.local || "", country:(s.country||"").trim() }));
  t.segBudgets = {}; list.forEach(s => { const b = parseFloat(s.budget); if (b > 0) t.segBudgets[s.id] = b; });
  if (!curSeg(t)) t.viewSeg = "";
  touchMeta(t); save(); closeSheets(); fillCurSelects(); render();
  toast(list.length ? `נשמרו ${list.length} חלקים. בוחרים חלק בפס שמתחת לשם הטיול` : "החלוקה הוסרה");
};
$("#tSegs").onclick = () => { if (!editingTrip){ toast("קודם שומרים את הטיול"); return; } openSegs(); };
