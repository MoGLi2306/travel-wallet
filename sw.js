// Offline support: cache the app shell, serve it when there is no network.
// Bump CACHE on every release, or phones keep the old files.
const CACHE = "travel-wallet-v19";
const SHELL = ["./", "./index.html", "./config.js", "./manifest.webmanifest", "./icon.svg", "./icon-180.png", "./icon-192.png", "./icon-512.png",
  "./css/app.css",
  "./js/version.js", "./js/util.js", "./js/state.js", "./js/photos.js", "./js/rates.js", "./js/render.js", "./js/stats.js", "./js/map.js", "./js/form.js", "./js/quickadd.js", "./js/trips.js", "./js/segments.js", "./js/menu.js", "./js/sync.js", "./js/tripcode.js", "./js/sync-ui.js", "./js/applepay.js", "./js/docs.js", "./js/ui.js", "./js/boot.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // fonts and map tiles: cache as they are used
  const cacheable = url.origin === location.origin || /fonts\.(googleapis|gstatic)\.com|unpkg\.com/.test(url.host);
  if (!cacheable) return;
  // Our own files skip the browser cache (GitHub Pages lets phones keep them 10 minutes), so a new update arrives on the next open.
  // "no-cache" still asks the server, which answers "not modified" when nothing changed.
  const req = url.origin === location.origin ? new Request(e.request.url, {cache:"no-cache", credentials:"same-origin"}) : e.request;
  e.respondWith(
    fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then(r => r || caches.match("./index.html")))
  );
});
