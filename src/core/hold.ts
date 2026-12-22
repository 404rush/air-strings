import { INSTRUMENTS, sendToEngine, usesEngine } from "../audio/engine";
import { holdSand } from "../draw/sand";
import type { GString } from "../types";

// ---------- held notes ----------
// Wind instruments (bansuri, shakuhachi...) have no ring of their own: a note sounds for
// as long as something holds the string. That can be a fingertip resting on it after
// plucking, the mouse button kept down, or a string key kept down. Several can hold the
// same string; it stops when the last one lets go. Plucked instruments ignore all this.

const holders = new Map<number, Set<string>>(); // string id -> who is holding it
const seen = new Map<string, number>();          // "who|id" -> when that pointer was last seen near it
export const sustains = (s: GString) => !!INSTRUMENTS[s.inst].sustain;
export const isHeld = (s: GString) => !!holders.get(s.id)?.size;
export const heldBy = (s: GString, who: string) => !!holders.get(s.id)?.has(who);
// A fingertip or the mouse still resting on the string
export function touchHold(s: GString, who: string) { seen.set(`${who}|${s.id}`, performance.now()); }
// Pointers that vanished (a hand left the camera) let go after a moment. Keys never go stale.
// still(who): the pointer is there but hasn't moved (a resting mouse sends no events)
export function sweepHolds(now: number, strs: GString[], still: (who: string) => boolean) {
  for (const id of [...holders.keys()]) if (!strs.some((s) => s.id === id)) { holders.delete(id); holdSand(false); } // removed while held
  for (const s of strs) if (holders.get(s.id)?.size) s.t0 = Math.max(s.t0, now / 1000 - 0.12); // a held note keeps the string moving
  for (const s of strs) for (const who of [...(holders.get(s.id) || [])]) {
    if (!sustains(s)) { releaseString(s, who); continue; } // switched to a plucked instrument
    if (who.startsWith("key:")) continue;
    if (still(who)) touchHold(s, who);
    else if (now - (seen.get(`${who}|${s.id}`) ?? 0) > 180) releaseString(s, who);
  }
}

export function holdString(s: GString, who: string) {
  if (!sustains(s)) return;
  let set = holders.get(s.id);
  if (!set) holders.set(s.id, (set = new Set()));
  touchHold(s, who);
  if (set.has(who)) return;
  set.add(who);
  if (set.size === 1) {
    if (usesEngine(s)) sendToEngine({ type: "hold", id: s.id, on: true });
    holdSand(true);
  }
}
export function releaseString(s: GString, who: string) {
  const set = holders.get(s.id);
  seen.delete(`${who}|${s.id}`);
  if (!set?.delete(who) || set.size) return;
  holders.delete(s.id);
  if (usesEngine(s)) sendToEngine({ type: "hold", id: s.id, on: false });
  holdSand(false);
}
