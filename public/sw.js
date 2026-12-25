// Makes the app installable and lets it open without internet.
// Pages and code: newest from the server, saved copy when the network is slow or gone.
// Fonts and icons: saved copy first. Jewellery photos: saved the first time they are seen.
// /api data is never cached here — app.js keeps the records on the phone itself.
const SHELL = "shell-v3"; // raise the number when a font or icon file changes
const PHOTOS = "photos";
const MAX_PHOTOS = 400;
const SHELL_FILES = [
  "/", "/app.css", "/app.js", "/gold3d.js", "/login3d.js", "/home3d.js", "/manifest.webmanifest",
  "/icons/icon.svg", "/icons/mark.svg", "/icons/necklace.svg", "/icons/icon-192.png",
  "/fonts/rozha-one.woff2",
  ...[400, 500, 600, 700].flatMap((w) => [`/fonts/hind-siliguri-latin-${w}.woff2`, `/fonts/hind-siliguri-bengali-${w}.woff2`]),
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== PHOTOS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function savedFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await cache.put(req, res.clone());
    if (cacheName === PHOTOS) {
      const keys = await cache.keys();
      if (keys.length > MAX_PHOTOS) await Promise.all(keys.slice(0, keys.length - MAX_PHOTOS).map((k) => cache.delete(k)));
    }
  }
  return res;
}

async function newestFirst(req, key) {
  const cache = await caches.open(SHELL);
  const fresh = fetch(req).then((res) => {
    if (res.ok) cache.put(key, res.clone());
    return res;
  });
  const slow = new Promise((resolve) => setTimeout(resolve, 3500));
  try {
    const res = await Promise.race([fresh, slow]);
    if (res && res.status < 500) return res;
  } catch (_) { /* offline */ }
  const hit = await cache.match(key);
  fresh.catch(() => {});
  return hit || fresh;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname === "/api/photo" && url.searchParams.has("n")) { e.respondWith(savedFirst(req, PHOTOS)); return; }
  if (url.pathname.startsWith("/api/")) return;
  if (/^\/(fonts|icons)\//.test(url.pathname)) { e.respondWith(savedFirst(req, SHELL)); return; }
  if (req.mode === "navigate") { e.respondWith(newestFirst(req, "/")); return; }
  e.respondWith(newestFirst(req, url.pathname));
});
