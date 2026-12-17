/* five service worker: Web Push for reminders only. No fetch handler, so nothing is cached and pages load exactly as before. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "five", body: e.data ? e.data.text() : "" }; }
  const url = typeof d.url === "string" && d.url.startsWith("/") ? d.url : "/?dine=d";
  e.waitUntil(self.registration.showNotification(d.title || "five", {
    body: d.body || "",
    tag: d.tag || undefined,
    renotify: Boolean(d.tag),
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { url },
    actions: d.cta ? [{ action: "open", title: d.cta }] : [],
  }));
});

/* Tapping the notification (or its button) opens the plan / watch party: focus an open five tab and send it there, or open a new one. */
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/?dine=d", self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin && "focus" in c) {
        await c.focus();
        try { await c.navigate(url); } catch { c.postMessage({ type: "five-open", url }); }
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
