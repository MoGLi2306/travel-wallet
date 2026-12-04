/* ================= expense form ================= */
let D = null, editing = null, catTouched = false, rateEdited = false;
const amt = () => evalAmount($("#fAmount").value);
const totalAmt = () => { const a = amt(); return a > 0 ? a * (1 + (D && D.type === "expense" ? (D.tip||0) : 0)/100) : 0; };
function blankDraft(t){
  return { type:"expense", amount:"", cur:S.lastCur && S.lastCur[t.id] || t.local || t.home, desc:"", cat:"אחר", date:today(), days:1, pay:S.lastPay || "card",
    paid:"paid", due:"", paidBy:"me", among:["me"], splitMode:"equal", splitV:{}, payers:{}, tip:0, country:t.country||"", excl:false, notes:"", loc:null, photo:false, from:"", to:"me", rate:null };
}
function openExp(e, preset){
  const t = trip();
  editing = e || null; catTouched = !!e; rateEdited = false;
  D = e ? JSON.parse(JSON.stringify(e)) : {...blankDraft(t), ...(preset||{})};
  D.splitMode = D.splitMode || "equal"; D.splitV = D.splitV || {}; D.payers = D.payers || {}; D.tip = D.tip || 0; D.among = D.among || ["me"];
  if (e && e.cur !== t.home && Math.abs(e.rate - rateTo(e.cur, t.home)) > 1e-6) rateEdited = "kept";
  D.photoData = null; D.photoRemoved = false;
  if (!D.from) D.from = others(t)[0] ? others(t)[0].id : "me";
  $("#expTitle").textContent = e ? ({transfer:"עריכת העברה", cash:"עריכת משיכה"}[e.type] || "עריכת הוצאה") : "הוצאה חדשה";
  fillCurSelects();
  $("#fAmount").value = e ? (e.base ?? e.amount) : (D.amount || ""); $("#fCur").value = D.cur; $("#fDesc").value = D.desc || ""; $("#fDate").value = D.date;
  $("#fDays").value = D.days || 1; $("#fPaid").value = D.paid || "paid"; $("#fDue").value = D.due || ""; $("#fCountry").value = D.country || "";
  $("#fExcl").checked = !!D.excl; $("#fNotes").value = D.notes || ""; $("#fFee").value = "";
  $("#delExp").hidden = !e;
  $("#fMore").open = !!(e && (e.tip || (e.days||1) > 1 || e.paid === "unpaid" || e.notes || e.photo || e.excl || (e.country && e.country !== t.country)));
  drawForm();
  if (e && e.photo) idb.get(e.id).then(u => { if (u && D && editing === e){ D.photoData = u; showPhoto(u); } }).catch(()=>{});
  else showPhoto(null);
  openSheet("#expSheet");
  if (!e){ setTimeout(() => $("#fAmount").focus(), 260); warmPos(); }
}
function drawForm(){
  const t = trip(), ty = D.type, exp = ty === "expense";
  $$("#fType button").forEach(b => b.classList.toggle("on", b.dataset.v === ty));
  $("#trOnly").hidden = ty !== "transfer"; $("#cashOnly").hidden = ty !== "cash";
  $("#expOnly").hidden = !exp; $("#expOnly2").hidden = !exp; $("#expOnly3").hidden = !exp; $("#fDaysWrap").hidden = !exp; $("#fTipWrap").hidden = !exp;
  $("#fDueWrap").style.visibility = D.paid === "unpaid" ? "visible" : "hidden";
  $("#fTipWrap").innerHTML = `<span class="note" style="margin:0;align-self:center">טיפ / שירות:</span>` + [0,10,12,15,20].map(p => `<button class="chip ${D.tip===p?"on":""}" data-tip="${p}">${p ? p + "%" : "בלי"}</button>`).join("");
  if (ty === "transfer"){
    const o = sel => t.people.map(p => `<option value="${p.id}" ${p.id===sel?"selected":""}>${esc(p.id==="me"?"אני":p.name)}</option>`).join("");
    $("#fFrom").innerHTML = o(D.from); $("#fTo").innerHTML = o(D.to);
  }
  if (exp){
    $("#fCats").innerHTML = allCats(t).map(c => `<button class="chip ${c.n===D.cat?"on":""}" data-c="${esc(c.n)}">${c.ic} ${esc(c.n)}</button>`).join("") + `<button class="chip add" id="addCat">＋ קטגוריה</button>`;
    $("#fPay").innerHTML = PAYS.map(p => `<button class="chip ${p.id===D.pay?"on":""}" data-p="${p.id}">${p.ic} ${p.n}</button>`).join("");
    const os = others(t), all = t.people.map(p=>p.id);
    $("#groupBox").hidden = !os.length;
    if (os.length){
      const presets = [
        ["רק שלי", "me", ["me"]],
        [os.length===1 ? "חצי חצי (כל אחד שילם)" : "כל אחד שילם את שלו", "each", all],
        [os.length===1 ? "שילמתי על שנינו" : "שילמתי על כולם", "me", all],
        ...os.map(p => [`${p.name} שילם ${os.length===1?"הכל":"על כולם"}`, p.id, all])
      ];
      const same = (a,b) => a.length === b.length && a.every(x => b.includes(x));
      $("#fPresets").innerHTML = presets.map(([l,pb,am],i) => `<button class="chip ${D.splitMode==="equal" && D.paidBy===pb && same(D.among,am)?"on":""}" data-pr="${i}">${esc(l)}</button>`).join("");
      $$("#fPresets .chip").forEach(b => b.onclick = () => { const p = presets[+b.dataset.pr]; D.paidBy = p[1]; D.among = [...p[2]]; D.splitMode = "equal"; drawForm(); });
      $("#fPaidBy").innerHTML = t.people.map(p => `<option value="${p.id}" ${p.id===D.paidBy?"selected":""}>${esc(p.id==="me"?"אני":p.name)}</option>`).join("") +
        `<option value="each" ${D.paidBy==="each"?"selected":""}>כל אחד את החלק שלו</option><option value="multi" ${D.paidBy==="multi"?"selected":""}>כמה אנשים שילמו…</option>`;
      $$("#fSplitMode button").forEach(b => b.classList.toggle("on", b.dataset.v === D.splitMode));
      $("#fAmong").hidden = D.splitMode !== "equal";
      $("#fAmong").innerHTML = t.people.map(p => `<button class="chip ${D.among.includes(p.id)?"on":""}" data-a="${p.id}">${esc(p.id==="me"?"אני":p.name)}</button>`).join("");
      drawPV("#fSplitVals", D.splitMode === "equal" ? null : D.splitV, D.splitMode);
      drawPV("#fPayers", D.paidBy === "multi" ? D.payers : null, "payers");
    }
    $("#fLocBtn").textContent = D.loc ? "📍 מיקום נשמר ✕" : (!editing && locOn() ? "📍 יישמר אוטומטית" : "📍 שמירת מיקום"); $("#fLocBtn").classList.toggle("set", !!D.loc);
  }
  updateConv();
}
// per-person value inputs (split by shares / amounts / percent, or who paid how much)
function drawPV(sel, obj, mode){
  const box = $(sel), t = trip();
  if (!obj){ box.hidden = true; box.innerHTML = ""; return; }
  box.hidden = false;
  const unit = mode === "percent" ? "%" : mode === "shares" ? "חלקים" : $("#fCur").value;
  box.innerHTML = (mode === "payers" ? `<div class="sum-line" style="padding-top:8px">כמה כל אחד שילם:</div>` : "") +
    t.people.map(p => `<div class="pv"><span>${esc(p.id==="me"?"אני":p.name)}</span><input type="text" inputmode="decimal" data-pv="${p.id}" value="${obj[p.id] ?? ""}" placeholder="0"><small>${esc(unit)}</small></div>`).join("") +
    `<div class="sum-line" data-sum></div>`;
  box.querySelectorAll("input").forEach(i => i.oninput = () => { const v = evalAmount(i.value); obj[i.dataset.pv] = isNaN(v) ? 0 : v; pvSum(box, obj, mode); shareNote(); });
  pvSum(box, obj, mode);
}
function pvSum(box, obj, mode){
  const s = sum(Object.values(obj).filter(x => x > 0)), el = box.querySelector("[data-sum]"), cur = $("#fCur").value;
  let txt = "", ok = true;
  if (mode === "percent"){ ok = Math.abs(s - 100) < 0.5; txt = ok ? `✓ 100%` : `סה"כ ${r2(s)}% · ${s < 100 ? "חסרים " + r2(100-s) : "עודף " + r2(s-100)}%`; }
  else if (mode === "exact"){ const a = amt() || 0; ok = Math.abs(s - a) < 0.01 + a*0.001; txt = ok ? `✓ מסתכם ל-${fmt(a,cur)}` : `סה"כ ${fmt(s,cur)} מתוך ${fmt(a,cur)} · ${s < a ? "נשאר " + fmt(a-s,cur) : "עודף " + fmt(s-a,cur)}`; }
  else if (mode === "payers"){ const a = totalAmt() || 0; ok = Math.abs(s - a) < 0.01 + a*0.001; txt = ok ? `✓ מסתכם ל-${fmt(a,cur)}` : `שולם ${fmt(s,cur)} מתוך ${fmt(a,cur)} · ${s < a ? "חסר " + fmt(a-s,cur) : "עודף " + fmt(s-a,cur)}`; }
  else { ok = s > 0; txt = s ? `סה"כ ${r2(s)} חלקים` : "תן לכל אחד מספר חלקים (למשל 2 למי שאכל כפול)"; }
  el.textContent = txt; el.className = "sum-line " + (ok ? "ok" : "bad");
}
function draftHV(){ const a = totalAmt(); return a ? a * currentRate() : 0; }
function currentRate(){
  const t = trip(), cur = $("#fCur").value;
  if (cur === t.home) return 1;
  if (rateEdited === true){ const v = parseFloat($("#fRate") && $("#fRate").value); if (v > 0) return v; }
  if (rateEdited === "kept" || (editing && editing.cur === cur && !rateEdited)) return editing.rate;
  return rateTo(cur, t.home);
}
function updateConv(){
  const t = trip(), raw = $("#fAmount").value, a = amt(), tot = totalAmt(), c = $("#fCur").value, el = $("#fConv");
  if (!c) return;
  const expr = /[+\-*/×÷−]/.test(raw.replace(/^-/,"")) ? (isNaN(a) ? "⚠️ ביטוי לא תקין · " : `= ${fmt(a,c)} · `) : "";
  const tipTxt = D && D.type === "expense" && D.tip && a > 0 ? `כולל טיפ ${D.tip}%: ${fmt(tot,c)} · ` : "";
  if (c === t.home){ el.innerHTML = expr || tipTxt ? `<span>${esc(expr + tipTxt).replace(/ · $/,"")}</span>` : ""; }
  else if (rateEdited === true){ /* keep the manual rate input */ }
  else {
    const rate = currentRate();
    el.innerHTML = `<span>${esc(expr + tipTxt)}${tot ? `≈ <b class="num">${fmt(tot*rate)}</b> · ` : ""}<span class="num">1 ${c} = ${rate.toPrecision(4)} ${t.home}</span>${rateEdited==="kept"?" (שער שמור)":""}</span><button id="editRate">שער ידני</button>`;
    $("#editRate").onclick = () => { rateEdited = true; el.innerHTML = `<span>1 ${c} =</span><input id="fRate" type="number" step="any" inputmode="decimal" value="${rate.toPrecision(5)}"><span>${t.home}</span><button id="resetRate">שער אוטומטי</button>`;
      $("#fRate").oninput = shareNote; $("#resetRate").onclick = () => { rateEdited = false; updateConv(); }; $("#fRate").focus(); };
  }
  if (D && D.type === "expense" && others(t).length){
    if (D.splitMode === "exact") pvSum($("#fSplitVals"), D.splitV, "exact");
    if (D.paidBy === "multi") pvSum($("#fPayers"), D.payers, "payers");
  }
  shareNote();
}
function shareNote(){
  const t = trip(); if (!D || D.type !== "expense" || !others(t).length){ $("#fShareNote").textContent = ""; return; }
  const hv = draftHV(); if (!hv){ $("#fShareNote").textContent = ""; return; }
  const s = sh({type:"expense", hv, paidBy:D.paidBy, among:D.among, splitMode:D.splitMode, splitV:D.splitV, payers:D.payers});
  const myShare = s.share.me || 0, myPaid = s.paid.me || 0, net = myPaid - myShare;
  const parts = D.splitMode !== "equal" ? " · " + t.people.filter(p => s.share[p.id]).map(p => `${p.id==="me"?"אני":p.name} ${fmt(s.share[p.id])}`).join(", ") : "";
  $("#fShareNote").textContent = `אני שילמתי ${fmt(myPaid)} · העלות שלי ${fmt(myShare)}` + (Math.abs(net) > .01 ? ` · ${net > 0 ? "חייבים לי" : "אני חייב"} ${fmt(Math.abs(net))}` : "") + parts;
}
function guessCat(t, desc){
  const d = " " + desc.toLowerCase() + " ";
  for (const c of (t.cats||[])) if (d.includes(c.n.toLowerCase())) return c.n;
  const order = ["טיסות","עמלות","לינה","תחבורה","תקשורת","ביטוח ובריאות","קניות","אוכל","אטרקציות"];
  for (const n of order){ const c = DEF_CATS.find(x => x.n === n); if (c.kw.some(k => d.includes(k))) return n; }
  return null;
}
function showPhoto(u){ const p = $("#fPhotoPrev"); p.hidden = !u; if (u) p.querySelector("img").src = u; $("#fPhotoBtn").textContent = u ? "📷 החלפת תמונה" : "📷 קבלה / תמונה"; $("#fPhotoBtn").classList.toggle("set", !!u); }

$$("#fType button").forEach(b => b.onclick = () => { D.type = b.dataset.v; drawForm(); });
$("#fAmount").oninput = updateConv;
$("#fAmount").onkeydown = e => { if (e.key === "Enter"){ e.preventDefault(); const v = amt(); if (/[+\-*/×÷−]/.test($("#fAmount").value.replace(/^-/,"")) && v > 0){ $("#fAmount").value = r2(v); updateConv(); } else $("#saveExp").click(); } };
$("#fOps").onclick = ev => { const b = ev.target.closest("button"); if (!b) return; const inp = $("#fAmount");
  if (b.classList.contains("eq")){ const v = amt(); if (v > 0) inp.value = r2(v); }
  else inp.value = inp.value.replace(/[+\-*/×÷−]\s*$/,"") + b.textContent;
  updateConv(); inp.focus(); };
$("#fTipWrap").onclick = ev => { const b = ev.target.closest("[data-tip]"); if (!b) return; D.tip = +b.dataset.tip; drawForm(); };
$("#fCur").onchange = () => { if (rateEdited) rateEdited = false; drawForm(); };
$("#fDesc").oninput = () => { if (catTouched) return; const g = guessCat(trip(), $("#fDesc").value); if (g && g !== D.cat){ D.cat = g; drawForm(); } };
$("#fPaid").onchange = () => { D.paid = $("#fPaid").value; $("#fDueWrap").style.visibility = D.paid === "unpaid" ? "visible" : "hidden"; };
$("#fPaidBy").onchange = () => {
  D.paidBy = $("#fPaidBy").value;
  if (D.paidBy === "multi" && !Object.keys(D.payers).length){ const a = totalAmt(); D.payers = {me: a ? r2(a/2) : 0}; }
  if (!["each","multi"].includes(D.paidBy) && D.splitMode === "equal" && !D.among.includes(D.paidBy) && D.among.length === 1) D.among = [D.paidBy];
  drawForm(); };
$("#fSplitMode").onclick = ev => { const b = ev.target.closest("button"); if (!b) return; const m = b.dataset.v, t = trip();
  if (m !== D.splitMode){
    const ppl = D.among.length > 1 ? D.among : t.people.map(p=>p.id), a = amt() || 0;
    D.splitV = {};
    if (m === "shares") ppl.forEach(p => D.splitV[p] = 1);
    if (m === "percent") ppl.forEach((p,i) => D.splitV[p] = i === ppl.length-1 ? r2(100 - r2(100/ppl.length)*(ppl.length-1)) : r2(100/ppl.length));
    if (m === "exact") ppl.forEach((p,i) => D.splitV[p] = i === ppl.length-1 ? r2(a - r2(a/ppl.length)*(ppl.length-1)) : r2(a/ppl.length));
    D.splitMode = m;
  }
  drawForm(); };
$("#fCats").onclick = ev => { const b = ev.target.closest(".chip"); if (!b) return;
  if (b.id === "addCat"){ const t = trip(); const n = (prompt("שם הקטגוריה החדשה:") || "").trim(); if (!n) return;
    if (allCats(t).some(c => c.n === n)){ D.cat = n; drawForm(); return; }
    const ic = (prompt("אימוג'י לקטגוריה:", "🏷️") || "🏷️").trim();
    t.cats = t.cats || []; t.cats.push({n, ic, c:CAT_COLORS[t.cats.length % CAT_COLORS.length]}); touchMeta(t); save(); D.cat = n; catTouched = true; drawForm(); return; }
  D.cat = b.dataset.c; catTouched = true; drawForm(); };
$("#fPay").onclick = ev => { const b = ev.target.closest(".chip"); if (!b) return; D.pay = b.dataset.p; drawForm(); };
$("#fAmong").onclick = ev => { const b = ev.target.closest(".chip"); if (!b) return; const id = b.dataset.a;
  D.among = D.among.includes(id) ? D.among.filter(x => x !== id) : [...D.among, id];
  if (!D.among.length) D.among = [id]; drawForm(); };
$("#fLocBtn").onclick = () => {
  if (D.loc){ D.loc = null; drawForm(); return; }
  if (!navigator.geolocation){ toast("המכשיר לא תומך במיקום"); return; }
  $("#fLocBtn").textContent = "📍 מאתר…";
  navigator.geolocation.getCurrentPosition(p => { D.loc = {lat:Math.round(p.coords.latitude*1e4)/1e4, lng:Math.round(p.coords.longitude*1e4)/1e4}; drawForm(); toast("המיקום נשמר"); },
    () => { drawForm(); toast("לא הצלחתי לקבל מיקום"); }, {timeout:10000, maximumAge:300000});
};
$("#fPhotoBtn").onclick = () => $("#fPhoto").click();
$("#fPhoto").onchange = async ev => { const f = ev.target.files[0]; if (!f) return; try { D.photoData = await shrink(f); D.photoRemoved = false; showPhoto(D.photoData); if (!amt()) scanReceipt(); } catch(e){ toast("לא הצלחתי לטעון את התמונה"); } ev.target.value = ""; };
$("#fPhotoDel").onclick = () => { D.photoData = null; D.photoRemoved = true; showPhoto(null); };
$("#fPhotoPrev img").onclick = () => openViewer($("#fPhotoPrev img").src);
$("#fScan").onclick = () => scanReceipt(true);
async function scanReceipt(manual){
  if (!D || !D.photoData) return;
  const btn = $("#fScan"); btn.textContent = "🔎 קורא את הקבלה…"; btn.disabled = true;
  try {
    await loadTess();
    const r = await Tesseract.recognize(D.photoData, "eng");
    const a = receiptAmount(r.data.text || "");
    if (a){ if (!amt() || manual) { $("#fAmount").value = a; updateConv(); } toast(`זוהה סכום: ${a} · בדוק שהוא נכון`); }
    else toast("לא זיהיתי סכום בקבלה – הזן ידנית");
  } catch(e){ if (manual) toast("זיהוי קבלה צריך חיבור לאינטרנט"); }
  btn.textContent = "🔎 זיהוי סכום מהקבלה"; btn.disabled = false;
}

$("#saveExp").onclick = async () => {
  const t = trip();
  const base = amt();
  if (isNaN(base)){ toast("הסכום לא תקין"); $("#fAmount").focus(); return; }
  if (!base || base <= 0){ toast("נא להזין סכום"); $("#fAmount").focus(); return; }
  const amount = r2(totalAmt()), cur = $("#fCur").value, rate = currentRate(), hv = r2(amount * rate);
  const common = { amount, cur, rate, hv, date:$("#fDate").value || today(), notes:$("#fNotes").value.trim(), updatedAt:Date.now() };
  let data;
  if (D.type === "transfer"){
    const from = $("#fFrom").value, to = $("#fTo").value;
    if (from === to){ toast("צריך שני אנשים שונים"); return; }
    data = { ...common, type:"transfer", from, to, desc:$("#fDesc").value.trim() || "החזר חוב" };
  } else if (D.type === "cash"){
    data = { ...common, type:"cash", desc:"משיכת מזומן" };
  } else {
    const os = others(t).length;
    if (os){
      const vals = Object.values(D.splitV).filter(x => x > 0), s = sum(vals);
      if (D.splitMode === "percent" && Math.abs(s - 100) >= 0.5){ toast(`האחוזים מסתכמים ל-${r2(s)}%, צריך 100%`); return; }
      if (D.splitMode === "exact" && Math.abs(s - base) >= 0.01 + base*0.001){ toast(`הסכומים מסתכמים ל-${fmt(s,cur)} ולא ל-${fmt(base,cur)}`); return; }
      if (D.splitMode === "shares" && !s){ toast("צריך לתת לפחות לאחד חלקים"); return; }
      if (D.paidBy === "multi"){ const ps = sum(Object.values(D.payers).filter(x => x > 0)); if (Math.abs(ps - amount) >= 0.01 + amount*0.001){ toast(`מי ששילם מסתכם ל-${fmt(ps,cur)} ולא ל-${fmt(amount,cur)}`); return; } }
    }
    const splitMode = os ? D.splitMode : "equal";
    const among = splitMode === "equal" ? (os ? (D.among.length ? D.among : ["me"]) : ["me"]) : Object.keys(D.splitV).filter(k => D.splitV[k] > 0);
    data = { ...common, type:"expense", desc:$("#fDesc").value.trim(), cat:D.cat, days:clamp(parseInt($("#fDays").value)||1,1,365), pay:D.pay,
      paid:$("#fPaid").value, due:$("#fPaid").value === "unpaid" ? $("#fDue").value : "", paidBy:os ? D.paidBy : "me", among, splitMode,
      splitV:splitMode === "equal" ? null : {...D.splitV}, payers:os && D.paidBy === "multi" ? {...D.payers} : null,
      tip:D.tip || 0, base:D.tip ? base : null, country:$("#fCountry").value.trim(), excl:$("#fExcl").checked, loc:D.loc || null };
    S.lastPay = D.pay;
  }
  S.lastCur = S.lastCur || {}; S.lastCur[t.id] = cur;
  let e;
  if (editing){ e = editing; for (const k of Object.keys(e)) if (!["id","createdAt","photo"].includes(k)) delete e[k]; Object.assign(e, data); }
  else { e = { id:uid(), createdAt:Date.now(), ...data }; t.expenses.push(e); autoLoc(e); }
  if (D.photoData && D.type === "expense"){ try { await idb.put(e.id, D.photoData); e.photo = true; } catch(err){ toast("התמונה לא נשמרה"); } }
  else if (D.photoRemoved || D.type !== "expense"){ if (e.photo) idb.del(e.id).catch(()=>{}); e.photo = false; }
  // ATM fee → its own expense
  const fee = parseFloat($("#fFee").value);
  if (D.type === "cash" && fee > 0 && !editing)
    t.expenses.push({ id:uid(), createdAt:Date.now()+1, updatedAt:Date.now(), type:"expense", date:e.date, desc:"עמלת משיכה", cat:"עמלות", cur:t.home, amount:fee, rate:1, hv:fee,
      paidBy:"me", among:["me"], splitMode:"equal", paid:"paid", due:"", pay:"card", days:1, excl:false, country:t.country||"", notes:"" });
  save(); closeSheets(); render();
  const k = sh(e), net = (k.paid.me||0) - (k.share.me||0), al = budgetAlert(t,e);
  toast((e.type === "transfer" ? `✅ ${pname(t,e.from)} העביר ${fmt(e.hv)} ל${pname(t,e.to)}`
    : e.type === "cash" ? `✅ ${fmt(e.amount,e.cur)} נכנסו לארנק המזומן${fee > 0 ? ` · עמלה ${fmt(fee)}` : ""}`
    : `✅ ${e.desc || e.cat} — ${fmt(e.hv)} | ${e.cat}${Math.abs(net) > .01 && others(t).length ? ` | ${net>0?"חייבים לי":"אני חייב"} ${fmt(Math.abs(net))}` : ""}`) + (al ? "\n" + al : ""));
};
$("#delExp").onclick = () => {
  const t = trip(), e = editing, i = t.expenses.indexOf(e); if (i < 0) return;
  t.expenses.splice(i,1); if (t.sync){ t.tomb = t.tomb || []; t.tomb.push(e.id); } save(); closeSheets(); render();
  let undone = false;
  toast(`נמחק: ${e.desc || e.cat || "העברה"}`, "ביטול", () => { undone = true; t.expenses.splice(i,0,e); e.updatedAt = Date.now(); if (t.tomb) t.tomb = t.tomb.filter(x => x !== e.id); save(); render(); });
  setTimeout(() => { if (!undone && e.photo) idb.del(e.id).catch(()=>{}); }, 6000);
};
