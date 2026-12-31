/* 3T — service worker: cache-first para funcionar offline durante simulados */
const CACHE = "t3-cache-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./app.js",
  "./react.production.min.js",
  "./react-dom.production.min.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("t3-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request)
        .then((resp) => {
          // guarda no cache respostas do mesmo domínio e das fontes do Google
          const url = new URL(e.request.url);
          const cacheable =
            url.origin === self.location.origin ||
            url.hostname === "fonts.googleapis.com" ||
            url.hostname === "fonts.gstatic.com";
          if (cacheable && resp && resp.status === 200) {
            const clone = resp.clone();
            caches.open(CACHE).then((c) => c.put(e.request, clone));
          }
          return resp;
        })
        .catch(() => cached);
    })
  );
});
