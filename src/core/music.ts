import { STAGE_W, view } from "./stage";
import { clamp } from "./util";
import type { Scale } from "../types";

// ---------- music ----------

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
// Scales and ragas, as semitones above the key note (Sa for the ragas)
export const SCALES: Record<string, Scale> = {
  pentatonic: { name: "Pentatonic major", notes: [0, 2, 4, 7, 9] },
  "minor-pentatonic": { name: "Pentatonic minor", notes: [0, 3, 5, 7, 10] },
  major: { name: "Major", notes: [0, 2, 4, 5, 7, 9, 11] },
  minor: { name: "Natural minor", notes: [0, 2, 3, 5, 7, 8, 10] },
  dorian: { name: "Dorian", notes: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { name: "Phrygian", notes: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { name: "Lydian", notes: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { name: "Mixolydian", notes: [0, 2, 4, 5, 7, 9, 10] },
  "harmonic-minor": { name: "Harmonic minor", notes: [0, 2, 3, 5, 7, 8, 11] },
  "phrygian-dominant": { name: "Phrygian dominant", notes: [0, 1, 4, 5, 7, 8, 10] },
  blues: { name: "Blues", notes: [0, 3, 5, 6, 7, 10] },
  chromatic: { name: "Chromatic (every note)", notes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  bilawal: { name: "Raga Bilawal", notes: [0, 2, 4, 5, 7, 9, 11], raga: true },
  yaman: { name: "Raga Yaman", notes: [0, 2, 4, 6, 7, 9, 11], raga: true },
  bhupali: { name: "Raga Bhupali", notes: [0, 2, 4, 7, 9], raga: true },
  bhairav: { name: "Raga Bhairav", notes: [0, 1, 4, 5, 7, 8, 11], raga: true },
  kafi: { name: "Raga Kafi", notes: [0, 2, 3, 5, 7, 9, 10], raga: true },
  bhairavi: { name: "Raga Bhairavi", notes: [0, 1, 3, 5, 7, 8, 10], raga: true },
  malkauns: { name: "Raga Malkauns", notes: [0, 3, 5, 8, 10], raga: true },
};
// Sargam names for ragas: lower case = komal (flat), Ma' = tivra (sharp)
export const SARGAM = ["Sa", "re", "Re", "ga", "Ga", "Ma", "Ma'", "Pa", "dha", "Dha", "ni", "Ni"];
export let keyRoot = 0, scaleKey = "pentatonic";
export const inScale = (m: number) => SCALES[scaleKey].notes.includes((((m - keyRoot) % 12) + 12) % 12);
export let snapToScale = true;
// Where A4 sits. 440 normally; a loaded song can move it to match its own tuning.
export let concertA = 440;
export function setConcertA(v: number) { concertA = v; return v; }
// Chord mode, like an autoharp: every string sounds a note of the chord you hold.
// Five chords per key: I IV V vi ii in major keys, i iv v VI VII in minor ones.
export const chord = {
  on: false, idx: 0,
  side: "left" as "left" | "right", // which side of the screen the chord hand is on
  handKey: null as string | null,     // the hand holding chords right now
};
export function chordSet() {
  const sc = SCALES[scaleKey].notes, minor = sc.includes(3) && !sc.includes(4);
  const t = (deg: number, m: boolean) => ({ root: (keyRoot + deg) % 12, minor: m });
  return minor ? [t(0, true), t(5, true), t(7, true), t(8, false), t(10, false)] : [t(0, false), t(5, false), t(7, false), t(9, true), t(2, true)];
}
export const chordName = (c: { root: number; minor: boolean }) => NOTE_NAMES[c.root] + (c.minor ? "m" : "");
export function snapChord(f: number) {
  const c = chordSet()[chord.idx], tones = [c.root, (c.root + (c.minor ? 3 : 4)) % 12, (c.root + 7) % 12];
  const m = 69 + 12 * Math.log2(f / concertA);
  let best = Math.round(m), bd = Infinity;
  for (let k = Math.round(m) - 6; k <= Math.round(m) + 6; k++) if (tones.includes(((k % 12) + 12) % 12) && Math.abs(k - m) < bd) { bd = Math.abs(k - m); best = k; }
  return concertA * Math.pow(2, (best - 69) / 12);
}

export const PITCH_K = 110 * 0.9 * STAGE_W; // a string 0.9 stage-widths long plays A2 (110 Hz)
export function lengthToFreq(len: number) {
  // Like a real string: frequency is inversely proportional to length (in stage units).
  let f = clamp(PITCH_K / Math.max(len / view.s, 20), 82.4, 1046.5);
  if (chord.on) f = snapChord(f);
  else if (snapToScale) f = snapFreq(f);
  return f;
}
// Nearest note of the current scale
export function snapFreq(f: number) {
  {
    const m = 69 + 12 * Math.log2(f / concertA);
    let best = Math.round(m), bestD = Infinity;
    for (let k = Math.round(m) - 3; k <= Math.round(m) + 3; k++) {
      if (inScale(k) && Math.abs(k - m) < bestD) { bestD = Math.abs(k - m); best = k; }
    }
    f = concertA * Math.pow(2, (best - 69) / 12);
  }
  return f;
}
export function noteName(f: number) {
  const m = Math.round(69 + 12 * Math.log2(f / concertA));
  if (SCALES[scaleKey].raga) return SARGAM[(((m - keyRoot) % 12) + 12) % 12];
  return NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
}

// Other modules change these through setters (imports are read-only)
export function setKeyRoot(v: typeof keyRoot) { keyRoot = v; return v; }
export function setScaleKey(v: typeof scaleKey) { scaleKey = v; return v; }
export function setSnapToScale(v: typeof snapToScale) { snapToScale = v; return v; }
