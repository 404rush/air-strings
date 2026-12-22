import { $ } from "../core/dom";
import { heardDelay } from "./latency";
import { clamp } from "../core/util";
import { actx, initAudio } from "./engine";
import { strings } from "../core/strings";
import { pluck } from "../core/pluck";
import { setStatus } from "../ui/toast";
import type { GString, LoopEvent } from "../types";

// ---------- loop recorder ----------
// idle --L--> rec --L--> play --L--> ready (stopped, kept) --L--> play ...
// Shift+L deletes the loop. While playing, what you pluck is added as a new layer:
// each trip around the loop is one layer, and U removes the most recent one.
// With "fit to the beat" on, the loop length is rounded to whole bars of the tempo.

export const looper = { state: "idle" as "idle" | "rec" | "play" | "ready", start: 0, length: 0, events: [] as LoopEvent[], phase: 0, layer: 0, warned: false };
export const loopBtn = $("loop");
export const nowS = () => performance.now() / 1000;
// clock: a groove or a song is keeping the beat (anchor is where its beats fall)
export const tempo = { bpm: 90, metronome: false, fit: true, snap: false, anchor: 0, clock: false };
const inTime = () => tempo.metronome || tempo.clock;
// Snap to the beat: loop notes move to the nearest sixteenth, so a loop sounds tight even
// though a camera hears your hand a few frames late. You still hear what you played live.
const loopStep = () => beatLen() / 4;
const snapLoopT = (t: number, len: number) => (tempo.snap ? (Math.round(t / loopStep()) * loopStep()) % len : t);
export const beatLen = () => 60 / tempo.bpm, barLen = () => 4 * beatLen();

export function recordPluck(s: GString, t: number, vel: number) {
  // You play to what you hear, which arrives heardDelay() late: take it off, so the loop plays back in time
  const late = heardDelay();
  if (looper.state === "rec") { if (looper.events.length < 4 * LOOP_MAX_EVENTS) looper.events.push({ t: nowS() - late - looper.start, s, pos: t, vel, layer: 0 }); }
  // Use the phase the scheduler already passed this frame, so the new note
  // is not replayed instantly and comes back on the next time around.
  else if (looper.state === "play") looper.events.push({ t: snapLoopT((((looper.phase - late) % looper.length) + looper.length) % looper.length, looper.length), s, pos: t, vel, layer: looper.layer });
}
export function toggleLoop() {
  if (looper.state === "idle") {
    looper.state = "rec"; looper.events = []; looper.layer = 0;
    // With the metronome, a groove or a song keeping time, recording starts on the nearest beat
    looper.start = inTime() ? nearestBeat(nowS()) : nowS();
    setStatus(inTime() ? "Recording in time with the beat. Press loop again to finish." : "Recording. Play something, then press loop again.");
  } else if (looper.state === "rec") {
    let len = nowS() - looper.start;
    if (!looper.events.length || len < 0.5) { looper.state = "idle"; setStatus("Nothing was played, so there's no loop yet."); return; }
    if (tempo.fit) len = Math.max(1, Math.round(len / barLen())) * barLen();
    if (looper.events.length > LOOP_MAX_EVENTS) looper.events = looper.events.slice(-LOOP_MAX_EVENTS);
    for (const ev of looper.events) ev.t = snapLoopT(((ev.t % len) + len) % len, len);
    Object.assign(looper, { state: "play", length: len, start: inTime() ? nearestBeat(nowS()) : nowS(), phase: 0, layer: 1 });
    saveLoop();
    setStatus(`Looping ${tempo.fit ? `${Math.round(len / barLen())} bar${Math.round(len / barLen()) === 1 ? "" : "s"}` : `${len.toFixed(1)}s`}. Anything you play now is added as a layer.`);
  } else if (looper.state === "play") {
    looper.state = "ready";
    setStatus("Loop stopped. Press loop to play it again.");
  } else if (looper.state === "ready") {
    Object.assign(looper, { state: "play", start: nowS(), phase: 0 });
    looper.layer = Math.max(0, ...looper.events.map((e) => e.layer)) + 1;
  }
}
export function clearLoop() {
  if (looper.state === "idle") return;
  Object.assign(looper, { state: "idle", events: [], length: 0, warned: false });
  saveLoop();
  setStatus("Loop deleted.");
}
export function undoLayer() {
  if (!looper.events.length) return;
  const top = Math.max(...looper.events.map((e) => e.layer));
  looper.events = looper.events.filter((e) => e.layer !== top);
  if (!looper.events.length) { clearLoop(); return; }
  saveLoop();
  setStatus("Removed the last layer.");
}
// A long jam keeps adding layers. Past these limits the oldest overdub goes, so the loop
// (and the tick ring on its button) never grows without end and slows everything down.
const LOOP_MAX_LAYERS = 12, LOOP_MAX_EVENTS = 600;
function trimLoop() {
  let dropped = false;
  for (;;) {
    const layers = [...new Set(looper.events.map((e) => e.layer))].sort((a, b) => a - b);
    if (layers.length <= 1 || (layers.length <= LOOP_MAX_LAYERS && looper.events.length <= LOOP_MAX_EVENTS)) break;
    const oldest = layers[0] === 0 && layers.length > 1 ? layers[1] : layers[0]; // keep the first take, drop the oldest overdub
    looper.events = looper.events.filter((e) => e.layer !== oldest);
    dropped = true;
  }
  if (dropped && !looper.warned) { looper.warned = true; setStatus("The loop is full, so the oldest layer was dropped to make room."); }
}
export function runLooper() {
  if (looper.state !== "play") return;
  const ph = (nowS() - looper.start) % looper.length;
  const last = looper.phase;
  if (ph < last) { // went round: anything new from here on is a new layer
    if (looper.events.some((e) => e.layer === looper.layer)) { looper.layer++; trimLoop(); saveLoop(); }
  }
  for (const ev of looper.events) {
    const hit = ph >= last ? ev.t > last && ev.t <= ph : ev.t > last || ev.t <= ph;
    if (hit && strings.includes(ev.s)) pluck(ev.s, ev.pos, ev.vel, "loop", false);
  }
  looper.phase = ph;
}
// Saved with the layout: events point at strings by their position in the layout
const LOOP_KEY = "airStrings.loop.v1";
function saveLoop() {
  try {
    const real = strings.filter((s) => !s.intro);
    const events = looper.events.filter((e) => real.includes(e.s)).map((e) => ({ t: +e.t.toFixed(3), i: real.indexOf(e.s), pos: +e.pos.toFixed(3), vel: +e.vel.toFixed(2), layer: e.layer }));
    if (looper.state === "idle" || !events.length) localStorage.removeItem(LOOP_KEY);
    else localStorage.setItem(LOOP_KEY, JSON.stringify({ length: looper.length, events }));
  } catch {}
}
export function loadLoop() {
  try {
    const d = JSON.parse(localStorage.getItem(LOOP_KEY) || "null");
    if (!d) return;
    const real = strings.filter((s) => !s.intro);
    type Saved = Omit<LoopEvent, "s"> & { i: number }; // events are saved with the string's index
    const events = (d.events as Saved[]).filter((e) => real[e.i]).map((e) => ({ ...e, s: real[e.i] }));
    if (events.length) Object.assign(looper, { state: "ready", length: d.length, events, phase: 0 });
  } catch {}
}

// ---------- tempo and metronome ----------
// Clicks are scheduled slightly ahead on the audio clock, so they stay steady even if
// drawing hiccups. They go straight to the speakers, so they never end up in clips.
export let metroTimer = 0, nextBeat = 0, beatCount = 0, lastBeatFlash = 0;
export function flashBeat() { lastBeatFlash = performance.now(); }
function nearestBeat(t: number) { const b = beatLen(); return tempo.anchor + Math.round((t - tempo.anchor) / b) * b; }
export function click(atAudio: number, accent: boolean) {
  const o = actx.createOscillator(), gn = actx.createGain();
  o.frequency.value = accent ? 1650 : 1100;
  gn.gain.setValueAtTime(0.0001, atAudio);
  gn.gain.exponentialRampToValueAtTime(accent ? 0.35 : 0.2, atAudio + 0.002);
  gn.gain.exponentialRampToValueAtTime(0.0001, atAudio + 0.05);
  o.connect(gn).connect(actx.destination);
  o.start(atAudio); o.stop(atAudio + 0.06);
}
export function setMetronome(on: boolean) {
  tempo.metronome = on;
  clearInterval(metroTimer);
  if (!on) return;
  initAudio();
  tempo.anchor = nowS(); nextBeat = tempo.anchor; beatCount = 0;
  metroTimer = setInterval(() => {
    const offset = nowS() - actx.currentTime; // performance clock minus audio clock
    while (nextBeat < nowS() + 0.12) {
      if (nextBeat >= nowS() - 0.01) click(nextBeat - offset, beatCount % 4 === 0);
      const when = nextBeat;
      setTimeout(() => (lastBeatFlash = performance.now()), Math.max(0, (when + heardDelay() - nowS()) * 1000)); // flash when you hear it
      nextBeat += beatLen(); beatCount++;
    }
  }, 25);
}
export function setBpm(v: number) { setBpmExact(Math.round(v)); }
// A song's tempo is rarely a whole number, and loops must stay with it for minutes
export function setBpmExact(v: number) {
  tempo.bpm = clamp(v, 40, 220);
  if (tempo.metronome) { tempo.anchor = nowS(); nextBeat = tempo.anchor; beatCount = 0; }
  for (const id of ["bpmVal", "backBpmVal"] as const) $(id).textContent = `${Math.round(tempo.bpm * 10) / 10} bpm`;
  for (const id of ["bpm", "backBpm"] as const) $(id).value = String(Math.round(tempo.bpm));
}
let taps: number[] = [];
export function tapTempo() {
  const t = nowS();
  taps = taps.filter((x) => t - x < 2.5); taps.push(t);
  if (taps.length >= 3) setBpm((60 * (taps.length - 1)) / (taps[taps.length - 1] - taps[0]));
}
