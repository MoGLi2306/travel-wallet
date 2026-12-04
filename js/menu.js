/* ================= menu: export / import / recap ================= */
const CSV_HEAD = ["תאריך","תיאור","קטגוריה","מטבע","סכום מקורי","סכום (מטבע בית)","שולם?","הערות","שילמתי","חלוקה","חייבים לי","אמצעי תשלום","מדינה","פריסה (ימים)"];
function download(name, blob){ const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href), 2000); }
const dmy = s => s ? s.split("-").reverse().join("/") : "";
$("#mCsv").onclick = () => {
  const t = trip();
  const rows = [...t.expenses].sort((a,b)=>a.date.localeCompare(b.date)).map(e => { const k = sh(e);
    return [dmy(e.date), e.desc, e.type==="transfer"?"העברה":e.type==="cash"?"משיכת מזומן":e.cat, e.cur, e.amount, e.hv,
      !isExp(e)||e.paid!=="unpaid" ? "שולם" : `לא שולם${e.due?" - יורד ב"+dmy(e.due):""}`, e.notes, r2(k.paid.me||0), splitLabel(t,e),
      r2((k.paid.me||0)-(k.share.me||0)), isExp(e)?(payOf(e.pay)||{}).n||"":"", e.country||"", e.days||1]; });
  const csv = "﻿" + [CSV_HEAD, ...rows].map(r => r.map(v => `"${String(v ?? "").replace(/"/g,'""')}"`).join(",")).join("\n");
  download(`${t.name}.csv`, new Blob([csv], {type:"text/csv;charset=utf-8"}));
};
function parseCSV(text){
  const rows = []; let row = [], f = "", q = false;
  for (let i=0;i<text.length;i++){ const c = text[i];
    if (q){ if (c === '"'){ if (text[i+1] === '"'){ f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ","){ row.push(f); f = ""; }
    else if (c === "\n" || c === "\r"){ if (c === "\r" && text[i+1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
    else f += c; }
  if (f || row.length){ row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
$("#mCsvIn").onclick = () => $("#csvFile").click();
$("#csvFile").onchange = async ev => {
  const file = ev.target.files[0]; ev.target.value = ""; if (!file) return;
  const t = trip(), rows = parseCSV((await file.text()).replace(/^﻿/,""));
  const h = rows.shift() || [], col = name => h.findIndex(x => x.trim().startsWith(name));
  const ci = {d:col("תאריך"), desc:col("תיאור"), cat:col("קטגוריה"), cur:col("מטבע"), amt:col("סכום מקורי"), hv:col("סכום ("), paid:col("שולם"), notes:col("הערות"), split:col("חלוקה"), pay:col("אמצעי"), country:col("מדינה"), days:col("פריסה")};
  if (ci.d < 0 || (ci.amt < 0 && ci.hv < 0)){ toast("הקובץ לא בפורמט המוכר (חסרות עמודות תאריך / סכום)"); return; }
  const partner = others(t)[0], all = t.people.map(p=>p.id);
  let n = 0;
  rows.forEach(r => {
    const g = i => i >= 0 ? (r[i]||"").trim() : "";
    const dd = g(ci.d).split(/[\/.-]/); if (dd.length < 3) return;
    const date = dd[0].length === 4 ? `${dd[0]}-${pad(dd[1])}-${pad(dd[2])}` : `${dd[2].length===2?"20"+dd[2]:dd[2]}-${pad(dd[1])}-${pad(dd[0])}`;
    const cur = (g(ci.cur) || t.home).toUpperCase(), amount = parseFloat(g(ci.amt).replace(/,/g,"")) || parseFloat(g(ci.hv).replace(/,/g,""));
    if (!amount) return;
    const hv = parseFloat(g(ci.hv).replace(/,/g,"")) || r2(amount * rateTo(cur, t.home));
    const split = g(ci.split), paidTxt = g(ci.paid);
    const base = { id:uid(), createdAt:Date.now()+n, updatedAt:Date.now(), date, desc:g(ci.desc), cur, amount, hv, rate:hv/amount, notes:g(ci.notes) };
    if (g(ci.cat) === "משיכת מזומן") t.expenses.push({...base, type:"cash"});
    else if (partner && /החזיר|שילם לי/.test(split)) t.expenses.push({...base, type:"transfer", from:partner.id, to:"me"});
    else {
      let paidBy = "me", among = ["me"];
      if (partner && /חצי|כל אחד/.test(split)){ paidBy = "each"; among = all; }
      else if (partner && /שנינו|כולם|אלמוג שילם הכל/.test(split)){ among = all; }
      else if (partner && new RegExp(reEsc(partner.name)).test(split)){ paidBy = partner.id; among = all; }
      const pay = (PAYS.find(p => p.n === g(ci.pay)) || {}).id || "card";
      const due = (paidTxt.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/) || []);
      t.expenses.push({...base, type:"expense", cat:allCats(t).some(c=>c.n===g(ci.cat)) ? g(ci.cat) : (guessCat(t,g(ci.desc))||"אחר"),
        paidBy, among, splitMode:"equal", paid:/לא שולם/.test(paidTxt) ? "unpaid" : "paid", due:due[3] ? `${due[3]}-${pad(due[2])}-${pad(due[1])}` : "", pay, days:parseInt(g(ci.days))||1, excl:false, country:g(ci.country)});
    }
    n++;
  });
  save(); closeSheets(); render(); toast(`יובאו ${n} שורות ✓`);
};
$("#mBackup").onclick = async () => {
  const photos = {};
  for (const t of S.trips) for (const e of t.expenses) if (e.photo){ try { const u = await idb.get(e.id); if (u) photos[e.id] = u; } catch(err){} }
  download(`travel-wallet-backup-${today()}.json`, new Blob([JSON.stringify({...S, photos})], {type:"application/json"}));
};
$("#mRestore").onclick = () => $("#jsonFile").click();
$("#jsonFile").onchange = async ev => {
  const file = ev.target.files[0]; ev.target.value = ""; if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (d.kind === "trip"){ const msg = await importTrip(d); if (!msg) return; save(); closeSheets(); fillCurSelects(); render(); toast("🤝 " + msg); return; }
    if (!d.trips || !d.trips.length) throw 0;
    if (!confirm(`לשחזר ${d.trips.length} טיולים מהגיבוי? הנתונים הנוכחיים במכשיר יוחלפו.`)) return;
    const photos = d.photos || {}; delete d.photos;
    const keepDev = S.devId;
    S = d.v === 2 ? d : migrate(d); S.rates = S.rates || {r:FALLBACK, at:null}; S.devId = S.devId || keepDev;
    for (const [k,v] of Object.entries(photos)) await idb.put(k,v).catch(()=>{});
    save(); closeSheets(); applyTheme(); fillCurSelects(); render(); toast("הגיבוי שוחזר ✓");
  } catch(e){ toast("הקובץ לא נראה כמו גיבוי או טיול תקין"); }
};
$("#mRates").onclick = () => refreshRates(true);
$("#myName").onchange = () => { S.myName = $("#myName").value.trim(); save(); };
let installEvt = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; });
$("#mInstall").onclick = () => {
  if (installEvt){ installEvt.prompt(); installEvt = null; return; }
  toast(/iphone|ipad/i.test(navigator.userAgent) ? "בספארי: כפתור השיתוף ⬆️ ← \"הוסף למסך הבית\"" : "בדפדפן: תפריט ⋮ ← \"התקן אפליקציה\" / \"הוסף למסך הבית\"");
};
$("#mRecap").onclick = async () => {
  const t = trip(), st = stats(t);
  try { await document.fonts.load("700 40px Rubik"); } catch(e){}
  const W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
  const grd = g.createLinearGradient(0,0,W,H); grd.addColorStop(0,"#14b8a6"); grd.addColorStop(.55,"#0f766e"); grd.addColorStop(1,"#0b3f3a");
  g.fillStyle = grd; g.fillRect(0,0,W,H);
  g.fillStyle = "rgba(255,255,255,.06)"; g.beginPath(); g.arc(W-60,140,260,0,7); g.fill(); g.beginPath(); g.arc(80,H-120,200,0,7); g.fill();
  g.direction = "rtl"; g.textAlign = "right"; g.fillStyle = "#fff"; const F0 = "Rubik, Arial, sans-serif", X = W-80;
  g.font = `500 34px ${F0}`; g.globalAlpha = .8; g.fillText("סיכום הוצאות הטיול", X, 130); g.globalAlpha = 1;
  g.font = `700 76px ${F0}`; g.fillText(t.name, X, 225);
  g.font = `400 34px ${F0}`; g.globalAlpha = .85;
  g.fillText(st.tdays ? `${heDate(t.start,{day:"numeric",month:"short"})} – ${heDate(t.end,{day:"numeric",month:"short",year:"numeric"})} · ${st.tdays} ימים` : `${st.ex.length} הוצאות`, X, 285); g.globalAlpha = 1;
  g.font = `400 32px ${F0}`; g.globalAlpha = .8; g.fillText(t.budgetMode==="group" ? "הוצאה כוללת" : "ההוצאה שלי", X, 410); g.globalAlpha = 1;
  g.font = `700 150px ${F0}`; g.direction = "ltr"; g.textAlign = "right"; g.fillText(fmt(st.total), X, 550); g.direction = "rtl";
  const boxes = [["ממוצע ליום", fmt(st.avg)], [t.budget ? (st.total <= t.budget ? "נשאר בתקציב" : "מעל התקציב") : "היום היקר", t.budget ? fmt(Math.abs(t.budget - st.total)) : (st.maxDay ? fmt(st.maxDay[1]) : "–")], ["הוצאות", String(st.ex.length)]];
  boxes.forEach((b,i) => { const bw = 290, x = X - i*(bw+25) - bw, y = 610;
    g.fillStyle = "rgba(255,255,255,.13)"; g.beginPath(); g.roundRect(x,y,bw,150,28); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "right"; g.font = `400 28px ${F0}`; g.globalAlpha = .8; g.fillText(b[0], x+bw-30, y+55); g.globalAlpha = 1;
    g.font = `700 50px ${F0}`; g.direction = "ltr"; g.fillText(b[1], x+bw-30, y+120); g.direction = "rtl"; });
  const top = Object.entries(st.byCat).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,5);
  g.font = `500 34px ${F0}`; g.fillText("לאן הלך הכסף", X, 850);
  top.forEach(([n,v],i) => { const y = 900 + i*72, C = catOf(t,n), w = st.total ? (W-160) * v/st.total : 0;
    g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.roundRect(80,y+30,W-160,14,7); g.fill();
    g.fillStyle = "#5eead4"; g.beginPath(); g.roundRect(W-80-w,y+30,Math.max(w,14),14,7); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "right"; g.font = `400 30px ${F0}`; g.fillText(`${C.ic} ${n}`, X, y+15);
    g.textAlign = "left"; g.font = `700 30px ${F0}`; g.direction = "ltr"; g.fillText(`${fmt(v)} · ${Math.round(v/st.total*100)}%`, 80, y+15); g.direction = "rtl"; });
  g.textAlign = "center"; g.font = `400 26px ${F0}`; g.globalAlpha = .6; g.fillText("ארנק טיולים ✈️", W/2, H-50); g.globalAlpha = 1;
  c.toBlob(async blob => {
    const file = new File([blob], `${t.name}-סיכום.png`, {type:"image/png"});
    if (navigator.canShare && navigator.canShare({files:[file]})){ try { await navigator.share({files:[file], title:t.name}); return; } catch(e){ if (e.name === "AbortError") return; } }
    download(file.name, blob); toast("התמונה ירדה למכשיר");
  }, "image/png");
};
