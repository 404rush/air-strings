#!/usr/bin/env node
// ﹏𓊝﹏ Local development: builds the site, serves it at http://localhost:8000 and rebuilds
// whenever something in src/ or public/ changes. Reload the page to see the change.
// Usage: npm run dev   (PORT=3000 npm run dev for another port)
import { createReadStream, existsSync, statSync, watch } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const port = Number(process.env.PORT) || 8000;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".wasm": "application/wasm", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8", ".task": "application/octet-stream",
};

await build();

let timer = null, busy = false, again = false;
async function rebuild() {
  if (busy) { again = true; return; }
  busy = true;
  try { await build({ quiet: true, download: false }); console.log(`Rebuilt at ${new Date().toLocaleTimeString()}.`); }
  catch (err) { console.error("Build failed:", err.message || err); }
  busy = false;
  if (again) { again = false; rebuild(); }
}
for (const dir of ["src", "public"]) {
  watch(path.join(root, dir), { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(rebuild, 120); });
}

createServer((req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  let file = path.join(dist, decodeURIComponent(url.pathname));
  if (!file.startsWith(dist)) { res.writeHead(403).end(); return; }
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!existsSync(file)) {
    res.writeHead(404, { "Content-Type": TYPES[".html"] });
    createReadStream(path.join(dist, "404.html")).pipe(res);
    return;
  }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Air Strings is running at http://localhost:${port} (Ctrl+C to stop)`));
