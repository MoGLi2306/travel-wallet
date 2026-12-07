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

/* ---------- closing sheets: ✕, and swiping down like iOS ---------- */
$$(".sheet").forEach(s => { const b = document.createElement("button"); b.type = "button"; b.className = "sheet-x"; b.setAttribute("aria-label", "סגירה"); b.textContent = "✕"; b.onclick = closeSheets; s.prepend(b); });
// Drag starts from the top of a sheet, or from anywhere when its content is scrolled to the top.
// A long drag or a short fast flick closes it; anything else springs back.
function swipeDown(box, getEl, close){
  let el = null, x0 = 0, y0 = 0, dy = 0, t0 = 0, drag = false;
  box.addEventListener("touchstart", e => {
    el = getEl(e); drag = false; dy = 0;
    if (!el || e.touches.length > 1 || e.target.closest(".chart-scroll,#map")){ el = null; return; }
    if (el.scrollTop > 0 && !e.target.closest(".grab,.sheet-x,h2")){ el = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
  }, {passive:true});
  box.addEventListener("touchmove", e => {
    if (!el) return;
    const dx = e.touches[0].clientX - x0; dy = e.touches[0].clientY - y0;
    if (!drag){
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy)){ el = null; return; }
      drag = true; el.style.transition = "none";
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    }
    e.preventDefault();
    el.style.transform = `translateY(${Math.max(0, dy)}px)`;
  }, {passive:false});
  const end = () => {
    if (!el || !drag){ el = null; return; }
    const s = el, fast = dy > 40 && dy / (Date.now() - t0) > 0.6; el = null;
    s.style.transition = "";
    if (dy > 110 || fast) close(s); // the inline transform is cleared in the same frame, so it slides on from where the finger left it
    s.style.transform = "";
  };
  box.addEventListener("touchend", end); box.addEventListener("touchcancel", end);
}
swipeDown(document, e => e.target.closest(".sheet.open"), () => closeSheets());
swipeDown($("#viewer"), () => $("#viewer img"), () => $("#viewer").classList.remove("open"));

/* ---------- refresh: sync now, and load a newer update if there is one ---------- */
$("#refreshBtn").onclick = async () => {
  const b = $("#refreshBtn"); if (b.classList.contains("spin")) return;
  b.classList.add("spin");
  let newer = false;
  try { const m = (await (await fetch("js/version.js", {cache:"no-store"})).text()).match(/APP_VERSION = (\d+)/); newer = !!m && +m[1] > APP_VERSION; } catch(e){}
  if (newer){
    toast("יש עדכון חדש, טוען אותו…");
    try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) await reg.update(); } catch(e){}
    setTimeout(() => location.reload(), 700); return;
  }
  if (trip().sync) await syncAll(true);
  else toast("✓ מעודכן. הטיול הזה לא מסונכרן עם חברים");
  render(); setTimeout(() => b.classList.remove("spin"), 300);
};
