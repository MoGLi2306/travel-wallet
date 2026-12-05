/* ================= theme, sheets, tabs, toast ================= */
function applyTheme(){
  const dark = S.theme === "dark" || (S.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  $$("#themeSeg button").forEach(b => b.classList.toggle("on", b.dataset.v === (S.theme || "auto")));
}
$$("#themeSeg button").forEach(b => b.onclick = () => { S.theme = b.dataset.v; save(); applyTheme(); });
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", applyTheme);
function openSheet(id){ closeSheets(); $("#bg").classList.add("open"); $(id).classList.add("open"); }
function closeSheets(){ $$(".sheet,.sheet-bg").forEach(x => x.classList.remove("open")); }
$("#bg").onclick = closeSheets;
document.addEventListener("keydown", e => { if (e.key === "Escape"){ closeSheets(); $("#viewer").classList.remove("open"); closeDoc(); } });
function openViewer(src){ const v = $("#viewer"); v.querySelector("img").src = src; v.classList.add("open"); }
$("#viewer").onclick = () => $("#viewer").classList.remove("open");
$("#menuBtn").onclick = () => { ratesInfo(); applyTheme(); $("#myName").value = S.myName || ""; $("#mLoc").checked = S.autoLoc !== false; openSheet("#menuSheet"); };
$("#mLoc").onchange = () => { S.autoLoc = $("#mLoc").checked; save(); toast(S.autoLoc ? "📍 מיקום יישמר בכל הוצאה חדשה" : "המיקום לא יישמר יותר"); };
$("#addBtn").onclick = () => openExp();
$("#balCard").onclick = () => { switchTab("group"); render(); };
$("#unpaidCard").onclick = () => { switchTab("list"); render();
  const firstUnpaid = $("#feed .tag:not(.g)"); if (firstUnpaid) firstUnpaid.closest(".item").scrollIntoView({behavior:"smooth", block:"center"}); };
$("#q").oninput = e => { F.q = e.target.value; render(); };
function switchTab(k){ tab = k; $$(".tabs button").forEach(x => x.classList.toggle("on", x.dataset.tab === k)); ["list","stats","group","map"].forEach(n => $("#tab-"+n).hidden = n !== k); }
$$(".tabs button").forEach(b => b.onclick = () => { switchTab(b.dataset.tab); render(); });
document.addEventListener("click", ev => {
  if (ev.target.closest("a")) return;
  const it = ev.target.closest(".item[data-id]");
  if (it && !ev.target.closest(".sheet")){ const e = trip().expenses.find(x => x.id === it.dataset.id); if (e) openExp(e); }
});
let toastTimer;
function toast(msg, actLabel, actFn){
  const el = $("#toast"), b = el.querySelector("button");
  el.querySelector("span").textContent = msg;
  b.hidden = !actLabel; if (actLabel){ b.textContent = actLabel; b.onclick = () => { el.classList.remove("show"); actFn(); }; }
  el.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), actLabel || msg.includes("\n") ? 6000 : 2800);
}
