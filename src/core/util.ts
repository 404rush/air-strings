import type { Pt } from "../types";

// ---------- helpers ----------

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** A 2D drawing context. Browsers always give one for a fresh canvas. */
export function ctx2d(c: HTMLCanvasElement | OffscreenCanvas, opts?: CanvasRenderingContext2DSettings) {
  const g = c.getContext("2d", opts) as CanvasRenderingContext2D | null;
  if (!g) throw new Error("This browser can't draw on a canvas.");
  return g;
}
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// Shortest distance from point p to the segment a-b
export function segDist(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1;
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}
