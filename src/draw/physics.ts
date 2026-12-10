import { $ } from "../core/dom";
import { g, view } from "../core/stage";
import { segDist } from "../core/util";
import { noteName, PITCH_K, snapToScale } from "../core/music";
import { INSTRUMENTS } from "../audio/engine";
import { soundFreq, strings } from "../core/strings";
import { vibratingSpan } from "../core/pluck";
import { BONE, UI_FONT } from "./draw";
import type { GString, Pt } from "../types";

// ---------- physics view ----------

export let physicsView = false;
const physCard = $("physicsCard");
export function setPhysics(on: boolean) {
  physicsView = on;
  physCard.hidden = !on;
  $("physChk").checked = on;
  $("physLaw").innerHTML = `f × L = <b>${Math.round(PITCH_K).toLocaleString()}</b> (L in stage units)`;
  $("physSnap").textContent = snapToScale ? "Snapping to the scale nudges each pitch to the nearest note, so the product is close to this rather than exact. Turn snapping off to see it hold exactly." : "";
}
// One string at a time: the one under a fingertip or the pointer, else the last plucked
export function physicsFocus(tips: Pt[]) {
  let best: GString | null = null, bd = 60;
  for (const p of tips) for (const s of strings) { const d = segDist(p, s.a, s.b); if (d < bd) { bd = d; best = s; } }
  if (best) return best;
  for (const s of strings) if (s.t0 && (!best || s.t0 > best.t0)) best = s;
  return best;
}
// The product for every string, side by side, so you can see it stay the same
let lastPhysTable = 0;
export function updatePhysTable(_nowMs: number) {
  if (performance.now() - lastPhysTable < 300) return;
  lastPhysTable = performance.now();
  const rows = strings.filter((s) => !s.intro).slice(0, 9).map((s) => {
    const [t0, t1] = vibratingSpan(s), f = soundFreq(s), Ls = (s.len * (t1 - t0)) / view.s;
    return `<tr><td class="n">${noteName(f)}</td><td>${Math.round(f)} Hz</td><td>× ${Math.round(Ls)}</td><td>= ${Math.round(f * Ls).toLocaleString()}</td></tr>`;
  });
  $("physTable").innerHTML = rows.join("");
}
// Each harmonic drawn on its own, offset slightly so they don't sit on top of each other
export function drawPhysics(s: GString, tNow: number) {
  const [t0, t1] = vibratingSpan(s), dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L, f = soundFreq(s), Ls = (L * (t1 - t0)) / view.s;
  const k = INSTRUMENTS[s.inst].visDecay, tau = tNow - s.t0, energy = s.t0 ? Math.exp(-tau * k) : 0;
  const fv = Math.min(30, 6 + f / 55);
  if (energy > 0.03 && s.modes.length) {
    for (let n = 1; n <= 4; n++) {
      const amp = s.modes[n - 1] * s.amp * energy * Math.exp(-tau * k * (Math.pow(n, 0.8) - 1)) * Math.cos(2 * Math.PI * n * fv * tau);
      const off = 18 + n * 14;
      g.beginPath();
      for (let i = 0; i <= 48; i++) {
        const u = i / 48, su = t0 + (t1 - t0) * u, y = amp * Math.sin(n * Math.PI * u) * 0.8 + off;
        const x = s.a.x + dx * su + nx * y, yy = s.a.y + dy * su + ny * y;
        i ? g.lineTo(x, yy) : g.moveTo(x, yy);
      }
      g.strokeStyle = `hsla(${s.hue},90%,${60 + n * 8}%,${0.75 - n * 0.12})`; g.lineWidth = 1.3; g.stroke();
      const end = { x: s.a.x + dx * t1 + nx * off, y: s.a.y + dy * t1 + ny * off };
      g.font = `500 11px ${UI_FONT}`; g.fillStyle = `rgba(${BONE},.6)`;
      g.fillText(n === 1 ? "f" : `${n}f`, end.x + 8, end.y + 4);
    }
  }
  const m = { x: s.a.x + dx * (t0 + t1) / 2 - nx * 22, y: s.a.y + dy * (t0 + t1) / 2 - ny * 22 };
  g.font = `600 11.5px ${UI_FONT}`; g.fillStyle = `rgba(${BONE},.85)`; g.textAlign = "center";
  g.fillText(`${Math.round(f)} Hz × ${Math.round(Ls)} = ${Math.round(f * Ls).toLocaleString()}`, m.x, m.y);
  g.textAlign = "start";
}

// Runs once at startup, in page order (main.ts calls it)
export function initPhysics() {
  $("physChk").onchange = (e) => setPhysics((e.target as HTMLInputElement).checked);
}
