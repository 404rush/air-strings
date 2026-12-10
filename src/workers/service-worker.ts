// ﹏𓊝﹏ Air Strings offline support (service worker).
// The first visit saves the app, fonts, hand-tracking library and model in the browser's
// cache. After that it opens and plays with no connection.
// The build gives every deploy its own cache name, so returning visitors get the new files.
declare const __BUILD_ID__: string;
declare const self: ServiceWorkerGlobalScope;
const VERSION = `air-strings-v20-${__BUILD_ID__}`;
const FILES = [
  "./", "index.html", "manifest.webmanifest", "favicon.svg", "icon-192.png", "icon-512.png",
  "fonts/fonts.css", "fonts/gloock-400.woff2", "fonts/schibsted-grotesk-400.woff2",
  "fonts/schibsted-grotesk-500.woff2", "fonts/schibsted-grotesk-600.woff2",
  "vendor/mediapipe/vision_bundle.mjs", "vendor/mediapipe/vision_bundle_cjs.js",
  "vendor/mediapipe/wasm/vision_wasm_internal.js", "vendor/mediapipe/wasm/vision_wasm_internal.wasm",
  "vendor/mediapipe/wasm/vision_wasm_nosimd_internal.js", "vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm",
  "models/hand_landmarker.task",
];

self.addEventListener("install", (e) => {
  // Each file is cached on its own, so one missing file doesn't stop the rest
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(FILES.map((f) => c.add(f).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method === "HEAD") {
    // The page checks which local files exist with HEAD requests; answer from the cache offline
    e.respondWith(fetch(req).catch(() => caches.match(req.url, { ignoreSearch: true })
      .then((hit) => (hit ? new Response(null, { status: 200, headers: hit.headers }) : new Response(null, { status: 404 })))));
    return;
  }
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) {
    // CDN and Google Fonts: network first, cached copy when offline
    e.respondWith(fetch(req).then((res) => {
      if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || Response.error())));
    return;
  }
  const home = new URL(self.registration.scope).pathname;
  const isApp = url.pathname === home || url.pathname === home + "index.html";
  if (req.mode === "navigate" && !isApp) {
    // Any other page (the 404 page, say) comes from the network; offline, the app opens instead
    e.respondWith(fetch(req).catch(() => caches.match("index.html").then((hit) => hit || Response.error())));
    return;
  }
  if (isApp) {
    // The page itself: show the cached one instantly, refresh it in the background
    e.respondWith(caches.match("index.html").then((cached) => {
      const fresh = fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put("index.html", copy)); }
        return res;
      });
      return cached || fresh;
    }));
    return;
  }
  // Everything else: cache first
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  })));
});

export {}; // a module, so its names don't clash with the other workers'
