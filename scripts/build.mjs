#!/usr/bin/env node
// ﹏𓊝﹏ Builds the site into dist/.
//
//   src/index.html + styles.css + main.ts  ->  dist/index.html (one self-contained page)
//   src/404.html + 404.ts                  ->  dist/404.html
//   src/workers/service-worker.ts          ->  dist/sw.js (with a cache name for this build)
//   src/workers/audio-worklet.ts, tracker.ts are bundled on their own and handed to the
//   app as text (imports ending in "?inline"), because they run in their own threads.
//   public/                                ->  dist/ as is
//   @mediapipe/tasks-vision (npm)          ->  dist/vendor/mediapipe/
//   the hand model                         ->  dist/models/ (downloaded once into public/models/)
//
// Usage: node scripts/build.mjs        (npm run build)
// Vercel runs this on every deploy (see vercel.json).
import * as esbuild from "esbuild";
import { execSync } from "node:child_process";
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src"), pub = path.join(root, "public"), dist = path.join(root, "dist");
const TARGET = ["es2022", "chrome100", "firefox110", "safari16"];
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const BANNER = "// ﹏𓊝﹏ Air Strings by Arush Giri (rush). MIT licensed. Source: https://github.com/404rush/air-strings";

// "./file.ts?inline" imports: bundle that file by itself and import the result as a string
const inline = {
  name: "inline",
  setup(b) {
    b.onResolve({ filter: /\?inline$/ }, (a) => ({ path: path.resolve(a.resolveDir, a.path.replace(/\?inline$/, "")), namespace: "inline" }));
    b.onLoad({ filter: /.*/, namespace: "inline" }, async (a) => {
      const r = await esbuild.build({ entryPoints: [a.path], bundle: true, write: false, format: "iife", target: TARGET, charset: "utf8", banner: { js: BANNER } });
      return { contents: `export default ${JSON.stringify(r.outputFiles[0].text)};`, loader: "js", watchFiles: [a.path] };
    });
  },
};

async function bundle(entry, extra = {}) {
  const r = await esbuild.build({
    entryPoints: [entry], bundle: true, write: false, format: "esm", target: TARGET, charset: "utf8",
    plugins: [inline], banner: { js: BANNER }, logLevel: "silent", ...extra,
  });
  return r.outputFiles[0].text;
}

// Inline the page's stylesheet and script, so the page is one file that works anywhere
async function page(name, script) {
  let html = await fs.readFile(path.join(src, name), "utf8");
  const tag = (s) => new RegExp(`<script type="module" src="\\./${s.replace(".", "\\.")}"></script>`);
  if (html.includes('<link rel="stylesheet" href="./styles.css">')) {
    const css = await fs.readFile(path.join(src, "styles.css"), "utf8");
    html = html.replace('<link rel="stylesheet" href="./styles.css">', () => `<style>\n${css}</style>`);
  }
  const js = (await bundle(path.join(src, script))).replace(/<\/script/gi, "<\\/script");
  if (!tag(script).test(html)) throw new Error(`${name} has no <script type="module" src="./${script}">`);
  html = html.replace(tag(script), () => `<script type="module">\n${js}</script>`);
  await fs.writeFile(path.join(dist, name), html);
}

function buildId() {
  const id = process.env.VERCEL_GIT_COMMIT_SHA || (() => { try { return execSync("git rev-parse HEAD", { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return ""; } })() || Date.now().toString(36);
  return id.slice(0, 8);
}

// The hand model is downloaded once into public/models/ (not committed) and reused
async function ensureModel() {
  const dest = path.join(pub, "models", "hand_landmarker.task");
  if (existsSync(dest)) return true;
  try {
    const res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, Buffer.from(await res.arrayBuffer()));
    console.log("Downloaded the hand model into public/models/.");
    return true;
  } catch (err) {
    console.warn(`Couldn't download the hand model (${err.message}). The site will load it from Google instead.`);
    return false;
  }
}

async function vendor() {
  const mp = path.join(root, "node_modules", "@mediapipe", "tasks-vision"), out = path.join(dist, "vendor", "mediapipe");
  await fs.mkdir(path.join(out, "wasm"), { recursive: true });
  await fs.copyFile(path.join(mp, "vision_bundle.mjs"), path.join(out, "vision_bundle.mjs"));
  // The tracking worker loads this with importScripts, and some servers label .cjs files
  // with a type that importScripts refuses, so it gets a .js name
  await fs.copyFile(path.join(mp, "vision_bundle.cjs"), path.join(out, "vision_bundle_cjs.js"));
  for (const f of await fs.readdir(path.join(mp, "wasm"))) await fs.copyFile(path.join(mp, "wasm", f), path.join(out, "wasm", f));
  // Apache 2.0 asks that the license travels with the files
  const lic = path.join(root, "licenses", "MediaPipe-LICENSE.txt");
  await fs.copyFile(lic, path.join(out, "LICENSE.txt"));
  if (existsSync(path.join(dist, "models"))) await fs.copyFile(lic, path.join(dist, "models", "LICENSE.txt"));
}

export async function build({ quiet = false, download = true } = {}) {
  const t0 = performance.now();
  if (download) await ensureModel();
  await fs.rm(dist, { recursive: true, force: true });
  await fs.cp(pub, dist, { recursive: true });
  await Promise.all([page("index.html", "main.ts"), page("404.html", "404.ts")]);
  const id = buildId();
  const sw = await bundle(path.join(src, "workers", "service-worker.ts"), { format: "iife", define: { __BUILD_ID__: JSON.stringify(id) } });
  await fs.writeFile(path.join(dist, "sw.js"), sw);
  await vendor();
  for (const f of ["LICENSE", "THIRD_PARTY_NOTICES.md"]) await fs.copyFile(path.join(root, f), path.join(dist, f));
  await fs.cp(path.join(root, "licenses"), path.join(dist, "licenses"), { recursive: true });
  if (!quiet) console.log(`Built dist/ in ${Math.round(performance.now() - t0)} ms (build ${id}).`);
  return id;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  build().catch((err) => { console.error(err.message || err); process.exit(1); });
}
