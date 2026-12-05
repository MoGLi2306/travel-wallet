/* ================= travel documents (tickets, insurance, passport) =================
   Stored only on this device, in IndexedDB "travel-wallet-docs", so they open offline
   and never leave the phone. "meta" holds the list, "data" holds the files.
   A PDF is also drawn to images when added (pdf.js, needs internet that one time),
   because iPhone web apps show PDFs badly. The original file is kept for sharing. */
const DOC_KINDS = [
  {id:"flight", n:"טיסה", i:"✈️", re:/flight|boarding|board|eticket|e-ticket|itinerary|טיסה|עלייה למטוס|el ?al|latam|avianca|aerolineas/i},
  {id:"ins", n:"ביטוח", i:"🛡️", re:/insur|policy|ביטוח|פוליסה|harel|phoenix|passportcard|הראל|פניקס|מגדל|כלל/i},
  {id:"id", n:"דרכון / ויזה", i:"🛂", re:/passport|visa|דרכון|ויזה|אשרה|id card|תעודת זהות/i},
  {id:"stay", n:"לינה", i:"🏨", re:/hotel|hostel|booking|airbnb|reserva|מלון|הוסטל|לינה/i},
  {id:"move", n:"תחבורה", i:"🚌", re:/bus|train|ferry|transfer|rental|car|אוטובוס|רכבת|השכרה/i},
  {id:"ticket", n:"כרטיסים", i:"🎟️", re:/ticket|entrada|tour|כרטיס|סיור/i},
  {id:"other", n:"אחר", i:"📄"}
];
const docKind = id => DOC_KINDS.find(k => k.id === id) || DOC_KINDS[DOC_KINDS.length - 1];
const guessKind = name => (DOC_KINDS.find(k => k.re && k.re.test(name)) || docKind("other")).id;

const ddb = {
  db:null,
  open(){ if (this.db) return Promise.resolve(this.db);
    return new Promise((res,rej) => { const r = indexedDB.open("travel-wallet-docs",1);
      r.onupgradeneeded = () => { r.result.createObjectStore("meta"); r.result.createObjectStore("data"); };
      r.onsuccess = () => res(this.db = r.result); r.onerror = () => rej(r.error); }); },
  async op(store, mode, fn){ const db = await this.open(); return new Promise((res,rej) => { const tx = db.transaction(store,mode); const q = fn(tx.objectStore(store)); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); },
  list(){ return this.op("meta","readonly", s => s.getAll()); },
  get(id){ return this.op("data","readonly", s => s.get(id)); },
  async put(meta, data){ await this.op("data","readwrite", s => s.put(data, meta.id)); return this.op("meta","readwrite", s => s.put(meta, meta.id)); },
  setMeta(meta){ return this.op("meta","readwrite", s => s.put(meta, meta.id)); },
  async del(id){ await this.op("meta","readwrite", s => s.delete(id)); return this.op("data","readwrite", s => s.delete(id)); }
};

let pdfP = null;
function loadPdfJs(){
  if (window.pdfjsLib) return Promise.resolve();
  const base = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/";
  return pdfP = pdfP || new Promise((res,rej) => { const s = document.createElement("script"); s.src = base + "pdf.min.js";
    s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.js"; res(); };
    s.onerror = () => { pdfP = null; rej(); }; document.head.appendChild(s); });
}
// Draws each PDF page to a JPEG blob, wide enough to keep barcodes and QR codes sharp.
async function pdfPages(file){
  await loadPdfJs();
  const pdf = await pdfjsLib.getDocument({data: await file.arrayBuffer()}).promise, out = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 15); i++){
    const pg = await pdf.getPage(i), v1 = pg.getViewport({scale:1}), vp = pg.getViewport({scale: Math.min(3, 1600 / v1.width)});
    const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
    const cx = c.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0,0,c.width,c.height);
    await pg.render({canvasContext:cx, viewport:vp}).promise;
    out.push(await new Promise(r => c.toBlob(r, "image/jpeg", 0.88)));
  }
  return out;
}

async function addDocFiles(files){
  for (const f of files){
    const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
    if (!isPdf && !f.type.startsWith("image/")){ toast("אפשר להוסיף רק PDF או תמונה"); continue; }
    const name = f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "מסמך";
    const meta = {id: uid(), name, kind: guessKind(f.name), added: Date.now(), size: f.size, pdf: isPdf, pages: 0};
    let pages = [];
    if (isPdf){ toast("מכין את " + name + "…");
      try { pages = await pdfPages(f); } catch(err){ toast("בלי אינטרנט: הקובץ נשמר, אבל ייפתח רק דרך שיתוף"); } }
    else pages = [f];
    meta.pages = pages.length;
    try { await ddb.put(meta, {file: f, pages}); }
    catch(err){ toast("אין מספיק מקום בטלפון לשמור את הקובץ"); continue; }
  }
  renderDocs();
}

async function renderDocs(){
  let list = [];
  try { list = await ddb.list(); } catch(err){}
  const order = id => DOC_KINDS.findIndex(k => k.id === id);
  list.sort((a,b) => order(a.kind) - order(b.kind) || b.added - a.added);
  const kb = n => n > 1e6 ? (n/1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n/1e3)) + " KB";
  $("#docsList").innerHTML = list.length ? list.map(d => { const k = docKind(d.kind);
    return `<button class="doc-row" data-doc="${d.id}"><span class="doc-ic">${k.i}</span><span class="doc-tx"><b>${esc(d.name)}</b><small>${k.n}, ${kb(d.size)}${d.pdf && d.pages > 1 ? `, ${d.pages} עמודים` : ""}</small></span></button>`; }).join("")
    : `<div class="empty">עוד אין מסמכים.<br>כרטיסי טיסה, ביטוח, צילום דרכון: הכל יהיה כאן, גם בלי אינטרנט.</div>`;
}

let docOpen = null, docUrls = [];
async function openDoc(id){
  const meta = (await ddb.list()).find(d => d.id === id), data = await ddb.get(id);
  if (!meta || !data) return toast("המסמך לא נמצא");
  docOpen = {meta, data};
  docUrls.forEach(u => URL.revokeObjectURL(u));
  docUrls = data.pages.map(p => URL.createObjectURL(p));
  if (!docUrls.length) docUrls = [URL.createObjectURL(data.file)];
  $("#docName").textContent = meta.name;
  $("#docKind").innerHTML = DOC_KINDS.map(k => `<option value="${k.id}"${k.id === meta.kind ? " selected" : ""}>${k.i} ${k.n}</option>`).join("");
  $("#docPages").innerHTML = data.pages.length
    ? docUrls.map((u,i) => `<img src="${u}" alt="עמוד ${i+1}">`).join("")
    : `<iframe src="${docUrls[0]}" title="${esc(meta.name)}"></iframe>`;
  $("#docView").classList.add("open"); $("#docPages").scrollTop = 0;
}
function closeDoc(){ $("#docView").classList.remove("open"); docOpen = null; }

$("#docsBtn").onclick = () => { renderDocs(); openSheet("#docsSheet"); };
$("#docAdd").onclick = () => $("#docFile").click();
$("#docFile").onchange = ev => { const fs = [...ev.target.files]; ev.target.value = ""; if (fs.length) addDocFiles(fs); };
$("#docsList").onclick = ev => { const r = ev.target.closest("[data-doc]"); if (r) openDoc(r.dataset.doc); };
$("#docClose").onclick = closeDoc;
$("#docName").onclick = async () => { if (!docOpen) return;
  const n = prompt("שם המסמך", docOpen.meta.name); if (!n || !n.trim()) return;
  docOpen.meta.name = n.trim(); $("#docName").textContent = docOpen.meta.name; await ddb.setMeta(docOpen.meta); renderDocs(); };
$("#docKind").onchange = async () => { if (!docOpen) return; docOpen.meta.kind = $("#docKind").value; await ddb.setMeta(docOpen.meta); renderDocs(); };
$("#docShare").onclick = async () => { if (!docOpen) return;
  const f = docOpen.data.file, file = new File([f], f.name || docOpen.meta.name + (docOpen.meta.pdf ? ".pdf" : ".jpg"), {type: f.type || (docOpen.meta.pdf ? "application/pdf" : "image/jpeg")});
  if (navigator.canShare && navigator.canShare({files:[file]})){ try { await navigator.share({files:[file]}); } catch(err){} }
  else { const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } };
$("#docDel").onclick = async () => { if (!docOpen || !confirm(`למחוק את "${docOpen.meta.name}" מהטלפון?`)) return;
  await ddb.del(docOpen.meta.id); closeDoc(); renderDocs(); toast("המסמך נמחק"); };
