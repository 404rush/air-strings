import type { Category, NormalizedLandmark } from "@mediapipe/tasks-vision";
import { $ } from "../core/dom";
import { H, toScreen, video, videoRect, W } from "../core/stage";
import { clamp, ctx2d, dist, mid, segDist } from "../core/util";
import { OneEuro } from "../core/one-euro";
import { chord, snapChord, snapFreq, snapToScale } from "../core/music";
import { stopVoice } from "../audio/engine";
import { addString, sendPitch, strings } from "../core/strings";
import { pluck, tryPluck } from "../core/pluck";
import { grabs, handReach, isHeld, moveGrab, nearestEnd, releaseGrab, startGrab } from "./grab";
import { pinchCloseness } from "../draw/draw";
import { sendHandCC } from "../audio/midi-out";
import { setChord } from "../features/chords";
import { camOn } from "../core/frame";
import { setStatus } from "../ui/toast";
import { checkEdgeOn, tracker } from "./tracking";
import { toggleHelp } from "../ui/controls";
import { noticeA440 } from "../ui/eggs";
import { coachEvent } from "../ui/dock";
import type { Draft, End, GString, Hand, Pt, VideoRect } from "../types";

// ---------- hand gestures ----------

export const hands: Record<string, Hand> = {};      // per-hand memory between frames
export let lastHandsSeen = 0;

// ---------- pinch calibration ----------
// Pinch is "thumb tip to index tip, divided by hand size". People's hands and cameras
// differ, so we measure your open hand and your pinch and set the thresholds between them.
export const CALIB_KEY = "airStrings.pinch.v1";
export let pinchOn = 0.28, pinchOff = 0.42;
export const calib = { active: false, state: "none", step: "", samples: [] as number[], open: 0 };
export const calibEl = $("calib"), calibStepEl = $("calibStep");
const calibBar = $("calibBar"), calibGo = $("calibGo");
const NEEDED = 40;
const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
function offerCalibration() {
  calib.state = "offered";
  calibStepEl.textContent = "Takes about five seconds, and makes pinches more reliable.";
  calibGo.textContent = "Start"; calibGo.hidden = false;
  calibBar.style.width = "0";
  calibEl.hidden = false;
}
export function startCalibration() {
  if (!camOn) { setStatus("Turn the camera on first. Tuning needs to see your hand.", { error: true }); return; }
  toggleHelp(false);
  Object.assign(calib, { active: true, state: "running", step: "open", samples: [] });
  calibEl.hidden = false; calibGo.hidden = true;
  calibStepEl.textContent = "Hold one hand up, fingers spread apart.";
}
function calibSample(pd: number) {
  if (calib.step === "pinch" && pd > calib.open * 0.6) return; // wait until they actually pinch
  calib.samples.push(pd);
  calibBar.style.width = `${(calib.samples.length / NEEDED) * 100}%`;
  if (calib.samples.length < NEEDED) return;
  if (calib.step === "open") {
    calib.open = median(calib.samples);
    Object.assign(calib, { step: "pinch", samples: [] });
    calibBar.style.width = "0";
    calibStepEl.textContent = "Now touch your thumb and index finger together, and hold.";
    return;
  }
  const pinched = median(calib.samples), gap = calib.open - pinched;
  calib.active = false; calib.state = "done"; calibEl.hidden = true;
  if (gap < 0.15) { setStatus("Couldn't tell open from pinched. Try again with your hand a little closer.", { error: true }); return; }
  pinchOn = clamp(pinched + 0.25 * gap, 0.12, 0.4);
  pinchOff = clamp(pinched + 0.45 * gap, pinchOn + 0.06, 0.65);
  try { localStorage.setItem(CALIB_KEY, JSON.stringify({ on: pinchOn, off: pinchOff })); } catch {}
  setStatus("Pinch tuned to your hand.");
}
export function closeCalibration(skipped: boolean) {
  calib.active = false; calib.state = "done"; calibEl.hidden = true;
  if (skipped) try { localStorage.setItem(CALIB_KEY, JSON.stringify({ skipped: true })); } catch {}
}

// ---------- "show your hands" hint ----------
// A ghost hand in the same bone-and-brass style, plus a tip. Checks the light level too.
const hintEl = $("handHint"), hintTip = $("hintTip");
const lumaCanvas = document.createElement("canvas");
const lumaCtx = ctx2d(lumaCanvas, { willReadFrequently: true });
let lastLumaCheck = 0, tooDark = false;
export function updateHandHint(nowMs: number) {
  const show = camOn && tracker && !calib.active && !document.body.classList.contains("intro") && nowMs - lastHandsSeen > 3000;
  if (show && nowMs - lastLumaCheck > 1000) {
    lastLumaCheck = nowMs;
    try {
      lumaCtx.drawImage(video, 0, 0, 24, 14);
      const d = lumaCtx.getImageData(0, 0, 24, 14).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      tooDark = sum / (d.length / 4) < 55;
    } catch {}
    hintTip.textContent = tooDark
      ? "It's quite dark. Turn on a light that faces you, so the camera can see your fingers."
      : "Hold them up in front of the camera, about an arm's length away.";
  }
  if (hintEl.hidden === show) hintEl.hidden = !show;
}
export let draft: Draft | null = null;      // the string being stretched right now
let lockUntilRelease = false;

// ---------- playing gestures ----------
// Every fingertip can pluck. One pluck per string per hand per sweep, so an open-hand
// sweep is a strum rather than a flam. A curled fist mutes the strings under it.
// A fingertip resting on a string frets it; sliding along bends the pitch.
export const PLAY_TIPS = [4, 8, 12, 16, 20], FRET_TIPS = [8, 12];
const FINGER_PIP: Record<number, number> = { 8: 6, 12: 10, 16: 14, 20: 18 };
export let pluckFingers = "all"; // "all" or "index" (study mode compares them)
export const FRET_NEAR = 14, FRET_AWAY = 26, FRET_SLOW = 220, FRET_HOLD = 90;
// A finger is curled when its tip is nearer the wrist than its middle knuckle is
const curled = (pts: Pt[], tip: number) => dist(pts[tip], pts[0]) < dist(pts[FINGER_PIP[tip]], pts[0]) * 0.95;
export const tOnString = (p: Pt, s: GString) => {
  const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
  return clamp(((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
};
// Fretting at t leaves the longer side vibrating: pitch rises up to an octave at the middle
export function setFret(s: GString, t: number, owner: string) {
  t = clamp(t, 0.03, 0.97);
  let f = s.freq / Math.max(t, 1 - t);
  if (chord.on) f = snapChord(f);
  else if (snapToScale) f = snapFreq(f);
  const changed = !s.fret || Math.abs(s.fret.freq - f) > 0.01;
  s.fret = { t, freq: f, owner };
  if (changed) sendPitch(s);
}
export function releaseFret(s: GString) { if (s.fret) { s.fret = null; sendPitch(s); } }
export function releaseFretsOf(owner: string) { for (const s of strings) if (s.fret && s.fret.owner.startsWith(owner)) releaseFret(s); }
export function muteString(s: GString, nowMs: number) {
  if (s.muteT && nowMs - s.muteT < 250) return;
  s.muteT = nowMs;
  stopVoice(s);
  s.dampT = nowMs / 1000;
}
function updateFrets(h: Hand, key: string, nowMs: number) {
  h.fretCand = h.fretCand || {};
  for (const j of FRET_TIPS) {
    const owner = `${key}:${j}`, p = h.cur[j], v = h.speed[j] || 0;
    const held = strings.find((s) => s.fret && s.fret.owner === owner);
    if (held) {
      if (segDist(p, held.a, held.b) > FRET_AWAY || v > 600) releaseFret(held);
      else setFret(held, tOnString(p, held), owner);
      continue;
    }
    let best: GString | null = null, bd = FRET_NEAR;
    for (const s of strings) {
      if (s.fret) continue;
      const d = segDist(p, s.a, s.b);
      if (d < bd) { bd = d; best = s; }
    }
    const c = h.fretCand[j];
    if (!best || v > FRET_SLOW) { h.fretCand[j] = null; continue; }
    if (c && c.s === best) { if (nowMs - c.since > FRET_HOLD) { setFret(best, tOnString(p, best), owner); h.fretCand[j] = null; } }
    else h.fretCand[j] = { s: best, since: nowMs };
  }
}

// MediaPipe's "Left"/"Right" label can flip for a frame, which used to look like one hand
// vanishing and a new one appearing: a dropped grab, or a half-made string committed.
// Hands are matched to last frame's by where they are instead.
let handSeq = 0;
function matchHands(list: NormalizedLandmark[][], r: VideoRect) {
  const keys = Object.keys(hands), out = new Array(list.length).fill(null), taken = new Set();
  const pos = list.map((lm) => toScreen(lm[9], r)); // middle knuckle: steady while fingers move
  const pairs: [number, number, string][] = []; // distance, new hand, known hand
  list.forEach((_, i) => keys.forEach((k) => { if (hands[k].anchor) pairs.push([dist(pos[i], hands[k].anchor), i, k]); }));
  pairs.sort((p, q) => p[0] - q[0]);
  const far = 0.3 * Math.max(W, H);
  for (const [d, i, k] of pairs) if (d < far && out[i] === null && !taken.has(k)) { out[i] = k; taken.add(k); }
  return out.map((k, i) => { const key = k || `hand${++handSeq}`; return { key, anchor: pos[i] }; });
}
const HAND_GRACE_MS = 250; // a hand missing for a frame or two keeps its pinch, grab and frets
const AIM_MS = 350;        // how long a peg you pointed at stays the one a pinch will grab
export function processHands(res: { landmarks: NormalizedLandmark[][]; handedness?: Category[][] }, nowMs = performance.now(), force = false) {
  const r = videoRect();
  const tS = nowMs / 1000;
  const seen = new Set<string>();
  const pinchPoints: [string, Pt][] = [];
  const list = res.landmarks || [];
  if (list.length) { lastHandsSeen = nowMs; if (calib.state === "offer-pending") offerCalibration(); }
  const ids = matchHands(list, r);
  let chordIdx = -1;
  if (chord.on && list.length >= 2) {
    // The hand on the chord side of the screen (left unless Setup says right) holds the chord,
    // and keeps that job while both hands are up, even if the strumming hand sweeps past it
    chordIdx = ids.findIndex((x) => x.key === chord.handKey);
    if (chordIdx < 0) {
      const xs = list.map((lm) => toScreen(lm[9], r).x);
      chordIdx = xs.indexOf(chord.side === "right" ? Math.max(...xs) : Math.min(...xs));
      chord.handKey = ids[chordIdx].key;
    }
  }
  list.forEach((lm, i) => {
    const { key, anchor } = ids[i];
    seen.add(key);
    const h = hands[key] || (hands[key] = { pinching: false, fist: false, grab: null, cur: {}, prev: {}, speed: {}, tipT: 0,
      filters: Array.from({ length: 21 }, () => [new OneEuro(), new OneEuro()] as [OneEuro, OneEuro]),
      seenT: nowMs, bornT: nowMs, ghost: false, size: 100, pts: [], pd: 1, openFrames: 0,
      chordHand: false, fingers: 0, chordCand: 0, chordCandT: 0, palmT: 0, palm: { x: 0, y: 0 }, pinchPoint: { x: 0, y: 0 } });
    h.anchor = anchor; h.seenT = nowMs; h.ghost = false; h.bornT ??= nowMs;
    h.chordHand = i === chordIdx;
    h.label = res.handedness?.[i]?.[0]?.categoryName || "";
    const pts = lm.map((p, j) => {
      const s = toScreen(p, r);
      return { x: h.filters[j][0].filter(s.x, tS), y: h.filters[j][1].filter(s.y, tS) };
    });
    h.pts = pts;
    h.palm = { x: (pts[0].x + pts[5].x + pts[9].x + pts[13].x + pts[17].x) / 5, y: (pts[0].y + pts[5].y + pts[9].y + pts[13].y + pts[17].y) / 5 };

    // Fist: all four fingers curled (stays a fist until two straighten)
    const nCurled = [8, 12, 16, 20].filter((t) => curled(pts, t)).length;
    h.fist = h.fist ? nCurled >= 3 : nCurled === 4;

    // Pinch = thumb tip close to index tip, measured relative to hand size.
    // Two thresholds (hysteresis) so it does not flicker on and off.
    const handSize = dist(pts[0], pts[9]) || 1;
    h.size = handSize;
    if (camOn) checkEdgeOn(h, nowMs);
    const pd = dist(pts[4], pts[8]) / handSize;
    h.pd = pd;
    const was = h.pinching;
    // Letting go needs two frames in a row: one jittery frame mid-drag no longer drops the peg
    if (h.fist) { h.pinching = false; h.openFrames = 0; }
    // A hand the tracker has only just found is often blurred: no pinch in its first 120 ms
    else if (!h.pinching && pd < pinchOn) h.pinching = nowMs - h.bornT >= 120;
    else if (h.pinching && pd > pinchOff) { h.openFrames = (h.openFrames || 0) + 1; if (h.openFrames >= 2) h.pinching = false; }
    else h.openFrames = 0;
    h.pinchPoint = mid(pts[4], pts[8]);
    if (calib.active) { calibSample(pd); h.pinching = false; return; } // no playing while tuning

    // Aim: while the hand is open, remember the peg the fingertip (or the pinch point) is near.
    // Closing thumb to index then grabs THAT peg, even though the pinch lands a little away.
    const reach = handReach(h);
    if (!h.pinching && !h.fist) {
      // Open hand: the fingertip points. Closing: the aim slides to where thumb and index meet.
      const c = pinchCloseness(h), ap = { x: pts[8].x + (h.pinchPoint.x - pts[8].x) * c, y: pts[8].y + (h.pinchPoint.y - pts[8].y) * c };
      h.aimPoint = ap;
      let best: { s: GString; end: End } | null = null, bd = reach * 1.25;
      for (const s of strings) for (const end of ["a", "b"] as const) {
        if (isHeld(s, end)) continue;
        const d = dist(ap, s[end]);
        if (d < bd) { bd = d; best = { s, end }; }
      }
      if (best) h.aim = h.aim && h.aim.s === best.s && h.aim.end === best.end ? Object.assign(h.aim, { t: nowMs }) : { ...best, t: nowMs, since: nowMs };
      else if (h.aim && nowMs - h.aim.t > AIM_MS) h.aim = null;
    }

    if (was !== h.pinching) {
      h.prev = {};
      if (h.pinching) {
        let target = nearestEnd(h.pinchPoint, reach); // pinch near an end = grab it
        const aimed = h.aim && nowMs - h.aim.t < AIM_MS && strings.includes(h.aim.s) && !isHeld(h.aim.s, h.aim.end) ? h.aim : null;
        if (aimed && (!target || dist(h.pinchPoint, aimed.s[aimed.end]) < reach * 2.2)) target = aimed;
        h.grab = startGrab(h.pinchPoint, target);
        h.aim = null;
      } else if (h.grab) { releaseGrab(h.grab); h.grab = null; }
    }
    if (h.grab && !strings.includes(h.grab.s)) { grabs.delete(h.grab); h.grab = null; } // removed under the hand
    if (h.grab) moveGrab(h.grab, h.pinchPoint);

    // Fingertips: where they are now, where they were, how fast they move
    const dt = (nowMs - h.tipT) / 1000;
    h.raw = h.raw || {};
    for (const j of PLAY_TIPS) {
      const prev = h.cur[j], rawPrev = h.raw[j];
      h.prev[j] = prev;
      h.raw[j] = pts[j];
      h.cur[j] = predict(rawPrev, pts[j], dt);
      h.speed[j] = rawPrev && dt > 0 ? dist(rawPrev, pts[j]) / dt : 0;
    }
    h.tipT = nowMs;
    h.tip = h.cur[8];

    if (h.pinching) { if (!h.grab) pinchPoints.push([key, h.pinchPoint]); releaseFretsOf(key); }
    else if (h.chordHand) { releaseFretsOf(key); readChordHand(h, pts, nowMs); } // shows chords, doesn't play
    else if (h.fist) {
      releaseFretsOf(key);
      for (const s of strings) if (segDist(h.palm, s.a, s.b) < 45) muteString(s, nowMs);
    } else {
      updateFrets(h, key, nowMs);
      for (const j of pluckFingers === "index" ? [8] : PLAY_TIPS) {
        if (strings.some((s) => s.fret && s.fret.owner === `${key}:${j}`)) continue; // a fretting finger doesn't pluck
        tryPluck(h.prev[j], h.cur[j], dt, key, `:${j}`);
      }
    }
  });
  for (const k in hands) if (!seen.has(k)) {
    const h = hands[k];
    if (!force && nowMs - (h.seenT ?? 0) < HAND_GRACE_MS) { // briefly lost: hold everything where it was
      h.ghost = true;
      if (h.pinching && !h.grab) pinchPoints.push([k, h.pinchPoint]);
      continue;
    }
    if (h.grab) releaseGrab(h.grab);
    releaseFretsOf(k);
    delete hands[k];
  }
  sendHandCC();
  // A steady order, so a two-hand string's ends never swap between frames
  updateDraft(pinchPoints.sort((p, q) => (p[0] < q[0] ? -1 : 1)).map((x) => x[1]), nowMs);
}
// Fingers held up: 1 to 5. A count has to hold for 120 ms, so passing through 3 on the way
// from 2 to 4 doesn't flash a chord.
function fingerCount(pts: Pt[], size: number) {
  let n = [8, 12, 16, 20].filter((t) => !curled(pts, t)).length;
  if (dist(pts[4], pts[5]) > 0.5 * size) n++; // thumb out
  return n;
}
function readChordHand(h: Hand, pts: Pt[], nowMs: number) {
  const n = fingerCount(pts, h.size);
  h.fingers = n;
  // A moving hand blurs, and its finger count with it: only a hand that's nearly still changes chord
  const moving = h.palmPrev && dist(h.palm, h.palmPrev) / Math.max(0.001, (nowMs - h.palmT) / 1000) > 500;
  h.palmPrev = h.palm; h.palmT = nowMs;
  if (n < 1 || n > 5 || moving) { h.chordCand = 0; return; }
  if (h.chordCand !== n) { h.chordCand = n; h.chordCandT = nowMs; return; }
  if (nowMs - h.chordCandT >= 180) setChord(n - 1);
}
// Fingertip prediction: camera frames arrive a little late, so we extrapolate each
// fingertip forward by predictMs along its current motion. 0 turns it off.
export let predictMs = 16;
function predict(prev: Pt, p: Pt, dt: number) {
  if (!prev || !predictMs || dt <= 0 || dt > 0.2) return { x: p.x, y: p.y };
  const k = predictMs / 1000 / dt;
  return { x: p.x + (p.x - prev.x) * k, y: p.y + (p.y - prev.y) * k };
}

// Making a string takes a held pinch. A split-second "pinch" (a blurred hand mid-strum, or
// a tracking glitch) is not one, so it never leaves a stray string behind.
const DRAFT_MIN_MS = 250;
function updateDraft(pp: Pt[], nowMs = performance.now()) {
  if (lockUntilRelease) { if (pp.length === 0) lockUntilRelease = false; draft = null; return; }
  if (pp.length >= 2) draft = { a: pp[0], b: pp[1], two: true, t0: draft ? draft.t0 : nowMs }; // held since the first pinch
  else if (pp.length === 1) {
    if (!draft) draft = { a: pp[0], b: pp[0], two: false, t0: nowMs };
    else if (draft.two) commitDraft(nowMs);
    else draft.b = pp[0];
  } else if (draft) commitDraft(nowMs);
}
// A new string sounds its note softly as it's made, so you hear what you just built
export function newStringFrom(a: Pt, b: Pt) {
  const s = addString(a, b);
  coachEvent("string");
  pluck(s, 0.5, 0.3, "new", false);
  noticeA440(s);
}
function commitDraft(nowMs = performance.now()) {
  if (draft && dist(draft.a, draft.b) > 60 && nowMs - draft.t0 >= DRAFT_MIN_MS) newStringFrom(draft.a, draft.b);
  draft = null;
  lockUntilRelease = true;
}

// Other modules change these through setters (imports are read-only)
export function setPluckFingers(v: typeof pluckFingers) { pluckFingers = v; return v; }
export function setPredictMs(v: typeof predictMs) { predictMs = v; return v; }
export function setLastHandsSeen(v: typeof lastHandsSeen) { lastHandsSeen = v; return v; }

// Runs once at startup, in page order (main.ts calls it)
export function initGestures() {
  try {
    const c = JSON.parse(localStorage.getItem(CALIB_KEY) || "null");
    if (c && c.on) { pinchOn = c.on; pinchOff = c.off; }
  } catch {}
  calibGo.onclick = startCalibration;
  $("calibSkip").onclick = () => closeCalibration(!calib.active);
  $("calibOpen").onclick = startCalibration;
  {
    const P = [[50,95],[38,86],[29,76],[22,66],[17,57],[40,58],[38,42],[37,32],[36,23],[50,56],[50,38],[50,27],[50,17],
      [59,58],[61,42],[62,32],[63,24],[67,63],[71,51],[73,43],[75,36]];
    const L = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
    hintEl.querySelector("svg")!.innerHTML =
      `<path class="bones" d="${L.map(([a, b]) => `M${P[a][0]} ${P[a][1]}L${P[b][0]} ${P[b][1]}`).join("")}"/>` +
      P.map((p, j) => `<circle class="${[4, 8, 12, 16, 20].includes(j) ? "tipj" : "joint"}" cx="${p[0]}" cy="${p[1]}" r="${[4, 8, 12, 16, 20].includes(j) ? 2.6 : 1.8}"/>`).join("");
  }
  lumaCanvas.width = 24;   lumaCanvas.height = 14;
}
