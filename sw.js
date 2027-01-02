// 好唱 KTV PWA service worker v36：網路優先，永遠拿最新版，避免 iPhone PWA 舊快取重疊畫面
const VERSION = "haochang-ktv-v36";
self.addEventListener("install", (e) => { self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    try {
      const fresh = await fetch(e.request, { cache: "no-cache" });
      const cache = await caches.open(VERSION);
      cache.put(e.request, fresh.clone());
      return fresh;
    } catch {
      const cached = await caches.match(e.request, { ignoreSearch: true });
      return cached || caches.match("./index.html", { ignoreSearch: true });
    }
  })());
});
