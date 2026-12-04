/* ================= state ================= */
const KEY2 = "travel-wallet-v2", KEY1 = "travel-wallet-v1";
let S = load();
if (!S.devId) S.devId = uid();
function load(){
  try { const s = JSON.parse(localStorage.getItem(KEY2)); if (s && s.trips && s.trips.length) return s; } catch(e){}
  let old = null; try { old = JSON.parse(localStorage.getItem(KEY1)); } catch(e){}
  if (old && old.trips) return migrate(old);
  return seed();
}
function seed(){
  const id = uid();
  return { v:2, current:id, theme:"auto", rates:{r:FALLBACK, at:null}, devId:uid(), myName:"", fresh:true,
    trips:[{ id, name:"הטיול שלי", start:"", end:"", budget:0, budgetMode:"mine",
      home:"ILS", local:"USD", country:"", people:[{id:"me",name:"אני"}], cats:[], catBudgets:{}, expenses:[] }]};
}
function migrate(o){
  return { v:2, current:o.current, theme:"auto", rates:{r:(o.rates && o.rates.r) || FALLBACK, at:(o.rates && o.rates.at) || null},
    trips:o.trips.map(t => {
      const pid = uid();
      return { id:t.id, name:t.name, start:t.start||"", end:t.end||"", budget:t.budget||0, budgetMode:"mine", home:"ILS",
        local:t.local||"USD", country:"", people:[{id:"me",name:"אני"},{id:pid,name:t.partner||"חבר"}], cats:[], catBudgets:{},
        expenses:(t.expenses||[]).map(e => {
          const base = { id:e.id, date:e.date, cur:e.cur, amount:e.amount, hv:e.ils, rate:e.amount ? e.ils/e.amount : 1, notes:e.notes||"", createdAt:Date.now(), updatedAt:Date.now() };
          if (e.split === "repay") return { ...base, type:"transfer", from:pid, to:"me", desc:e.desc||"" };
          const m = { solo:["me",["me"]], half:["each",["me",pid]], iPaidAll:["me",["me",pid]], heePaidAll:[pid,["me",pid]] }[e.split] || ["me",["me"]];
          return { ...base, type:"expense", desc:e.desc, cat:e.cat, paidBy:m[0], among:m[1], splitMode:"equal", paid:e.paid||"paid", due:e.due||"", pay:"card", days:1, excl:false, country:"" };
        })
      };
    })
  };
}
function save(){ try { localStorage.setItem(KEY2, JSON.stringify(S)); } catch(e){ console.warn("storage unavailable", e); } if (typeof scheduleSync === "function") scheduleSync(); }
const touchMeta = t => { t.metaU = Date.now(); };
const trip = () => S.trips.find(t => t.id === S.current) || S.trips[0];
const person = (t,id) => t.people.find(p => p.id === id) || {id, name:"?"};
const pname = (t,id) => id === "me" ? "אני" : person(t,id).name;
const pnameOut = (t,id) => id === "me" ? (S.myName || "אני") : person(t,id).name;
const others = t => t.people.filter(p => p.id !== "me");
const allCats = t => [...DEF_CATS.slice(0,-1), ...(t.cats||[]), DEF_CATS[DEF_CATS.length-1]];
const catOf = (t,n) => allCats(t).find(c => c.n === n) || DEF_CATS[DEF_CATS.length-1];
const payOf = id => PAYS.find(p => p.id === id);
const avColor = (t,id) => id === "me" ? AV_COLORS[0] : AV_COLORS[(t.people.findIndex(p=>p.id===id)) % AV_COLORS.length];
const isExp = e => e.type === "expense" || !e.type;

/* ================= money ================= */
function rateTo(cur, home){ const r = S.rates.r; return (r[home] ?? FALLBACK[home] ?? 1) / (r[cur] ?? FALLBACK[cur] ?? 1); }
function curList(){ const k = Object.keys(S.rates.r || {}); return (k.length > 20 ? k : Object.keys(FALLBACK)).sort(); }
let curNames; try { curNames = new Intl.DisplayNames(["he"], {type:"currency"}); } catch(e){}
const curName = c => { try { return curNames ? curNames.of(c) : c; } catch(e){ return c; } };
function fmt(n, cur){
  cur = cur || trip().home;
  const a = Math.abs(n);
  const v = NO_DEC.has(cur) || a >= 100 ? Math.round(a).toLocaleString("en-US") : (Math.round(a*100)/100).toLocaleString("en-US",{maximumFractionDigits:2});
  const s = SYM[cur];
  return (n < 0 ? "-" : "") + (s ? s + v : v + " " + cur);
}
/* who paid / who owes for one entry, in home currency.
   split modes: equal (among), shares / exact / percent (splitV weights – all proportional, so tips scale fairly).
   payer: a person id, "each" (everyone paid own share) or "multi" (payers map, proportional). */
function sh(e){
  if (e.type === "cash") return { paid:{}, share:{} };
  if (e.type === "transfer") return { paid:{[e.from]:e.hv, [e.to]:-e.hv}, share:{} };
  const share = {}, mode = e.splitMode || "equal";
  if (mode === "equal"){
    const among = e.among && e.among.length ? e.among : ["me"];
    among.forEach(p => share[p] = (share[p]||0) + e.hv/among.length);
  } else {
    const v = e.splitV || {}, tot = sum(Object.values(v).filter(x => x > 0));
    for (const [p,x] of Object.entries(v)) if (x > 0 && tot) share[p] = e.hv * x / tot;
    if (!Object.keys(share).length) share.me = e.hv;
  }
  let paid;
  if (e.paidBy === "each") paid = {...share};
  else if (e.paidBy === "multi"){
    const v = e.payers || {}, tot = sum(Object.values(v).filter(x => x > 0)); paid = {};
    for (const [p,x] of Object.entries(v)) if (x > 0 && tot) paid[p] = e.hv * x / tot;
    if (!Object.keys(paid).length) paid.me = e.hv;
  } else paid = {[e.paidBy || "me"]: e.hv};
  return { paid, share };
}
function costOf(t,e){ if (!isExp(e)) return 0; return t.budgetMode === "group" ? e.hv : (sh(e).share.me || 0); }
function balances(t){
  const b = {}; t.people.forEach(p => b[p.id] = 0);
  t.expenses.forEach(e => { const s = sh(e);
    for (const [p,v] of Object.entries(s.paid)) b[p] = (b[p]||0) + v;
    for (const [p,v] of Object.entries(s.share)) b[p] = (b[p]||0) - v; });
  return b;
}
function settlements(t){
  const b = balances(t);
  const cr = Object.entries(b).filter(([,v]) => v > 0.005).map(([p,v]) => ({p,v})).sort((a,c)=>c.v-a.v);
  const db = Object.entries(b).filter(([,v]) => v < -0.005).map(([p,v]) => ({p,v:-v})).sort((a,c)=>c.v-a.v);
  const out = []; let i=0, j=0;
  while (i < db.length && j < cr.length){
    const x = Math.min(db[i].v, cr[j].v);
    out.push({from:db[i].p, to:cr[j].p, amt:r2(x)});
    db[i].v -= x; cr[j].v -= x;
    if (db[i].v < 0.005) i++; if (cr[j].v < 0.005) j++;
  }
  return out;
}
// cash in my wallet per currency: withdrawals minus what I paid in cash
function cashBalances(t){
  const b = {}; let any = false;
  t.expenses.forEach(e => {
    if (e.type === "cash"){ any = true; b[e.cur] = (b[e.cur]||0) + e.amount; }
    else if (isExp(e) && e.pay === "cash"){ const mine = sh(e).paid.me || 0; if (mine && e.hv) b[e.cur] = (b[e.cur]||0) - mine / e.hv * e.amount; }
  });
  return any ? b : null;
}
function stats(t){
  const now = today();
  const ex = t.expenses.filter(isExp);
  const total = sum(ex, e => costOf(t,e));
  const groupTotal = sum(ex, e => e.hv);
  const perDay = {};
  ex.filter(e => !e.excl).forEach(e => {
    const n = Math.max(1, e.days||1), c = costOf(t,e)/n;
    for (let i=0;i<n;i++){ const d = addDays(e.date,i); perDay[d] = (perDay[d]||0) + c; }
  });
  const tdays = t.start && t.end ? dayDiff(t.start,t.end)+1 : 0;
  let elapsed, inRange;
  if (tdays){ elapsed = clamp(dayDiff(t.start,now)+1, 0, tdays); inRange = d => d >= t.start && d <= t.end; }
  else { const ds = Object.keys(perDay).filter(d=>d<=now).sort(); elapsed = ds.length ? dayDiff(ds[0], now)+1 : 0; inRange = () => true; }
  const pastDays = Object.entries(perDay).filter(([d]) => inRange(d) && d <= now);
  const daySum = sum(pastDays, x => x[1]);
  const avg = elapsed ? daySum / elapsed : 0;
  const todaySpent = perDay[now] || 0;
  const inTrip = tdays && now >= t.start && now <= t.end;
  const remainingDays = !tdays ? 0 : now < t.start ? tdays : inTrip ? tdays - elapsed + 1 : 0;
  const dailyBudget = t.budget && tdays ? t.budget / tdays : 0;
  const leftToday = t.budget && remainingDays ? (t.budget - (total - todaySpent)) / remainingDays - todaySpent : null;
  const projected = total + avg * Math.max(tdays - elapsed, 0);
  let last30 = 0; for (let i=0;i<30;i++){ last30 += perDay[addDays(now,-i)] || 0; }
  const avg30 = last30 / Math.max(1, Math.min(30, elapsed || 30));
  const maxDay = [...pastDays].sort((a,b)=>b[1]-a[1])[0];
  const byCat = {}; ex.forEach(e => byCat[e.cat] = (byCat[e.cat]||0) + costOf(t,e));
  return { ex, total, groupTotal, perDay, tdays, elapsed, avg, todaySpent, inTrip, remainingDays, dailyBudget, leftToday, projected, last30, avg30, maxDay, byCat, now };
}
// warnings after adding an expense (daily target / category budget)
function budgetAlert(t,e){
  if (!isExp(e)) return "";
  const st = stats(t), msgs = [];
  const d = st.perDay[e.date] || 0;
  if (st.dailyBudget && !e.excl && d > st.dailyBudget && d - costOf(t,e)/Math.max(1,e.days||1) <= st.dailyBudget) msgs.push(`⚠️ עברת את היעד היומי: ${fmt(d)} מתוך ${fmt(st.dailyBudget)}`);
  const cb = (t.catBudgets||{})[e.cat];
  if (cb){ const s = st.byCat[e.cat] || 0;
    if (s > cb) msgs.push(`⚠️ ${e.cat}: ${fmt(s)} מתוך ${fmt(cb)} (חריגה)`);
    else if (s > cb*.8) msgs.push(`🔔 ${e.cat}: ${Math.round(s/cb*100)}% מהתקציב`); }
  return msgs.join("\n");
}
