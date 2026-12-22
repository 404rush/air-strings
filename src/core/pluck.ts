import { clamp, dist } from "./util";
import { INSTRUMENTS, playString } from "../audio/engine";
import { soundFreq, strings } from "./strings";
import { recordPluck } from "../audio/looper";
import { spawnSparks } from "../draw/sparks";
import { shakeSand } from "../draw/sand";
import { heldBy, holdString, releaseString, sustains, touchHold } from "./hold";
import { midiNoteOn } from "../audio/midi-out";
import { learn, learnPluck } from "../features/learn";
import { study, studyPluck } from "../features/study";
import { stats } from "./frame";
import { eggNote } from "../ui/eggs";
import { coachEvent } from "../ui/dock";
import type { GString, Pt } from "../types";

// ---------- plucking ----------

export function pluck(s: GString, t: number, vel: number, who: string, record = true) {
  const now = performance.now();
  if (s.last[who] && now - s.last[who] < 60) return; // a backstop; side tracking already ignores jitter
  s.last[who] = now;
  stats.plucks++;
  s.t0 = now / 1000;
  const [t0, t1] = vibratingSpan(s);
  s.pos = clamp((t - t0) / (t1 - t0), 0.05, 0.95);
  s.amp = (8 + 22 * vel) * INSTRUMENTS[s.inst].amp;
  // Fourier modes of a string pulled into a triangle at the pluck point
  const p = s.pos;
  s.modes = [];
  for (let n = 1; n <= 6; n++) s.modes.push((2 * Math.sin(n * Math.PI * p)) / (n * n * Math.PI * Math.PI * p * (1 - p)));
  playString(s, s.pos, vel);
  midiNoteOn(s, vel);
  if (who === "mouse" || who.startsWith("hand")) coachEvent("pluck");
  if (buzz.on && (who === "mouse" || who.startsWith("hand")) && now - buzz.last > 35) { buzz.last = now; navigator.vibrate?.(12); }
  shakeSand(soundFreq(s), vel, clamp(1.6 / INSTRUMENTS[s.inst].visDecay, 0.5, 3)); // the plate hums as long as the string rings
  const hit = { x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t };
  spawnSparks(hit.x, hit.y, s.hue, vel);
  if (record) { recordPluck(s, t, vel); if (learn.active) learnPluck(s); if (study.active) studyPluck(s, vel, who); }
  if (!study.active && !learn.active) eggNote(s, who);
}

// Phones can buzz on each pluck: the nearest thing to feeling a string that a screen has.
// On by default where there's a touch screen and a vibration motor.
export const buzz = { on: !!navigator.vibrate && matchMedia("(pointer: coarse)").matches, last: 0 };
// A pluck needs the fingertip to clearly pass from one side of the string to the other:
// it must be at least SIDE_BAND px away on each side. Hovering on the line, or a shaky
// hand right after pulling a string, never counts (that used to fire many noisy
// replucks a second: the "TV static"). Each fingertip remembers its own side of each
// string; the ends of the string (the pegs) don't play.
const SIDE_BAND = 6;
// Wind instruments: after playing a string, the note holds while the fingertip stays this close
const HOLD_BAND = 34;
export const sides = new Map<string, number>(); // "pointer|string id" -> -1 or 1
export function tryPluck(p1: Pt | undefined, p2: Pt & { t?: number }, dt: number, who: string, finger = "") {
  if (!p2) return;
  const speed = p1 && dt > 0 ? dist(p1, p2) / dt : 0;
  for (const s of strings) {
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, L2 = dx * dx + dy * dy || 1, L = Math.sqrt(L2);
    const holder = `${who}${finger}`, key = `${holder}|${s.id}`;
    const t = ((p2.x - s.a.x) * dx + (p2.y - s.a.y) * dy) / L2;
    if (t < 0.03 || t > 0.97) { sides.delete(key); if (heldBy(s, holder)) releaseString(s, holder); continue; } // past the ends: start fresh
    const d = ((p2.x - s.a.x) * dy - (p2.y - s.a.y) * dx) / L;  // signed distance from the string
    if (heldBy(s, holder)) { if (Math.abs(d) > HOLD_BAND) releaseString(s, holder); else touchHold(s, holder); } // a wind note lasts while you stay
    if (Math.abs(d) < SIDE_BAND) continue;                       // on the string: wait to see where it leaves
    const side = d > 0 ? 1 : -1, prev = sides.get(key);
    sides.set(key, side);
    if (prev !== undefined && prev !== side) {
      pluck(s, clamp(t, 0.06, 0.94), clamp(speed / 1600, 0.15, 1), who);
      if (sustains(s)) holdString(s, holder);
    }
  }
}

// Which stretch of the string vibrates: all of it, or the longer side of a fret
export function vibratingSpan(s: GString) {
  if (!s.fret) return [0, 1];
  return s.fret.t >= 0.5 ? [0, s.fret.t] : [s.fret.t, 1];
}
