/* ================= rates ================= */
async function refreshRates(force){
  const age = S.rates.at ? Date.now() - S.rates.at : Infinity;
  if (!force && age < 6*3600e3) return;
  try {
    const j = await (await fetch("https://open.er-api.com/v6/latest/ILS")).json();
    if (j.result === "success"){ S.rates = {r:j.rates, at:Date.now()}; save(); fillCurSelects(); if (force) toast("שערי המטבע עודכנו ✓"); updateConv(); ratesInfo(); convCalc("A"); }
  } catch(e){ if (force) toast("אין חיבור – ממשיכים עם השערים השמורים"); }
}
function ratesInfo(){ $("#ratesInfo").textContent = S.rates.at ? "עודכן " + new Date(S.rates.at).toLocaleString("he-IL",{day:"numeric",month:"numeric",hour:"2-digit",minute:"2-digit"}) : "שערים מובנים (עוד לא התעדכן מהרשת)"; }
function curOptions(top){
  const list = curList(), seen = new Set(), out = [];
  top.filter(Boolean).forEach(c => { if (!seen.has(c)){ seen.add(c); out.push(c); } });
  const o = c => `<option value="${c}">${c} · ${esc(curName(c))}</option>`;
  return out.map(o).join("") + `<option disabled>──────</option>` + list.filter(c => !seen.has(c)).map(o).join("");
}
function fillCurSelects(){
  const t = trip();
  const recent = [...new Set(t.expenses.slice(-30).reverse().map(e => e.cur))];
  const ids = ["#fCur","#tHome","#tLocal","#cvAc","#cvBc"], keep = ids.map(s => $(s).value);
  $("#fCur").innerHTML = $("#cvAc").innerHTML = $("#cvBc").innerHTML = curOptions([localOf(t), t.home, ...recent]);
  $("#tHome").innerHTML = $("#tLocal").innerHTML = curOptions(["ILS","USD","EUR"]);
  ids.forEach((s,i) => { if (keep[i]) $(s).value = keep[i]; });
}
