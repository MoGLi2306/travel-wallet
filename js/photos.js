/* ================= photos (IndexedDB) ================= */
const idb = {
  db:null,
  open(){ if (this.db) return Promise.resolve(this.db);
    return new Promise((res,rej) => { const r = indexedDB.open("travel-wallet-photos",1);
      r.onupgradeneeded = () => r.result.createObjectStore("p");
      r.onsuccess = () => res(this.db = r.result); r.onerror = () => rej(r.error); }); },
  async op(mode, fn){ const db = await this.open(); return new Promise((res,rej) => { const tx = db.transaction("p",mode); const q = fn(tx.objectStore("p")); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); },
  put(k,v){ return this.op("readwrite", s => s.put(v,k)); },
  get(k){ return this.op("readonly", s => s.get(k)); },
  del(k){ return this.op("readwrite", s => s.delete(k)); }
};
function shrink(file){
  return new Promise((res,rej) => { const img = new Image(); img.onload = () => {
    const m = 1400, k = Math.min(1, m / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = img.width*k; c.height = img.height*k;
    c.getContext("2d").drawImage(img,0,0,c.width,c.height); URL.revokeObjectURL(img.src); res(c.toDataURL("image/jpeg",0.75)); };
    img.onerror = rej; img.src = URL.createObjectURL(file); });
}

/* ================= receipt OCR (best effort, needs internet the first time) ================= */
let tessP = null;
function loadTess(){
  if (window.Tesseract) return Promise.resolve();
  return tessP = tessP || new Promise((res,rej) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js"; s.onload = res; s.onerror = () => { tessP = null; rej(); }; document.head.appendChild(s); });
}
function receiptAmount(text){
  const norm = s => { s = s.replace(/\s/g,"");
    if (/[.,]\d{2}$/.test(s)) return parseFloat(s.slice(0,-3).replace(/[.,]/g,"") + "." + s.slice(-2));
    return parseFloat(s.replace(/[.,]/g,"")); };
  const nums = line => [...line.matchAll(/\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{2})|\d+(?:[.,]\d{2})?/g)].map(m => norm(m[0])).filter(n => n > 0 && n < 1e7);
  const lines = text.split(/\n/);
  const kw = /total|totale|tota1|sum|amount|pagar|importe|betrag|montant|valor|due|balance|סה"?כ|סהכ|לתשלום|סכום/i;
  const hits = lines.filter(l => kw.test(l) && !/sub ?total|subtotal|tax|iva|vat/i.test(l)).flatMap(nums);
  if (hits.length) return Math.max(...hits);
  const all = lines.flatMap(nums).filter(n => n % 1 !== 0 || n < 100000);
  return all.length ? Math.max(...all) : null;
}
