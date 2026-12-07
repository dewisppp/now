/* now — offline service worker */
const CACHE = "now-v11";
const ASSETS = ["./", "./index.html", "./manifest.json", "./now-icon.png?v=8"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()).catch(() => {}));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener("push", (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { data = { body: e.data ? e.data.text() : "" }; }
  const title = data.title || "Now";
  const body = data.body || "";
  e.waitUntil(self.registration.showNotification(title, {
    body,
    icon: "./now-icon.png?v=8",
    badge: "./now-icon.png?v=8",
    tag: "now-daily",
    renotify: true,
    data: { url: "./" }
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ("focus" in c) return c.focus(); }
    if (self.clients.openWindow) return self.clients.openWindow("./");
  }));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (req.url.indexOf("/.netlify/") !== -1) return;
  e.respondWith(
    fetch(req).then((res) => { const c = res.clone(); caches.open(CACHE).then((x) => x.put(req, c)).catch(() => {}); return res; })
      .catch(() => caches.match(req).then((r) => r || caches.match("./index.html")))
  );
});
