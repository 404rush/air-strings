import type { Pt, VideoRect } from "../types";
import { $ } from "./dom";
import { ctx2d } from "./util";

export const canvas = $("c");
export const g = ctx2d(canvas);
export const video = $("v");

// ---------- layout ----------
// Strings live on a fixed virtual stage (1440 x 900) that is scaled to fit the window.
// Saving in stage units, and taking pitch from stage length, means a layout keeps its
// shape AND its notes on any screen, and when the window is resized.
export const STAGE_W = 1440, STAGE_H = 900;
export let W = 0, H = 0, dpr = 1;
export let view = { s: 1, ox: 0, oy: 0 }, lastView = view;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  canvas.style.width = W + "px"; canvas.style.height = H + "px";
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  lastView = view;
  const s = Math.min(W / STAGE_W, H / STAGE_H);
  view = { s, ox: (W - STAGE_W * s) / 2, oy: (H - STAGE_H * s) / 2 };
}
export const toStage = (p: Pt, v = view) => ({ x: (p.x - v.ox) / v.s, y: (p.y - v.oy) / v.s });
export const fromStage = (p: Pt, v = view) => ({ x: v.ox + p.x * v.s, y: v.oy + p.y * v.s });

// Video is drawn "cover" style and mirrored, so landmarks must use the same mapping.
export function videoRect() {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const s = Math.max(W / vw, H / vh);
  return { s, vw, vh, ox: (W - vw * s) / 2, oy: (H - vh * s) / 2 };
}
// Which way the picture is flipped depends on where the camera is. "Small moves" spreads
// the middle of the picture over the whole stage, so a hand travels less to reach every string.
export const CAM_VIEWS: Record<string, { fx: boolean; fy: boolean; label?: string }> = { mirror: { fx: true, fy: false }, plain: { fx: false, fy: false }, above: { fx: false, fy: false }, across: { fx: true, fy: true } };
export let camViewKey = "mirror", camView = CAM_VIEWS.mirror, reachGain = 1;
export function toScreen(lm: Pt, r: VideoRect) {
  let u = camView.fx ? 1 - lm.x : lm.x, v = camView.fy ? 1 - lm.y : lm.y;
  if (reachGain !== 1) { u = 0.5 + (u - 0.5) * reachGain; v = 0.5 + (v - 0.5) * reachGain; }
  return { x: r.ox + u * r.vw * r.s, y: r.oy + v * r.vh * r.s };
}

// Other modules change these through setters (imports are read-only)
export function setCamViewKey(v: typeof camViewKey) { camViewKey = v; return v; }
export function storeCamView(v: typeof camView) { camView = v; return v; }
export function setReachGain(v: typeof reachGain) { reachGain = v; return v; }

// Runs once at startup, in page order (main.ts calls it)
export function initStage() {
  addEventListener("resize", resize);
  resize();
}
