/* ---------- map ---------- */
let L_loaded = null, mapObj = null, mapLayer = null;
function loadLeaflet(){
  if (L_loaded) return L_loaded;
  return L_loaded = new Promise((res,rej) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(css);
    const s = document.createElement("script"); s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; s.onload = res; s.onerror = () => { L_loaded = null; rej(); }; document.head.appendChild(s);
  });
}
/* ---------- automatic location: one reading when an expense is added (no background tracking) ---------- */
const locOn = () => S.autoLoc !== false && !!navigator.geolocation;
let lastPos = null;
const rnd4 = v => Math.round(v * 1e4) / 1e4;
function readPos(maxAge = 300000){
  return new Promise(res => {
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(p => { lastPos = {lat:rnd4(p.coords.latitude), lng:rnd4(p.coords.longitude), at:Date.now()}; res(lastPos); },
      () => res(null), {timeout:15000, maximumAge:maxAge});
  });
}
function warmPos(){ if (locOn() && (!lastPos || Date.now() - lastPos.at > 120000)) readPos(); }
const CC_CUR = {BR:"BRL",AR:"ARS",CL:"CLP",PE:"PEN",BO:"BOB",CO:"COP",EC:"USD",UY:"UYU",PY:"PYG",VE:"VES",MX:"MXN",GT:"GTQ",CR:"CRC",PA:"USD",
  NI:"NIO",HN:"HNL",SV:"USD",BZ:"BZD",CU:"CUP",DO:"DOP",US:"USD",CA:"CAD",IL:"ILS",GB:"GBP",CH:"CHF",CZ:"CZK",HU:"HUF",PL:"PLN",RO:"RON",BG:"BGN",
  TR:"TRY",GE:"GEL",AM:"AMD",DK:"DKK",SE:"SEK",NO:"NOK",IS:"ISK",TH:"THB",VN:"VND",KH:"KHR",LA:"LAK",MM:"MMK",MY:"MYR",SG:"SGD",ID:"IDR",PH:"PHP",
  JP:"JPY",KR:"KRW",CN:"CNY",HK:"HKD",TW:"TWD",IN:"INR",LK:"LKR",NP:"NPR",AE:"AED",JO:"JOD",EG:"EGP",MA:"MAD",ZA:"ZAR",KE:"KES",TZ:"TZS",AU:"AUD",NZ:"NZD",
  DE:"EUR",FR:"EUR",IT:"EUR",ES:"EUR",PT:"EUR",NL:"EUR",BE:"EUR",AT:"EUR",GR:"EUR",CY:"EUR",IE:"EUR",HR:"EUR",FI:"EUR",SK:"EUR",SI:"EUR",EE:"EUR",LV:"EUR",LT:"EUR",LU:"EUR",MT:"EUR",ME:"EUR"};
function onPlace(e, info){
  const t = S.trips.find(x => x.expenses.includes(e)); if (!t || !info || !info.c) return;
  // the expense's country follows where it really happened (unless it was set by hand)
  if ((!e.country || e.country === countryOf(t, e.date)) && e.country !== info.c){ e.country = info.c; e.updatedAt = Date.now(); save(); }
  const cur = CC_CUR[info.cc];
  t.ccSeen = t.ccSeen || {};
  if (!cur || t.ccSeen[info.cc] || (localOf(t, e.date) === cur && countryOf(t, e.date) === info.c)) return;
  if (localOf(t, e.date) === cur){ t.ccSeen[info.cc] = 1; save(); return; }
  t.ccAsk = {cc:info.cc, c:info.c, cur}; save(); render();
}
function renderCcBanner(t){
  const b = $("#ccBanner"), a = t.ccAsk;
  b.hidden = !a; if (!a) return;
  b.innerHTML = `<span>נראה שהגעת ל${esc(a.c)}. לעבור למטבע <b>${esc(curName(a.cur))}</b>?</span>
    <button class="small-btn" id="ccYes">החלפה</button><button class="small-btn alt" id="ccNo" aria-label="לא עכשיו">✕</button>`;
  // switch the part we are in now (segsOf keeps the same objects), or the whole trip when there are no parts
  $("#ccYes").onclick = () => { const o = segAt(t, today()) || t; o.local = a.cur; o.country = a.c; t.ccSeen = t.ccSeen || {}; t.ccSeen[a.cc] = 1; delete t.ccAsk; touchMeta(t); save(); fillCurSelects(); render();
    toast(`✓ מעכשיו ההוצאות ב${curName(a.cur)}, ובמדינה ${a.c}`); };
  $("#ccNo").onclick = () => { t.ccSeen = t.ccSeen || {}; t.ccSeen[a.cc] = 1; delete t.ccAsk; save(); render(); };
}
async function autoLoc(e){
  // only for expenses dated today: the phone's position says nothing about yesterday's dinner
  if (!locOn() || !e || e.loc || e.type !== "expense" || e.date !== today()) return;
  const p = lastPos && Date.now() - lastPos.at < 600000 ? lastPos : await readPos();
  if (!p || e.loc) return;
  e.loc = {lat:p.lat, lng:p.lng}; e.updatedAt = Date.now(); save();
  if (tab === "map") render();
  geoGet(e.loc).then(info => onPlace(e, info));
}

/* ---------- place names (OpenStreetMap, only the point is sent; cached on the device) ---------- */
const placeKey = l => (Math.round(l.lat * 50) / 50).toFixed(2) + "," + (Math.round(l.lng * 50) / 50).toFixed(2); // ~2 km cells
let geoQ = [], geoBusy = false; const geoWait = {};
const placeObj = k => { const v = S.places && S.places[k]; return v && typeof v === "object" ? v : null; };
function placeName(l){
  const k = placeKey(l), v = placeObj(k);
  if (v) return v.n;
  if (!geoQ.includes(k)) geoQ.push(k);
  runGeo(); return null;
}
function geoGet(l){ // → {n: city, c: country (Hebrew), cc: ISO code} or null
  const k = placeKey(l), v = placeObj(k);
  if (v) return Promise.resolve(v);
  return new Promise(res => { (geoWait[k] = geoWait[k] || []).push(res); if (!geoQ.includes(k)) geoQ.push(k); runGeo(); });
}
async function runGeo(){
  if (!navigator.onLine){ Object.keys(geoWait).forEach(w => { geoWait[w].forEach(f => f(null)); delete geoWait[w]; }); geoQ = []; return; }
  if (geoBusy || !geoQ.length) return;
  geoBusy = true; let got = false;
  while (geoQ.length){
    const k = geoQ.shift(), [lat, lng] = k.split(",");
    try {
      const j = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=he&lat=${lat}&lon=${lng}`)).json();
      const a = j.address || {};
      S.places = S.places || {};
      S.places[k] = { n: a.city || a.town || a.village || a.municipality || a.city_district || a.county || a.state || a.country || "מקום לא ידוע",
        c: a.country || "", cc: (a.country_code || "").toUpperCase() };
      got = true;
      (geoWait[k] || []).forEach(f => f(S.places[k])); delete geoWait[k];
    } catch(e){ Object.keys(geoWait).forEach(w => { geoWait[w].forEach(f => f(null)); delete geoWait[w]; }); geoQ = []; break; }
    await new Promise(r => setTimeout(r, 1100)); // OpenStreetMap asks for at most one request per second
  }
  geoBusy = false;
  if (got){ try { localStorage.setItem(KEY2, JSON.stringify(S)); } catch(e){} if (tab === "map") renderPlaces(trip()); }
}

/* ---------- map: bubbles sized by amount, grouped when zoomed out, filter by category ---------- */
let mapCat = "", mapPts = [], mapT = null, mapFitKey = "";
async function renderMap(t){
  const all = t.expenses.filter(e => e.loc && isExp(e));
  const cats = [...new Set(all.map(e => e.cat))];
  if (mapCat && !cats.includes(mapCat)) mapCat = "";
  const pts = all.filter(e => !mapCat || e.cat === mapCat);
  $("#mapCats").innerHTML = cats.length > 1 ? `<button class="chip ${!mapCat ? "on" : ""}" data-mc="">הכל</button>` +
    cats.map(c => `<button class="chip ${mapCat === c ? "on" : ""}" data-mc="${esc(c)}">${catOf(t,c).ic} ${esc(c)}</button>`).join("") : "";
  $$("#mapCats [data-mc]").forEach(b => b.onclick = () => { mapCat = b.dataset.mc; renderMap(trip()); });
  $("#mapNote").textContent = all.length
    ? `${pts.length} הוצאות על המפה · עיגול גדול = יותר כסף · מספר = כמה הוצאתם באזור`
    : (locOn() ? "עוד אין הוצאות עם מיקום. מעכשיו כל הוצאה חדשה תישמר עם המקום שבו היית." : "שמירת המיקום כבויה (בתפריט ☰).");
  renderPlaces(t, pts);
  try { await loadLeaflet(); } catch(e){ $("#map").innerHTML = `<div class="empty">המפה צריכה חיבור לאינטרנט</div>`; return; }
  if (!mapObj){
    mapObj = L.map("map");
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom:19, attribution:"© OpenStreetMap"}).addTo(mapObj);
    mapObj.on("zoomend", drawMapLayer);
  }
  mapPts = pts; mapT = t;
  const fitKey = t.id + "|" + mapCat + "|" + pts.length;
  setTimeout(() => {
    mapObj.invalidateSize();
    if (fitKey !== mapFitKey || !mapObj._loaded){
      mapFitKey = fitKey;
      if (pts.length) mapObj.fitBounds(L.latLngBounds(pts.map(e => [e.loc.lat, e.loc.lng])).pad(.3), {maxZoom:15});
      else mapObj.setView([20,0], 2);
    }
    drawMapLayer();
  }, 60);
}
function drawMapLayer(){
  if (!mapObj || !mapT || !mapObj._loaded) return;
  if (mapLayer) mapLayer.remove();
  const t = mapT, z = mapObj.getZoom(), cell = 56, groups = {};
  mapPts.forEach(e => { const p = mapObj.project([e.loc.lat, e.loc.lng], z); const k = Math.floor(p.x / cell) + ":" + Math.floor(p.y / cell); (groups[k] = groups[k] || []).push(e); });
  const gs = Object.values(groups).map(g => ({ g, v: sum(g, e => costOf(t,e) || e.hv) }));
  const maxV = Math.max(1, ...gs.map(x => x.v));
  mapLayer = L.layerGroup(gs.map(({g, v}) => {
    const lat = sum(g, e => e.loc.lat) / g.length, lng = sum(g, e => e.loc.lng) / g.length;
    const r = Math.round(9 + 21 * Math.sqrt(v / maxV));
    if (g.length === 1){
      const e = g[0], c = catOf(t, e.cat);
      return L.circleMarker([lat, lng], {radius:r, color:"#fff", weight:2, fillColor:c.c, fillOpacity:.9})
        .bindPopup(`<div dir="rtl" style="font-family:Rubik">${c.ic} <b>${esc(e.desc || e.cat)}</b><br>${fmt(e.hv)}${e.cur !== t.home ? " · " + fmt(e.amount, e.cur) : ""}<br>${heDate(e.date)}</div>`);
    }
    const d = Math.max(54, r * 2 + 10);
    return L.marker([lat, lng], {icon: L.divIcon({className:"mc-wrap", iconSize:[d, d], html:`<div class="mc"><div>${fmt0(v)}<small>${g.length} הוצאות</small></div></div>`})})
      .on("click", () => mapObj.fitBounds(L.latLngBounds(g.map(e => [e.loc.lat, e.loc.lng])).pad(.4), {maxZoom: Math.min(18, z + 4)}));
  })).addTo(mapObj);
}

/* ---------- where did the money go: ranking by place ---------- */
let placeSort = "total";
function renderPlaces(t, pts){
  pts = pts || t.expenses.filter(e => e.loc && isExp(e) && (!mapCat || e.cat === mapCat));
  if (!pts.length){ $("#placeList").innerHTML = ""; return; }
  const by = {}; let pending = 0;
  pts.forEach(e => { const n = placeName(e.loc); if (!n) pending++; const k = n || "…"; const o = by[k] = by[k] || {n:k, v:0, c:0, days:new Set(), pts:[]};
    o.v += costOf(t,e) || 0; o.c++; o.days.add(e.date); o.pts.push(e); });
  const rows = Object.values(by).filter(o => o.n !== "…").map(o => ({...o, d:o.days.size, pd:o.v / o.days.size}));
  rows.sort((a,b) => placeSort === "day" ? b.pd - a.pd : b.v - a.v);
  const max = Math.max(1, ...rows.map(o => placeSort === "day" ? o.pd : o.v));
  const byDay = [...rows].filter(o => o.d >= 1).sort((a,b) => b.pd - a.pd);
  const hi = rows.length > 1 ? byDay[0].n : null, lo = rows.length > 1 ? byDay[byDay.length - 1].n : null;
  $("#placeList").innerHTML = `<div class="sec"><span>📍 איפה הוצאתי${mapCat ? " · " + esc(mapCat) : ""}</span><button id="plSort">${placeSort === "day" ? "מיון: לפי יום" : "מיון: סה״כ"}</button></div>
    <div class="list">${rows.map((o, i) => `<div class="row place" data-pl="${i}"><div class="mid">
        <div><b>${esc(o.n)}</b>${o.n === hi ? '<span class="place-tag hi">הכי יקר ליום</span>' : o.n === lo ? '<span class="place-tag lo">הכי זול ליום</span>' : ""}</div>
        <div class="pd"><span class="num">${fmt0(o.pd)}</span> ליום · ${o.d} ${o.d === 1 ? "יום" : "ימים"} · ${o.c} הוצאות</div>
        <div class="mini"><i style="width:${(placeSort === "day" ? o.pd : o.v) / max * 100}%;background:var(--brand)"></i></div></div>
      <b class="num">${fmt0(o.v)}</b></div>`).join("")}</div>
    <div class="note" style="margin-top:6px">${pending ? "מזהה עוד מקומות… " : ""}שמות המקומות מגיעים מ-OpenStreetMap לפי הנקודה בלבד, ונשמרים במכשיר.</div>`;
  $("#plSort").onclick = () => { placeSort = placeSort === "day" ? "total" : "day"; renderPlaces(trip()); };
  $$("#placeList [data-pl]").forEach(el => el.onclick = () => {
    const o = rows[+el.dataset.pl]; if (!mapObj) return;
    mapObj.fitBounds(L.latLngBounds(o.pts.map(e => [e.loc.lat, e.loc.lng])).pad(.4), {maxZoom:15});
    $("#map").scrollIntoView({behavior:"smooth", block:"center"});
  });
}
