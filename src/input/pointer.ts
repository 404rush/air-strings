import { canvas } from "../core/stage";
import { clamp, dist, segDist } from "../core/util";
import { initAudio } from "../audio/engine";
import { sendPitch, strings } from "../core/strings";
import { pluck, sides, tryPluck } from "../core/pluck";
import { moveGrab, releaseGrab, startGrab } from "./grab";
import { FRET_AWAY, FRET_NEAR, newStringFrom, releaseFret, releaseFretsOf, setFret, tOnString } from "./gestures";
import type { Bend, Grab, GString, Pt } from "../types";

// ---------- mouse / touch (handy for testing without a camera) ----------

export let mouse: (Pt & { t: number }) | null = null, mouseDraft: { a: Pt; b: Pt } | null = null, mouseGrab: Grab | null = null, mouseBend: Bend | null = null;
// Press on a string (not a peg) and pull it to one side: it goes sharp, up to a tone.
// Let go and it plucks, harder the further it was pulled.
const BEND_NEAR = 12, BEND_MAX_SEMI = 2;
function startBend(p: Pt) {
  let best: GString | null = null, bd = BEND_NEAR;
  for (const s of strings) {
    const d = segDist(p, s.a, s.b), t = tOnString(p, s);
    if (d < bd && t > 0.06 && t < 0.94) { bd = d; best = s; }
  }
  if (!best) return null;
  best.pull = { t: tOnString(p, best), d: 0 };
  return { s: best, from: { x: p.x, y: p.y } };
}
function moveBend(b: Bend, p: Pt & { t?: number }) {
  const s = b.s;
  if (!strings.includes(s)) { endBend(b, false); mouseBend = null; return; }
  const L = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1;
  const nx = -(s.b.y - s.a.y) / L, ny = (s.b.x - s.a.x) / L;
  const reach = Math.max(40, 0.18 * L);
  const d = clamp((p.x - b.from.x) * nx + (p.y - b.from.y) * ny, -reach, reach);
  if (!s.pull) return;
  s.pull.d = d;
  const u = Math.abs(d) / reach;
  s.bend = Math.pow(2, (BEND_MAX_SEMI * u * u) / 12); // tension rises with the square of the pull
  sendPitch(s);
}
function endBend(b: Bend, play = true) {
  const s = b.s, pull = s.pull;
  s.pull = null; s.bend = 1;
  if (!strings.includes(s)) return;
  sendPitch(s);
  const L = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) || 1, reach = Math.max(40, 0.18 * L);
  const u = pull ? Math.abs(pull.d) / reach : 0;
  if (play && pull && u > 0.08) { initAudio(); s.last.mouse = 0; pluck(s, pull.t, clamp(0.25 + 0.75 * u, 0, 1), "mouse"); }
}
export const dropBend = () => { if (mouseBend) endBend(mouseBend, false); mouseBend = null; };
function mouseFret(p: Pt & { t?: number }) {
  const held = strings.find((s) => s.fret && s.fret.owner === "mouse");
  if (held) {
    if (segDist(p, held.a, held.b) > FRET_AWAY) releaseFret(held);
    else return setFret(held, tOnString(p, held), "mouse");
  }
  for (const s of strings) if (!s.fret && segDist(p, s.a, s.b) < FRET_NEAR) return setFret(s, tOnString(p, s), "mouse");
}
const forgetMouseSides = () => { for (const k of sides.keys()) if (k.startsWith("mouse")) sides.delete(k); };

// Other modules change these through setters (imports are read-only)
export function setMouseDraft(v: typeof mouseDraft) { mouseDraft = v; return v; }
export function setMouseGrab(v: typeof mouseGrab) { mouseGrab = v; return v; }

// Runs once at startup, in page order (main.ts calls it)
export function initPointer() {
  addEventListener("keyup", (e) => { if (e.key === "Shift") releaseFretsOf("mouse"); });
  canvas.addEventListener("pointerdown", (e) => {
    forgetMouseSides(); // dragging moves the cursor without playing, so start fresh
    try { canvas.setPointerCapture(e.pointerId); } catch {} // keep the drag even if the pointer leaves the window
    const p = { x: e.clientX, y: e.clientY };
    mouseGrab = startGrab(p);
    if (!mouseGrab) mouseBend = startBend(p);
    if (!mouseGrab && !mouseBend) mouseDraft = { a: p, b: p };
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (mouseGrab) moveGrab(mouseGrab, p);
    else if (mouseBend) moveBend(mouseBend, p);
    else if (mouseDraft) mouseDraft.b = p;
    else if (e.shiftKey) mouseFret(p); // hold Shift and slide along a ringing string to bend it
    else if (mouse) tryPluck(mouse, p, (p.t - mouse.t) / 1000, "mouse");
    mouse = p;
  });
  addEventListener("pointerup", () => {
    if (mouseGrab) releaseGrab(mouseGrab);
    else if (mouseBend) endBend(mouseBend);
    else if (mouseDraft && dist(mouseDraft.a, mouseDraft.b) > 60) newStringFrom(mouseDraft.a, mouseDraft.b);
    mouseGrab = null; mouseDraft = null; mouse = null; mouseBend = null;
    forgetMouseSides();
  });
  canvas.addEventListener("pointerleave", () => { if (!mouseGrab && !mouseDraft && !mouseBend) mouse = null; });
  addEventListener("pointercancel", () => { if (mouseGrab) releaseGrab(mouseGrab); dropBend(); mouseGrab = mouseDraft = mouse = null; forgetMouseSides(); });
  addEventListener("blur", () => { if (mouseGrab) releaseGrab(mouseGrab); dropBend(); mouseGrab = mouseDraft = mouse = null; releaseFretsOf("mouse"); });
}
