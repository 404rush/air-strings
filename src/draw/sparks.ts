import type { Spark } from "../types";

// ---------- sparks ----------

export const sparks: Spark[] = [];
export const calmMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
export function spawnSparks(x: number, y: number, hue: number, vel: number) {
  const n = Math.floor((12 + vel * 26) * (calmMotion ? 0.25 : 1));
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * Math.PI * 2, sp = (80 + Math.random() * 380) * (0.5 + vel);
    sparks.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0.6 + Math.random() * 0.5, hue });
  }
}
