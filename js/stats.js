/* ---------- stats ---------- */
function barRows(rows, total, onclick){
  return `<div class="list">${rows.map(r => { const base = r.budget || total, over = r.budget && r.v > r.budget;
    return `<div class="row ${onclick?"clickable":""}" ${onclick?`data-f="${esc(r.key)}"`:""}>
    ${r.ic?`<div class="ic" style="background:${r.c}22">${r.ic}</div>`:""}
    <div class="mid"><div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(r.n)}</span><b class="num ${over?"neg":""}">${r.fmt||fmt(r.v)}${r.budget?`<small style="color:var(--muted);font-weight:400"> / ${fmt(r.budget)}</small>`:""}</b></div>
    <div class="mini"><i style="width:${base?Math.min(Math.max(r.v/base*100,1),100):0}%;background:${over?"var(--bad)":r.budget && r.v > r.budget*.8 ? "var(--warn)" : r.c}"></i></div></div>
    <div style="width:38px;text-align:left;font-size:13px;color:var(--muted)">${total?Math.round(r.v/total*100):0}%</div></div>`; }).join("")}</div>`;
}
function renderStats(t, st){
  const el = $("#tab-stats");
  if (!st.ex.length){ el.innerHTML = `<div class="empty">📊<br>אין עדיין נתונים להציג</div>`; return; }
  const k = (l,v,h,cls="") => `<div class="card"><div class="lbl">${l}</div><div class="val num ${cls}">${v}</div>${h?`<div class="hint">${h}</div>`:""}</div>`;
  const kpis = [
    k("ימים", st.tdays ? `${st.elapsed}/${st.tdays}` : st.elapsed || "–", st.remainingDays ? `נשארו ${st.remainingDays}` : ""),
    k("ממוצע יומי", fmt(st.avg), st.dailyBudget ? `יעד ${fmt(st.dailyBudget)}` : "", st.dailyBudget ? (st.avg > st.dailyBudget ? "neg" : "pos") : ""),
    k("תחזית לסוף", fmt(st.projected), t.budget ? (st.projected > t.budget ? `חריגה ${fmt(st.projected - t.budget)}` : `חיסכון ${fmt(t.budget - st.projected)}`) : "בקצב הנוכחי", t.budget ? (st.projected > t.budget ? "neg" : "pos") : ""),
    k("30 ימים אחרונים", fmt(st.last30), `ממוצע ${fmt(st.avg30)}`),
    k("היום היקר", st.maxDay ? fmt(st.maxDay[1]) : "–", st.maxDay ? heDate(st.maxDay[0]) : ""),
    k(t.budgetMode === "group" ? "חלקי" : "סה\"כ קבוצה", fmt(t.budgetMode === "group" ? sum(st.ex,e=>sh(e).share.me||0) : st.groupTotal), others(t).length ? `${t.people.length} משתתפים` : "")
  ].join("");

  const cb = t.catBudgets || {};
  const catNames = new Set([...Object.keys(st.byCat).filter(n => st.byCat[n] > 0), ...Object.keys(cb).filter(n => cb[n] > 0)]);
  const catRows = [...catNames].map(n => { const c = catOf(t,n); return {key:n, n, v:st.byCat[n]||0, ic:c.ic, c:c.c, budget:cb[n]||0}; }).sort((a,b)=>b.v-a.v);
  let acc = 0; const R = 70, Cc = 2*Math.PI*R;
  const arcs = catRows.filter(r=>r.v>0).map(r => { const len = st.total ? r.v/st.total*Cc : 0;
    const s = `<circle r="${R}" cx="90" cy="90" fill="none" stroke="${r.c}" stroke-width="26" stroke-dasharray="${Math.max(len-2,0.5)} ${Cc}" stroke-dashoffset="${-acc}" transform="rotate(-90 90 90)"/>`; acc += len; return s; }).join("");

  let days = [];
  if (st.tdays){ for (let i=0;i<st.tdays;i++) days.push(addDays(t.start,i)); }
  else { const ds = Object.keys(st.perDay).sort(); if (ds.length){ const n = Math.min(dayDiff(ds[0], ds.at(-1))+1, 60); for (let i=0;i<n;i++) days.push(addDays(ds.at(-1), -(n-1-i))); } }
  days = days.slice(-90);
  const vals = days.map(d => st.perDay[d] || 0), mx = Math.max(...vals, st.dailyBudget, 1);
  const bw = 22, gap = 6, H = 130, W = days.length*(bw+gap)+10;
  const bars = days.map((d,i) => { const h = vals[i]/mx*H, x = 5+i*(bw+gap), over = st.dailyBudget && vals[i] > st.dailyBudget, fut = d > st.now;
    return `<g><title>${heDate(d)}: ${fmt(vals[i])}</title><rect x="${x}" y="${10+H-h}" width="${bw}" height="${Math.max(h,vals[i]?2:0)}" rx="5" fill="${over?"var(--bad)":"var(--brand)"}" opacity="${fut?.35:1}"/>
      <text x="${x+bw/2}" y="${H+26}" text-anchor="middle" font-size="10" fill="${d===st.now?"var(--ink)":"var(--muted)"}" font-weight="${d===st.now?700:400}">${+d.slice(8)}</text></g>`; }).join("");
  const bl = st.dailyBudget ? `<line x1="0" x2="${W}" y1="${10+H-st.dailyBudget/mx*H}" y2="${10+H-st.dailyBudget/mx*H}" stroke="var(--warn)" stroke-dasharray="5 4" stroke-width="1.5"/>` : "";

  const group = (f) => { const m = {}; st.ex.forEach(e => { const kk = f(e); if (kk) m[kk] = (m[kk]||0) + costOf(t,e); }); return Object.entries(m).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]); };
  const byCountry = group(e => e.country || countryOf(t, e.date) || "לא צוין").map(([n,v],i) => ({n,v,c:CAT_COLORS[i%CAT_COLORS.length]}));
  // per-day cost by country: days = dates with spending there (flights and pre-paid items marked "not daily" are left out)
  const cDays = {}; st.ex.filter(e => !e.excl).forEach(e => { const k = e.country || countryOf(t, e.date) || "לא צוין"; const o = cDays[k] = cDays[k] || {v:0, d:new Set()}; o.v += costOf(t,e); o.d.add(e.date); });
  byCountry.forEach(r => { const o = cDays[r.n]; if (o && o.d.size) r.n = `${r.n} · ${fmt0(o.v / o.d.size)} ליום · ${o.d.size} ${o.d.size === 1 ? "יום" : "ימים"}`; });
  // months: total and average per trip day (days without spending count too)
  const mDays = {};
  if (t.start){ const last = [t.end || st.now, st.now].sort()[0]; for (let d = t.start; d <= last; d = addDays(d,1)) (mDays[d.slice(0,7)] = mDays[d.slice(0,7)] || new Set()).add(d); }
  Object.keys(st.perDay).filter(d => d <= st.now).forEach(d => (mDays[d.slice(0,7)] = mDays[d.slice(0,7)] || new Set()).add(d));
  const mTot = {}; st.ex.forEach(e => { const k = e.date.slice(0,7); mTot[k] = (mTot[k]||0) + costOf(t,e); });
  const mDaily = {}; Object.entries(st.perDay).forEach(([d,v]) => { const k = d.slice(0,7); mDaily[k] = (mDaily[k]||0) + v; });
  const byMonth = Object.keys({...mTot, ...mDays}).sort().map(k => { const [y,m] = k.split("-").map(Number), nd = mDays[k] ? mDays[k].size : 0;
    return { n:`${new Date(y, m-1, 1).toLocaleDateString("he-IL",{month:"long", year:"numeric"})}${nd ? ` · ${fmt0((mDaily[k]||0) / nd)} ליום` : ""}`, v:mTot[k] || 0, c:"#0d9488" }; }).filter(r => r.v > 0);
  const byPay = group(e => e.pay || "card").map(([id,v]) => { const p = payOf(id) || {n:id,ic:"•"}; return {n:p.ic+" "+p.n,v,c:"#0d9488"}; });
  const curT = {}; st.ex.forEach(e => { curT[e.cur] = curT[e.cur] || {a:0,h:0}; curT[e.cur].a += e.amount; curT[e.cur].h += e.hv; });
  const byCur = Object.entries(curT).sort((a,b)=>b[1].h-a[1].h).map(([c,o]) => ({n:`${c} · ${curName(c)}`, v:o.h, fmt:fmt(o.a,c), c:"#6366f1"}));
  const paidBy = {}; st.ex.forEach(e => { for (const [p,v] of Object.entries(sh(e).paid)) paidBy[p] = (paidBy[p]||0) + v; });
  const byPerson = Object.entries(paidBy).sort((a,b)=>b[1]-a[1]).map(([p,v]) => ({n:pname(t,p), v, c:avColor(t,p)}));
  // weekday pattern
  const wd = [0,0,0,0,0,0,0], wdc = [0,0,0,0,0,0,0];
  Object.entries(st.perDay).filter(([d]) => d <= st.now).forEach(([d,v]) => { const i = new Date(d+"T12:00").getDay(); wd[i] += v; wdc[i]++; });
  const wdNames = ["ראשון","שני","שלישי","רביעי","חמישי","שישי","שבת"];
  const byWd = wd.map((v,i) => ({n:wdNames[i], v:wdc[i] ? v/wdc[i] : 0, c:"#f59e0b"})).filter(r => r.v > 0);

  el.innerHTML = `<div class="kpis">${kpis}</div>
    <div class="sec"><span>לפי קטגוריה · לחץ לסינון</span><button id="cbOpen">🎯 תקציב לקטגוריות</button></div>
    <div class="card"><div class="donut-box"><svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label="התפלגות לפי קטגוריה">${arcs}
      <text x="90" y="84" text-anchor="middle" font-size="12" fill="var(--muted)">${t.budgetMode==="group"?"סה\"כ":"סה\"כ שלי"}</text>
      <text x="90" y="106" text-anchor="middle" font-size="19" font-weight="700" fill="var(--ink)" direction="ltr">${fmt(st.total)}</text></svg></div></div>
    <div style="margin-top:8px">${barRows(catRows, st.total, true)}</div>
    ${days.length ? `<div class="sec"><span>לפי יום</span><span>${st.dailyBudget?"קו כתום = יעד יומי":""}</span></div>
      <div class="card" style="padding:6px"><div class="chart-scroll" id="dayChart"><svg width="${W}" height="${H+34}">${bl}${bars}</svg></div></div>` : ""}
    ${!t.seg && (t.segs||[]).length ? `<div class="sec"><span>לפי חלקי הטיול</span><span>לחץ על חלק בפס למעלה לפירוט</span></div>${barRows(segRows(t), sum(segRows(t), r => r.v))}` : ""}
    ${byMonth.length > 1 ? `<div class="sec"><span>לפי חודש</span><span>ממוצע ליום כולל ימים בלי הוצאות</span></div>${barRows(byMonth, st.total)}` : ""}
    ${byWd.length > 1 ? `<div class="sec"><span>ממוצע לפי יום בשבוע</span></div>${barRows(byWd, sum(byWd,r=>r.v))}` : ""}
    ${byCountry.length > 1 || (byCountry[0] && byCountry[0].n !== "לא צוין") ? `<div class="sec"><span>לפי מדינה</span></div>${barRows(byCountry, st.total)}` : ""}
    <div class="sec"><span>לפי אמצעי תשלום</span></div>${barRows(byPay, st.total)}
    <div class="sec"><span>לפי מטבע</span><span>סכום במטבע המקורי</span></div>${barRows(byCur, st.groupTotal)}
    ${others(t).length ? `<div class="sec"><span>מי שילם בפועל</span></div>${barRows(byPerson, st.groupTotal)}` : ""}`;
  el.querySelectorAll("[data-f]").forEach(r => r.onclick = () => { F.cat = r.dataset.f; switchTab("list"); render(); });
  $("#cbOpen").onclick = openCatBudgets;
  const dc = $("#dayChart"); if (dc){ const i = days.indexOf(st.now); dc.scrollLeft = i >= 0 ? Math.max(0, 5+i*(bw+gap) - dc.clientWidth/2) : dc.scrollWidth; }
}
function openCatBudgets(){
  const t = trip(), cb = t.catBudgets || {};
  $("#cbList").innerHTML = allCats(t).map(c => `<div class="pv"><span>${c.ic} ${esc(c.n)}</span><input type="number" inputmode="decimal" data-cb="${esc(c.n)}" value="${cb[c.n]||""}" placeholder="—"><small>${esc(t.home)}</small></div>`).join("");
  const upd = () => { const s = sum($$("#cbList input"), i => parseFloat(i.value)||0);
    $("#cbSum").textContent = s ? `סה"כ ${fmt(s)}${t.budget ? ` מתוך תקציב של ${fmt(t.budget)}${s > t.budget ? " – יותר מהתקציב הכולל!" : ""}` : ""}` : ""; };
  $$("#cbList input").forEach(i => i.oninput = upd); upd();
  openSheet("#cbSheet");
}
$("#cbSave").onclick = () => { const t = trip(); t.catBudgets = {}; touchMeta(t);
  $$("#cbList input").forEach(i => { const v = parseFloat(i.value); if (v > 0) t.catBudgets[i.dataset.cb] = v; });
  save(); closeSheets(); render(); toast("התקציבים נשמרו ✓"); };

/* ---------- group ---------- */
function renderGroup(t){
  const b = balances(t), set = settlements(t);
  const paid = {}, share = {};
  t.expenses.filter(isExp).forEach(e => { const s = sh(e);
    for (const [p,v] of Object.entries(s.paid)) paid[p] = (paid[p]||0)+v;
    for (const [p,v] of Object.entries(s.share)) share[p] = (share[p]||0)+v; });
  const transfers = t.expenses.filter(e => e.type === "transfer").sort((a,c)=>c.date.localeCompare(a.date));
  $("#tab-group").innerHTML = `
    <div class="sec"><span>משתתפים</span><span>שילם · עלות · יתרה</span></div>
    <div class="list">${t.people.map(p => { const v = b[p.id]||0; return `<div class="person">
      <div class="avatar" style="background:${avColor(t,p.id)}">${esc((p.id==="me"?"אני":p.name).slice(0,1))}</div>
      <div style="flex:1;min-width:0"><div style="font-weight:500">${esc(p.id==="me"?"אני":p.name)}</div>
      <div class="note" style="margin:2px 0 0">שילם <span class="num">${fmt(paid[p.id]||0)}</span> · עלות <span class="num">${fmt(share[p.id]||0)}</span></div></div>
      <b class="num ${v>.01?"pos":v<-.01?"neg":""}">${v>.01?"+":""}${fmt(v)}</b>
      ${p.id!=="me"?`<button class="small-btn alt" data-rename="${p.id}" aria-label="עריכה">✏️</button>`:""}</div>`; }).join("")}</div>
    <div class="add-row"><input id="newPerson" placeholder="הוספת חבר לטיול"><button class="small-btn" id="addPerson">הוספה</button></div>
    <div class="sec"><span>איך סוגרים חשבון · מינימום העברות</span>${set.length ? `<button id="shareSettle">📤 שליחה לקבוצה</button>` : ""}</div>
    ${set.length ? `<div class="list">${set.map((s,i) => `<div class="settle-row"><div style="flex:1">${s.from==="me" ? `אני מעביר ל<b>${esc(pname(t,s.to))}</b>` : `<b>${esc(pname(t,s.from))}</b> מעביר ${s.to==="me" ? "לי" : `ל<b>${esc(pname(t,s.to))}</b>`}`}</div><b class="num">${fmt(s.amt)}</b><button class="small-btn" data-settle="${i}">סמן שהועבר</button></div>`).join("")}</div>`
      : `<div class="card" style="text-align:center;color:var(--muted)">${others(t).length ? "כולם מאוזנים 🤝" : "הוסף חברים כדי לחלק הוצאות"}</div>`}
    ${transfers.length ? `<div class="sec"><span>העברות שבוצעו</span></div><div class="list">${transfers.map(e=>itemHTML(t,e)).join("")}</div>` : ""}
    ${others(t).length ? `<div class="note" style="margin-top:12px">💡 רוצים שכל אחד יוסיף הוצאות מהטלפון שלו? תפריט ☰ ← "שליחת הטיול לחבר". כששולחים בחזרה, ההוצאות מתמזגות.</div>` : ""}`;
  $$("[data-settle]").forEach(btn => btn.onclick = () => { const s = set[+btn.dataset.settle];
    const e = {id:uid(), type:"transfer", date:today(), desc:"סגירת חשבון", cur:t.home, amount:s.amt, rate:1, hv:s.amt, from:s.from, to:s.to, notes:"", createdAt:Date.now(), updatedAt:Date.now()};
    t.expenses.push(e); save(); render();
    toast(`נרשם: ${pname(t,s.from)} העביר ${fmt(s.amt)} ל${pname(t,s.to)}`, "ביטול", () => { t.expenses = t.expenses.filter(x => x !== e); save(); render(); }); });
  if ($("#shareSettle")) $("#shareSettle").onclick = () => {
    const st = stats(t);
    const text = [`💰 סגירת חשבון – ${t.name}`, "", ...set.map(s => `• ${pnameOut(t,s.from)} ← מעביר ל${pnameOut(t,s.to)}: ${fmt(s.amt)}`.replace(" ← ", " ")), "",
      `סה"כ הוצאות הקבוצה: ${fmt(st.groupTotal)}`, ...t.people.map(p => `${pnameOut(t,p.id)}: עלות ${fmt(share[p.id]||0)}, שילם ${fmt(paid[p.id]||0)}`)].join("\n");
    shareText(text);
  };
  $("#addPerson").onclick = () => { const n = $("#newPerson").value.trim(); if (!n) return; t.people.push({id:uid(), name:n}); touchMeta(t); save(); render(); toast(`${n} נוסף לטיול`); };
  $("#newPerson").onkeydown = e => { if (e.key === "Enter") $("#addPerson").click(); };
  $$("[data-rename]").forEach(btn => btn.onclick = () => {
    const p = person(t, btn.dataset.rename);
    const used = t.expenses.some(e => { const s = sh(e); return s.paid[p.id] || s.share[p.id] || e.from===p.id || e.to===p.id; });
    const n = prompt(used ? "שם חדש:" : "שם חדש (השאר ריק כדי להסיר):", p.name);
    if (n === null) return;
    if (!n.trim()){ if (used){ toast("אי אפשר להסיר – יש לו הוצאות"); return; } t.people = t.people.filter(x => x !== p); }
    else p.name = n.trim();
    touchMeta(t);
    save(); render(); });
}
async function shareText(text){
  if (navigator.share){ try { await navigator.share({text}); return; } catch(e){ if (e.name === "AbortError") return; } }
  try { await navigator.clipboard.writeText(text); toast("הסיכום הועתק – אפשר להדביק בוואטסאפ", "פתח וואטסאפ", () => window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank")); }
  catch(e){ window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank"); }
}
