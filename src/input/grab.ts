import { $ } from "../core/dom";
import { W } from "../core/stage";
import { clamp, dist } from "../core/util";
import { removeString, retune, saveLayout, strings } from "../core/strings";
import { notice404, noticeA440 } from "../ui/eggs";
import type { End, Grab, GString, Hand, Pt } from "../types";

// ---------- grabbing string ends ----------

const GRAB_RADIUS = 34; // for the mouse, which is precise
// A hand is not: pinching moves the point between thumb and index 30 to 60 px from where
// the fingertip was aiming, so a hand's reach grows with the hand's size on screen.
export const handReach = (h: Hand) => clamp(0.5 * (h.size || 100), 40, 90);
export const trash = () => ({ x: W - 74, y: $("camPill").hidden ? 78 : 112, r: 44 }); // below the camera light
export const grabs = new Set<Grab>(); // every active grab, from hands or the mouse
export const isHeld = (s: GString, end: string) => { for (const gr of grabs) if (gr.s === s && gr.end === end) return true; return false; };

export function nearestEnd(p: Pt, radius = GRAB_RADIUS) {
  let best: { s: GString; end: End } | null = null, bd = radius;
  for (const s of strings) for (const end of ["a", "b"] as const) {
    if (isHeld(s, end)) continue;
    const d = dist(p, s[end]);
    if (d < bd) { bd = d; best = { s, end }; }
  }
  return best;
}
// The peg keeps its place relative to the pinch, then glides under it: no jump on pick-up
export function startGrab(p: Pt, target = nearestEnd(p)) {
  if (!target || !strings.includes(target.s) || isHeld(target.s, target.end)) return null;
  const e = target.s[target.end];
  const gr = { s: target.s, end: target.end, off: { x: e.x - p.x, y: e.y - p.y }, t0: performance.now() };
  grabs.add(gr);
  return gr;
}
export function moveGrab(gr: Grab, p: Pt & { t?: number }) {
  gr.off.x *= 0.78; gr.off.y *= 0.78;
  gr.s[gr.end] = { x: p.x + gr.off.x, y: p.y + gr.off.y };
  retune(gr.s);
}
export function overTrash(gr: Grab) { const t = trash(); return dist(gr.s[gr.end], t) < t.r; }
export function releaseGrab(gr: Grab) {
  grabs.delete(gr);
  if (!strings.includes(gr.s)) return;
  if (overTrash(gr)) { removeString(gr.s); notice404(); }
  else if (gr.s.len < 40) removeString(gr.s);
  else { saveLayout(); noticeA440(gr.s); }
}
