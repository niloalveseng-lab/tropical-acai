/* Service worker do Balcão: mostra a notificação de pedido novo mesmo com o app fechado. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { titulo: "Tropical Açaí", corpo: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Pedido novo", {
    body: d.corpo || "Toque para abrir os pedidos",
    icon: "/icones/balcao-192.png",
    badge: "/icones/balcao-fav-48.png",
    tag: d.tag || "pedido",
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200, 100, 400],
    data: { url: d.url || "/balcao" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "/balcao";
  e.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of abertas) if (c.url.includes("/balcao")) { await c.focus(); if ("navigate" in c) c.navigate(url); return; }
    await self.clients.openWindow(url);
  })());
});
