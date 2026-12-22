import { fromStage, lastView, toStage } from "./stage";
import { dist } from "./util";
import { lengthToFreq } from "./music";
import { currentInst, engine, engineString, INSTRUMENTS, sendToEngine, stopVoice, usesEngine } from "../audio/engine";
import { sides } from "./pluck";
import { midiBend, midiNoteOff } from "../audio/midi-out";
import { pushHistory } from "../ui/controls";
import type { GString, Pt, StringData } from "../types";

// ---------- strings ----------

export const strings: GString[] = [];
const MAX_STRINGS = 24;
let hueCounter = 0;

let nextStringId = 1;
export function retune(s: GString, damped = false) {
  s.len = dist(s.a, s.b);
  const before = s.freq;
  s.freq = lengthToFreq(s.len) * INSTRUMENTS[s.inst].octave;
  s.fv = Math.min(30, 6 + s.freq / 55);
  // A string jumping to a different note (a chord change) is damped and retuned, never slid:
  // sliding a ringing string a tone or more sounds like tearing
  if (damped && Math.abs((before || 0) - s.freq) > 0.5) {
    midiNoteOff(s);
    if (usesEngine(s)) { sendToEngine({ type: "retune", id: s.id, freq: s.freq }); return true; }
    stopVoice(s); return true;
  }
  if (!damped) sendPitch(s);
  return false;
}
// The pitch the string actually sounds at: its open pitch, or higher when fretted
// A string pulled sideways (mouse or touch) is stretched, so it sounds a little sharp
export const soundFreq = (s: GString) => (s.fret ? s.fret.freq : s.freq) * (s.bend || 1);
export function sendPitch(s: GString) {
  midiBend(s);
  if (usesEngine(s)) sendToEngine({ type: "freq", id: s.id, freq: soundFreq(s) });
  else if (s.voice?.src?.bend) s.voice.src.bend(soundFreq(s));
}
// Each instrument has its own colour; neighbouring strings get small shade shifts
export const shadeFor = (inst: string) => (INSTRUMENTS[inst].hue + ((hueCounter++ % 3) - 1) * 14 + 360) % 360;
export function addString(a: Pt, b: Pt, hue?: number, save = true, inst = currentInst) {
  const s: GString = {
    a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, inst,
    hue: hue ?? shadeFor(inst),
    len: 0, freq: 0, fv: 0, // set by retune below
    t0: 0, amp: 0, pos: 0.5, modes: [], last: {}, voice: null, id: nextStringId++,
  };
  retune(s);
  strings.push(s);
  engineString(s);
  if (save) pushHistory({ kind: "add", s });
  if (strings.length > MAX_STRINGS) removeString(strings[0], false);
  if (save) saveLayout();
  return s;
}
export function removeString(s: GString, save = true) {
  const i = strings.indexOf(s);
  if (i < 0) return;
  stopVoice(s);
  if (engine) sendToEngine({ type: "remove", id: s.id });
  for (const k of sides.keys()) if (k.endsWith(`|${s.id}`)) sides.delete(k);
  strings.splice(i, 1);
  if (save) saveLayout();
}

// ---------- saved layout ----------
// v2 stores stage units. v1 (pixels) is converted once, assuming this window's size.
const STORE_KEY = "airStrings.layout.v2", OLD_STORE_KEY = "airStrings.layout.v1";
const r1 = (n: number) => Math.round(n * 10) / 10;
export function layoutData() {
  return strings.filter((s) => !s.intro).map((s) => {
    const a = toStage(s.a), b = toStage(s.b);
    return { a: { x: r1(a.x), y: r1(a.y) }, b: { x: r1(b.x), y: r1(b.y) }, hue: Math.round(s.hue), inst: s.inst };
  });
}
export function saveLayout() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ v: 2, strings: layoutData() })); } catch {}
}
export function addFromData(list: StringData[]) {
  for (const d of list) {
    const inst = INSTRUMENTS[d.inst] ? d.inst : "harp";
    addString(fromStage(d.a), fromStage(d.b), d.inst ? d.hue : undefined, false, inst);
  }
}
// Returns true on a first visit (nothing saved yet), so the intro can string a harp
export function loadLayout() {
  let raw: string | null = null, old: string | null = null;
  try { raw = localStorage.getItem(STORE_KEY); old = localStorage.getItem(OLD_STORE_KEY); } catch {}
  try {
    if (raw !== null) { addFromData(JSON.parse(raw).strings || []); return false; }
    if (old !== null) {
      addFromData(JSON.parse(old).map((d: StringData) => ({ ...d, a: toStage(d.a), b: toStage(d.b) })));
      saveLayout();
      localStorage.removeItem(OLD_STORE_KEY);
      return false;
    }
  } catch {}
  return true;
}

// Runs once at startup, in page order (main.ts calls it)
export function initStrings() {
  // Keep every string in place on the stage when the window changes size
  addEventListener("resize", () => {
    for (const s of strings) { s.a = fromStage(toStage(s.a, lastView)); s.b = fromStage(toStage(s.b, lastView)); retune(s); }
  });
}
