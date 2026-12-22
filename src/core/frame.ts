import { $ } from "./dom";
import { H, video, view, W } from "./stage";
import { inScale, PITCH_K } from "./music";
import { addString, retune, strings } from "./strings";
import { pluck } from "./pluck";
import { runLooper } from "../audio/looper";
import { draft, updateHandHint } from "../input/gestures";
import { mouse, mouseDraft } from "../input/pointer";
import { activeTips, drawDraft, drawHands, drawSparks, drawString, drawTrash } from "../draw/draw";
import { drawCameraStage, drawEmptyStage } from "../draw/sand";
import { sweepHolds } from "./hold";
import { drawWatermark, recorder } from "../audio/clip";
import { runLearn } from "../features/learn";
import { drawLearn } from "../features/midi-import";
import { drawPhysics, physicsFocus, physicsView, updatePhysTable } from "../draw/physics";
import { drawStudy, guardStudy } from "../features/study";
import { updateFocusMode, updatePerf } from "../ui/look";
import { dropStaleHands, renderTimes, updateTrackingQuality } from "../input/tracking";
import { updateLoopUI } from "../ui/controls";

// ---------- main loop ----------

export const stats = { detections: 0, handFrames: 0, detectMs: 0, plucks: 0, frames: 0, frameAge: 0 };
export let camOn = false, lastFrame = performance.now();
export function frame() {
  requestAnimationFrame(frame);
  const nowMs = performance.now();
  const dt = Math.min(0.05, (nowMs - lastFrame) / 1000);
  lastFrame = nowMs;
  stats.frames = (stats.frames || 0) + 1;

  runLooper(); // before new input, so overdubbed notes land on the next pass
  runLearn();
  guardStudy();
  dropStaleHands(nowMs);
  sweepHolds(nowMs, strings, (who) => who === "mouse" && !!mouse);
  renderTimes.push(nowMs); if (renderTimes.length > 60) renderTimes.shift();

  if (camOn && video.readyState >= 2) drawCameraStage();
  else drawEmptyStage();

  const tNow = nowMs / 1000, tips = activeTips();
  for (const s of strings) drawString(s, tNow, tips);
  if (physicsView) { const f = physicsFocus(tips); if (f) drawPhysics(f, tNow); updatePhysTable(tNow); }
  drawLearn(tNow);
  drawStudy(tNow);
  drawTrash();
  drawDraft(draft);
  drawDraft(mouseDraft);
  drawHands();
  drawSparks(dt);
  if (recorder) drawWatermark();
  updateLoopUI();
  updateHandHint(nowMs);
  updatePerf(nowMs);
  updateTrackingQuality(nowMs);
  updateFocusMode(nowMs);
}

// ---------- intro ----------
// A harp is already strung on the right so the first thing you do is play it.
// The title has its own bass string underneath that only exists on this screen.
export function seedHarp() {
  for (let i = 0; i < 7; i++) addString({ x: 0, y: 0 }, { x: 1, y: 1 }, undefined, false, "harp").seed = true;
}
// Fits the title string and the harp into whatever space the copy leaves free.
// Harp strings are cut to exact lengths so they play seven different notes up the scale.
export function layoutIntro() {
  const tr = $("title").getBoundingClientRect();
  let ts = strings.find((x) => x.intro);
  const ta = { x: tr.left + 4, y: tr.bottom + 12 }, tb = { x: tr.right - 4, y: tr.bottom + 12 };
  if (!ts) { ts = addString(ta, tb, undefined, false, "bass"); ts.intro = true; }
  else { ts.a = ta; ts.b = tb; retune(ts); }

  const harp = strings.filter((x) => x.seed), n = harp.length;
  if (!n) return;
  const narrow = W < 760, lean = 0.12;
  let left, right, top, bottom;
  if (narrow) {
    const below = Math.max(...["#intro .fine", "#intro .phone", "#inApp"].map((q) => document.querySelector<HTMLElement>(q))
      .filter((e): e is HTMLElement => !!e && e.offsetParent !== null).map((e) => e.getBoundingClientRect().bottom));
    left = W * 0.1; right = W * 0.9; top = below + 44; bottom = H - 84;
    // On a phone the dock fills the bottom edge: keep the lower pegs above it, or they can't be grabbed
    const dock = $("dock");
    if (dock.offsetHeight) bottom = Math.min(bottom, dock.offsetTop - 30);
  } else {
    left = Math.max(W * 0.56, tr.right + 80); right = W * 0.9; top = H * 0.12; bottom = H * 0.8;
  }
  const maxLen = Math.max(60, bottom - top), K = PITCH_K * view.s; // K / length in px = frequency
  let m = Math.ceil(69 + 12 * Math.log2(K / maxLen / 440));
  const notes: number[] = [];
  while (notes.length < n) { if (inScale(m)) notes.push(m); m++; }
  harp.forEach((s, i) => {
    const u = n > 1 ? i / (n - 1) : 0;
    const len = K / (440 * Math.pow(2, (notes[i] - 69) / 12)), k = len / Math.hypot(lean, 1);
    const bx = left + lean * maxLen + (right - left - lean * maxLen) * u;
    const by = bottom - (narrow ? 0 : H * 0.06 * u);
    s.b = { x: bx, y: by }; s.a = { x: bx - lean * k, y: by - k };
    retune(s);
  });
}
export function strum(vel = 0.45) {
  const list = strings.slice().sort((p, q) => p.a.x + p.b.x - (q.a.x + q.b.x));
  list.forEach((s, i) => setTimeout(() => { if (strings.includes(s)) pluck(s, 0.5, vel, "strum", false); }, i * 75));
}

// Other modules change these through setters (imports are read-only)
export function setCamOn(v: typeof camOn) { camOn = v; return v; }
