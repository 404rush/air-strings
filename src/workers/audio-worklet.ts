// ﹏𓊝﹏ Air Strings sound engine. Runs on the browser's real-time audio thread.
// Every string is a live digital string (Karplus-Strong waveguide) or, for the kalimba,
// a set of ringing modes, or (bansuri, shakuhachi, pan flute) a blown pipe: harmonics plus
// breath that sound for as long as the note is held. All of them are computed every sample,
// which is what makes pitch bends and sympathetic resonance possible.
const MASK = 4095; // delay lines are 4096 samples long (enough for ~12 Hz)

import type { EngineMessage, EngineParams } from "./engine-protocol";

/** One ringing tine partial (kalimba, music box): a decaying rotating phasor. */
interface Mode { re: number; im: number; cw: number; sw: number; r: number; alive: boolean }

/** An instrument's settings with the string fields filled in (tines don't use them). */
type VoiceParams = EngineParams & Required<Pick<EngineParams, "bright" | "decay" | "decayHigh" | "noise" | "modes">>;
const withDefaults = (p: EngineParams): VoiceParams => ({ bright: 0, decay: 0.996, decayHigh: 0, noise: [0.3, 0.2], modes: [], ...p });

/** One string as the engine plays it. */
interface Voice {
  id: number; kind: EngineParams["kind"]; p: VoiceParams;
  freq: number; panL: number; panR: number;
  // the delay line (and a second one for santoor's paired strings)
  buf: Float32Array; buf2: Float32Array | null;
  D: number; targetD: number; D2: number; targetD2: number; yPrev: number; yPrev2: number;
  w: number; decay: number; buzzGain: number;
  env: number; gPrev: number; click: number; lastPluck: number; muted: boolean;
  modes: Mode[]; noiseN: number; noiseAmp: number;
  retuneTo: number | null; fadeOut: number;   // a damped retune in progress
  // wind: where the wave is, how loud it is now and wants to be, held or not, the breath filter
  ph: number; wf: number; amp: number; level: number; held: boolean; vibPh: number; sLow: number; sBand: number;
}

class StringsEngine extends AudioWorkletProcessor {
  voices = new Map<number, Voice>();
  list: Voice[] = [];
  bridge = 0; // sum of recently plucked strings, last sample: drives the others
  t = 0;      // samples since the start
  constructor(options: AudioWorkletNodeOptions) {
    super();
    this.port.onmessage = (e: MessageEvent<EngineMessage>) => this.handle(e.data);
    for (const m of (options.processorOptions && options.processorOptions.init) || []) this.handle(m);
  }

  handle(m: EngineMessage) {
    const v = m.type === "clear" ? undefined : this.voices.get(m.id);
    if (m.type === "string") this.setString(m);
    else if (m.type === "pluck" && v) this.pluck(v, m.pos, m.vel);
    else if (m.type === "freq" && v) this.setFreq(v, m.freq, true);
    else if (m.type === "retune" && v) { v.retuneTo = m.freq; v.fadeOut = 1; } // like an autoharp's felt damper
    else if (m.type === "mute" && v) v.muted = m.on;
    else if (m.type === "hold" && v) v.held = m.on;
    else if (m.type === "remove") { this.voices.delete(m.id); this.list = [...this.voices.values()]; }
    else if (m.type === "clear") { this.voices.clear(); this.list = []; }
  }

  setString(m: Extract<EngineMessage, { type: "string" }>) {
    let v = this.voices.get(m.id);
    const fresh = !v || v.kind !== m.p.kind;
    if (!v || fresh) {
      v = { id: m.id, kind: m.p.kind, p: withDefaults(m.p), retuneTo: null, fadeOut: 0, freq: m.freq, panL: 0, panR: 0, decay: 0, buzzGain: 0,
            buf: new Float32Array(MASK + 1), buf2: null, D2: 100, targetD2: 100, yPrev2: 0, w: 0, D: 100, targetD: 100, yPrev: 0,
            env: 0, gPrev: 0, click: 0, lastPluck: -1e12, muted: false, modes: [], noiseN: 0, noiseAmp: 0,
            ph: 0, wf: m.freq, amp: 0, level: 0, held: false, vibPh: 0, sLow: 0, sBand: 0 };
      this.voices.set(m.id, v);
      this.list = [...this.voices.values()];
    }
    v.p = withDefaults(m.p);
    const a = ((Math.max(-1, Math.min(1, m.pan)) + 1) * Math.PI) / 4; // equal-power pan
    v.panL = Math.cos(a); v.panR = Math.sin(a);
    this.setFreq(v, m.freq, !fresh);
  }

  setFreq(v: Voice, f: number, glide: boolean) {
    v.freq = f;
    const p = v.p;
    if (v.kind === "wind") { if (!glide) v.wf = f; return; } // a pipe just changes length: it slides there in process()
    if (v.kind === "ks") {
      // Loop delay = read delay D + low-pass delay (bright) = one period
      // A santoor pair sits either side of the note, so the pair averages to it
      const f1 = p.course ? f * Math.pow(2, -p.course / 2400) : f;
      v.targetD = Math.max(2, Math.min(MASK - 4, sampleRate / f1 - p.bright));
      if (!glide) v.D = v.targetD;
      if (!p.course) v.buf2 = null; // switching away from santoor drops the second string
      if (p.course) { // santoor: each note is a pair of strings tuned a few cents apart
        if (!v.buf2) v.buf2 = new Float32Array(MASK + 1);
        v.targetD2 = Math.max(2, Math.min(MASK - 4, sampleRate / (f * Math.pow(2, p.course / 2400)) - p.bright));
        if (!glide) v.D2 = v.targetD2;
      }
      v.decay = p.decay - (Math.min(f, 1000) / 1000) * p.decayHigh;
      v.buzzGain = p.buzz ? (p.buzz * sampleRate) / (2 * Math.PI * f) * Math.sqrt(f / 440) : 0;
    } else {
      // Tines (kalimba, music box): overtones that are NOT whole-number multiples,
      // each with its own ring time. p.modes = [ratio, ring time, amp, extra amp when hit hard]
      p.modes.forEach(([ratio, tau0], i) => {
        const tau = i ? tau0 : Math.max(0.3, Math.min(tau0, tau0 - f / 1800));
        const w = (2 * Math.PI * f * ratio) / sampleRate;
        const m = v.modes[i] || (v.modes[i] = { re: 0, im: 0, cw: 1, sw: 0, r: 0, alive: false });
        m.cw = Math.cos(w); m.sw = Math.sin(w); m.r = Math.exp(-1 / (tau * sampleRate));
        m.alive = f * ratio < sampleRate / 2.2;
      });
      v.buzzGain = p.buzz ? (p.buzz * sampleRate) / (2 * Math.PI * f) * Math.sqrt(f / 440) : 0;
    }
  }

  // Finish a damped retune now: clear the old vibration and jump to the new note
  settleRetune(v: Voice) {
    if (v.retuneTo == null) return;
    v.buf.fill(0); if (v.buf2) v.buf2.fill(0);
    for (const m of v.modes) { m.re = 0; m.im = 0; }
    v.yPrev = v.yPrev2 = 0;
    this.setFreq(v, v.retuneTo, false);
    v.retuneTo = null; v.fadeOut = 0;
  }

  pluck(v: Voice, pos: number, vel: number) {
    this.settleRetune(v); // plucked mid-damp: start cleanly on the new note
    const p = v.p, A = 0.3 + 0.5 * vel;
    v.lastPluck = this.t; v.muted = false;
    // Pick or hammer noise right at the start (each instrument has its own amount)
    if (v.kind === "wind") { // a new breath: chiff and scoop again; a note already sounding just carries on (a slur)
      v.level = 0.35 + 0.65 * vel;
      v.click = v.amp < 0.02 ? 1 : 0.35; // a fresh breath has a clear chiff; a slur hardly any
      if (v.amp < 0.02) { v.wf = v.freq; v.vibPh = 0; }
      return;
    }
    if (p.click) { v.noiseN = Math.floor(sampleRate * 0.006); v.noiseAmp = p.click * A; }
    if (v.kind === "modal") {
      v.modes.forEach((m, i) => { const [, , a, b] = p.modes[i]; m.re *= 0.3; m.im *= 0.3; if (m.alive) m.re += A * 0.6 * (a + b * vel); });
      v.noiseN = Math.floor(sampleRate * 0.004); v.noiseAmp = (p.click ?? 0.25 * vel) * A;
      v.env = 0; v.gPrev = 0; v.click = 0;
      return;
    }
    const N = Math.min(MASK - 8, Math.round(v.D + p.bright));
    const at = p.posMap ? p.posMap[0] + pos * p.posMap[1] : pos;
    const noise = p.noise[0] + p.noise[1] * vel;
    const ex = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      const u = k / N;
      // A plucked string starts as a triangle; a hammered one as a narrow bump where it was struck
      const shape = p.hammer ? (Math.abs(u - at) < 0.07 ? 0.5 * (1 + Math.cos((Math.PI * (u - at)) / 0.07)) : 0)
                             : u < at ? u / at : (1 - u) / (1 - at);
      ex[k] = (1 - noise) * shape + noise * (Math.random() * 2 - 1);
    }
    for (let pass = 0; pass < (p.smooth || 0); pass++)
      for (let k = 0; k < N; k++) ex[k] = (ex[(k + N - 1) % N] + ex[k] + ex[(k + 1) % N]) / 3;
    let mean = 0, peak = 1e-6;
    for (let k = 0; k < N; k++) mean += ex[k];
    mean /= N;
    for (let k = 0; k < N; k++) { ex[k] -= mean; peak = Math.max(peak, Math.abs(ex[k])); }
    // Damp what was ringing (a finger stops the old vibration), then lay the new shape
    // into the stretch of the loop that is about to be read.
    const B = v.buf;
    for (let i = 0; i <= MASK; i++) B[i] *= 0.25;
    for (let k = 0; k < N; k++) B[(v.w - N + k) & MASK] += (ex[k] / peak) * A;
    if (v.buf2) {
      const B2 = v.buf2, N2 = Math.min(MASK - 8, Math.round(v.D2 + p.bright));
      for (let i = 0; i <= MASK; i++) B2[i] *= 0.25;
      for (let k = 0; k < N2; k++) B2[(v.w - N2 + k) & MASK] += (ex[Math.floor((k * N) / N2)] / peak) * A;
    }
    v.env = 0; v.gPrev = 0; v.click = 0;
    // Twang: a hard pluck stretches the string, so the note starts sharp and settles
    if (p.twang) {
      const k = Math.pow(2, -(p.twang * (0.5 + vel)) / 1200);
      v.D = v.targetD * k; if (v.buf2) v.D2 = v.targetD2 * k;
    }
  }

  // One sample of a blown pipe. The note sounds while held (or for tapMs after a quick
  // touch), swells in over attackMs and dies away over releaseMs. Each breath starts with a
  // little chiff of air and a scoop up from just below the note; held notes grow vibrato.
  wind(v: Voice, p: VoiceParams) {
    const age = this.t - v.lastPluck, sr = sampleRate;
    const on = !v.muted && (v.held || age < sr * (p.tapMs || 180) / 1000);
    const k = 1 - Math.exp(-1 / (sr * ((on ? p.attackMs || 50 : p.releaseMs || 160) / 1000) * 0.35));
    v.amp += ((on ? v.level : 0) - v.amp) * k;
    if (v.amp < 1e-5 && !on) { v.amp = 0; return 0; }
    v.wf += (v.freq - v.wf) * 0.0025;                                      // slides between notes (bends, slurs)
    const secs = age / sr, vib = (p.vib || 0) * Math.min(1, Math.max(0, (secs - 0.3) / 0.6));
    v.vibPh += 5.3 / sr; if (v.vibPh > 1) v.vibPh -= 1;
    const cents = -(p.scoop || 0) * Math.exp(-secs / 0.035) + vib * Math.sin(2 * Math.PI * v.vibPh);
    const f = v.wf * Math.pow(2, cents / 1200);
    v.ph += f / sr; if (v.ph >= 1) v.ph -= 1;
    let tone = 0;
    const H = p.harm || [1], w = 2 * Math.PI * v.ph;
    for (let h = 0; h < H.length; h++) if (f * (h + 1) < sr / 2.4) tone += H[h] * Math.sin(w * (h + 1));
    // Breath: white noise through a resonant band-pass that follows the note (Chamberlin state-variable filter)
    const n = Math.random() * 2 - 1, fc = Math.min(sr / 7, Math.max(400, f * (p.band || 2)));
    const f1 = 2 * Math.sin(Math.PI * fc / sr);
    v.sLow += f1 * v.sBand;
    const high = n - v.sLow - 0.6 * v.sBand;
    v.sBand += f1 * high;
    const breath = (p.breath || 0) * (v.sBand * 0.5 + high * 0.08);
    const chiff = (p.chiff || 0) * n * Math.exp(-secs / 0.025) * v.click * v.level;
    // A soft breath is airier than a strong one
    return v.amp * (tone * 0.55 + breath * (1.3 - 0.6 * v.level)) + chiff;
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const n = outputs[0][0].length, list = this.list;
    const recent = 3 * sampleRate, envK = Math.exp(-1 / (sampleRate * 0.03));
    const soft = Math.exp((-2 * Math.PI * 3500) / sampleRate);
    for (let i = 0; i < n; i++) {
      let bridgeNext = 0;
      for (let j = 0; j < list.length; j++) {
        const v = list[j], p = v.p;
        const driving = this.t - v.lastPluck < recent;
        let y;
        if (v.kind === "ks") {
          if (v.D !== v.targetD) v.D += (v.targetD - v.D) * (p.glide || 0.0015); // glide for bends and twang
          const B = v.buf, rp = v.w - v.D, i0 = Math.floor(rp), fr = rp - i0;
          const a = B[i0 & MASK];
          y = a + (B[(i0 + 1) & MASK] - a) * fr;
          const lp = (1 - p.bright) * y + p.bright * v.yPrev;
          v.yPrev = y;
          // Strings that were not just plucked pick up a little of the others (sympathy).
          // Only one direction, so there is no feedback loop.
          const inp = driving ? 0 : p.sympathy * this.bridge;
          B[v.w] = lp * (v.muted ? 0.9 : v.decay) + inp;
          if (v.buf2) { // the second string of the pair
            if (v.D2 !== v.targetD2) v.D2 += (v.targetD2 - v.D2) * (p.glide || 0.0015);
            const B2 = v.buf2, r2 = v.w - v.D2, j0 = Math.floor(r2), f2 = r2 - j0, a2 = B2[j0 & MASK];
            const y2 = a2 + (B2[(j0 + 1) & MASK] - a2) * f2;
            B2[v.w] = ((1 - p.bright) * y2 + p.bright * v.yPrev2) * (v.muted ? 0.9 : v.decay) + inp;
            v.yPrev2 = y2;
            y = (y + y2) * 0.5;
          }
          v.w = (v.w + 1) & MASK;
          if (driving) bridgeNext += y;
          if (p.buzz) {
            // Jawari bridge: the part of the wave above the graze point, sharpened into clicks
            v.env = Math.max(Math.abs(y), v.env * envK);
            const graze = Math.max(0, y - 0.35 * v.env);
            v.click = soft * v.click + (1 - soft) * (graze - v.gPrev);
            v.gPrev = graze;
            // the buzz fades in over buzzRamp seconds: instantly on a sitar, a slow bloom on a tanpura
            y = Math.tanh(y + v.buzzGain * v.click * Math.min(1, (this.t - v.lastPluck) / (sampleRate * (p.buzzRamp || 0.025))));
          }
          if (v.noiseN > 0) { y += (Math.random() * 2 - 1) * v.noiseAmp; v.noiseAmp *= 0.9985; v.noiseN--; }
          if (p.attackMs) y *= Math.min(1, (this.t - v.lastPluck) / (sampleRate * p.attackMs / 1000)); // soft fingertip
        } else if (v.kind === "wind") {
          y = this.wind(v, p);
        } else {
          y = 0;
          const damp = v.muted ? 0.9995 : 1;
          for (const m of v.modes) {
            const re = m.r * damp * (m.re * m.cw - m.im * m.sw);
            m.im = m.r * damp * (m.re * m.sw + m.im * m.cw);
            m.re = re;
            y += m.im;
          }
          if (v.noiseN > 0) { y += (Math.random() * 2 - 1) * v.noiseAmp; v.noiseAmp *= 0.9983; v.noiseN--; }
          if (p.attackMs) y *= Math.min(1, (this.t - v.lastPluck) / (sampleRate * p.attackMs / 1000)); // soft thumb
          if (p.buzz) { // a loose rattle against the tines
            v.env = Math.max(Math.abs(y), v.env * envK);
            const graze = Math.max(0, y - 0.5 * v.env);
            v.click = soft * v.click + (1 - soft) * (graze - v.gPrev); v.gPrev = graze;
            y += v.buzzGain * v.click * 0.5;
          }
        }
        if (v.fadeOut > 0) { // damped retune: fade out over 12 ms, no pitch slide, then jump
          y *= v.fadeOut;
          v.fadeOut -= 1 / (sampleRate * 0.012);
          if (v.fadeOut <= 0) this.settleRetune(v);
        }
        const o = y * p.gain, out = outputs[p.bus];
        out[0][i] += o * v.panL;
        out[1][i] += o * v.panR;
      }
      this.bridge = bridgeNext;
      this.t++;
    }
    return true;
  }
}
registerProcessor("strings-engine", StringsEngine);
