import workletSource from "../workers/audio-worklet.ts?inline";
import type { EngineMessage } from "../workers/engine-protocol";
import type { GString, Instrument, Voice, VoiceSource } from "../types";
import { W } from "../core/stage";
import { clamp } from "../core/util";
import { strings } from "../core/strings";
import { midiNoteOff } from "./midi-out";

// The worklet is bundled on its own and arrives here as text (see scripts/build.mjs)
// ---------- audio (Karplus-Strong plucked string) ----------
// Made by initAudio() on the first click, tap or key press (browsers don't allow sound
// before that), so code that plays anything calls initAudio() first or checks actx.

export let actx!: AudioContext, master!: GainNode, recordTap!: MediaStreamAudioDestinationNode, analyser!: AnalyserNode;
export function initAudio() {
  if (actx) return;
  actx = new (window.AudioContext || window.webkitAudioContext!)({ latencyHint: "interactive" });
  const comp = actx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  // Brick-wall limiter last, so busy strumming can never clip
  const limiter = actx.createDynamicsCompressor();
  limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20;
  limiter.attack.value = 0.002; limiter.release.value = 0.12;
  // Web Audio compressors add their own make-up gain, so the true ceiling is a soft clip:
  // transparent at normal levels, rounds peaks off before they reach -1 dB.
  // The shaper reads inputs in -1..1, so the signal goes in at 1/4 and the curve undoes it.
  const out = actx.createGain(); out.gain.value = 1.1 / 4;
  const ceiling = actx.createWaveShaper(), CEIL = 0.89, curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) { const u = i / 2048 - 1; curve[i] = CEIL * Math.tanh((4 * u) / CEIL); }
  ceiling.curve = curve; ceiling.oversample = "none";
  master = actx.createGain(); master.gain.value = 0.8;
  const reverb = actx.createConvolver(); reverb.buffer = makeImpulse(2.2, 2.6);
  const wet = actx.createGain(); wet.gain.value = 0.28;
  master.connect(comp); master.connect(reverb); reverb.connect(wet); wet.connect(comp);
  backBus = actx.createGain(); backBus.connect(comp); // backing grooves and songs: dry, but limited and recorded with the rest
  comp.connect(limiter).connect(out).connect(ceiling).connect(actx.destination);
  recordTap = actx.createMediaStreamDestination(); // what clip recording listens to
  ceiling.connect(recordTap);
  analyser = actx.createAnalyser(); analyser.fftSize = 512; // the stage light listens to this
  ceiling.connect(analyser);
  initEngine();
}

// ---------- real-time engine (AudioWorklet) ----------
// Strings for every instrument except the synth live on the audio thread. Each instrument
// has a bus with its own body filters. If AudioWorklet is missing, the older
// pre-rendered voices below are used instead.
export let engine: AudioWorkletNode | null = null;
export let backBus: GainNode | null = null;
/** Tell the sound engine something (nothing happens if it isn't running). */
export const sendToEngine = (m: EngineMessage) => engine?.port.postMessage(m);
const BUS_ORDER = ["harp", "guitar", "bass", "sitar", "kalimba", "koto", "banjo", "santoor", "tanpura", "musicbox",
  "mandolin", "oud", "ukulele", "marimba", "handpan", "bansuri", "shakuhachi", "panflute"];
// A data URL, not a blob URL: when the page is opened straight from a file, its origin
// is "null" and browsers refuse worklets from blob:null addresses (the engine silently
// fell back to the old pre-rendered voices, which made several instruments sound alike).
export function engineUrl() {
  return "data:text/javascript;charset=utf-8," + encodeURIComponent(workletSource);
}
async function initEngine() {
  if (!actx.audioWorklet) return;
  try {
    await actx.audioWorklet.addModule(engineUrl());
    const node = new AudioWorkletNode(actx, "strings-engine",
      { numberOfInputs: 0, numberOfOutputs: BUS_ORDER.length, outputChannelCount: BUS_ORDER.map(() => 2) });
    BUS_ORDER.forEach((key, i) => {
      const chain = INSTRUMENTS[key].chain?.() || [];
      chain.forEach((f, j) => { if (j) chain[j - 1].connect(f); });
      if (chain.length) { node.connect(chain[0], i, 0); chain[chain.length - 1].connect(master); } else node.connect(master, i, 0);
    });
    engine = node;
    for (const s of strings) engineString(s);
  } catch (e) {
    console.warn("AudioWorklet unavailable, using pre-rendered voices", e);
  }
}
const panFor = (s: GString) => clamp(((s.a.x + s.b.x) / 2 / W) * 2 - 1, -0.8, 0.8);
export function engineString(s: GString) {
  if (!engine) return;
  const e = INSTRUMENTS[s.inst].engine;
  if (!e) { sendToEngine({ type: "remove", id: s.id }); return; }
  sendToEngine({ type: "string", id: s.id, freq: s.freq, pan: panFor(s), p: e });
}
export const usesEngine = (s: GString) => engine && INSTRUMENTS[s.inst].engine;
// Offline render, used by the test suite to check tuning and levels
export async function renderOffline(list: unknown[], seconds = 1.5, sr = 48000, withBody = false) {
  const ctx = new OfflineAudioContext(2, Math.floor(seconds * sr), sr);
  await ctx.audioWorklet.addModule(engineUrl());
  const node = new AudioWorkletNode(ctx, "strings-engine",
    { numberOfInputs: 0, numberOfOutputs: BUS_ORDER.length, outputChannelCount: BUS_ORDER.map(() => 2), processorOptions: { init: list } });
  for (let i = 0; i < BUS_ORDER.length; i++) {
    // withBody: through each instrument's body filters, exactly as heard live
    chainCtx = ctx;
    const chain = withBody ? INSTRUMENTS[BUS_ORDER[i]].chain?.() || [] : [];
    chainCtx = null;
    let tail: AudioNode | null = null;
    for (const f of chain) { if (tail) tail.connect(f); else node.connect(f, i, 0); tail = f; }
    if (tail) tail.connect(ctx.destination); else node.connect(ctx.destination, i, 0);
  }
  const buf = await ctx.startRendering();
  return [buf.getChannelData(0), buf.getChannelData(1)];
}
function makeImpulse(sec: number, decay: number) {
  const sr = actx.sampleRate, n = Math.floor(sr * sec), b = actx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
  }
  return b;
}

function fadeTail(out: Float32Array, sr: number) {
  const fade = Math.min(out.length, Math.floor(sr * 0.15));
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
}

// Karplus-Strong: a delay line filled with a "plucked" shape, fed back through a
// gentle low-pass. What goes in, and how the loop filters it, decides the instrument.
//   noise  how much random noise vs smooth triangle goes in (more = brighter attack)
//   bright low-pass tap weight, 0.5 = darkest, lower = brighter and longer ringing
//   decay  energy kept per trip round the loop (closer to 1 = longer sustain)
//   smooth extra blurring of the starting shape (soft, round bass attack)
//   buzz   strength of the "jawari" bridge rattle (sitar)
function ks(freq: number, pos: number, vel: number, o: { dur: number; noise: (vel: number) => number; decay: number; decayHigh: number; bright?: number; smooth?: number; buzz?: number }) {
  const sr = actx.sampleRate, len = Math.floor(sr * o.dur);
  const buf = actx.createBuffer(1, len, sr), out = buf.getChannelData(0);
  const w = o.bright ?? 0.5;
  // Loop delay = N (buffer) - w (low-pass reads one sample ahead) + d (allpass)
  const P = sr / freq + w;
  const N = Math.max(2, Math.floor(P - 0.1)), d = P - N;
  const C = (1 - d) / (1 + d);                  // allpass for exact tuning
  const line = new Float32Array(N);
  const noise = o.noise(vel);
  for (let i = 0; i < N; i++) {
    const u = i / N, tri = u < pos ? u / pos : (1 - u) / (1 - pos);
    line[i] = (1 - noise) * tri + noise * (Math.random() * 2 - 1);
  }
  for (let pass = 0; pass < (o.smooth || 0); pass++)
    for (let i = 0; i < N; i++) line[i] = (line[(i + N - 1) % N] + line[i] + line[(i + 1) % N]) / 3;
  let mean = 0, peak = 1e-6;
  for (let i = 0; i < N; i++) mean += line[i];
  mean /= N;
  for (let i = 0; i < N; i++) { line[i] -= mean; peak = Math.max(peak, Math.abs(line[i])); }
  for (let i = 0; i < N; i++) line[i] /= peak;
  const decay = o.decay - (Math.min(freq, 1000) / 1000) * o.decayHigh;
  let idx = 0, x1 = 0, y1 = 0;
  for (let i = 0; i < len; i++) {
    const cur = line[idx];
    const lp = decay * ((1 - w) * cur + w * line[(idx + 1) % N]);
    const ap = C * lp + x1 - C * y1; x1 = lp; y1 = ap;
    out[i] = cur; line[idx] = ap; idx = (idx + 1) % N;
  }
  if (o.buzz) {
    // Jawari bridge: once per vibration the string grazes a curved bridge and rattles.
    // The graze point follows the string's loudness, so the buzz lasts the whole note.
    // Model: the part of the wave above the graze point, sharpened into a click train.
    const envK = Math.exp(-1 / (sr * 0.03)), gain = (o.buzz * sr) / (2 * Math.PI * freq);
    const soft = Math.exp((-2 * Math.PI * 3500) / sr); // round off the clicks a little
    let env = 0, prev = 0, clk = 0;
    for (let i = 0; i < len; i++) {
      const x = out[i];
      env = Math.max(Math.abs(x), env * envK);
      const graze = Math.max(0, x - 0.35 * env);
      clk = soft * clk + (1 - soft) * (graze - prev);
      prev = graze;
      out[i] = x + gain * clk * Math.min(1, i / (sr * 0.025));
    }
    // Level-match on the sustained part of the note, then soft-limit the attack
    let sum = 0, n = 0;
    for (let i = Math.floor(sr * 0.1); i < Math.min(len, sr * 0.4); i++, n++) sum += out[i] * out[i];
    const scale = 0.2 / Math.sqrt(sum / Math.max(1, n) + 1e-9);
    for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * scale);
  }
  fadeTail(out, sr);
  return buf;
}

// Kalimba: a metal tine, so its overtones are NOT whole-number multiples.
// A few decaying sine waves at measured tine ratios plus a tiny "tick".
function kalimba(freq: number, pos: number, vel: number, ratios = [5.93, 13.3]) {
  const sr = actx.sampleRate, len = Math.floor(sr * 2.4);
  const buf = actx.createBuffer(1, len, sr), out = buf.getChannelData(0);
  const parts = [
    [1, 1, clamp(1.7 - freq / 1800, 0.45, 1.7)],
    [ratios[0], 0.18 + 0.3 * vel, 0.16],
    [ratios[1], 0.1 * vel, 0.05],
  ].filter(([r]) => freq * r < sr / 2.2);
  for (const [ratio, amp, tau] of parts) {
    const wv = (2 * Math.PI * freq * ratio) / sr, k = Math.exp(-1 / (tau * sr));
    let e = amp;
    for (let i = 0; i < len; i++) { out[i] += e * Math.sin(wv * i); e *= k; }
  }
  const clickLen = Math.floor(sr * 0.004);
  for (let i = 0; i < clickLen; i++) out[i] += (Math.random() * 2 - 1) * 0.25 * vel * Math.exp(-i / (sr * 0.0012));
  for (let i = 0; i < len; i++) out[i] *= 0.6;
  fadeTail(out, sr);
  return buf;
}

// Wind, for browsers without AudioWorklet: a fixed one-second breath (no holding)
function windBuf(freq: number, vel: number, harm: number[], air: number) {
  const sr = actx.sampleRate, len = Math.floor(sr * 1.1), buf = actx.createBuffer(1, len, sr), out = buf.getChannelData(0);
  let ph = 0, lo = 0, bd = 0;
  const fc = Math.min(sr / 7, Math.max(400, freq * 2)), f1 = 2 * Math.sin(Math.PI * fc / sr);
  for (let i = 0; i < len; i++) {
    const t = i / sr, env = Math.min(1, t / 0.06) * Math.min(1, (1.1 - t) / 0.3) * (0.4 + 0.6 * vel);
    ph += freq / sr; if (ph >= 1) ph -= 1;
    let tone = 0;
    harm.forEach((a, h) => { if (freq * (h + 1) < sr / 2.4) tone += a * Math.sin(2 * Math.PI * ph * (h + 1)); });
    const n = Math.random() * 2 - 1; lo += f1 * bd; const hi = n - lo - 0.6 * bd; bd += f1 * hi;
    out[i] = env * (tone * 0.55 + air * bd * 0.5) + 0.25 * n * Math.exp(-t / 0.025) * vel;
  }
  return buf;
}

// Synth pluck: two detuned saws + a sub square through a resonant low-pass
// whose cutoff snaps open and closes fast. Built from live Web Audio nodes.
function synthVoice(freq: number, _pos: number, vel: number, t: number): VoiceSource {
  const filt = actx.createBiquadFilter();
  filt.type = "lowpass"; filt.Q.value = 7;
  filt.frequency.setValueAtTime(500 + 6500 * vel, t);
  filt.frequency.exponentialRampToValueAtTime(Math.max(220, freq * 1.4), t + 0.35);
  const env = actx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.5, t + 0.006);
  env.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
  const oscs = [-8, 8].map((cents) => {
    const o = actx.createOscillator();
    o.type = "sawtooth"; o.frequency.value = freq; o.detune.value = cents;
    o.connect(filt);
    return o;
  });
  const sub = actx.createOscillator(), subGain = actx.createGain();
  sub.type = "square"; sub.frequency.value = freq / 2; subGain.gain.value = 0.3;
  sub.connect(subGain).connect(filt);
  oscs.push(sub);
  filt.connect(env);
  oscs.forEach((o) => { o.start(t); o.stop(t + 1.6); });
  return {
    out: env,
    stop: (when: number) => oscs.forEach((o) => { try { o.stop(when); } catch {} }),
    bend: (f: number) => oscs.forEach((o, i) => o.frequency.setTargetAtTime(i === 2 ? f / 2 : f, actx.currentTime, 0.015)),
  };
}

// Play a pre-rendered buffer through a chain of filters
function bufVoice(buffer: AudioBuffer, chain: AudioNode[], t: number): VoiceSource {
  const src = actx.createBufferSource();
  src.buffer = buffer;
  let node: AudioNode = src;
  for (const f of chain) { node.connect(f); node = f; }
  src.start(t);
  return { out: node, buffer, stop: (when: number) => { try { src.stop(when); } catch {} } };
}
let chainCtx: OfflineAudioContext|null = null; // set while rendering offline, so instrument filters can be built there too
function biquad(type: BiquadFilterType, freq: number, q = 1, gain = 0) {
  const f = (chainCtx || actx).createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q; f.gain.value = gain;
  return f;
}

// hue/width/amp/visDecay shape how the string LOOKS, the rest how it SOUNDS.
// octave moves the instrument's range (bass an octave down, kalimba an octave up).
export const INSTRUMENTS: Record<string, Instrument> = {
  harp: {
    name: "Harp", hue: 42, width: 1, amp: 1, visDecay: 1.3, octave: 1, level: 1,
    engine: { kind: "ks", bus: 0, gain: 1.1, decay: 0.99715, decayHigh: 0.0008, bright: 0.5, noise: [0.03, 0.05], smooth: 2, posMap: [0.47, 0.06], attackMs: 3, sympathy: 0.0003 },
    chain: () => [biquad("lowpass", 2400, 0.6), biquad("peaking", 170, 1, 4)], // fingers near the middle: round, hollow
    voice: (f, p, v, t) => bufVoice(ks(f, p, v, { dur: 2.8, noise: (hit) => 0.25 + 0.35 * hit, decay: 0.9988, decayHigh: 0.0035 }), [], t),
  },
  guitar: {
    name: "Guitar", hue: 22, width: 1.15, amp: 1, visDecay: 1.6, octave: 1, level: 1,
    engine: { kind: "ks", bus: 1, gain: 1.1, decay: 0.99289, decayHigh: 0.0015, bright: 0.24, noise: [0.7, 0.25], posMap: [0.06, 0.06], click: 0.12, twang: 12, glide: 0.0008, sympathy: 0.0003 },
    chain: () => [biquad("highpass", 75, 0.7), biquad("peaking", 105, 1.4, 8), biquad("peaking", 230, 1.5, 4), biquad("peaking", 2600, 1, 3), biquad("lowpass", 5000, 0.7)], // pick + wooden body
    voice: (f, p, v, t) => bufVoice(
      ks(f, 0.08 + p * 0.25, v, { dur: 3, noise: (hit) => 0.55 + 0.3 * hit, bright: 0.38, decay: 0.9985, decayHigh: 0.004 }),
      [biquad("highpass", 75, 0.7), biquad("peaking", 110, 1.2, 5), biquad("peaking", 230, 1.5, 3), biquad("peaking", 2800, 0.8, 3)], t),
  },
  bass: {
    name: "Bass", hue: 215, width: 1.9, amp: 1.4, visDecay: 0.9, octave: 0.5, level: 1.5,
    engine: { kind: "ks", bus: 2, gain: 0.55, decay: 0.98959, decayHigh: 0.002, bright: 0.5, noise: [0.25, 0.15], smooth: 1, posMap: [0.12, 0.05], sympathy: 0.00015 },
    chain: () => [biquad("lowpass", 2200, 0.7), biquad("peaking", 650, 1.2, 6)],
    voice: (f, p, v, t) => bufVoice(
      ks(f, p, v, { dur: 3.5, noise: () => 0.1, smooth: 4, decay: 0.9993, decayHigh: 0.002 }),
      [biquad("lowpass", 1400, 0.7)], t),
    // thumb near the pickup: round low end with some mid-range growl
  },
  sitar: {
    name: "Sitar", hue: 318, width: 1, amp: 1.1, visDecay: 0.75, octave: 1, level: 0.9,
    engine: { kind: "ks", bus: 3, gain: 0.9, decay: 0.99686, decayHigh: 0.0008, bright: 0.42, noise: [0.45, 0.3], buzz: 0.35, click: 0.22, twang: 20, glide: 0.0008, sympathy: 0.0008 },
    chain: () => [biquad("highpass", 150, 0.7), biquad("peaking", 2600, 1, 6)], // wire plectrum (mizrab): sharp and bright
    voice: (f, p, v, t) => bufVoice(
      ks(f, p, v, { dur: 4.2, noise: (hit) => 0.45 + 0.3 * hit, bright: 0.42, decay: 0.9996, decayHigh: 0.0015, buzz: 0.35 }),
      [biquad("highpass", 110, 0.7), biquad("peaking", 1800, 1, 3)], t),
  },
  synth: {
    name: "Synth", hue: 182, width: 1, amp: 0.8, visDecay: 2.2, octave: 1, level: 0.5,
    voice: synthVoice,
  },
  kalimba: {
    name: "Kalimba", hue: 140, width: 1.35, amp: 0.6, visDecay: 2.2, octave: 2, level: 0.9,
    engine: { kind: "modal", bus: 4, gain: 1, sympathy: 0, click: 0, attackMs: 4, buzz: 0.12, modes: [[1, 1.8, 1, 0], [5.93, 0.12, 0.12, 0.15], [13.3, 0.04, 0, 0.05]] },
    chain: () => [biquad("lowpass", 2200, 0.7), biquad("peaking", 230, 1.2, 7), biquad("peaking", 480, 2, 3)], // thumb on a wooden box: warm, woody, a little rattle
    voice: (f, p, v, t) => bufVoice(kalimba(f, p, v), [], t),
  },
  koto: { // Japanese zither: silk-like strings plucked near the bridge with a pick, bright and short
    name: "Koto", hue: 4, width: 1.2, amp: 0.9, visDecay: 2.6, octave: 2, level: 1,
    engine: { kind: "ks", bus: 5, gain: 1.15, decay: 0.99398, decayHigh: 0.001, bright: 0.14, noise: [0.55, 0.3], posMap: [0.05, 0.07], twang: 22, glide: 0.001, click: 0.12, sympathy: 0.0001 },
    chain: () => [biquad("highpass", 330, 0.7), biquad("peaking", 1500, 3.2, 10), biquad("peaking", 3100, 3, 6), biquad("lowshelf", 450, 0.7, -5)], // nasal, almost vocal
    voice: (f, p, v, t) => bufVoice(ks(f, 0.06, v, { dur: 2, noise: (hit) => 0.55 + 0.3 * hit, bright: 0.22, decay: 0.9902, decayHigh: 0.002 }), INSTRUMENTS.koto.chain!(), t),
  },
  santoor: { // hammered dulcimer: each note is a pair of strings a few cents apart, struck not plucked
    name: "Santoor", hue: 100, width: 0.9, amp: 0.8, visDecay: 0.9, octave: 2, level: 0.9,
    engine: { kind: "ks", bus: 7, gain: 1.05, decay: 0.99776, decayHigh: 0, bright: 0.08, noise: [0.05, 0.08], hammer: true, course: 9, click: 0.35, sympathy: 0.0007 },
    chain: () => [biquad("highpass", 420, 0.7), biquad("peaking", 5500, 0.9, 8), biquad("peaking", 900, 1.5, -5)], // metal strings on a hollow box
    voice: (f, p, v, t) => bufVoice(ks(f, 0.12, v, { dur: 3.2, noise: () => 0.4, bright: 0.08, decay: 0.9978, decayHigh: 0 }), INSTRUMENTS.santoor.chain!(), t),
  },
  banjo: { // a drum-skin body: a strong resonance around 1 kHz and a quick, twangy decay
    name: "Banjo", hue: 65, width: 1, amp: 0.9, visDecay: 4, octave: 1, level: 1,
    engine: { kind: "ks", bus: 6, gain: 1.15, decay: 0.97186, decayHigh: 0.004, bright: 0.05, noise: [0.75, 0.25], posMap: [0.03, 0.05], twang: 30, glide: 0.0009, click: 0.3, sympathy: 0 },
    chain: () => [biquad("highpass", 220, 0.7), biquad("peaking", 1150, 3, 11), biquad("peaking", 4000, 1.2, 5)],
    voice: (f, p, v, t) => bufVoice(ks(f, 0.04, v, { dur: 1.2, noise: (hit) => 0.75 + 0.25 * hit, bright: 0.05, decay: 0.9719, decayHigh: 0.004 }), INSTRUMENTS.banjo.chain!(), t),
  },
  tanpura: { // the drone of Indian classical music: very long ringing and a rich jawari buzz
    name: "Tanpura", hue: 270, width: 1.4, amp: 1, visDecay: 0.35, octave: 0.5, level: 0.8,
    engine: { kind: "ks", bus: 8, gain: 0.85, decay: 0.99652, decayHigh: 0.0004, bright: 0.5, noise: [0.12, 0.08], smooth: 1, buzz: 1.4, buzzRamp: 0.35, sympathy: 0.001 },
    chain: () => [biquad("highpass", 60, 0.7), biquad("peaking", 700, 0.9, 4), biquad("peaking", 3000, 0.8, 4)], // big gourd: warm, with the buzz on top
    voice: (f, p, v, t) => bufVoice(ks(f, p, v, { dur: 6, noise: () => 0.4, bright: 0.45, decay: 0.9965, decayHigh: 0.0004, buzz: 0.7 }), INSTRUMENTS.tanpura.chain!(), t),
  },
  musicbox: { // steel comb teeth: overtones at about 6.3x and 17.6x, bright and short
    name: "Music box", hue: 198, width: 0.9, amp: 0.5, visDecay: 3.2, octave: 4, level: 0.9,
    engine: { kind: "modal", bus: 9, gain: 0.75, sympathy: 0, click: 0.45, modes: [[1, 0.55, 1, 0], [2.0, 0.3, 0.35, 0.2], [6.27, 0.2, 0.7, 0.3], [17.55, 0.06, 0.35, 0.2]] },
    chain: () => [biquad("highpass", 700, 0.7), biquad("peaking", 5000, 1, 6)], // steel pin on a comb: a bright tick, glassy
    voice: (f, p, v, t) => bufVoice(kalimba(f, p, v, [6.27, 17.55]), INSTRUMENTS.musicbox.chain!(), t),
  },
  mandolin: { // four pairs of steel strings, picked: bright, quick, with the pairs shimmering against each other
    name: "Mandolin", hue: 82, width: 0.85, amp: 0.85, visDecay: 1.9, octave: 2, level: 0.9,
    engine: { kind: "ks", bus: 10, gain: 1.6, decay: 0.9978, decayHigh: 0.0012, bright: 0.1, noise: [0.35, 0.2], posMap: [0.1, 0.06], click: 0.22, twang: 10, glide: 0.001, course: 4, sympathy: 0.0004 },
    chain: () => [biquad("highpass", 200, 0.7), biquad("peaking", 600, 1.4, -3), biquad("peaking", 2300, 1, 5), biquad("lowpass", 7500, 0.7)],
    voice: (f, p, v, t) => bufVoice(ks(f, 0.1, v, { dur: 1.6, noise: (hit) => 0.55 + 0.3 * hit, bright: 0.2, decay: 0.9965, decayHigh: 0.0012 }), INSTRUMENTS.mandolin.chain!(), t),
  },
  oud: { // fretless lute with a big round bowl, played with a plectrum: dark, woody, a soft thud in each note
    name: "Oud", hue: 335, width: 1.2, amp: 1, visDecay: 1.5, octave: 1, level: 1,
    engine: { kind: "ks", bus: 11, gain: 1.8, decay: 0.9985, decayHigh: 0.0015, bright: 0.22, noise: [0.35, 0.2], posMap: [0.12, 0.05], click: 0.25, twang: 8, glide: 0.0012, course: 2, sympathy: 0.0005 },
    chain: () => [biquad("highpass", 85, 0.7), biquad("peaking", 240, 1.2, 6), biquad("peaking", 1800, 1.5, 3), biquad("lowpass", 4200, 0.7)],
    voice: (f, p, v, t) => bufVoice(ks(f, 0.12, v, { dur: 2.2, noise: (hit) => 0.6 + 0.25 * hit, bright: 0.32, decay: 0.9975, decayHigh: 0.0015 }), INSTRUMENTS.oud.chain!(), t),
  },
  ukulele: { // nylon strings on a small box: soft, bright and short
    name: "Ukulele", hue: 160, width: 1, amp: 0.85, visDecay: 2.2, octave: 1, level: 1,
    engine: { kind: "ks", bus: 12, gain: 1.1, decay: 0.9935, decayHigh: 0.0015, bright: 0.32, noise: [0.35, 0.2], smooth: 2, posMap: [0.3, 0.06], click: 0.06, sympathy: 0.0003 },
    chain: () => [biquad("highpass", 210, 0.7), biquad("peaking", 450, 1.3, 5), biquad("peaking", 2500, 1, 2), biquad("lowpass", 5200, 0.7)],
    voice: (f, p, v, t) => bufVoice(ks(f, p, v, { dur: 1.5, noise: (hit) => 0.3 + 0.25 * hit, bright: 0.35, decay: 0.9955, decayHigh: 0.0015 }), INSTRUMENTS.ukulele.chain!(), t),
  },
  marimba: { // rosewood bars cut so the first overtones sit at 4x and 10x the note, over tuned tubes
    name: "Marimba", hue: 32, width: 1.6, amp: 0.7, visDecay: 2.4, octave: 1, level: 1,
    engine: { kind: "modal", bus: 13, gain: 1.05, sympathy: 0, click: 0.3, attackMs: 2, modes: [[1, 1.1, 1, 0], [4, 0.22, 0.22, 0.25], [10, 0.06, 0.05, 0.15]] },
    chain: () => [biquad("peaking", 300, 1, 4), biquad("lowpass", 4200, 0.7)], // the tubes: a warm, hollow body
    voice: (f, p, v, t) => bufVoice(kalimba(f, p, v, [4, 10]), INSTRUMENTS.marimba.chain!(), t),
  },
  handpan: { // steel note fields tuned with the octave and the fifth above it, struck with the fingers
    name: "Handpan", hue: 232, width: 1.4, amp: 0.7, visDecay: 0.8, octave: 1, level: 1,
    engine: { kind: "modal", bus: 14, gain: 0.9, sympathy: 0, click: 0.08, attackMs: 9, modes: [[1, 2.6, 1, 0], [2, 1.4, 0.32, 0.25], [3, 0.9, 0.16, 0.2]] },
    chain: () => [biquad("peaking", 900, 1, 3), biquad("lowpass", 5200, 0.7)],
    voice: (f, p, v, t) => bufVoice(kalimba(f, p, v, [2, 3]), INSTRUMENTS.handpan.chain!(), t),
  },
  bansuri: { // bamboo flute: a strong fundamental, a few soft harmonics, breath, vibrato on long notes
    name: "Bansuri", hue: 120, width: 0.9, amp: 0.5, visDecay: 3, octave: 1, level: 1, sustain: true,
    engine: { kind: "wind", bus: 15, gain: 0.6, sympathy: 0, attackMs: 60, releaseMs: 180, tapMs: 200, harm: [1, 0.32, 0.12, 0.05, 0.02], breath: 0.35, band: 2.2, vib: 16, scoop: 35, chiff: 0.25 },
    chain: () => [biquad("highpass", 160, 0.7), biquad("peaking", 1200, 1, 2)],
    voice: (f, p, v, t) => bufVoice(windBuf(f, v, [1, 0.32, 0.12, 0.05], 0.35), INSTRUMENTS.bansuri.chain!(), t),
  },
  shakuhachi: { // Japanese end-blown bamboo: much more air in the tone, and a deep scoop into each note
    name: "Shakuhachi", hue: 290, width: 0.95, amp: 0.5, visDecay: 3, octave: 1, level: 1, sustain: true,
    engine: { kind: "wind", bus: 16, gain: 0.55, sympathy: 0, attackMs: 90, releaseMs: 260, tapMs: 220, harm: [1, 0.5, 0.22, 0.1, 0.05], breath: 0.75, band: 1.6, vib: 10, scoop: 70, chiff: 0.4 },
    chain: () => [biquad("highpass", 140, 0.7), biquad("peaking", 700, 1.2, 3), biquad("lowpass", 6000, 0.7)],
    voice: (f, p, v, t) => bufVoice(windBuf(f, v, [1, 0.5, 0.22, 0.1], 0.75), INSTRUMENTS.shakuhachi.chain!(), t),
  },
  panflute: { // stopped pipes: odd harmonics, a puff at the start of each note, very little vibrato
    name: "Pan flute", hue: 255, width: 0.9, amp: 0.5, visDecay: 3, octave: 1, level: 1, sustain: true,
    engine: { kind: "wind", bus: 17, gain: 0.6, sympathy: 0, attackMs: 35, releaseMs: 220, tapMs: 200, harm: [1, 0.05, 0.18, 0.02, 0.06], breath: 0.45, band: 3, vib: 6, scoop: 15, chiff: 0.5 },
    chain: () => [biquad("highpass", 180, 0.7), biquad("lowpass", 7000, 0.7)],
    voice: (f, p, v, t) => bufVoice(windBuf(f, v, [1, 0.05, 0.18, 0.02], 0.45), INSTRUMENTS.panflute.chain!(), t),
  },
};
export const INST_KEYS = Object.keys(INSTRUMENTS);
export let currentInst = "harp";

// Synth voices are capped, so a fast strum can't pile up dozens of oscillators
const synthVoices: Voice[] = [];
const MAX_SYNTH_VOICES = 8;
export function stopVoice(s: GString) {
  midiNoteOff(s);
  if (usesEngine(s)) { sendToEngine({ type: "mute", id: s.id, on: true }); return; }
  if (!s.voice || !actx) return;
  const now = actx.currentTime;
  s.voice.gain.gain.setTargetAtTime(0, now, 0.02);
  s.voice.src.stop(now + 0.2);
  s.voice = null;
}
export function playString(s: GString, pos: number, vel: number) {
  if (!actx) return;
  if (usesEngine(s)) { sendToEngine({ type: "pluck", id: s.id, pos, vel }); return; }
  stopVoice(s); // re-plucking a real string damps the old vibration
  const now = actx.currentTime;
  const inst = INSTRUMENTS[s.inst];
  const v = inst.voice(s.freq, pos, vel, now);
  const gain = actx.createGain(); gain.gain.value = inst.level * (0.3 + 0.5 * vel);
  v.out.connect(gain);
  let node: AudioNode = gain;
  if (actx.createStereoPanner) {
    const pan = actx.createStereoPanner();
    pan.pan.value = clamp(((s.a.x + s.b.x) / 2 / W) * 2 - 1, -0.8, 0.8);
    gain.connect(pan); node = pan;
  }
  node.connect(master);
  s.voice = { src: v, gain };
  if (s.inst === "synth") {
    synthVoices.push(s.voice);
    while (synthVoices.length > MAX_SYNTH_VOICES) {
      const old = synthVoices.shift()!;
      old.gain.gain.setTargetAtTime(0, actx.currentTime, 0.02);
      old.src.stop(actx.currentTime + 0.2);
    }
  }
}

// Other modules change these through setters (imports are read-only)
export function setCurrentInst(v: typeof currentInst) { currentInst = v; return v; }
