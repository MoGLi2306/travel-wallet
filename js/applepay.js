/* ================= Apple Pay =================
   An iPhone Shortcut posts each Wallet payment to trips/{path}/inbox (see openApplePay).
   pullTrip calls ingestInbox, which turns this phone's own payments into expenses.
   The payer then sets the split in the review sheet. */
// Apple Pay inbox → expenses (id derived from the inbox doc, so two phones never double-add).
// Payments arrive in plain text and are deleted from the inbox as soon as they are read.
async function ingestInbox(t, P, inMap){
  let changed = false;
  const ib = await fsReq("GET", `trips/${P}/inbox?pageSize=100`);
  for (const d of ((ib && ib.documents) || [])){
    const did = d.name.split("/").pop(), id = "ap_" + did, f = d.fields || {};
    const val = k => (f[k] && (f[k].stringValue ?? f[k].doubleValue ?? f[k].integerValue)) ?? "";
    if (val("by") && inMap[val("by")] !== "me") continue; // another member's payment: their own phone adds it
    if (!t.expenses.some(x => x.id === id) && !(t.tomb||[]).includes(id)){
      const money = parseMoney(String(val("amount")), t);
      if (money){
        const by = inMap[val("by")] || (t.people.some(p => p.id === val("by")) ? val("by") : "me");
        const when = d.createTime ? ymd(new Date(d.createTime)) : today();
        const rate = money.cur === t.home ? 1 : rateTo(money.cur, t.home), merchant = String(val("merchant")).trim();
        const la = parseFloat(String(val("lat")).replace(",", ".")), ln = parseFloat(String(val("lng")).replace(",", "."));
        const apLoc = isFinite(la) && isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 && (la || ln) ? {lat:rnd4(la), lng:rnd4(ln)} : null;
        t.expenses.push({ id, type:"expense", createdAt:Date.now(), updatedAt:Date.now(), date:when, desc:merchant || "Apple Pay", cat:guessMerchant(t, merchant),
          cur:money.cur, amount:money.amount, rate, hv:r2(money.amount*rate), paidBy:by, among:[by], splitMode:"equal", paid:"paid", due:"", pay:"apple",
          days:1, excl:false, country:countryOf(t, when), notes:val("card") ? `כרטיס ${val("card")}` : "", ap:true, loc:apLoc, apNew: others(t).length > 0 });
        changed = true;
        if (apLoc){ const ne = t.expenses.at(-1); geoGet(apLoc).then(info => onPlace(ne, info)); }
      }
    }
    await fsReq("DELETE", `trips/${P}/inbox/${did}`).catch(()=>{});
  }
  return changed;
}

function parseMoney(str, t){
  let s = String(str).replace(/ /g," ").trim(); if (!s) return null;
  const syms = [["R$","BRL"],["US$","USD"],["NT$","TWD"],["A$","AUD"],["C$","CAD"],["€","EUR"],["₪","ILS"],["£","GBP"],["¥","JPY"],["฿","THB"],["₹","INR"],["₺","TRY"],["₾","GEL"],["₩","KRW"],["₫","VND"],["₱","PHP"],["$","$"]];
  let cur = null;
  for (const [k,v] of syms) if (s.includes(k)){ cur = v; break; }
  const code = s.match(/\b([A-Z]{3})\b/); if (code && (S.rates.r[code[1]] || FALLBACK[code[1]])) cur = code[1];
  if (cur === "$") cur = ["ARS","MXN","COP","CLP","AUD","CAD","NZD","SGD","HKD","TWD","USD"].includes(localOf(t)) ? localOf(t) : "USD";
  const m = s.match(/\d[\d.,\s]*\d|\d/); if (!m) return null;
  let n = m[0].replace(/\s/g,"");
  const last = Math.max(n.lastIndexOf("."), n.lastIndexOf(","));
  if (last >= 0 && n.length - last - 1 <= 2) n = n.slice(0,last).replace(/[.,]/g,"") + "." + n.slice(last+1); else n = n.replace(/[.,]/g,"");
  const amount = parseFloat(n);
  return amount > 0 ? {amount, cur: cur || localOf(t)} : null;
}
function guessMerchant(t, m){
  const d = m.toLowerCase();
  const rules = [["תחבורה",/uber|99app|99 |bolt|cabify|lyft|taxi|metro|metrô|transit|bus|train|rail|gas|posto|shell|ipiranga|petrobras/],
    ["אוכל",/restaurant|restaurante|cafe|café|coffee|starbucks|bar|pizza|burger|mcdonald|bk |kfc|subway|padaria|lanchonete|supermerc|market|mercado|food|ifood|açaí|acai|sorvete/],
    ["לינה",/hotel|hostel|pousada|airbnb|booking|inn|resort/],
    ["קניות",/shop|store|loja|zara|h&m|nike|adidas|mall|shopping|renner|riachuelo/],
    ["אטרקציות",/museum|museu|ticket|ingresso|tour|park|parque|cinema|show/],
    ["תקשורת",/vivo|claro|tim |airalo|esim/],
    ["ביטוח ובריאות",/pharma|farmacia|farmácia|drogaria|drogasil|clinic|hospital/]];
  for (const [c,re] of rules) if (re.test(d)) return c;
  return guessCat(t, m) || "אחר";
}

/* ---------- Apple Pay via iPhone Shortcuts ---------- */
async function openApplePay(){
  const t = trip(), {path:P} = await tc(t), url = `${FSBASE()}/trips/${P}/inbox?key=${CFG.apiKey}`;
  const body = `{"fields":{"amount":{"stringValue":"AMOUNT"},"merchant":{"stringValue":"MERCHANT"},"card":{"stringValue":"CARD"},"lat":{"stringValue":"LAT"},"lng":{"stringValue":"LNG"},"by":{"stringValue":"${t.sync.selfId}"}}}`;
  $("#apBody").innerHTML = `
    <div class="note" style="line-height:1.6">מגדירים פעם אחת באפליקציית <b>קיצורים</b> באייפון. מאותו רגע כל תשלום ב-Apple Pay (בהצמדה לקופה) נשלח לטיול "<b>${esc(t.name)}</b>" ונכנס לרשימה עם הסימון 🍏, על שמך. אחר כך אפשר לפתוח ולשנות חלוקה.</div>
    <div class="card" style="line-height:1.9;font-size:14px;margin-bottom:8px">
      <b>1.</b> פתח את <b>קיצורים</b> ← לשונית <b>אוטומציה</b> ← <b>＋</b><br>
      <b>2.</b> בחר <b>עסקה</b> (Transaction) ← סמן את הכרטיסים ב-Wallet ← <b>הפעל מיד</b> ← הבא<br>
      <b>3.</b> <b>אוטומציה ריקה חדשה</b> ← הוסף פעולה <b>קבל מיקום נוכחי</b> (Get Current Location), ואחריה פעולה <b>טקסט</b> – והדבק בה את "תבנית" (כפתור למטה)<br>
      <b>4.</b> בטקסט: סמן את המילה AMOUNT והחלף במשתנה <b>סכום</b> (Amount), את MERCHANT ב<b>סוחר</b> (Merchant), ואת CARD ב<b>כרטיס</b> (Card). את LAT החלף במשתנה <b>מיקום נוכחי</b>, לחץ עליו ובחר <b>קו רוחב</b> (Latitude), ואת LNG באותו משתנה עם <b>קו אורך</b> (Longitude) – כך כל תשלום נכנס עם המקום שבו שילמת<br>
      <b>5.</b> הוסף פעולה <b>קבל תוכן של URL</b> (Get Contents of URL) והדבק את "כתובת" (כפתור למטה)<br>
      <b>6.</b> לחץ על החץ ליד הכתובת: שיטה <b>POST</b> · כותרת: <span class="num">Content-Type</span> = <span class="num">application/json</span> · גוף הבקשה: <b>קובץ</b> ← בחר את המשתנה <b>טקסט</b><br>
      <b>7.</b> שמור. זהו!
    </div>
    <div class="row2"><button class="primary" id="apCopyBody" style="margin:0">📋 העתק תבנית</button><button class="primary" id="apCopyUrl" style="margin:0">📋 העתק כתובת</button></div>
    <button class="menu-btn" id="apTest" style="margin-top:8px">🧪<span>בדיקה: שליחת תשלום ניסיון<small>מדמה תשלום של R$ 12.50 ב-"Test Café" – יופיע ברשימה ואפשר למחוק</small></span></button>
    <div class="note">🔒 הכתובת הזו מאפשרת רק לשלוח תשלומים לטיול – היא לא מאפשרת לקרוא את ההוצאות. האפליקציה לא מקבלת שום גישה ל-Apple Pay או לכרטיס: נשלחים רק סכום, שם העסק ושם הכרטיס.</div>
    <div class="note">כל משתתף מגדיר את זה בטלפון שלו – התבנית שלו כוללת את השם שלו. אפל מפעילה את זה רק על תשלום בהצמדה (לא על קניות באינטרנט), ולפעמים זה מתעכב – כדאי להשוות לפירוט האשראי מדי פעם.</div>`;
  const copy = async (txt, what) => { try { await navigator.clipboard.writeText(txt); toast(`${what} הועתקה ✓`); } catch(e){ prompt("העתק:", txt); } };
  $("#apCopyBody").onclick = () => copy(body, "התבנית");
  $("#apCopyUrl").onclick = () => copy(url, "הכתובת");
  $("#apTest").onclick = async () => {
    try { await fsReq("POST", `trips/${P}/inbox`, JSON.parse(body.replace("AMOUNT","R$ 12,50").replace("MERCHANT","Test Café").replace("CARD","Test"))); await syncAll(); closeSheets(); toast("🍏 תשלום הניסיון התקבל ונוסף לרשימה"); }
    catch(e){ toast("הבדיקה נכשלה: " + e.message); }
  };
  openSheet("#apSheet");
}

/* ---------- Apple Pay review: the payer sets each new payment's split in one tap ---------- */
const apPending = t => t.expenses.filter(e => e.apNew && e.paidBy === "me");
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
