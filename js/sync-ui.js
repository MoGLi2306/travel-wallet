/* ================= sync sheet and joining a trip ================= */
function joinLink(t){ return location.origin + location.pathname + "#join=" + t.sync.key; }
function renderSync(){
  const t = trip(), el = $("#syncBody");
  if (!syncReady()){ el.innerHTML = `<div class="card" style="line-height:1.7">השרת עוד לא חובר לאפליקציה.<br><span class="note" style="margin:0">צריך פעם אחת להגדיר פרויקט Firebase ולמלא את הקובץ config.js.</span></div>`; return; }
  if (!t.sync){
    el.innerHTML = `<div class="card" style="line-height:1.7;margin-bottom:8px">כשמפעילים סנכרון, הטיול "<b>${esc(t.name)}</b>" נשמר בענן:
      <br>• הוצאות משותפות (חלוקה, החזרים, מי שילם על מי) מתעדכנות לבד אצל כל מי שבטיול<br>• הוצאה שהיא רק שלך נשארת רק בטלפון שלך, וגם התקציב של כל אחד אישי
      <br>• אפשר לחבר Apple Pay כך שכל תשלום ייכנס לבד
      <br>• ההוצאות המשותפות לא הולכות לאיבוד אם הטלפון מתחלף
      <br><span class="note" style="margin:0">🔒 הכל מוצפן בטלפון לפני שהוא יוצא ממנו. רק מי שיש לו את קישור ההצטרפות יכול לקרוא את הטיול – גם לא השרת. אל תפרסם את הקישור בקבוצות. תמונות קבלות נשארות רק במכשיר.</span></div>
      <div class="field"><label>השם שלך (כך יראו אותך החברים)</label><input id="syName" value="${esc(S.myName||"")}" placeholder="השם שלך"></div>
      <button class="primary" id="syOn">☁️ הפעלת סנכרון לטיול הזה</button>
      <div class="lbl2" style="margin-top:14px">חבר כבר פתח טיול?</div>
      <button class="menu-btn" id="syPaste">🔢<span>הצטרפות לטיול של חבר<small>מכניסים את קוד הטיול (8 ספרות) או מדביקים את הקישור שהחבר שלח</small></span></button>`;
    $("#syPaste").onclick = pasteJoin;
    $("#syOn").onclick = async () => {
      const n = $("#syName").value.trim(); if (!n){ toast("נא לכתוב שם"); $("#syName").focus(); return; }
      S.myName = n; t.sync = {key:newKey(), selfId:"u_" + S.devId, pushedAt:0}; touchMeta(t); t.expenses.forEach(e => { e.updatedAt = e.updatedAt || e.createdAt || Date.now(); });
      save(); renderSync(); await syncAll(true); renderSync(); };
    return;
  }
  const keyCard = `<div class="card keycard" style="margin-bottom:8px">
      <div style="font-weight:700;margin-bottom:4px">🔑 שמור את קישור הטיול</div>
      <div style="font-size:13.5px;line-height:1.6">הקישור הוא גם המפתח שפותח את ההצפנה. אם הטלפון יאבד – פותחים אותו בטלפון חדש, בוחרים את השם שלך, וההוצאות המשותפות חוזרות. הוצאות אישיות שמורות רק בטלפון, ולהן יש "גיבוי מלא" בתפריט.
      <b>בלי הקישור אי אפשר לשחזר את הטיול</b> – גם לא אנחנו. שמור אותו ב-Notes / בהודעה לעצמך, ואל תפרסם אותו בקבוצות.</div>
      <div class="row2" style="margin-top:10px"><button class="small-btn" id="syKeyCopy">📋 העתקה</button><button class="small-btn" id="syKeyShare">📤 שליחה לעצמי</button></div>
      ${t.sync.saved ? "" : `<button class="small-btn alt" id="syKeyOk" style="width:100%;margin-top:8px">שמרתי ✓</button>`}</div>`;
  el.innerHTML = (t.sync.saved ? "" : keyCard) + `<div class="card" style="margin-bottom:8px"><div class="lbl">מצב</div><div style="font-weight:500;margin-top:2px">${syncing ? "🔄 מסנכרן…" : syncErr ? "⚠️ " + esc(syncErr) : "✅ מסונכרן"}</div>
      <div class="hint">${lastSync ? "סנכרון אחרון " + new Date(lastSync).toLocaleTimeString("he-IL",{hour:"2-digit",minute:"2-digit"}) : ""} · ${t.people.length} משתתפים</div></div>
    ${t.code ? `<div class="card code-card"><div class="lbl">קוד הטיול</div><div class="trip-code num">${fmtCode(t.code)}</div>
      <div class="hint">חבר מכניס את הקוד באפליקציה: ☁️ ← "הצטרפות לטיול של חבר"</div>
      <div class="row2" style="margin-top:10px"><button class="small-btn" id="syCodeShare">📤 שליחת הקוד</button><button class="small-btn alt" id="syCodeNew">🔄 קוד חדש</button></div></div>`
      : `<button class="menu-btn" id="syCodeMake">🔢<span>יצירת קוד קצר לטיול<small>8 ספרות שחברים מכניסים כדי להצטרף, במקום קישור</small></span></button>`}
    <button class="menu-btn" id="syInvite">🤝<span>הזמנת חבר לטיול<small>שולח קישור – החבר פותח, בוחר מי הוא, ומתחיל להוסיף</small></span></button>
    <button class="menu-btn" id="syPaste">🔢<span>הצטרפות לטיול של חבר<small>מכניסים את קוד הטיול (8 ספרות) או מדביקים את הקישור שהחבר שלח</small></span></button>
    <button class="menu-btn" id="syAp">🍏<span>חיבור Apple Pay<small>כל תשלום באייפון / שעון נכנס לבד</small></span></button>
    <button class="menu-btn" id="syNow">🔄<span>סנכרון עכשיו</span></button>
    ${t.sync.saved ? `<button class="menu-btn" id="syKey">🔑<span>קישור הטיול (לשחזור)<small>פותחים אותו בטלפון חדש כדי לקבל את הטיול בחזרה</small></span></button>` : ""}
    <button class="menu-btn" id="syOff">⛔<span>ניתוק המכשיר הזה מהסנכרון<small>הטיול נשאר במכשיר ובענן, רק מפסיק להתעדכן כאן</small></span></button>`;
  $("#syInvite").onclick = () => shareText(`הצטרף לטיול "${t.name}" בארנק טיולים 👇\n${joinLink(t)}\n\nכבר יש לך את האפליקציה במסך הבית? העתק את הקישור, ובאפליקציה לחץ על ☁️ ← "הצטרפות לטיול של חבר".`);
  $("#syPaste").onclick = pasteJoin;
  const codeMsg = () => `הצטרף לטיול "${t.name}" בארנק טיולים 👇\nקוד הטיול: ${fmtCode(t.code)}\n\nבאפליקציה: ☁️ ← "הצטרפות לטיול של חבר" ← מכניסים את הקוד.\n${location.origin + location.pathname}`;
  const mk = async (b) => { b.disabled = true; try { await makeCode(t); renderSync(); await syncAll(); toast("🔢 הקוד מוכן: " + fmtCode(t.code)); } catch(e){ toast(e.message); b.disabled = false; } };
  if ($("#syCodeMake")) $("#syCodeMake").onclick = () => mk($("#syCodeMake"));
  if ($("#syCodeShare")) $("#syCodeShare").onclick = () => shareText(codeMsg());
  if ($("#syCodeNew")) $("#syCodeNew").onclick = () => { if (confirm("ליצור קוד חדש? הקוד הישן יפסיק לעבוד. מי שכבר בטיול נשאר בו.")) mk($("#syCodeNew")); };
  $("#syNow").onclick = () => syncAll(true);
  const keyCopy = async () => { try { await navigator.clipboard.writeText(joinLink(t)); toast("הקישור הועתק ✓"); } catch(e){ prompt("העתק:", joinLink(t)); } };
  if ($("#syKeyCopy")){
    $("#syKeyCopy").onclick = keyCopy;
    $("#syKeyShare").onclick = () => shareText(`🔑 קישור שחזור לטיול "${t.name}" (ארנק טיולים) – לא לשתף:\n${joinLink(t)}`);
  }
  if ($("#syKeyOk")) $("#syKeyOk").onclick = () => { t.sync.saved = true; save(); renderSync(); toast("👍 מעולה"); };
  if ($("#syKey")) $("#syKey").onclick = () => { delete t.sync.saved; save(); renderSync(); };
  $("#syAp").onclick = openApplePay;
  $("#syOff").onclick = () => { if (!confirm("לנתק את המכשיר הזה מהסנכרון של הטיול?")) return; delete t.sync; save(); setSyncIcon(); renderSync(); };
}
$("#syncBtn").onclick = () => { renderSync(); openSheet("#syncSheet"); };

/* ---------- joining a trip from a link ---------- */
// The link can arrive in Safari while the app lives on the home screen (iPhone keeps their storage apart),
// so the app also takes the link pasted by hand.
const joinKeyFrom = txt => { const m = String(txt || "").match(/join=([a-z0-9]{16,})/) || String(txt || "").trim().match(/^([a-z0-9]{16,})$/); return m && m[1]; };
async function pasteJoin(){
  let txt = "";
  try { txt = await navigator.clipboard.readText(); } catch(e){}
  if (!joinKeyFrom(txt) && !codeFrom(txt)) txt = prompt("קוד הטיול (8 ספרות) או הקישור שהחבר שלח:") || "";
  let key = joinKeyFrom(txt);
  const code = !key && codeFrom(txt);
  if (code){ toast("בודק את הקוד…");
    try { key = await keyFromCode(code); } catch(e){ toast("אין חיבור, נסה שוב"); return; }
    if (!key){ toast("הקוד לא נכון, או שהוחלף בקוד חדש"); return; } }
  if (!key){ if (txt) toast("זה לא נראה כמו קוד או קישור לטיול"); return; }
  closeSheets(); location.hash = "join=" + key; handleJoin();
}
const iosSafari = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone;
async function handleJoin(){
  const m = location.hash.match(/join=([a-z0-9]{16,})/); if (!m || handleJoin.busy === m[1]) return;
  handleJoin.busy = m[1]; setTimeout(() => { handleJoin.busy = null; }, 3000);
  try { history.replaceState(null, "", location.pathname + location.search); } catch(e){ try { location.hash = ""; } catch(e2){} }
  const key = m[1], have = S.trips.find(t => t.sync && t.sync.key === key);
  if (have){ selectTrip(have.id); syncAll(); return; }
  if (!syncReady()){ toast("הסנכרון לא מוגדר באפליקציה"); return; }
  $("#joinBody").innerHTML = `<div class="empty">טוען את הטיול…</div>`; openSheet("#joinSheet");
  let meta;
  try { const {path, ck} = await tc({sync:{key}}); const d = await fsReq("GET", `trips/${path}`); if (!d || !d.fields.c) throw new Error("הטיול לא נמצא");
    meta = await unseal(ck, d.fields.c.stringValue, "meta"); if (!meta) throw new Error("הקישור לא תקין"); }
  catch(e){ $("#joinBody").innerHTML = `<div class="empty">לא הצלחתי לטעון את הטיול<br><small>${esc(e.message)}</small></div>`; return; }
  $("#joinTitle").textContent = `הצטרפות ל"${meta.name}"`;
  const link = location.origin + location.pathname + "#join=" + key;
  const safariHint = iosSafari() ? `<div class="card" style="font-size:13.5px;line-height:1.6;margin-bottom:10px">📲 <b>האפליקציה מותקנת אצלך במסך הבית?</b> באייפון היא לא רואה את מה שנפתח בספארי. העתק את הקישור, פתח את האפליקציה, לחץ על ☁️ ובחר "הצטרפות לטיול של חבר".
      <button class="small-btn" id="joinCopy" style="width:100%;margin-top:8px">📋 העתקת הקישור</button></div>` : "";
  $("#joinBody").innerHTML = safariHint + `<div class="note">מי אתה ברשימה?</div><div class="chips">${meta.people.map(p => `<button class="chip" data-who="${esc(p.id)}">${esc(p.name)}</button>`).join("")}</div>
    <div class="lbl2">לא ברשימה?</div><div class="add-row"><input id="joinName" placeholder="השם שלך" value="${esc(S.myName||"")}"><button class="small-btn" id="joinNew">הצטרפות</button></div>`;
  const finish = async (selfId, name) => {
    if (name) S.myName = name;
    const t = { id: S.trips.some(x => x.id === meta.tid) ? uid() : meta.tid, name:meta.name, people:[{id:"me", name:"אני"}], budget:0, budgetMode:"mine", cats:[], catBudgets:{}, expenses:[], tomb:[],
      sync:{key, selfId, pushedAt:Date.now()} };
    metaIn(t, meta, 0);
    if (name){ touchMeta(t); t.sync.pushedAt = 0; }
    S.trips.push(t); S.current = t.id; delete S.fresh;
    save(); closeSheets(); fillCurSelects(); render(); await syncAll(); toast(`🤝 הצטרפת ל"${t.name}"`);
  };
  if ($("#joinCopy")) $("#joinCopy").onclick = async () => { try { await navigator.clipboard.writeText(link); toast("הקישור הועתק ✓ עכשיו פתח את האפליקציה"); } catch(e){ prompt("העתק:", link); } };
  $$("#joinBody [data-who]").forEach(b => b.onclick = () => finish(b.dataset.who, meta.people.find(p => p.id === b.dataset.who).name));
  $("#joinNew").onclick = () => { const n = $("#joinName").value.trim(); if (!n){ toast("נא לכתוב שם"); return; } finish("u_" + S.devId, n); };
}
