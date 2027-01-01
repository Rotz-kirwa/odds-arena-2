// Keep this list limited to the public, self-contained offline screen and its artwork.
const cacheName = "odds-arena-offline-v1";
const assets = ["/offline.html", "/brand/crest.svg", "/brand/wordmark.svg", "/favicon.svg"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("odds-arena-offline-") && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || /^\/api(?:\/|$)/.test(url.pathname)) return;
  // Keep the real navigation URL, so Retry returns to the page that was requested.
  const fallback = request.mode === "navigate" ? "/offline.html" :
    !url.search && assets.includes(url.pathname) ? url.pathname : null;
  if (!fallback) return;
  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(fallback) || Response.error();
  }));
});
