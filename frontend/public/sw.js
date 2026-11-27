// Service worker minimal : rend l'appli installable. Réseau d'abord, pas de cache des appels /api.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).pathname.startsWith("/api")) return;
  e.respondWith(fetch(e.request));
});
