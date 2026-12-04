/* ================= quick add (text / voice) ================= */
function parseQuick(text, t){
  let s = " " + text.trim().replace(/\s+/g," ") + " ";
  const out = { type:"expense", paidBy:"me", among:["me"], paid:"paid", date:today() };
  const all = t.people.map(p => p.id);
  const cut = re => { const m = s.match(re); if (m){ s = s.replace(m[0], " "); return m; } return null; };
  for (const p of others(t)){
    const n = reEsc(p.name);
    if (cut(new RegExp(`${n}\\s+(החזיר|החזירה|העביר|העבירה|שילם לי|שילמה לי)(\\s+לי)?`))){ Object.assign(out,{type:"transfer", from:p.id, to:"me"}); break; }
    if (cut(new RegExp(`(החזרתי|העברתי|שילמתי)\\s+ל${n}`))){ Object.assign(out,{type:"transfer", from:"me", to:p.id}); break; }
    if (cut(new RegExp(`${n}\\s+(שילם|שילמה|הזמין|הזמינה)(\\s+(הכל|על שנינו|על כולם|עלינו))?`))){ out.paidBy = p.id; out.among = all; break; }
  }
  if (out.type === "expense" && cut(/(משכתי|משיכת מזומן|משיכה|כספומט|\batm\b)/i)) out.type = "cash";
  if (cut(/חצי[\s-]חצי|כל אחד (את )?שלו|כל אחד שילם/)){ out.paidBy = "each"; out.among = all; }
  if (cut(/על שנינו|לשנינו|על כולם|לכולם|ביחד|משותף|עלינו/)){ out.among = all; }
  if (cut(/לא שולם|עוד לא ירד|טרם ירד|יורד בהמשך/)) out.paid = "unpaid";
  if (cut(/(^|\s)אתמול(\s|$)/)) out.date = addDays(today(),-1);
  else if (cut(/(^|\s)שלשום(\s|$)/)) out.date = addDays(today(),-2);
  if (cut(/(^|\s)(במזומן|מזומן)(\s|$)/)) out.pay = "cash";
  else if (cut(/(^|\s)(באשראי|אשראי|בכרטיס)(\s|$)/)) out.pay = "card";
  const tip = cut(/(טיפ|שירות)\s*(\d{1,2})\s*%?/); if (tip) out.tip = +tip[2];
  const curRe = Object.keys(CUR_WORDS).map(reEsc).sort((a,b)=>b.length-a.length).join("|");
  const m = s.match(new RegExp(`(${curRe}|\\b[A-Z]{3}\\b)?\\s?(\\d[\\d,]*(?:\\.\\d+)?)\\s?(k|K|אלף)?\\s?(${curRe}|\\b[A-Za-z]{3}\\b)?`));
  if (m && m[2]){
    let a = parseFloat(m[2].replace(/,/g,"")); if (m[3]) a *= 1000;
    out.amount = a;
    const cw = (m[4] || m[1] || "").trim();
    const code = CUR_WORDS[cw] || CUR_WORDS[cw.toLowerCase()] || (cw && (S.rates.r[cw.toUpperCase()] || FALLBACK[cw.toUpperCase()]) ? cw.toUpperCase() : null);
    out.cur = code || (S.lastCur && S.lastCur[t.id]) || t.local || t.home;
    s = s.replace(m[0], " ");
  }
  out.desc = s.replace(/\s+(על|ב|של)\s*$/,"").replace(/^\s*(על|ב)\s+/,"").replace(/\s+/g," ").trim();
  if (out.type === "transfer"){ if (!out.desc) out.desc = "החזר חוב"; }
  else if (out.type === "cash"){ out.desc = "משיכת מזומן"; }
  else out.cat = guessCat(t, out.desc) || "אחר";
  return out;
}
function quickAdd(){
  const t = trip(), text = $("#qa").value.trim(); if (!text) return;
  const p = parseQuick(text, t);
  if (!p.amount){ openExp(null, {type:p.type, desc:p.desc, cat:p.cat||"אחר", paidBy:p.paidBy, among:p.among, paid:p.paid, date:p.date, tip:p.tip||0}); $("#fDesc").value = p.desc; $("#qa").value = ""; return; }
  const total = p.tip ? r2(p.amount * (1 + p.tip/100)) : p.amount;
  const rate = rateTo(p.cur, t.home), now = Date.now();
  const e = p.type === "transfer"
    ? { id:uid(), createdAt:now, updatedAt:now, type:"transfer", date:p.date, desc:p.desc, cur:p.cur, amount:p.amount, rate, hv:r2(p.amount*rate), from:p.from, to:p.to, notes:"" }
    : p.type === "cash"
    ? { id:uid(), createdAt:now, updatedAt:now, type:"cash", date:p.date, desc:p.desc, cur:p.cur, amount:p.amount, rate, hv:r2(p.amount*rate), notes:"" }
    : { id:uid(), createdAt:now, updatedAt:now, type:"expense", date:p.date, desc:p.desc, cat:p.cat, cur:p.cur, amount:total, base:p.tip ? p.amount : null, tip:p.tip||0, rate, hv:r2(total*rate),
        paidBy:p.paidBy, among:p.among, splitMode:"equal", paid:p.paid, due:"", pay:p.pay || S.lastPay || "card", days:1, excl:false, country:t.country||"", notes:"" };
  t.expenses.push(e); S.lastCur = S.lastCur || {}; S.lastCur[t.id] = p.cur; save(); render(); $("#qa").value = ""; autoLoc(e);
  const k = sh(e), net = (k.paid.me||0) - (k.share.me||0), al = budgetAlert(t,e);
  toast((e.type === "transfer" ? `✅ ${pname(t,e.from)} → ${pname(t,e.to)} ${fmt(e.hv)}` :
    e.type === "cash" ? `✅ ${fmt(e.amount,e.cur)} נכנסו לארנק המזומן` :
    `✅ ${e.desc||e.cat} ${fmt(e.amount,e.cur)}${e.cur!==t.home?` (${fmt(e.hv)})`:""} · ${e.cat}${Math.abs(net)>.01?` · ${net>0?"חייבים לי":"אני חייב"} ${fmt(Math.abs(net))}`:""}`) + (al ? "\n" + al : ""),
    "עריכה", () => openExp(e));
}
$("#qaGo").onclick = quickAdd;
$("#qa").onkeydown = e => { if (e.key === "Enter") quickAdd(); };
$("#qa").addEventListener("focus", warmPos);
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SR){
  const mic = $("#qaMic"); mic.hidden = false; let rec = null;
  mic.onclick = () => {
    if (rec){ rec.stop(); return; }
    rec = new SR(); rec.lang = "he-IL"; rec.interimResults = true;
    rec.onresult = ev => { $("#qa").value = [...ev.results].map(r => r[0].transcript).join(" "); };
    rec.onend = () => { mic.classList.remove("rec"); rec = null; if ($("#qa").value.trim()) quickAdd(); };
    rec.onerror = () => { toast("לא שמעתי – נסה שוב"); };
    mic.classList.add("rec"); rec.start();
  };
}
$("#cashAdd").onclick = () => openExp(null, {type:"cash", cur:trip().local || trip().home});

/* ================= converter ================= */
function openConv(){
  const t = trip(); fillCurSelects();
  if (!$("#cvAc").dataset.init){ $("#cvAc").value = t.local || "USD"; $("#cvBc").value = t.home; $("#cvAc").dataset.init = 1; }
  convCalc("A"); openSheet("#convSheet"); setTimeout(() => $("#cvA").focus(), 260);
}
function convCalc(from){
  const A = $("#cvAc").value, B = $("#cvBc").value; if (!A || !B) return;
  const r = rateTo(A, B);
  if (from === "A"){ const v = evalAmount($("#cvA").value); $("#cvB").value = v > 0 ? r2(v*r) : ""; }
  else { const v = evalAmount($("#cvB").value); $("#cvA").value = v > 0 ? r2(v/r) : ""; }
  $("#cvRate").textContent = `1 ${A} = ${r.toPrecision(4)} ${B} · 1 ${B} = ${(1/r).toPrecision(4)} ${A}`;
  const q = [1,5,10,20,50,100,500,1000].map(n => n * (NO_DEC.has(A) || r < 0.05 ? 100 : 1));
  $("#cvQuick").innerHTML = q.map(n => `<button data-q="${n}"><span class="num">${fmt(n,A)} = ${fmt(n*r,B)}</span></button>`).join("");
}
$("#cvA").oninput = () => convCalc("A"); $("#cvB").oninput = () => convCalc("B");
$("#cvAc").onchange = () => convCalc("A"); $("#cvBc").onchange = () => convCalc("A");
$("#cvSwap").onclick = () => { const a = $("#cvAc").value; $("#cvAc").value = $("#cvBc").value; $("#cvBc").value = a; $("#cvA").value = $("#cvB").value; convCalc("A"); };
$("#cvQuick").onclick = ev => { const b = ev.target.closest("[data-q]"); if (b){ $("#cvA").value = b.dataset.q; convCalc("A"); } };
$("#cvUse").onclick = () => { const v = evalAmount($("#cvA").value), c = $("#cvAc").value; closeSheets(); setTimeout(() => openExp(null, {amount: v > 0 ? v : "", cur:c}), 200); };
$("#convBtn").onclick = openConv;
