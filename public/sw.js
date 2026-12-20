// Service worker mínimo: permite instalar a app e abrir o último ecrã sem rede.
// Os dados (Supabase) nunca são guardados em cache.
const CACHE = "barbearia-v2";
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

// Avisos de nova marcação (push)
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) {}
  e.waitUntil(self.registration.showNotification(d.titulo || "Nova marcação", {
    body: d.corpo || "", icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: d.url || "/entrar" }, tag: "marcacao-" + Date.now(),
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/entrar";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { if ("focus" in c) { c.focus(); if ("navigate" in c) c.navigate(url); return; } }
    return self.clients.openWindow(url);
  }));
});
