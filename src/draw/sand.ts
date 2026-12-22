import { camView, g, H, video, videoRect, W } from "../core/stage";
import { clamp, ctx2d } from "../core/util";
import { analyser } from "../audio/engine";
import { calmMotion } from "./sparks";
import { INK, stageLight, theme } from "./draw";

// ---------- the stage ----------
// ---------- cymatics background ----------
// Sand on a vibrating square plate gathers where the plate doesn't move: its nodal lines
// (Chladni figures). The plate's shape for a mode (n, m) is
//   f(x, y) = cos(n pi x) cos(m pi y) - cos(m pi x) cos(n pi y)
// Each grain jumps around in proportion to how much the plate moves under it, so grains
// drift onto the lines where f = 0 and stay there. Each note picks a mode: higher notes,
// busier figures. Louder playing shakes the sand harder.

export let backdrop: "sand" | "plain" = "sand"; // behind the strings: the sand plate, or nothing
const CHLADNI: [number, number][] = []; // (n, m) figures, simplest first
// The sand: which Chladni figure (n, m) it's settling into, and the grains as x, y pairs
export const cym = { n: 2, m: 5, sgn: -1, grains: null as Float32Array | null, kick: 0, ring: 0, held: 0, writeUntil: 0, writeTo: null as Float32Array | null, shakeUntil: 0, last: 0 };
const GRAINS = 5200;
function plateMode(freq: number) { // map a pitch onto the list of figures, octave by octave
  const midi = Math.round(69 + 12 * Math.log2(freq / 440));
  return CHLADNI[clamp(midi - 40, 0, 60) % CHLADNI.length];
}
// A plate has two figures for each (n, m): the two terms subtracted or added. The
// subtracted one is zero all along the diagonal for EVERY note, so sand that reached the
// diagonal could never leave and slowly piled up there. Alternating the two by note (odd
// and even semitones) means no line is still for every note.
// ring: how long the plate keeps humming after the note, in seconds. A real plate keeps
// vibrating while the note sounds, so one note is enough to draw its figure.
export function shakeSand(freq: number, vel: number, ring = 1.2) {
  [cym.n, cym.m] = plateMode(freq);
  cym.sgn = Math.round(69 + 12 * Math.log2(freq / 440)) % 2 ? 1 : -1;
  cym.kick = Math.min(1.5, cym.kick + 0.6 + vel);
  cym.ring = Math.max(cym.ring, ring);
}
// A held note (a wind instrument, a finger resting on the string) keeps the plate humming
export function holdSand(on: boolean) { cym.held = Math.max(0, cym.held + (on ? 1 : -1)); }
function chladni(x: number, y: number) {
  const { n, m, sgn } = cym, P = Math.PI;
  return Math.cos(n * P * x) * Math.cos(m * P * y) + sgn * Math.cos(m * P * x) * Math.cos(n * P * y);
}
// Its slope, for the calm version below
function chladniGrad(x: number, y: number): [number, number] {
  const { n, m, sgn } = cym, P = Math.PI;
  const cnx = Math.cos(n * P * x), snx = Math.sin(n * P * x), cmx = Math.cos(m * P * x), smx = Math.sin(m * P * x);
  const cny = Math.cos(n * P * y), sny = Math.sin(n * P * y), cmy = Math.cos(m * P * y), smy = Math.sin(m * P * y);
  return [P * (-n * snx * cmy - sgn * m * smx * cny), P * (-m * cnx * smy - sgn * n * cmx * sny)];
}
function drawSand(alpha: number, lv: number) {
  if (!cym.grains) { cym.grains = new Float32Array(GRAINS * 2); for (let i = 0; i < cym.grains.length; i++) cym.grains[i] = Math.random(); }
  const now = performance.now(), dt = clamp((now - (cym.last || now)) / 1000, 0, 0.1); cym.last = now;
  cym.kick *= Math.pow(0.97, dt * 60); // the same fade at 30, 60 or 144 frames a second
  cym.ring = Math.max(0, cym.ring - dt);
  if (cym.writeUntil > now) return drawSandWriting(alpha); // ﹏𓊝﹏
  if (cym.shakeUntil > now) cym.kick = Math.max(cym.kick, 1.2); // keep shaking: break up a picture
  // While a note rings (or is held) the plate keeps humming at a steady level
  const hum = cym.held ? 0.7 : Math.min(0.6, cym.ring * 0.5);
  const energy = Math.min(1.5, Math.max(lv * 1.5 + cym.kick, hum)), G = cym.grains;
  const S = Math.max(W, H), ox = (W - S) / 2, oy = (H - S) / 2; // one square plate behind the stage
  g.fillStyle = theme === "night" ? `rgba(212,168,87,${alpha})` : `rgba(96,66,28,${alpha})`;
  if (calmMotion) { // reduced motion: no jitter. Each grain glides straight to the nearest still line.
    const pull = Math.min(0.35, energy * 0.12) * dt * 60;
    for (let i = 0; i < G.length; i += 2) {
      let x = G[i], y = G[i + 1];
      if (pull > 0.002) {
        const f0 = chladni(x, y), f = f0 > 0 ? Math.max(0, f0 - 0.07) : Math.min(0, f0 + 0.07), [gx, gy] = chladniGrad(x, y), g2 = gx * gx + gy * gy + 4;
        x -= pull * f * gx / g2; y -= pull * f * gy / g2; // a step of Newton's method towards the line, stopping just short so it keeps some width
        const slide = (i & 2 ? 1 : -1) * pull * 0.012 / Math.sqrt(g2); // and a slow slide along it, so the grains spread out evenly
        x += -gy * slide; y += gx * slide;
        x = clamp(x, 0, 1); y = clamp(y, 0, 1);
        G[i] = x; G[i + 1] = y;
      }
      g.fillRect(ox + x * S - 1, oy + y * S - 1, 2, 2);
    }
    return;
  }
  const shake = 0.012 + 0.03 * energy, steps = Math.max(1, Math.round(dt * 120));
  for (let i = 0; i < G.length; i += 2) {
    let x = G[i], y = G[i + 1];
    for (let step = 0; step < steps; step++) { // two small hops per 60 Hz frame settle faster and smoother
      const a = (Math.abs(chladni(x, y)) + 0.035) * shake;
      x += (Math.random() - 0.5) * a; y += (Math.random() - 0.5) * a;
      if (x < 0) x = -x; else if (x > 1) x = 2 - x;
      if (y < 0) y = -y; else if (y > 1) y = 2 - y;
    }
    G[i] = x; G[i + 1] = y;
    g.fillRect(ox + x * S - 1, oy + y * S - 1, 2, 2);
  }
}
// The sand writes the signature for a few seconds, then the plate shakes it loose again.
function drawSandWriting(alpha: number) {
  const G = cym.grains, T = cym.writeTo;
  if (!G || !T) return;
  const S = Math.max(W, H), ox = (W - S) / 2, oy = (H - S) / 2;
  g.fillStyle = theme === "night" ? `rgba(212,168,87,${Math.min(0.9, alpha * 1.6)})` : `rgba(96,66,28,${alpha * 1.4})`;
  for (let i = 0; i < G.length; i += 2) {
    G[i] += (T[i] - G[i]) * 0.07 + (Math.random() - 0.5) * 0.0015;
    G[i + 1] += (T[i + 1] - G[i + 1]) * 0.07 + (Math.random() - 0.5) * 0.0015;
    g.fillRect(ox + G[i] * S - 1, oy + G[i + 1] * S - 1, 2, 2);
  }
}
export async function writeInSand(ms = 6000) {
  const N = 320, c = document.createElement("canvas"); c.width = c.height = N;
  const x = ctx2d(c, { willReadFrequently: true });
  try { await document.fonts.load(`150px AirSig`, "𓊝"); } catch {}
  // Where the visible band of the square plate is, so the picture lands on screen
  // On the wide welcome screen it sits in the empty space under the buttons
  const welcome = document.body.classList.contains("intro") && W >= 760;
  const S = Math.max(W, H), vy0 = (S - H) / 2 / S, vh = H / S, cy = (vy0 + vh * (welcome ? 0.87 : 0.42)) * N;
  const span = Math.min(1, W / S) * N * (welcome ? 0.3 : 0.62);
  x.strokeStyle = x.fillStyle = "#000"; x.lineWidth = N * 0.014; x.lineCap = "round";
  const wave = (x0: number) => { x.beginPath(); for (let i = 0; i <= 40; i++) { const u = i / 40; const px = x0 + u * span * 0.3, py = cy + N * 0.04 + Math.sin(u * Math.PI * 4) * N * 0.012; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); };
  const left = welcome ? (N - Math.min(1, W / S) * N) / 2 + Math.min(1, W / S) * N * 0.28 : N / 2 - span / 2; // in the gap below the buttons
  wave(left); wave(left + span * 0.7);
  x.font = `${Math.round(span * 0.36)}px AirSig, serif`; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText("𓊝", left + span / 2, cy);
  const d = x.getImageData(0, 0, N, N).data, pts: number[] = [];
  for (let i = 0; i < N * N; i++) if (d[i * 4 + 3] > 120) pts.push(i);
  if (!pts.length) return;
  if (!cym.grains) { cym.grains = new Float32Array(GRAINS * 2); for (let i = 0; i < cym.grains.length; i++) cym.grains[i] = Math.random(); }
  cym.writeTo = new Float32Array(GRAINS * 2);
  for (let i = 0; i < GRAINS; i++) {
    const k = pts[Math.floor(Math.random() * pts.length)];
    cym.writeTo[2 * i] = ((k % N) + Math.random()) / N; cym.writeTo[2 * i + 1] = (Math.floor(k / N) + Math.random()) / N;
  }
  cym.writeUntil = performance.now() + ms;
  cym.shakeUntil = cym.writeUntil + 3500; // then the plate shakes it back into a figure
}
export const sandOrder = () => { // average |f| at the grains: small when they sit on the lines (tests use this)
  if (!cym.grains) return 1;
  let t = 0; for (let i = 0; i < cym.grains.length; i += 2) t += Math.abs(chladni(cym.grains[i], cym.grains[i + 1]));
  return t / GRAINS;
};

const CAN_FILTER = typeof g.filter === "string";
// Loudness from the analyser, smoothed: the sand moves more when you play louder
let level = 0;
const levelBuf = new Float32Array(512);
function measureLevel() {
  if (!analyser) return 0;
  analyser.getFloatTimeDomainData(levelBuf);
  let sum = 0; for (let i = 0; i < levelBuf.length; i++) sum += levelBuf[i] * levelBuf[i];
  const rms = Math.sqrt(sum / levelBuf.length);
  level += (Math.min(1, rms * 4) - level) * (rms * 4 > level ? 0.3 : 0.04);
  return level;
}
// No camera: a flat stage in one colour (the theme's ink), so the strings, and the sand
// when it's on, are all there is to see
export function drawEmptyStage() {
  const lv = measureLevel();
  g.fillStyle = INK; g.fillRect(0, 0, W, H);
  if (backdrop === "sand" || cym.writeUntil > performance.now()) drawSand(0.5, lv);
}

// Camera: graded into a two-tone stage (indigo shadows, warm highlights) so any room
// becomes a dim stage and the strings are the only saturated colour on screen.
export function drawCameraStage() {
  const r = videoRect();
  g.save();
  if (camView.fx) { g.translate(W, 0); g.scale(-1, 1); }
  if (camView.fy) { g.translate(0, H); g.scale(1, -1); }
  if (stageLight && CAN_FILTER) g.filter = "grayscale(1) brightness(.78) contrast(1.25)";
  g.drawImage(video, r.ox, r.oy, r.vw * r.s, r.vh * r.s);
  g.restore();
  const lv = measureLevel();
  if (stageLight) {
    if (!CAN_FILTER) { // older Safari: blend modes do the greyscale instead
      g.globalCompositeOperation = "saturation"; g.fillStyle = "#808080"; g.fillRect(0, 0, W, H);
    }
    if (theme === "workbench") {
      g.globalCompositeOperation = "multiply"; g.fillStyle = "#E3CFA6"; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "source-over"; g.fillStyle = "rgba(240,228,204,.42)"; g.fillRect(0, 0, W, H);
      return;
    }
    g.globalCompositeOperation = "multiply"; g.fillStyle = "#BCA283"; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "screen";   g.fillStyle = "#1B1340"; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = `rgba(21,16,42,${0.4 - lv * 0.12})`; g.fillRect(0, 0, W, H);
  } else {
    g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(0, 0, W, H);
  }
  if (backdrop === "sand" || cym.writeUntil > performance.now()) drawSand(0.42, lv); // a little fainter over the camera
}

// Other modules change these through setters (imports are read-only)
export function storeBackdrop(v: typeof backdrop) { backdrop = v; return v; }

// Runs once at startup, in page order (main.ts calls it)
export function initSand() {
  for (let n = 1; n <= 9; n++) for (let m = n + 1; m <= 10; m++) if ((n + m) % 2 === 1 || n * m > 6) CHLADNI.push([n, m]);
  CHLADNI.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2));
}
