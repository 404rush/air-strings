import { $ } from "../core/dom";
import { clamp } from "../core/util";
import { concertA, keyRoot, scaleKey, SCALES } from "../core/music";
import { actx, backBus, initAudio } from "./engine";
import { beatLen, flashBeat, nowS, setMetronome, tempo } from "./looper";
import { drone, setDrone } from "./drone";
import { cym } from "../draw/sand";
import { setStatus } from "../ui/toast";
import { keyLabel, keyOf } from "../core/keymap";
import { heardDelay } from "./latency";

// ---------- backing grooves ----------
// A drummer and a bass player (or a tabla player) who follow your tempo and key. Every
// sound is made here in code, once, then scheduled a little ahead on the audio clock so
// it stays steady while the page is busy. The kick shakes the sand. Loops you record
// line up with the groove's bars.

type Hit = "kick" | "snare" | "clap" | "hat" | "ohat" | "rim" | "na" | "tin" | "ti" | "ge" | "ka";
interface Groove {
  name: string; blurb: string; bpm: number;
  steps: number; perBeat: number; swing?: number;   // steps in one cycle, steps in one beat, 0.5 = straight
  hits: Partial<Record<Hit, string>>;              // "x" loud, "o" soft, "." rest, one character per step
  bass?: [number, number, number][];               // [step, semitones above the key note, length in steps]
  bassKind?: "808" | "pluck";
  tabla?: boolean;                                 // tuned to the key note, with the tanpura
}
export const GROOVES: Record<string, Groove> = {
  four: { name: "Four on the floor", blurb: "House, a kick on every beat", bpm: 122, steps: 16, perBeat: 4,
    hits: { kick: "x...x...x...x...", clap: "....x.......x...", ohat: "..x...x...x...x.", hat: "o.o.o.o.o.o.o.o." },
    bass: [[2, 0, 2], [6, 0, 2], [10, 0, 2], [14, 7, 2]], bassKind: "pluck" },
  boombap: { name: "Boom bap", blurb: "Hip-hop, swung and heavy", bpm: 90, steps: 16, perBeat: 4, swing: 0.58,
    hits: { kick: "x......x..x.....", snare: "....x.......x...", hat: "x.o.x.o.x.o.x.oo" },
    bass: [[0, 0, 6], [7, 0, 2], [10, 7, 4]], bassKind: "808" },
  halftime: { name: "Half-time", blurb: "Trap and phonk, big 808", bpm: 140, steps: 16, perBeat: 4,
    hits: { kick: "x.....x...x.....", snare: "........x.......", hat: "xoxoxoxoxoxoxxxx" },
    bass: [[0, 0, 6], [6, 0, 4], [10, -2, 6]], bassKind: "808" },
  lofi: { name: "Lo-fi", blurb: "Slow, soft and lazy", bpm: 78, steps: 16, perBeat: 4, swing: 0.62,
    hits: { kick: "x......x..x.....", rim: "....x.......x...", hat: "o.o.o.o.o.o.o.o." },
    bass: [[0, 0, 7], [8, 7, 4], [12, 5, 4]], bassKind: "pluck" },
  keherwa: { name: "Keherwa", blurb: "Tabla, 8 beats: dha ge na ti na ka dhi na", bpm: 100, steps: 8, perBeat: 1, tabla: true,
    hits: { na: "x.x.x..x", ge: "xx....x.", ti: "...x....", ka: ".....x..", tin: "......x." } },
  dadra: { name: "Dadra", blurb: "Tabla, 6 beats: dha dhi na dha ti na", bpm: 96, steps: 6, perBeat: 1, tabla: true,
    hits: { na: "x.xx.x", ge: "xx.x..", tin: ".x....", ti: "....x." } },
  teentaal: { name: "Teentaal", blurb: "Tabla, 16 beats: dha dhin dhin dha...", bpm: 110, steps: 16, perBeat: 1, tabla: true,
    hits: { na: "x..xx..xx..xx..x", tin: ".xx..xx..xx..xx.", ge: "xxxxxxxxx....xxx" } }, // beats 10 to 13 are khali: no bayan
};

// ---------- the sounds ----------
const kit: Partial<Record<Hit, AudioBuffer>> = {};
let kitRoot = -1, kitRate = 0;
const bassCache = new Map<string, AudioBuffer>();
function render(sec: number, fn: (t: number, i: number, sr: number) => number) {
  const sr = actx.sampleRate, n = Math.floor(sec * sr), b = actx.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = fn(i / sr, i, sr);
  return b;
}
const noise = () => Math.random() * 2 - 1;
// A one-pole high-pass on noise, for hats and claps
function hiss(cut: number) { let x1 = 0, y1 = 0; return (sr: number) => { const a = 1 / (1 + (2 * Math.PI * cut) / sr), x = noise(); y1 = a * (y1 + x - x1); x1 = x; return y1; }; }
function buildKit() {
  const hzOf = (m: number) => concertA * Math.pow(2, (m - 69) / 12);
  let ph = 0;
  kit.kick = render(0.45, (t, _i, sr) => { const f = 48 + 110 * Math.exp(-t / 0.035); ph += f / sr; return Math.sin(2 * Math.PI * ph) * Math.exp(-t / 0.16) * 0.95 + (t < 0.004 ? noise() * 0.25 : 0); });
  const sn = hiss(1500); let ph2 = 0;
  kit.snare = render(0.3, (t, _i, sr) => { ph2 += 185 / sr; return sn(sr) * Math.exp(-t / 0.06) * 0.6 + Math.sin(2 * Math.PI * ph2) * Math.exp(-t / 0.05) * 0.45; });
  const cl = hiss(1100);
  kit.clap = render(0.3, (t, _i, sr) => { const burst = [0, 0.011, 0.022].some((b) => t >= b && t < b + 0.007) ? 1 : 0; return cl(sr) * (burst * 0.8 + Math.exp(-(t - 0.022) / 0.08) * (t > 0.022 ? 0.5 : 0)); });
  const hh = hiss(7500), oh = hiss(7000), rm = hiss(2500);
  kit.hat = render(0.06, (t, _i, sr) => hh(sr) * Math.exp(-t / 0.014) * 0.45);
  kit.ohat = render(0.35, (t, _i, sr) => oh(sr) * Math.exp(-t / 0.09) * 0.32);
  let ph3 = 0;
  kit.rim = render(0.12, (t, _i, sr) => { ph3 += 1700 / sr; return (rm(sr) * 0.4 + Math.sin(2 * Math.PI * ph3) * 0.5) * Math.exp(-t / 0.018); });
  // Tabla. The right drum (dayan) is tuned to Sa and its overtones line up as harmonics
  // (C. V. Raman, 1934): na rings, tin is the open middle, ti is a dry tap. The left
  // drum (bayan) is the low ge, rising a little as the palm presses, and the flat ka.
  const sa = hzOf(60 + keyRoot);
  const modes = (f0: number, amps: number[], taus: number[]) => { const p = amps.map(() => 0); return (t: number, sr: number) => amps.reduce((s, a, h) => { p[h] += (f0 * (h + 1)) / sr; return s + a * Math.sin(2 * Math.PI * p[h]) * Math.exp(-t / taus[h]); }, 0); };
  const na = modes(sa, [0.5, 0.5, 0.35, 0.2, 0.12], [0.5, 0.35, 0.25, 0.15, 0.1]);
  kit.na = render(0.9, (t, _i, sr) => na(t, sr) * 0.7 + (t < 0.003 ? noise() * 0.3 : 0));
  const tin = modes(sa, [0.9, 0.25, 0.12, 0.05, 0.02], [0.45, 0.2, 0.12, 0.08, 0.05]);
  kit.tin = render(0.8, (t, _i, sr) => tin(t, sr) * 0.6);
  const ti = modes(sa, [0.3, 0.3, 0.25, 0.2, 0.15], [0.05, 0.04, 0.03, 0.025, 0.02]);
  kit.ti = render(0.12, (t, _i, sr) => ti(t, sr) * 0.9 + (t < 0.004 ? noise() * 0.4 : 0));
  let pg = 0;
  kit.ge = render(0.8, (t, _i, sr) => { pg += (95 + 30 * (1 - Math.exp(-t / 0.12))) / sr; return Math.sin(2 * Math.PI * pg) * Math.exp(-t / 0.28) * 0.9; });
  const kk = hiss(300);
  kit.ka = render(0.1, (t, _i, sr) => kk(sr) * Math.exp(-t / 0.02) * 0.6);
  kitRoot = keyRoot; kitRate = actx.sampleRate;
  bassCache.clear();
}
function bassBuf(midi: number, kind: "808" | "pluck", sec: number) {
  const key = `${kind}:${midi}:${sec.toFixed(2)}:${concertA}`;
  let b = bassCache.get(key);
  if (b) return b;
  const f = concertA * Math.pow(2, (midi - 69) / 12);
  let ph = 0, lp = 0;
  b = render(sec + 0.15, (t, _i, sr) => {
    const rel = Math.min(1, Math.max(0, (sec + 0.12 - t) / 0.12)); // let go at the end of the note
    if (kind === "808") { ph += (f * (1 + 0.12 * Math.exp(-t / 0.03))) / sr; return Math.tanh(1.6 * Math.sin(2 * Math.PI * ph)) * Math.exp(-t / 1.2) * 0.55 * rel; }
    ph += f / sr; const saw = 2 * (ph % 1) - 1, cut = 0.02 + 0.25 * Math.exp(-t / 0.08); lp += cut * (saw - lp);
    return lp * Math.exp(-t / 0.5) * 0.7 * rel;
  });
  bassCache.set(key, b);
  return b;
}

// ---------- playing ----------
export const groove = { on: false, key: "four", step: 0, next: 0, timer: 0, vol: 0.65, touched: false };
let gain: GainNode | null = null;
const TRIM = 0.55; // sits under the strings: the limiter shouldn't have to pull your playing down
function play(buf: AudioBuffer, at: number, vel: number) {
  const src = actx.createBufferSource(), g = actx.createGain();
  src.buffer = buf; g.gain.value = vel;
  src.connect(g).connect(gain!);
  src.start(at);
}
// The bass note for "semitones above the key note": snapped into the scale you're in
function bassMidi(semi: number) {
  const notes = SCALES[scaleKey].notes, pc = ((semi % 12) + 12) % 12;
  let best = pc, bd = 99;
  for (const n of notes) { const d = Math.min(Math.abs(n - pc), 12 - Math.abs(n - pc)); if (d < bd) { bd = d; best = n; } }
  return 36 + keyRoot + best + 12 * Math.floor(semi / 12);
}
function schedule() {
  const g = GROOVES[groove.key], offset = nowS() - actx.currentTime, stepLen = beatLen() / g.perBeat;
  if (kitRoot !== keyRoot || kitRate !== actx.sampleRate || !kit.kick) buildKit();
  while (groove.next < actx.currentTime + 0.15) {
    const i = groove.step % g.steps, swing = (g.swing ?? 0.5) - 0.5;
    const at = groove.next + (g.perBeat > 1 && i % 2 ? swing * 2 * stepLen : 0);
    if (at >= actx.currentTime - 0.01) {
      for (const [hit, pat] of Object.entries(g.hits) as [Hit, string][]) {
        const c = pat[i];
        if (c === "x" || c === "o") play(kit[hit]!, at, (c === "x" ? 1 : 0.5) * (0.92 + Math.random() * 0.08));
      }
      for (const [st, semi, n] of g.bass || []) if (st === i) play(bassBuf(bassMidi(semi), g.bassKind || "808", n * stepLen), at, 1);
      const heavy = g.hits.kick?.[i] === "x" || (g.tabla && g.hits.ge?.[i] === "x");
      const ms = Math.max(0, (at + offset + heardDelay() - nowS()) * 1000); // when you hear it
      if (heavy) setTimeout(() => { if (groove.on) cym.kick = Math.min(1.5, cym.kick + 0.45); }, ms); // the plate jumps on the kick
      if (i % g.perBeat === 0) setTimeout(flashBeat, ms);
    }
    groove.next += stepLen; groove.step++;
  }
}
export function startGroove(key = groove.key) {
  initAudio();
  if (!actx || !backBus) return;
  beforeStart(); // a playing song stops: one backing at a time
  if (!gain) { gain = actx.createGain(); gain.connect(backBus); }
  gain.gain.value = groove.vol * TRIM;
  const g = GROOVES[key];
  if (!groove.on && !songTempoLocked() && !groove.touched) setBpmFor(g.bpm); // each groove starts at its own tempo until you change it
  groove.key = key; groove.on = true; groove.step = 0;
  if (tempo.metronome) setMetronome(false); // the groove keeps time now
  groove.next = actx.currentTime + 0.06;
  tempo.anchor = nowS() + 0.06; tempo.clock = true; // loops line up with the groove's first beat
  clearInterval(groove.timer);
  groove.timer = setInterval(schedule, 25);
  schedule();
  if (g.tabla && !drone.on) setDrone(true, false);
  renderGrooveUI();
  const k = keyOf("backing");
  setStatus(`${g.name} at ${Math.round(tempo.bpm)} bpm${g.tabla ? ", with the tanpura" : ""}.${k ? ` Press ${keyLabel(k)} to stop.` : ""}`);
}
export function stopGroove(announce = true) {
  groove.on = false; tempo.clock = false;
  clearInterval(groove.timer);
  renderGrooveUI();
  if (announce) setStatus("Backing off.");
}
export function toggleBacking() { if (groove.on) stopGroove(); else startGroove(); }
export function setGrooveVolume(v: number) { groove.vol = clamp(v, 0, 1); if (gain) gain.gain.value = groove.vol * TRIM; }

// Set from outside: a loaded song owns the tempo while it plays, and the UI lives in the song card
let lockCheck = () => false, bpmSetter = (_v: number) => {}, uiHook = () => {}, beforeStart = () => {};
const songTempoLocked = () => lockCheck();
const setBpmFor = (v: number) => bpmSetter(v);
export function hookGrooves(o: { locked: () => boolean; setBpm: (v: number) => void; render: () => void; beforeStart: () => void }) { lockCheck = o.locked; bpmSetter = o.setBpm; uiHook = o.render; beforeStart = o.beforeStart; }
function renderGrooveUI() {
  $("backBtn").setAttribute("aria-pressed", String(groove.on));
  uiHook();
}
