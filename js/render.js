/* ================= render ================= */
let tab = "list";
const F = { q:"", period:"all", from:"", to:"", cat:"", person:"", pay:"" };

const fmt0 = (v, c) => fmt(Math.round(v), c); // the stats strip has room for whole numbers only
function render(){
  const t = trip(), st = stats(t);
  $("#tripSel").innerHTML = S.trips.map(x => `<option value="${x.id}" ${x.id===t.id?"selected":""}>${esc(x.name)}</option>`).join("") + `<option value="__new">＋ טיול חדש…</option>`;

  $("#heroLbl").textContent = t.budgetMode === "group" ? "הוצאות הקבוצה בטיול" : "ההוצאה שלי בטיול";
  $("#heroTotal").textContent = fmt(st.total);
  const bar = $("#heroBar");
  if (t.budget > 0){
    const pct = st.total / t.budget * 100;
    bar.hidden = false; bar.classList.toggle("over", pct > 100);
    bar.firstElementChild.style.width = Math.min(pct,100) + "%";
    const mark = bar.querySelector("b");
    if (st.tdays && st.elapsed){ mark.hidden = false; mark.style.insetInlineStart = (st.elapsed / st.tdays * 100) + "%"; } else mark.hidden = true;
    $("#heroSub").textContent = pct > 100 ? `חריגה של ${fmt(st.total - t.budget)} מעל התקציב (${fmt(t.budget)})`
      : `נשארו ${fmt(t.budget - st.total)} מתוך ${fmt(t.budget)} (${Math.round(pct)}% נוצל)`;
  } else { bar.hidden = true; $("#heroSub").textContent = "עוד לא הוגדר תקציב. אפשר לקבוע אותו בעיפרון למעלה"; }
  $("#daysLine").innerHTML = st.tdays
    ? `<span>${heDate(t.start,{day:"numeric",month:"short"})} – ${heDate(t.end,{day:"numeric",month:"short",year:"numeric"})}</span><span>${st.now < t.start ? `עוד ${dayDiff(st.now,t.start)} ימים לטיול` : st.inTrip ? `יום ${st.elapsed} מתוך ${st.tdays}` : "הטיול הסתיים"}</span>` : "";

  if (st.leftToday !== null){
    const pre = st.now < t.start;
    $("#c1l").textContent = pre ? "תקציב יומי" : "נשאר להיום";
    const v = pre ? (t.budget - st.total) / st.tdays : st.leftToday;
    $("#c1").textContent = fmt0(v); $("#c1").className = "val num " + (v < 0 ? "neg" : "pos");
    $("#c1h").textContent = pre ? `אחרי תשלום מראש` : `היום ${fmt0(st.todaySpent)}`;
  } else {
    $("#c1l").textContent = "היום"; $("#c1").textContent = fmt0(st.todaySpent); $("#c1").className = "val num";
    $("#c1h").textContent = st.tdays ? (st.now > t.end ? "הטיול הסתיים" : "") : "";
  }
  $("#c2").textContent = fmt0(st.avg);
  $("#c2").className = "val num " + (st.dailyBudget ? (st.avg > st.dailyBudget ? "neg" : "pos") : "");
  $("#c2h").textContent = st.dailyBudget ? `יעד ${fmt0(st.dailyBudget)}` : st.elapsed ? `${st.elapsed} ימים` : "";

  const b = balances(t), me = b.me || 0;
  if (others(t).length){
    const one = others(t).length === 1 ? others(t)[0].name : "";
    $("#c3l").textContent = Math.abs(me) < .01 ? "יתרה בקבוצה" : me > 0 ? (one ? `${one} חייב לי` : "חייבים לי") : (one ? `חייב ל${one}` : "אני חייב");
    $("#c3").textContent = fmt0(Math.abs(me)); $("#c3").className = "val num " + (me > .01 ? "pos" : me < -.01 ? "neg" : "");
    $("#c3h").textContent = Math.abs(me) < .01 ? "אתם מאוזנים" : "לסגירת חשבון";
  } else { $("#c3l").textContent = "הקבוצה"; $("#c3").textContent = "רק אני"; $("#c3").className = "val"; $("#c3h").textContent = ""; }

  const unpaid = t.expenses.filter(e => isExp(e) && e.paid === "unpaid");
  $("#c4").textContent = fmt0(sum(unpaid, e => sh(e).paid.me || 0));
  const nextDue = unpaid.map(e => e.due).filter(Boolean).sort()[0];
  $("#c4h").textContent = unpaid.length ? `${unpaid.length} חיובים` : "הכל ירד ✓";

  const cash = cashBalances(t);
  $("#cashCard").hidden = !cash;
  if (cash) $("#cashList").innerHTML = Object.entries(cash).map(([c,v]) => `<b class="num ${v < 0 ? "neg" : ""}">${fmt(v,c)}</b>`).join("");

  if (!qaHintUser) $("#qaHint").hidden = !!t.expenses.length;
  $("#qa").placeholder = `הוספה מהירה: קפה 15 ${curName(t.local) || t.local}${others(t)[0] ? " " + others(t)[0].name + " שילם" : ""}`;
  renderFavs(t); renderFilters(t); renderApBanner(t); renderCcBanner(t); renderFeed(t, st); if (typeof setSyncIcon === "function") setSyncIcon();
  if (tab === "stats") renderStats(t, st);
  if (tab === "group") renderGroup(t);
  if (tab === "map") renderMap(t);
}

/* ---------- favourites: one tap re-adds a frequent expense ---------- */
function favList(t){
  const m = {};
  S.trips.forEach(tr => tr.expenses.forEach(e => { if (!isExp(e) || !e.desc) return; const k = e.desc.trim(); (m[k] = m[k] || []).push({e, tr}); }));
  return Object.entries(m).filter(([,l]) => l.length >= 2)
    .map(([k,l]) => { l.sort((a,b) => (b.e.createdAt||0) - (a.e.createdAt||0)); const cur = l.find(x => x.tr === t) || l[0]; return {k, n:l.length, ...cur}; })
    .sort((a,b) => b.n - a.n).slice(0,8);
}
function renderFavs(t){
  const f = favList(t);
  $("#favs").hidden = !f.length;
  $("#favs").innerHTML = f.map((x,i) => `<button data-fav="${i}">${catOf(t,x.e.cat).ic} ${esc(x.k)} <span class="num">${fmt(x.e.amount,x.e.cur)}</span></button>`).join("");
  $$("#favs button").forEach(b => b.onclick = () => {
    const x = f[+b.dataset.fav], src = x.e, same = x.tr === t;
    const rate = src.cur === t.home ? 1 : rateTo(src.cur, t.home);
    const e = { ...JSON.parse(JSON.stringify(src)), id:uid(), date:today(), rate, hv:r2(src.amount*rate), photo:false, loc:null, notes:"", paid:"paid", due:"", createdAt:Date.now(), updatedAt:Date.now() };
    if (!same){ Object.assign(e, {paidBy:"me", among:["me"], splitMode:"equal", splitV:null, payers:null, country:t.country||""}); }
    t.expenses.push(e); save(); render(); autoLoc(e);
    const al = budgetAlert(t,e);
    toast(`⚡ ${e.desc} ${fmt(e.amount,e.cur)} נוסף להיום${al ? "\n" + al : ""}`, "עריכה", () => openExp(e));
  });
}

/* ---------- feed ---------- */
function renderFilters(t){
  const opt = (v,l,cur) => `<option value="${esc(v)}" ${v===cur?"selected":""}>${esc(l)}</option>`;
  $("#filters").innerHTML =
    `<select id="flPeriod" class="${F.period!=="all"?"act":""}">${[["all","כל התקופה"],["today","היום"],["7","7 ימים"],["30","30 ימים אחרונים"],["month","החודש"],["range","טווח תאריכים…"]].map(([v,l])=>opt(v,l,F.period)).join("")}</select>` +
    (F.period === "range" ? `<input type="date" id="flFrom" value="${F.from}"><input type="date" id="flTo" value="${F.to}">` : "") +
    `<select id="flCat" class="${F.cat?"act":""}">${opt("","כל הקטגוריות",F.cat)}${allCats(t).map(c=>opt(c.n,c.ic+" "+c.n,F.cat)).join("")}</select>` +
    (others(t).length ? `<select id="flPerson" class="${F.person?"act":""}">${opt("","כל המשתתפים",F.person)}${t.people.map(p=>opt(p.id,p.id==="me"?"אני שילמתי":p.name+" שילם",F.person)).join("")}</select>` : "") +
    `<select id="flPay" class="${F.pay?"act":""}">${opt("","כל אמצעי התשלום",F.pay)}${PAYS.map(p=>opt(p.id,p.ic+" "+p.n,F.pay)).join("")}</select>`;
  $("#flPeriod").onchange = e => { F.period = e.target.value; if (F.period==="range" && !F.from){ F.from = addDays(today(),-7); F.to = today(); } render(); };
  if ($("#flFrom")){ $("#flFrom").onchange = e => { F.from = e.target.value; render(); }; $("#flTo").onchange = e => { F.to = e.target.value; render(); }; }
  $("#flCat").onchange = e => { F.cat = e.target.value; render(); };
  if ($("#flPerson")) $("#flPerson").onchange = e => { F.person = e.target.value; render(); };
  $("#flPay").onchange = e => { F.pay = e.target.value; render(); };
  syncFiltersUI();
}
function filtersActive(){ return F.q || F.period !== "all" || F.cat || F.person || F.pay; }
var fltOpen = false;
function syncFiltersUI(){ const n = [F.period !== "all", F.cat, F.person, F.pay].filter(Boolean).length;
  $("#filters").hidden = !(fltOpen || n); $("#fltBtn").classList.toggle("on", fltOpen || !!n); $("#fltBtn").textContent = n ? `סינון (${n})` : fltOpen ? "סינון ▴" : "סינון ▾"; }
$("#fltBtn").onclick = () => { fltOpen = !fltOpen; syncFiltersUI(); };
var qaHintUser = false;
$("#qaHelp").onclick = () => { qaHintUser = true; $("#qaHint").hidden = !$("#qaHint").hidden; };
function passes(t,e){
  const now = today();
  if (F.period === "today" && e.date !== now) return false;
  if ((F.period === "7" || F.period === "30") && (e.date > now || dayDiff(e.date, now) >= +F.period)) return false;
  if (F.period === "month" && e.date.slice(0,7) !== now.slice(0,7)) return false;
  if (F.period === "range" && ((F.from && e.date < F.from) || (F.to && e.date > F.to))) return false;
  if (F.cat && (!isExp(e) || e.cat !== F.cat)) return false;
  if (F.person){
    if (e.type === "cash") return false;
    if (e.type === "transfer"){ if (e.from !== F.person) return false; }
    else { const s = sh(e); if (!(s.paid[F.person] > 0)) return false; }
  }
  if (F.pay && (!isExp(e) || e.pay !== F.pay)) return false;
  if (F.q){
    const words = F.q.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = [e.desc, e.notes, e.cat, e.country, String(e.amount), String(Math.round(e.hv)), e.cur, e.type==="transfer" ? pname(t,e.from)+" "+pname(t,e.to) : e.type === "cash" ? "מזומן משיכה" : pname(t,e.paidBy)].join(" ").toLowerCase();
    if (!words.every(w => hay.includes(w))) return false;
  }
  return true;
}
function trText(t,from,to){
  if (from === "me") return `העברתי ל${esc(pname(t,to))}`;
  return `${esc(pname(t,from))} העביר ${to === "me" ? "לי" : "ל" + esc(pname(t,to))}`;
}
function richNotes(s){
  return esc(s).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener">$1</a>').replace(/\n/g,"<br>");
}
function splitLabel(t,e){
  if (e.type === "transfer") return trText(t,e.from,e.to);
  if (e.type === "cash") return "משיכת מזומן";
  const mode = e.splitMode || "equal", among = e.among || ["me"];
  const who = e.paidBy === "multi" ? "שילמו כמה" : e.paidBy === "each" ? "כל אחד שילם את שלו" : e.paidBy === "me" ? "שילמתי" : `${pname(t,e.paidBy)} שילם`;
  if (mode !== "equal") return `${who} · לפי ${MODES[mode]}`;
  if (among.length === 1 && among[0] === e.paidBy) return e.paidBy === "me" ? "שלי" : `של ${pname(t,e.paidBy)}`;
  if (e.paidBy === "each") return who;
  const forWho = among.length === t.people.length ? (among.length === 2 ? "על שנינו" : "על כולם") : "על " + among.map(p=>pname(t,p)).join(", ");
  return `${who} ${forWho}`;
}
var feedDays = 14;
function renderFeed(t, st){
  const list = t.expenses.filter(e => passes(t,e));
  const rb = $("#resultBar");
  if (filtersActive()){
    rb.hidden = false;
    rb.innerHTML = `<span>${list.length} תוצאות · סה"כ <b class="num">${fmt(sum(list,e=>isExp(e)?e.hv:0))}</b>${t.budgetMode!=="group"&&others(t).length?` (חלקי <span class="num">${fmt(sum(list,e=>costOf(t,e)))}</span>)`:""}</span><button id="clearF">ניקוי סינון</button>`;
    $("#clearF").onclick = () => { Object.assign(F,{q:"",period:"all",from:"",to:"",cat:"",person:"",pay:""}); $("#q").value=""; render(); };
  } else rb.hidden = true;

  if (!t.expenses.length){ $("#feed").innerHTML = `<div class="empty">🧳<br>עוד אין הוצאות בטיול הזה.<br>כתוב משהו בהוספה המהירה, או לחץ על "＋ הוצאה".</div>`; return; }
  if (!list.length){ $("#feed").innerHTML = `<div class="empty">לא נמצאו הוצאות שמתאימות לסינון</div>`; return; }
  const by = {};
  list.sort((a,b) => b.date.localeCompare(a.date) || (b.createdAt||0)-(a.createdAt||0)).forEach(e => (by[e.date] = by[e.date] || []).push(e));
  const dayList = Object.entries(by), shown = dayList.slice(0, feedDays), rest = dayList.length - shown.length;
  $("#feed").innerHTML = shown.map(([d,items]) => {
    const dayCost = st.perDay[d] || 0;
    const over = st.dailyBudget && dayCost > st.dailyBudget;
    return `<div class="day"><div class="day-h"><span>${heDate(d)}${d===today()?" · היום":""}</span><span class="num ${over?"over":""}" title="הוצאה יומית (כולל פריסות)">${fmt(dayCost)}</span></div><div class="list">${items.map(e => itemHTML(t,e)).join("")}</div></div>`;
  }).join("") + (rest > 0 ? `<button class="menu-btn" id="feedMore" style="justify-content:center;margin-top:12px">הצגת ימים קודמים <small style="display:inline">(עוד ${rest})</small></button>` : "");
  if ($("#feedMore")) $("#feedMore").onclick = () => { feedDays += 14; renderFeed(t, st); };
}
/* ---------- Apple Pay review: the payer sets each new payment's split in one tap ---------- */
const apPending = t => t.expenses.filter(e => e.apNew && e.paidBy === "me");
function noteHTML(e){
  let n = e.notes || "";
  const m = n.match(/^נוסף אוטומטית מ-Apple Pay(?: · (.+))?$/);
  if (m) return m[1] ? `<div class="nt">כרטיס <bdi>${esc(m[1])}</bdi></div>` : "";
  return n ? `<div class="nt">${richNotes(n)}</div>` : "";
}
function renderApBanner(t){
  const n = apPending(t).length, b = $("#apBanner");
  b.hidden = !n; if (!n) return;
  b.innerHTML = `<span>${n === 1 ? "תשלום Apple Pay אחד מחכה לחלוקה" : n + " תשלומי Apple Pay מחכים לחלוקה"}</span><b>לחלוקה</b>`;
}
$("#apBanner").onclick = () => { renderApReview(); openSheet("#apRevSheet"); };
function apDone(e, among){
  if (among) Object.assign(e, { among, splitMode:"equal", splitV:null });
  e.apNew = false; e.updatedAt = Date.now();
}
function renderApReview(){
  const t = trip(), list = apPending(t), os = others(t);
  if (!list.length){ closeSheets(); toast("✓ כל התשלומים מסודרים"); return; }
  const everyone = t.people.map(p => p.id);
  $("#apRevList").innerHTML = list.map(e => `<div class="rev" data-id="${e.id}">
    <div class="top3"><b>${catOf(t,e.cat).ic} ${esc(e.desc)}</b><b class="num">${fmt(e.amount,e.cur)}</b></div>
    <div class="sub3">${heDate(e.date)} · ${esc(e.cat)}${e.cur !== t.home ? ` · <span class="num">${fmt(e.hv)}</span>` : ""}</div>
    <div class="chips sm">
      <button class="chip" data-a="me">רק שלי</button>
      <button class="chip" data-a="all">${os.length === 1 ? "חצי חצי" : "על כולם"}</button>
      ${os.length === 1 ? `<button class="chip" data-a="${os[0].id}">של ${esc(os[0].name)}</button>` : ""}
      <button class="chip add" data-a="edit">עריכה…</button>
    </div></div>`).join("");
  $$("#apRevList [data-a]").forEach(b => b.onclick = () => {
    const e = t.expenses.find(x => x.id === b.closest(".rev").dataset.id), a = b.dataset.a; if (!e) return;
    if (a === "edit"){ apDone(e); save(); render(); openExp(e); return; }
    apDone(e, a === "me" ? ["me"] : a === "all" ? everyone : [a]); save(); render();
    renderApReview();
  });
}
$("#apRevAll").onclick = () => { const t = trip(); apPending(t).forEach(e => apDone(e)); save(); render(); closeSheets(); };

function itemHTML(t,e){
  if (e.type === "transfer"){
    return `<div class="item" data-id="${e.id}"><div class="ic" style="background:#16a34a22">💸</div>
      <div class="mid"><div class="t">${esc(e.desc || "העברה")}</div><div class="m">${trText(t,e.from,e.to)}</div>${noteHTML(e)}</div>
      <div class="amt"><b class="num">${fmt(e.hv)}</b>${e.cur!==t.home?`<span class="num">${fmt(e.amount,e.cur)}</span>`:""}</div></div>`;
  }
  if (e.type === "cash"){
    return `<div class="item" data-id="${e.id}"><div class="ic" style="background:#47556922">🏧</div>
      <div class="mid"><div class="t">${esc(e.desc || "משיכת מזומן")}</div><div class="m">נכנס לארנק המזומן · לא נספר כהוצאה</div>${noteHTML(e)}</div>
      <div class="amt"><b class="num">+${fmt(e.amount,e.cur)}</b>${e.cur!==t.home?`<span class="num">≈ ${fmt(e.hv)}</span>`:""}</div></div>`;
  }
  const C = catOf(t,e.cat), P = payOf(e.pay);
  const meta = [others(t).length ? esc(splitLabel(t,e)) : "", P ? (P.id === "apple" ? "Apple Pay" : P.n) : "", e.days > 1 ? `מחולק ל-${e.days} ימים` : "", e.tip ? `טיפ ${e.tip}%` : "", e.country && e.country !== t.country ? esc(e.country) : "", e.photo ? "יש קבלה" : ""].filter(Boolean).join(", ");
  const mine = sh(e).share.me || 0;
  return `<div class="item" data-id="${e.id}"><div class="ic" style="background:${C.c}22">${C.ic}</div>
    <div class="mid"><div class="t">${esc(e.desc || e.cat)}${e.paid==="unpaid"?`<span class="tag">טרם ירד${e.due?" · "+heDate(e.due,{day:"numeric",month:"numeric"}):""}</span>`:""}${e.excl?`<span class="tag g">לא בממוצע</span>`:""}</div>
    <div class="m">${meta}</div>${noteHTML(e)}</div>
    <div class="amt"><b class="num">${fmt(e.hv)}</b>${e.cur!==t.home?`<span class="num">${fmt(e.amount,e.cur)}</span>`:mine && Math.abs(mine-e.hv)>.01?`<span class="num">חלקי ${fmt(mine)}</span>`:""}</div></div>`;
}
