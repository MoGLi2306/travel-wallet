/* ================= boot ================= */
$("#appVer").textContent = `עדכון ${APP_VERSION} · ${APP_DATE}`;
$("#countryList").innerHTML = COUNTRIES.map(c => `<option value="${c}">`).join("");
save(); applyTheme(); fillCurSelects(); render(); setSyncIcon(); refreshRates();
if (/join=/.test(location.hash)) handleJoin();
else if (S.fresh && !trip().expenses.length){ setTimeout(() => { openTrip(trip()); $("#tripTitle").textContent = "ברוך הבא! בוא נגדיר את הטיול"; }, 400); }
syncAll();
window.addEventListener("hashchange", handleJoin);
document.addEventListener("visibilitychange", () => { if (!document.hidden) syncAll(); });
window.addEventListener("online", () => syncAll());
setInterval(() => { if (!document.hidden) syncAll(); }, 30000);
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(()=>{});
