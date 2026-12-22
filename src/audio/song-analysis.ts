// ﹏𓊝﹏ Listening to a song you load: its tempo and where the beats fall, where the kicks
// are, its key, how far its tuning is from A440, and (if asked) a backing track with the
// melody taken out. Pure number crunching: it runs in a worker (workers/song-worker.ts),
// or on the page if workers aren't available. Nothing here leaves the device.
//
// How the melody comes out: a spectrogram splits into what is steady in time (notes:
// melody, chords, pads) and what is steady across frequency (hits: drums), by taking
// medians along each direction (harmonic/percussive separation, Fitzgerald 2010). The
// backing keeps the hits, plus the notes below ~250 Hz (bass, 808). It works best on
// beat-driven music; chords and pads leave along with the melody.

export interface SongAnalysis {
  dur: number;                 // seconds
  bpm: number; beat0: number;  // a beat falls at beat0 + n * 60 / bpm (seconds)
  kicks: number[];             // seconds
  root: number; scale: string; keyConf: number; // the home note (0 = C), the mode it uses, how sure (0..1)
  cents: number;               // tuning, relative to A440
  drift: number;               // how far the beats wander over the song (seconds, 10th to 90th percentile of each stretch's place)
  tempos: number[];            // the tempo inside each 16 s stretch
  local: { t: number; bpm: number; beat: number }[]; // each stretch's middle, its tempo, and a beat in it: songs that move are followed with these
  steady: boolean;             // the grid holds for the whole song (a fixed-tempo production)
  beatSure: boolean;           // there were enough clear kicks to check the grid at all
  shifts: [number, number][];  // [time, where the beats really fall relative to the grid there], every 8 s
  kickFit: number;             // share of kicks on the grid's eighth notes (0..1)
  bg: Float32Array[] | null;   // the backing, one array per channel, same rate as the input
}
export type Progress = (stage: string, frac: number) => void;

// ---------- FFT (radix 2, in place) ----------
function fftPlan(n: number) {
  const rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0, j = 0; i < n; i++) {
    rev[i] = j;
    let bit = n >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j |= bit;
  }
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = -Math.sin((2 * Math.PI * i) / n); }
  return (re: Float64Array, im: Float64Array, inverse = false) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    const sg = inverse ? -1 : 1;
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let k = 0; k < half; k++) {
          const wr = cos[k * step], wi = sg * sin[k * step], a = i + k, b = a + half;
          const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  };
}
const sqrtHann = (n: number) => Float64Array.from({ length: n }, (_, i) => Math.sqrt(0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)));

// Median of a sliding window (w odd) along one line of a 2-D array, edges held
function slidingMedian(get: (i: number) => number, len: number, w: number, put: (i: number, v: number) => void) {
  const h = w >> 1, win = new Float64Array(w);
  const at = (i: number) => get(i < 0 ? 0 : i >= len ? len - 1 : i);
  for (let j = 0; j < w; j++) win[j] = at(j - h);
  win.sort();
  for (let i = 0; i < len; i++) {
    put(i, win[h]);
    const out = at(i - h), inn = at(i + h + 1);
    let p = 0; while (p < w - 1 && win[p] !== out) p++;    // take the leaving value out...
    while (p > 0 && win[p - 1] > inn) { win[p] = win[p - 1]; p--; }        // ...and slide the new one in
    while (p < w - 1 && win[p + 1] < inn) { win[p] = win[p + 1]; p++; }
    win[p] = inn;
  }
}

export function analyse(ch: Float32Array[], sr: number, separate: boolean, progress: Progress = () => {}): SongAnalysis {
  const len = ch[0].length, dur = len / sr;
  // ---- a mono copy at half rate: frames of 1024 at sr/2 line up with frames of 2048 at sr ----
  const half = Math.floor(len / 2), mono = new Float32Array(half);
  for (const c of ch) for (let i = 0; i < half; i++) mono[i] += (c[2 * i] + c[2 * i + 1]) * 0.5 / ch.length;
  const N = 1024, HOP = 512, K = N / 2 + 1, rate = sr / 2, frames = Math.max(1, Math.floor((half - N) / HOP) + 1);
  const fft = fftPlan(N), win = sqrtHann(N), re = new Float64Array(N), im = new Float64Array(N);
  // The spectrogram is only needed to make the two parts, so it lives in here and is freed after
  const [Hm, Pm] = ((): [Float32Array, Float32Array] => {
    const harm = new Float32Array(frames * K), perc = new Float32Array(frames * K);
    const S = new Float32Array(frames * K);
    for (let f = 0; f < frames; f++) {
      for (let i = 0; i < N; i++) { re[i] = mono[f * HOP + i] * win[i]; im[i] = 0; }
      fft(re, im);
      for (let k = 0; k < K; k++) S[f * K + k] = Math.hypot(re[k], im[k]);
      if (f % 500 === 0) progress("Listening", 0.15 * f / frames);
    }
    // ---- harmonic (steady in time) and percussive (steady across frequency) parts ----
    for (let k = 0; k < K; k++) slidingMedian((f) => S[f * K + k], frames, 17, (f, v) => (harm[f * K + k] = v));
    progress("Listening", 0.3);
    for (let f = 0; f < frames; f++) slidingMedian((k) => S[f * K + k], K, 17, (k, v) => (perc[f * K + k] = v));
    return [harm, perc];
  })();
  progress("Finding the beat", 0.4);

  // ---- onsets: how much the percussive part grows from one frame to the next ----
  const fr = rate / HOP, onset = new Float64Array(frames), low = new Float64Array(frames);
  const kLow = Math.max(2, Math.round(150 / (rate / N)));
  for (let f = 1; f < frames; f++) {
    let s = 0;
    for (let k = 1; k < K; k++) { const d = Math.log1p(10 * Pm[f * K + k]) - Math.log1p(10 * Pm[(f - 1) * K + k]); if (d > 0) s += d; }
    onset[f] = s;
    let e = 0; for (let k = 1; k <= kLow; k++) e += Pm[f * K + k];
    low[f] = e;
  }
  const avg = (x: Float64Array, f: number, r: number) => { let s = 0, n = 0; for (let j = Math.max(0, f - r); j <= Math.min(x.length - 1, f + r); j++) { s += x[j]; n++; } return s / n; };
  const env = onset.map((v, f) => Math.max(0, v - avg(onset, f, 16)));
  const envAt = (t: number) => { const i = Math.floor(t), u = t - i; return i < 0 || i + 1 >= frames ? 0 : env[i] * (1 - u) + env[i + 1] * u; };
  // Score a tempo: the average onset strength on its beats, at the best phase
  const score = (bpm: number) => {
    const per = (60 * fr) / bpm;
    let best = 0, bestPh = 0;
    for (let ph = 0; ph < per; ph += 0.5) {
      let s = 0, n = 0;
      for (let t = ph; t < frames - 1; t += per) { s += envAt(t); n++; }
      if (n && s / n > best) { best = s / n; bestPh = ph; }
    }
    return [best, bestPh];
  };
  let bpm = 120, bestW = -1;
  for (let b = 60; b <= 200; b += 0.5) {
    const w = score(b)[0] * Math.exp(-0.5 * (Math.log2(b / 120) / 1.1) ** 2); // a gentle pull towards 120
    if (w > bestW) { bestW = w; bpm = b; }
  }
  for (let b = bpm - 0.5; b <= bpm + 0.5; b += 0.02) if (score(b)[0] > score(bpm)[0]) bpm = b; // fine
  // ---- kicks: peaks in the low end of the percussive part ----
  const kicks: number[] = [];
  const lowMax = Math.max(...low) || 1;
  for (let f = 2; f < frames - 2; f++) {
    let isPeak = true;
    for (let j = f - 4; j <= f + 4; j++) if (j !== f && j >= 0 && j < frames && low[j] > low[f]) { isPeak = false; break; }
    if (isPeak && low[f] > 0.35 * lowMax && low[f] > 1.6 * avg(low, f, 40)) kicks.push((f * HOP + N / 2) / rate);
  }
  // Half or double? The faster one is the real pulse if the beat in between is as strong as the
  // beat itself, or if plenty of kicks land between the slower beats (a melody that moves every
  // other beat can make the slow pulse look stronger, but the kick drum says where the beat is)
  const onGrid = (b: number) => { // most kicks within 25 ms of one grid of this tempo
    const p = 60 / b; let best = 0;
    for (let ph = 0; ph < p; ph += 0.004) { let n = 0; for (const k of kicks) { const d = (((k - ph) % p) + p) % p; if (Math.min(d, p - d) < 0.025) n++; } best = Math.max(best, n); }
    return best;
  };
  if (bpm * 2 <= 200 && (score(bpm * 2)[0] > 0.8 * score(bpm)[0] || (kicks.length > 16 && onGrid(bpm) < 0.7 * onGrid(bpm * 2)))) bpm *= 2;
  progress("Finding the beat", 0.5);

  // The beat grid: line it up with the kicks when there are enough of them, else with the onsets
  const per = 60 / bpm;
  let beat0 = ((score(bpm)[1] * HOP + N / 2 - HOP / 2) / rate) % per;
  if (kicks.length > 8) { // the phase most kicks agree on, within 25 ms (rolls and fills don't drag it)
    let bestN = 0, bestPh = beat0;
    for (let ph = 0; ph < per; ph += 0.002) {
      let n = 0;
      for (const k of kicks) { const d = Math.abs(((k - ph) % per + per) % per); if (Math.min(d, per - d) < 0.025) n++; }
      if (n > bestN) { bestN = n; bestPh = ph; }
    }
    if (bestN > kicks.length * 0.3) beat0 = bestPh;
  }
  // ---- does the tempo hold? ----
  // In each 8 s stretch, where the kicks sit against the grid's eighth notes. In produced music
  // nearly every stretch sits on it. A live drummer, a tempo change or a free-flowing song slides
  // off it. A stretch where the kicks don't agree within 25 ms (fills, rolls, slides) is left out.
  const e8 = per / 2, wrap = (k: number) => { let d = (((k - beat0) % e8) + e8) % e8; if (d > e8 / 2) d -= e8; return d; };
  let shifts: [number, number][] = [];
  for (let w0 = 0; w0 < dur; w0 += 8) {
    const ds = kicks.filter((k) => k >= w0 && k < w0 + 8).map(wrap);
    let best = 0, bestS = 0;
    for (let sh = -e8 / 4; sh <= e8 / 4; sh += 0.002) { const n = ds.filter((d) => Math.abs(d - sh) < 0.025).length; if (n > best) { best = n; bestS = sh; } }
    if (best >= 4 && best >= 0.5 * ds.length) { const near = ds.filter((d) => Math.abs(d - bestS) < 0.025).sort((x, y) => x - y); shifts.push([w0 + 4, near[near.length >> 1]]); }
  }
  const beatSure = shifts.length >= 3;
  const usual = shifts.map(([, d]) => d).sort((x, y) => x - y)[shifts.length >> 1] ?? 0;
  shifts = shifts.map(([t, d]) => [t, d - usual]); // where the beats sit in each stretch, against the song's usual place
  // Steady or not is judged by the tempo inside each 16 s stretch: a section with a different kick
  // sound sits at a different offset but keeps the tempo; a drummer who wanders or a tempo change doesn't
  const localTempo = (w0: number) => {
    const ks = kicks.filter((k) => k >= w0 && k < w0 + 16);
    if (ks.length < 8) return null;
    const fitAt = (b: number): [number, number] => { // most kicks on one eighth-note grid of this tempo, and where it sits
      const p = 60 / b / 2; let most = 0, at = 0;
      for (let ph = 0; ph < p; ph += 0.003) { let n = 0; for (const k of ks) { const d = (((k - ph) % p) + p) % p; if (Math.min(d, p - d) < 0.025) n++; } if (n > most) { most = n; at = ph; } }
      return [most, at];
    };
    let best = 0, bestB = bpm;
    for (let r = -0.1; r <= 0.1; r += 0.0005) { const [n] = fitAt(bpm * (1 + r)); if (n > best) { best = n; bestB = bpm * (1 + r); } }
    const [atSong] = fitAt(bpm);
    if (best < 6 || best < 0.5 * ks.length) return null;                 // too few clear kicks here to say
    const b = best >= atSong + 3 && best >= 1.2 * atSong ? bestB : bpm;  // only a clearly better fit counts as a different tempo
    // Which of the two eighth-note phases is the beat? The one more kicks land on.
    const p = 60 / b, ph8 = fitAt(b)[1];
    const onBeat = (ph: number) => ks.filter((k) => { const d = (((k - ph) % p) + p) % p; return Math.min(d, p - d) < 0.025; }).length;
    const ph = onBeat(ph8) >= onBeat(ph8 + p / 2) ? ph8 : ph8 + p / 2;
    return { t: w0 + 8, bpm: b, beat: w0 + ((((ph - w0) % p) + p) % p) }; // a beat inside this stretch
  };
  const local: { t: number; bpm: number; beat: number }[] = [];
  for (let w0 = 0; w0 + 8 < dur; w0 += 8) { const l = localTempo(w0); if (l) local.push(l); }
  const tempos = local.map((l) => l.bpm);
  const offTempo = tempos.filter((t) => Math.abs(t / bpm - 1) > 0.004).length;
  const steady = beatSure && tempos.length >= 2 && offTempo <= 0.25 * tempos.length;
  const sorted = shifts.map(([, d]) => d).sort((x, y) => x - y), pct = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const drift = sorted.length >= 3 ? pct(0.9) - pct(0.1) : 0;
  const kickFit = kicks.length ? kicks.filter((k) => Math.abs(wrap(k) - usual) < 0.03).length / kicks.length : 0;
  progress("Finding the key", 0.55);

  // ---- tuning and key, from a finer spectrum of the harmonic part ----
  const N2 = 4096, K2 = N2 / 2, fft2 = fftPlan(N2), win2 = sqrtHann(N2), re2 = new Float64Array(N2), im2 = new Float64Array(N2);
  const peaks: [number, number, number][] = []; // [frequency, strength, how much of it is a held note (0..1)]
  const stride = Math.max(1, Math.floor(half / N2 / 400)); // ~400 frames is plenty
  for (let p0 = 0; p0 + N2 <= half; p0 += N2 * stride) {
    for (let i = 0; i < N2; i++) { re2[i] = mono[p0 + i] * win2[i] * win2[i]; im2[i] = 0; }
    fft2(re2, im2);
    const mag = new Float64Array(K2);
    let mx = 0;
    for (let k = 0; k < K2; k++) { mag[k] = Math.hypot(re2[k], im2[k]); if (mag[k] > mx) mx = mag[k]; }
    for (let k = 3; k < K2 - 1; k++) {
      const fHz = (k * rate) / N2;
      if (fHz < 40 || fHz > 3500 || mag[k] < 0.08 * mx || mag[k] < mag[k - 1] || mag[k] < mag[k + 1]) continue;
      const a = Math.log(mag[k - 1] + 1e-12), b = Math.log(mag[k] + 1e-12), c = Math.log(mag[k + 1] + 1e-12);
      const d = (0.5 * (a - c)) / (a - 2 * b + c || 1e-12);
      const g = Math.min(frames - 1, Math.max(0, Math.round((p0 + N2 / 2 - N / 2) / HOP))), kc = Math.min(K - 1, Math.round(fHz / (rate / N)));
      const h2 = Hm[g * K + kc] ** 2, p2 = Pm[g * K + kc] ** 2, tonal = h2 / (h2 + p2 + 1e-12);
      peaks.push([((k + d) * rate) / N2, mag[k], tonal]);
    }
  }
  let cx = 0, cy = 0;
  // tuning: every clear peak above the bass
  for (const [f, w] of peaks) if (f > 300) { const dev = 12 * Math.log2(f / 440); const a = 2 * Math.PI * (dev - Math.round(dev)); cx += w * Math.cos(a); cy += w * Math.sin(a); }
  const cents = peaks.length ? Math.round((Math.atan2(cy, cx) / (2 * Math.PI)) * 100) : 0;
  const chroma = new Array(12).fill(0), ref = 440 * Math.pow(2, cents / 1200);
  // key: the bass counts (in beat-driven music it says the most), drums and cowbell clank count far less
  for (const [f, w, tonal] of peaks) chroma[(((Math.round(12 * Math.log2(f / ref)) + 9) % 12) + 12) % 12] += Math.sqrt(w) * tonal * tonal;
  // Which seven notes does it use? Try every major-scale set of notes, and every harmonic minor
  // set (trap and phonk lean on its raised seventh), and keep the one that holds the most of
  // the song. Then the home note: the strongest of the seven, helped by its fifth.
  // (Plain major/minor guessing would call a C Phrygian song "C minor" and hand you a D it never plays.)
  const DIATONIC = [0, 2, 4, 5, 7, 9, 11], HARMONIC = [0, 2, 3, 5, 7, 8, 11];
  const sum = (r: number, set: number[]) => set.reduce((t, d) => t + chroma[(r + d) % 12], 0);
  const sets = Array.from({ length: 12 }, (_, r) => [r, sum(r, DIATONIC)]).sort((x, y) => y[1] - x[1]);
  const harm = Array.from({ length: 12 }, (_, r) => [r, sum(r, HARMONIC)]).sort((x, y) => y[1] - x[1]);
  const useHarm = harm[0][1] > sets[0][1] * 1.02; // only when it clearly fits better
  const top = useHarm ? harm[0][0] : sets[0][0], shape = useHarm ? HARMONIC : DIATONIC;
  const inSet = (pc: number) => shape.includes((((pc - top) % 12) + 12) % 12);
  let root = top, bestT = -1;
  for (const d of shape) { const t = (top + d) % 12, sc = chroma[t] + (inSet(t + 7) ? 0.5 * chroma[(t + 7) % 12] : 0); if (sc > bestT) { bestT = sc; root = t; } }
  const MODES: Record<number, string> = { 0: "major", 2: "dorian", 4: "phrygian", 5: "lydian", 7: "mixolydian", 9: "minor", 11: "chromatic" };
  let scale = MODES[(((root - top) % 12) + 12) % 12];
  if (useHarm) { // its tonic, or the fifth above it (phrygian dominant, as in Hijaz); anything else reads from the tonic
    if ((((root - top) % 12) + 12) % 12 === 7) scale = "phrygian-dominant"; else { root = top; scale = "harmonic-minor"; }
  }
  const ranked = [...sets, ...harm].sort((x, y) => y[1] - x[1]);
  const keyConf = Math.max(0, Math.min(1, (ranked[0][1] - ranked[1][1]) / (ranked[0][1] + 1e-9) * 6));
  progress("Finding the key", 0.6);

  // ---- the backing: drums plus bass, melody out ----
  let bg: Float32Array[] | null = null;
  if (separate) {
    const NF = 2048, HOPF = 1024, fftF = fftPlan(NF), winF = sqrtHann(NF), rF = new Float64Array(NF), iF = new Float64Array(NF);
    bg = ch.map(() => new Float32Array(len));
    const binHz = sr / NF, gain = new Float64Array(NF / 2 + 1);
    for (let f = 0; f * HOPF + NF <= len; f++) {
      const g = Math.min(f, frames - 1);
      for (let k = 0; k <= NF / 2; k++) {
        if (k >= K) { gain[k] = 1; continue; } // above half the rate: cymbals and air, keep
        const h = Hm[g * K + k] ** 2, p = Pm[g * K + k] ** 2, hz = k * binHz;
        const bass = hz < 200 ? 1 : hz > 320 ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * (hz - 200)) / 120);
        gain[k] = (p + bass * h) / (h + p + 1e-12);
      }
      for (let c = 0; c < ch.length; c++) {
        const x = ch[c], y = bg[c], o = f * HOPF;
        for (let i = 0; i < NF; i++) { rF[i] = x[o + i] * winF[i]; iF[i] = 0; }
        fftF(rF, iF);
        for (let k = 0; k <= NF / 2; k++) { rF[k] *= gain[k]; iF[k] *= gain[k]; if (k && k < NF / 2) { rF[NF - k] = rF[k]; iF[NF - k] = -iF[k]; } }
        fftF(rF, iF, true);
        for (let i = 0; i < NF; i++) y[o + i] += rF[i] * winF[i];
      }
      if (f % 400 === 0) progress("Taking the melody out", 0.6 + 0.4 * (f * HOPF) / len);
    }
  }
  progress("Done", 1);
  return { dur, bpm: Math.round(bpm * 100) / 100, beat0, kicks, root, scale, keyConf, cents, drift, steady, beatSure, shifts, tempos, local, kickFit, bg };
}
