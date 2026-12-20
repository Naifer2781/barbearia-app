// Service worker mínimo: permite instalar a app e abrir o último ecrã sem rede.
// Os dados (Supabase) nunca são guardados em cache.
const CACHE = "barbearia-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== self.location.origin) return;
  if (r.mode === "navigate") {   // rede primeiro; sem rede, usa a última versão guardada
    e.respondWith(
      fetch(r).then((res) => { const c = res.clone(); caches.open(CACHE).then((x) => x.put(r, c)); return res; })
        .catch(() => caches.match(r).then((m) => m || caches.match("/")))
    );
  } else if (u.pathname.startsWith("/_next/static/") || u.pathname.startsWith("/icons/")) {   // ficheiros com hash: cache primeiro
    e.respondWith(caches.match(r).then((m) => m || fetch(r).then((res) => { const c = res.clone(); caches.open(CACHE).then((x) => x.put(r, c)); return res; })));
  }
});
