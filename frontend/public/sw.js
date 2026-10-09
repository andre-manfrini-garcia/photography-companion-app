// Offline shell for the Dev Lab app. Same-origin GETs (the HTML, the hashed
// JS/CSS bundles) are served network-first and fall back to the last cached
// copy, so the app opens in a darkroom with no signal. API calls go to the
// Xano host on another origin and are not touched here: lib/api.ts keeps its
// own last-good copies of the library for offline use.
const CACHE = "devlab-shell-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/index.html", "/manifest.webmanifest"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          void caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        const hit = await caches.match(req);
        if (hit) return hit;
        const shell = req.mode === "navigate" ? await caches.match("/index.html") : undefined;
        return shell || Response.error();
      }),
  );
});
