// ﹏𓊝﹏  Air Strings by Arush Giri (rush)
// Pipeline: webcam -> MediaPipe hand landmarks -> One Euro smoothing -> gestures
//           (pinch, grab, swipe) -> strings -> Karplus-Strong audio + canvas animation

const TASKS_VERSION = "0.10.14";
export let TASKS_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}`;
export let CJS_URL = `${TASKS_URL}/vision_bundle.cjs`; // the worker's copy (see workers/tracker.ts)
/** True once we know the fonts are served next to the page (so Google Fonts isn't asked). */
export let localFonts = false;
export function storeLocalFonts(v: boolean) { localFonts = v; }
export let MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
// When served from the project folder, use the copies next to this page (offline-ready);
// as a lone HTML file, fall back to the CDN. The build (scripts/build.mjs) puts the copies there.
const SERVED = location.protocol.startsWith("http");
const exists = (path: RequestInfo|URL) => (SERVED ? fetch(path, { method: "HEAD" }).then((r) => r.ok).catch(() => false) : Promise.resolve(false));
export async function resolveAssets() {
  const [lib, model] = await Promise.all([exists("vendor/mediapipe/vision_bundle.mjs"), exists("models/hand_landmarker.task")]);
  // Local copy of the worker bundle is named .js: servers (GitHub Pages included) label
  // .cjs files with a type that importScripts refuses.
  if (lib) { TASKS_URL = new URL("vendor/mediapipe", location.href).href; CJS_URL = `${TASKS_URL}/vision_bundle_cjs.js`; }
  if (model) MODEL_URL = new URL("models/hand_landmarker.task", location.href).href;
}

// Runs once at startup, in page order (main.ts calls it)
export function initAssets() {
  // The fonts come from this site when it has them, and from Google Fonts only when it
  // doesn't (index.html opened on its own)
  exists("fonts/fonts.css").then((ok) => {
    storeLocalFonts(ok);
    document.head.appendChild(Object.assign(document.createElement("link"), { rel: "stylesheet",
      href: ok ? "fonts/fonts.css" : "https://fonts.googleapis.com/css2?family=Gloock&family=Schibsted+Grotesk:wght@400;500;600&display=swap" }));
  });
  if (SERVED && "serviceWorker" in navigator) {
    exists("sw.js").then((ok) => { if (ok) navigator.serviceWorker.register("sw.js").catch(() => {}); });
  }
}
