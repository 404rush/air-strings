import { g, view, W } from "../core/stage";
import { clamp, dist, mid, segDist } from "../core/util";
import { chord, chordName, chordSet, lengthToFreq, noteName } from "../core/music";
import { currentInst, INSTRUMENTS } from "../audio/engine";
import { soundFreq, strings } from "../core/strings";
import { vibratingSpan } from "../core/pluck";
import { sparks } from "./sparks";
import { grabs, nearestEnd, overTrash, trash } from "../input/grab";
import { hands, pinchOff, pinchOn, PLAY_TIPS, pluckFingers } from "../input/gestures";
import { mouse, mouseDraft, mouseGrab } from "../input/pointer";
import { hasStringKeys, keyLabel, keyOf, stringKeys, stringNumber } from "../core/keymap";
import type { Grab, GString, Hand, Pt } from "../types";

// ---------- drawing ----------

const HAND_LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const FINGERTIPS = new Set([4, 8, 12, 16, 20]);
// Canvas colours follow the theme (see applyTheme). BONE is "r,g,b" for alpha mixing.
export let BRASS = "#D4A857", BONE = "234,228,216", INK = "#15102A", theme = "night";
let GLOW_OP: GlobalCompositeOperation = "lighter", GLOW_L = 60;
const CORE = "255,248,236";
export const UI_FONT = '"Schibsted Grotesk", AirSig, system-ui, sans-serif';
export const DISPLAY_FONT = 'Gloock, AirSig, Georgia, serif';
export let showSkeleton = true, stageLight = true;

function strokePts(pts: Pt[]) {
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.stroke();
}

// Fingertips that could pluck right now (used for the hover glow)
export function activeTips() {
  const tips: Pt[] = [];
  for (const k in hands) {
    const h = hands[k];
    if (h.pinching || h.fist) continue;
    for (const j of pluckFingers === "index" ? [8] : PLAY_TIPS) if (h.cur?.[j]) tips.push(h.cur[j]);
  }
  if (mouse && !mouseDraft && !mouseGrab) tips.push(mouse);
  return tips;
}

// Brass tuning peg with a slot that points along the string
// The slot turns with the string's length, so retuning visibly turns the peg
function drawPeg(p: Pt, ux: number, uy: number, hue: number, held: boolean, turn = 0) {
  const r = held ? 8 : 6, c = Math.cos(turn), sn = Math.sin(turn);
  [ux, uy] = [ux * c - uy * sn, ux * sn + uy * c];
  if (held) {
    g.beginPath(); g.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
    g.fillStyle = theme === "night" ? "rgba(212,168,87,.18)" : "rgba(142,106,42,.18)"; g.fill();
  }
  g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2);
  g.fillStyle = INK; g.fill();
  g.strokeStyle = BRASS; g.lineWidth = 2; g.stroke();
  g.beginPath(); g.moveTo(p.x - ux * (r - 3), p.y - uy * (r - 3)); g.lineTo(p.x + ux * (r - 3), p.y + uy * (r - 3));
  g.strokeStyle = theme === "night" ? `hsl(${hue},100%,78%)` : `hsl(${hue},70%,35%)`; g.lineWidth = 1.6; g.stroke();
}

// ---------- string materials ----------
// Nylon harp: plain. Wound strings (bass, low guitar strings): a fine spiral wrap.
// Steel (guitar, sitar): thin and bright. Synth: neon with a moving pulse.
// Kalimba: a flat metal tine, lit along one edge.
function drawMaterial(s: GString, pts: Pt[], energy: number, wd: number, tNow: number) {
  const night = theme === "night";
  const coreA = 0.85 + 0.15 * energy;
  const wound = s.inst === "bass" || (s.inst === "guitar" && s.freq < 210);
  if (s.inst === "santoor") { // two thin steel strings side by side
    const n = pts.length - 1, dx = pts[n].x - pts[0].x, dy = pts[n].y - pts[0].y, L = Math.hypot(dx, dy) || 1, ox = (-dy / L) * 1.8, oy = (dx / L) * 1.8;
    g.strokeStyle = night ? `rgba(240,244,250,${coreA})` : "rgba(70,70,74,.95)"; g.lineWidth = 1;
    strokePts(pts.map((p) => ({ x: p.x + ox, y: p.y + oy }))); strokePts(pts.map((p) => ({ x: p.x - ox, y: p.y - oy })));
    return;
  }
  if (s.inst === "tanpura") { // thick bronze, shimmering while the buzz lasts
    g.strokeStyle = night ? `rgba(230,190,120,${coreA})` : "rgba(110,80,40,.95)"; g.lineWidth = 2.4; strokePts(pts);
    if (energy > 0.05) { g.save(); g.setLineDash([1, 5]); g.lineDashOffset = -tNow * 90; g.strokeStyle = night ? "rgba(255,240,200,.8)" : "rgba(255,240,200,.7)"; g.lineWidth = 2.4; strokePts(pts); g.restore(); }
    return;
  }
  if (s.inst === "koto") { // silk: soft, matte, a little thicker
    g.strokeStyle = night ? `rgba(255,236,220,${coreA * 0.85})` : "rgba(90,60,50,.9)"; g.lineWidth = 2; strokePts(pts);
    return;
  }
  if (s.inst === "kalimba" || s.inst === "musicbox") {
    if (s.inst === "musicbox") {
      g.lineCap = "round";
      g.strokeStyle = night ? "rgba(170,180,195,.9)" : "rgba(90,96,104,.9)"; g.lineWidth = 3; strokePts(pts);
      g.strokeStyle = night ? `rgba(245,250,255,${coreA})` : "rgba(250,252,255,.9)"; g.lineWidth = 1; strokePts(pts);
      return;
    }
    g.lineCap = "round";
    g.strokeStyle = night ? "rgba(150,160,170,.9)" : "rgba(90,96,104,.9)"; g.lineWidth = 5; strokePts(pts);
    g.strokeStyle = night ? `rgba(240,245,250,${coreA})` : "rgba(250,252,255,.9)"; g.lineWidth = 1.4; strokePts(pts);
    return;
  }
  if (s.inst === "synth") {
    g.strokeStyle = night ? `hsl(${s.hue},100%,82%)` : `hsl(${s.hue},90%,32%)`; g.lineWidth = 1.6; strokePts(pts);
    g.save(); g.setLineDash([2, 14]); g.lineDashOffset = -tNow * 60;
    g.strokeStyle = night ? "rgba(255,255,255,.9)" : `hsl(${s.hue},90%,22%)`; g.lineWidth = 2.4; strokePts(pts);
    g.restore();
    return;
  }
  const steel = s.inst === "guitar" || s.inst === "sitar" || s.inst === "banjo";
  const core = night ? (steel && !wound ? `rgba(245,248,255,${coreA})` : `rgba(${CORE},${coreA})`) : (steel ? "rgba(70,70,74,.95)" : "rgba(60,48,36,.95)");
  g.strokeStyle = core; g.lineWidth = (wound ? 2.6 : steel ? 1.3 : 1.6) * Math.sqrt(wd); strokePts(pts);
  if (wound) { // the wrap: fine dashes across the core
    g.save(); g.setLineDash([1.2, 2]);
    g.strokeStyle = night ? "rgba(40,30,20,.55)" : "rgba(255,240,210,.5)"; g.lineWidth = 2.6 * Math.sqrt(wd); strokePts(pts);
    g.restore();
  }
}

export function drawString(s: GString, tNow: number, tips: Pt[]) {
  const inst = INSTRUMENTS[s.inst], k = inst.visDecay;
  const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L, ux = dx / L, uy = dy / L;
  const tau = tNow - s.t0;
  let energy = s.t0 ? Math.exp(-tau * k) : 0;
  if (s.dampT && s.dampT > s.t0) energy *= Math.exp(-(tNow - s.dampT) * 14); // muted
  if (energy < 0.004) energy = 0;
  const [t0, t1] = vibratingSpan(s), fv = Math.min(30, 6 + soundFreq(s) / 55);

  // Hover: brighten when a fingertip is close, so you know it is about to play
  let near = Infinity;
  for (const p of tips) near = Math.min(near, segDist(p, s.a, s.b));
  const hover = near < 30 ? 1 - near / 30 : 0;

  // Standing-wave displacement: sum of modes, higher modes die faster.
  const SEG = 56, pts: Pt[] = [], env: { bx: number; by: number; e: number }[] = [];
  for (let i = 0; i <= SEG; i++) {
    const u = i / SEG;
    let y = 0;
    if (energy) {
      for (let n = 1; n <= s.modes.length; n++) {
        y += s.modes[n - 1] * Math.sin(n * Math.PI * u) * Math.cos(2 * Math.PI * n * fv * tau)
           * Math.exp(-tau * k * (Math.pow(n, 0.8) - 1));
      }
      y *= s.amp * energy;
    }
    if (s.pull) { // held to one side: a triangle with its corner at the finger
      const pu = clamp((s.pull.t - t0) / (t1 - t0), 0.02, 0.98);
      y += s.pull.d * (u < pu ? u / pu : (1 - u) / (1 - pu));
    }
    const su = t0 + (t1 - t0) * u; // position along the whole string
    const bx = s.a.x + dx * su, by = s.a.y + dy * su;
    pts.push({ x: bx + nx * y, y: by + ny * y });
    const shape = u < s.pos ? u / s.pos : (1 - u) / (1 - s.pos);
    env.push({ bx, by, e: shape * s.amp * energy });
  }

  const wd = inst.width;
  g.lineCap = "round"; g.lineJoin = "round";
  g.globalCompositeOperation = GLOW_OP;
  const glow = (0.12 + 0.5 * energy + 0.3 * hover) * (theme === "night" ? 1 : 0.6);
  g.strokeStyle = `hsla(${s.hue},100%,${GLOW_L}%,${glow * 0.3})`; g.lineWidth = (18 + 16 * energy + 6 * hover) * wd; strokePts(pts);
  g.strokeStyle = `hsla(${s.hue},100%,${GLOW_L + 2}%,${glow})`;   g.lineWidth = (5 + 4 * energy) * wd;                strokePts(pts);

  // Faint outline of how far the string is swinging
  if (energy > 0.02) {
    g.strokeStyle = `hsla(${s.hue},100%,80%,${0.3 * energy})`; g.lineWidth = 1;
    strokePts(env.map((p) => ({ x: p.bx + nx * p.e, y: p.by + ny * p.e })));
    strokePts(env.map((p) => ({ x: p.bx - nx * p.e, y: p.by - ny * p.e })));
  }
  g.globalCompositeOperation = "source-over";
  drawMaterial(s, pts, energy, wd, tNow);

  // Fretted: the part behind the finger is silent, so it's drawn dim, with a brass fret mark
  if (s.fret) {
    const ft = s.fret.t, fp = { x: s.a.x + dx * ft, y: s.a.y + dy * ft };
    const dead = ft >= 0.5 ? [fp, s.b] : [s.a, fp];
    g.strokeStyle = `rgba(${BONE},.3)`; g.lineWidth = 1.2; strokePts(dead);
    g.beginPath(); g.arc(fp.x, fp.y, 7, 0, Math.PI * 2);
    g.fillStyle = INK; g.fill(); g.strokeStyle = BRASS; g.lineWidth = 2; g.stroke();
    g.beginPath(); g.moveTo(fp.x - nx * 11, fp.y - ny * 11); g.lineTo(fp.x + nx * 11, fp.y + ny * 11); g.stroke();
  }

  // Fret ticks: a longer mark every quarter of the string
  g.strokeStyle = `rgba(${BONE},.38)`; g.lineWidth = 1;
  g.beginPath();
  for (let q = 1; q < 12; q++) {
    const u = q / 12, x = s.a.x + dx * u, y = s.a.y + dy * u, t = q % 3 === 0 ? 7 : 3.5;
    g.moveTo(x - nx * t, y - ny * t); g.lineTo(x + nx * t, y + ny * t);
  }
  g.stroke();

  for (const end of ["a", "b"] as const) {
    let held: Grab | null | undefined = null;
    for (const gr of grabs) if (gr.s === s && gr.end === end) held = gr;
    drawPeg(s[end], ux, uy, s.hue, !!held, (s.len / view.s) * 0.02);
    const age = held ? performance.now() - held.t0 : Infinity;
    if (age < 300) { // a quick ring on pick-up, so you know you've got it
      g.beginPath(); g.arc(s[end].x, s[end].y, 10 + age / 12, 0, Math.PI * 2);
      g.strokeStyle = BRASS; g.globalAlpha = 1 - age / 300; g.lineWidth = 2; g.stroke(); g.globalAlpha = 1;
    }
  }

  // Note name sits beside the upper peg, on the outside of the string
  const top = s.a.y <= s.b.y ? s.a : s.b, sgn = top === s.a ? -1 : 1;
  g.font = `600 11.5px ${UI_FONT}`;
  g.fillStyle = `rgba(${BONE},.72)`;
  g.textAlign = "center"; g.textBaseline = "middle";
  let lx = top.x + ux * 20 * sgn, ly = top.y + uy * 20 * sgn;
  if (lx < 16 || lx > W - 16 || ly < 16) { lx = top.x; ly = top.y - 18; } // keep it on screen
  g.fillText(noteName(soundFreq(s)), lx, ly);
  if (!s.intro && (stringKeys.show || hasStringKeys()) && !document.body.classList.contains("intro")) drawStringKey(s, top === s.a ? s.b : s.a, -ux * sgn, -uy * sgn);
  g.textAlign = "start"; g.textBaseline = "alphabetic";
}
// Below the lower peg: the string's number while the Keys card is open, and the key that plays it
function drawStringKey(s: GString, bottom: Pt, ux: number, uy: number) {
  const n = stringNumber(s, strings), key = keyOf(`str:${n}`);
  if (!stringKeys.show && !key) return;
  const text = stringKeys.show ? (key ? `${n} · ${keyLabel(key)}` : `${n}`) : keyLabel(key);
  g.font = `600 11px ${UI_FONT}`;
  const w = Math.max(18, g.measureText(text).width + 10), x = clamp(bottom.x + ux * 22, w / 2 + 4, W - w / 2 - 4), y = bottom.y + uy * 22;
  g.beginPath(); g.roundRect(x - w / 2, y - 9, w, 18, 5);
  g.fillStyle = stringKeys.show ? BRASS : `rgba(${BONE},.12)`; g.fill();
  g.fillStyle = stringKeys.show ? INK : `rgba(${BONE},.85)`;
  g.fillText(text, x, y + 0.5);
}

export function drawDraft(d: { a: Pt; b: Pt; }|null) {
  if (!d) return;
  const len = dist(d.a, d.b);
  const inst = INSTRUMENTS[currentInst];
  g.save();
  g.setLineDash([7, 7]);
  g.strokeStyle = `hsla(${inst.hue},100%,${theme === "night" ? 80 : 35}%,.95)`; g.lineWidth = 2 * Math.sqrt(inst.width);
  g.beginPath(); g.moveTo(d.a.x, d.a.y); g.lineTo(d.b.x, d.b.y); g.stroke();
  g.restore();
  for (const p of [d.a, d.b]) {
    g.beginPath(); g.arc(p.x, p.y, 7, 0, Math.PI * 2);
    g.strokeStyle = BRASS; g.lineWidth = 2; g.stroke();
  }
  // While you stretch, the note it will play is set large, in the title face
  if (len > 60) {
    const m = mid(d.a, d.b);
    g.font = `400 30px ${DISPLAY_FONT}`;
    g.fillStyle = `rgba(${BONE},.95)`;
    g.textAlign = "center";
    g.fillText(noteName(lengthToFreq(len) * inst.octave), m.x, m.y - 18);
    g.font = `500 12px ${UI_FONT}`;
    g.fillStyle = `hsla(${inst.hue},90%,75%,.9)`;
    g.fillText(inst.name, m.x, m.y - 52);
    g.textAlign = "start";
  }
}

// How near thumb and index are to a pinch, 0 (open) to 1 (pinching)
export const pinchCloseness = (h: Hand) => clamp((pinchOff * 1.6 - h.pd) / (pinchOff * 1.6 - pinchOn), 0, 1);
// The peg a pinch would grab: a ring that closes as your fingers do, joined to your pinch.
// No peg in reach: a small ring at the pinch point shows a new string is about to start.
function drawAim(h: Hand) {
  const c = pinchCloseness(h), aim = h.aim && strings.includes(h.aim.s) ? h.aim.s[h.aim.end] : null;
  g.save();
  if (aim) {
    g.strokeStyle = BRASS; g.lineWidth = 1.5; g.setLineDash([3, 4]);
    const from = h.aimPoint || h.pinchPoint;
    g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(aim.x, aim.y); g.globalAlpha = 0.35 + 0.4 * c; g.stroke();
    g.setLineDash([]); g.globalAlpha = 1;
    g.beginPath(); g.arc(aim.x, aim.y, 22 - 8 * c, 0, Math.PI * 2); g.lineWidth = 1.5 + 1.5 * c; g.stroke();
  } else if (c > 0.15) {
    g.strokeStyle = `rgba(${BONE},${0.25 + 0.5 * c})`; g.lineWidth = 1.5;
    g.beginPath(); g.arc(h.pinchPoint.x, h.pinchPoint.y, 18 - 8 * c, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * c); g.stroke();
  }
  g.restore();
}
// Dashed brass ring on a peg you could grab right now
function drawGrabHint(p: Pt) {
  const ne = nearestEnd(p);
  if (!ne) return;
  const e = ne.s[ne.end];
  g.save();
  g.setLineDash([3, 4]);
  g.strokeStyle = BRASS; g.lineWidth = 1.5;
  g.beginPath(); g.arc(e.x, e.y, 14, 0, Math.PI * 2); g.stroke();
  g.restore();
}

export function drawTrash() {
  if (!grabs.size) return;
  const t = trash();
  let hot = false;
  for (const gr of grabs) if (overTrash(gr)) hot = true;
  g.beginPath(); g.arc(t.x, t.y, t.r, 0, Math.PI * 2);
  g.fillStyle = hot ? "rgba(229,72,77,.3)" : "rgba(21,16,42,.78)"; g.fill();
  g.save();
  if (!hot) g.setLineDash([4, 5]);
  g.strokeStyle = hot ? "#E5484D" : "rgba(212,168,87,.75)"; g.lineWidth = 1.5; g.stroke();
  g.restore();
  // bin
  g.strokeStyle = `rgb(${BONE})`; g.lineWidth = 1.7; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath();
  g.moveTo(t.x - 9, t.y - 7); g.lineTo(t.x + 9, t.y - 7);
  g.moveTo(t.x - 3, t.y - 7); g.lineTo(t.x - 3, t.y - 10); g.lineTo(t.x + 3, t.y - 10); g.lineTo(t.x + 3, t.y - 7);
  g.moveTo(t.x - 7, t.y - 7); g.lineTo(t.x - 6, t.y + 9); g.lineTo(t.x + 6, t.y + 9); g.lineTo(t.x + 7, t.y - 7);
  g.stroke();
  g.font = `500 12px ${UI_FONT}`; g.fillStyle = `rgba(${BONE},.85)`; g.textAlign = "center";
  g.fillText("Drop to remove", t.x, t.y + t.r + 18);
  g.textAlign = "start";
}

export function drawHands() {
  for (const k in hands) {
    const h = hands[k];
    if (showSkeleton && h.pts) {
      g.strokeStyle = `rgba(${BONE},.45)`; g.lineWidth = 2; g.lineCap = "round";
      g.beginPath();
      for (const [a, b] of HAND_LINKS) { g.moveTo(h.pts[a].x, h.pts[a].y); g.lineTo(h.pts[b].x, h.pts[b].y); }
      g.stroke();
      h.pts.forEach((p, j) => {
        g.beginPath(); g.arc(p.x, p.y, FINGERTIPS.has(j) ? 3.6 : 2.4, 0, Math.PI * 2);
        g.fillStyle = FINGERTIPS.has(j) ? BRASS : `rgba(${BONE},.85)`; g.fill();
      });
    }
    if (!h.pinching && !h.fist && h.pinchPoint) drawAim(h);
    if (h.fist) {
      // Fist = mute: a ring around the palm, showing the area that silences strings
      g.beginPath(); g.arc(h.palm.x, h.palm.y, 45, 0, Math.PI * 2);
      g.fillStyle = "rgba(156,147,184,.12)"; g.fill();
      g.strokeStyle = "rgba(156,147,184,.7)"; g.lineWidth = 1.5; g.stroke();
    } else if (!h.pinching && h.cur) {
      for (const j of pluckFingers === "index" ? [8] : PLAY_TIPS) {
        const p = h.cur[j]; if (!p) continue;
        g.beginPath(); g.arc(p.x, p.y, j === 8 ? 9 : 7, 0, Math.PI * 2);
        g.strokeStyle = `rgba(${BONE},${j === 8 ? 0.9 : 0.55})`; g.lineWidth = 1.4; g.stroke();
      }
    }
    if (h.chordHand && chord.on) {
      g.font = `400 34px ${DISPLAY_FONT}`; g.textAlign = "center"; g.fillStyle = BRASS;
      g.fillText(chordName(chordSet()[chord.idx]), h.palm.x, h.palm.y + 12);
      g.font = `500 12px ${UI_FONT}`; g.fillStyle = `rgba(${BONE},.7)`;
      g.fillText(h.fingers ? `${h.fingers} finger${h.fingers === 1 ? "" : "s"}` : "", h.palm.x, h.palm.y + 32);
      g.textAlign = "start";
    }
    if (h.pinching && !h.grab) {
      g.beginPath(); g.arc(h.pinchPoint.x, h.pinchPoint.y, 13, 0, Math.PI * 2);
      g.fillStyle = "rgba(212,168,87,.2)"; g.fill();
      g.beginPath(); g.arc(h.pinchPoint.x, h.pinchPoint.y, 6, 0, Math.PI * 2);
      g.fillStyle = BRASS; g.fill();
    }
  }
  if (mouse && !mouseDraft && !mouseGrab) drawGrabHint(mouse);
}

export function drawSparks(dt: number) {
  g.globalCompositeOperation = "lighter";
  g.lineCap = "round";
  for (let i = sparks.length - 1; i >= 0; i--) {
    const p = sparks[i];
    p.life -= dt * 1.5;
    if (p.life <= 0) { sparks.splice(i, 1); continue; }
    p.vx *= 0.97; p.vy = p.vy * 0.97 + 140 * dt;
    if (theme !== "night") g.globalCompositeOperation = "source-over";
    p.x += p.vx * dt; p.y += p.vy * dt;
    g.strokeStyle = theme === "night" ? `hsla(${p.hue},100%,${70 + 25 * p.life}%,${Math.min(1, p.life)})` : `hsla(${p.hue},80%,${38 + 10 * p.life}%,${Math.min(1, p.life)})`;
    g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025); g.stroke();
  }
  g.globalCompositeOperation = "source-over";
}

// Other modules change these through setters (imports are read-only)
export function setTheme(v: typeof theme) { theme = v; return v; }
export function setBRASS(v: typeof BRASS) { BRASS = v; return v; }
export function setBONE(v: typeof BONE) { BONE = v; return v; }
export function setINK(v: typeof INK) { INK = v; return v; }
export function setGLOW_OP(v: typeof GLOW_OP) { GLOW_OP = v; return v; }
export function setGLOW_L(v: typeof GLOW_L) { GLOW_L = v; return v; }
export function setShowSkeleton(v: typeof showSkeleton) { showSkeleton = v; return v; }
export function setStageLight(v: typeof stageLight) { stageLight = v; return v; }
