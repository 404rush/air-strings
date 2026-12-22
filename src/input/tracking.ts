import trackerSource from "../workers/tracker.ts?inline";
import type { Category, HandLandmarker as Landmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import { $ } from "../core/dom";
import { CJS_URL, MODEL_URL, resolveAssets, TASKS_URL } from "../core/assets";
import { video } from "../core/stage";
import { dist } from "../core/util";
import { calib, CALIB_KEY, hands, processHands, setLastHandsSeen } from "./gestures";
import { rate } from "../ui/look";
import { camOn, stats } from "../core/frame";
import { setStatus } from "../ui/toast";
import { camPill } from "./camera";
import type { Hand } from "../types";

// ---------- startup ----------
// ---------- hand tracking pipeline ----------
// Each new camera frame (requestVideoFrameCallback) is shrunk to 640 px wide and sent to
// the tracking worker. Only one frame is in flight at a time, so frames never queue up.
// If the worker can't start, tracking runs on the main thread instead.

export interface Tracker {
  mode: "worker" | "main"; delegate: string;
  busy: boolean; sentAt?: number;   // a frame is out for tracking, sent at this time
  worker?: Worker; landmarker?: Landmarker;
}
export let tracker: Tracker | null = null;
export const trackTimes: number[] = [], renderTimes: number[] = [];
function startWorkerTracker() {
  return new Promise<Tracker>((resolve, reject) => {
    const src = trackerSource;
    let worker;
    try { worker = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" }))); }
    catch (e) { reject(e); return; }
    const t: Tracker = { mode: "worker", worker, busy: false, delegate: "" };
    const timer = setTimeout(() => { worker.terminate(); reject(new Error("worker timed out")); }, 30000);
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") { clearTimeout(timer); t.delegate = m.delegate; resolve(t); }
      else if (m.type === "error") { clearTimeout(timer); worker.terminate(); reject(new Error(m.message)); }
      else if (m.type === "result") { t.busy = false; trackerStalls = 0; onTrackResult(m, m.detectMs, m.captured, m.sent); }
    };
    worker.onerror = (e) => { clearTimeout(timer); reject(e); if (tracker === t) recoverTracker(); }; // a crash after starting
    worker.postMessage({ type: "init", base: TASKS_URL, cjs: CJS_URL, model: MODEL_URL });
  });
}
async function startMainTracker(): Promise<Tracker> {
  const { FilesetResolver, HandLandmarker } = await import(`${TASKS_URL}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${TASKS_URL}/wasm`);
  const make = (delegate: string) => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate }, runningMode: "VIDEO", numHands: 2,
    minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.5,
  });
  let delegate = "GPU", lm: Landmarker;
  try { lm = await make("GPU"); } catch { delegate = "CPU"; lm = await make("CPU"); }
  return { mode: "main", landmarker: lm, busy: false, delegate };
}
// If the tracking worker crashes mid-session (out of memory, say), the frame it was working
// on never comes back. Without this, "busy" stayed set and tracking stopped for good, silently.
export let trackerStalls = 0, restarting = false;
async function recoverTracker() {
  if (restarting) return;
  restarting = true;
  setStatus("Hand tracking stalled. Restarting it…", { sticky: true });
  try { tracker?.worker?.terminate(); } catch {}
  try { tracker = await startWorkerTracker(); }
  catch { try { tracker = await startMainTracker(); } catch { tracker = null; } }
  restarting = false; trackerStalls = 0;
  setStatus(tracker ? "Hand tracking is back." : "Hand tracking stopped. Reload the page to start it again.", { error: !tracker });
}
async function pumpFrame(meta: VideoFrameCallbackMetadata | null) {
  if (!tracker || restarting || video.readyState < 2) return;
  if (tracker.busy) {
    if (performance.now() - (tracker.sentAt ?? 0) > 2000) { tracker.busy = false; if (++trackerStalls >= 3) recoverTracker(); }
    return;
  }
  const sent = performance.now();
  const captured = meta?.captureTime || meta?.presentationTime || sent;
  if (tracker.mode === "worker") {
    tracker.busy = true; tracker.sentAt = sent;
    try {
      const vw = video.videoWidth, vh = video.videoHeight, k = Math.min(1, 640 / vw);
      const bitmap = await createImageBitmap(video, { resizeWidth: Math.round(vw * k), resizeHeight: Math.round(vh * k), resizeQuality: "low" });
      tracker.worker!.postMessage({ type: "frame", bitmap, ts: sent, captured }, [bitmap]);
    } catch { tracker.busy = false; }
  } else {
    let res;
    // a bad frame is skipped; three seconds of nothing but bad frames restarts tracking
    try { res = tracker.landmarker!.detectForVideo(video, sent); } catch { if (++trackerStalls >= 90) recoverTracker(); return; }
    trackerStalls = 0;
    onTrackResult(res, performance.now() - sent, captured, sent);
  }
}
let lastTrackResult = 0;
export function dropStaleHands(nowMs: number) {
  if (tracker && Object.keys(hands).length && nowMs - lastTrackResult > 700) processHands({ landmarks: [] }, nowMs, true);
}
let lastQuality = 0, slowSince = 0, edgeSince = 0;
const tipsShown = new Set<string>();
function tipOnce(key: string, msg: string) { if (tipsShown.has(key)) return; tipsShown.add(key); setStatus(msg); }
export function updateTrackingQuality(nowMs: number) {
  if (!camOn || !tracker || nowMs - lastQuality < 500) return;
  lastQuality = nowMs;
  const fps = nowMs - (trackTimes.at(-1) || 0) < 1000 ? Math.round(rate(trackTimes)) : 0;
  const q = $("camQuality");
  q.textContent = fps ? `${fps} fps` : "";
  camPill.querySelector<HTMLElement>(".led")!.style.background = !fps ? "" : fps < 15 ? "#E5A93B" : "";
  if (fps && fps < 15) { slowSince ||= nowMs; if (nowMs - slowSince > 4000) tipOnce("slow", `Hand tracking is slow (${fps} frames a second). More light on your hands, or closing other tabs, helps.`); }
  else slowSince = 0;
}
// A hand turned side-on hides its palm, and the tracker loses it. Spot it and say so, once.
export function checkEdgeOn(h: Hand, nowMs: number) {
  const ratio = dist(h.pts[5], h.pts[17]) / (h.size || 1);
  if (ratio < 0.3) { edgeSince ||= nowMs; if (nowMs - edgeSince > 1500) tipOnce("edge", "Turn your palms a little toward the camera. Hands seen side-on are hard to track."); }
  else edgeSince = 0;
}
function onTrackResult(res: { landmarks: NormalizedLandmark[][]; handedness?: Category[][] }, detectMs: number, captured: number, _sent: number) {
  const now = performance.now();
  lastTrackResult = now;
  stats.detectMs = detectMs; stats.detections++;
  if (res.landmarks?.length) stats.handFrames++;
  stats.frameAge = now - captured;
  trackTimes.push(now); if (trackTimes.length > 30) trackTimes.shift();
  processHands(res, now);
}
// One frame loop per camera session: turning the camera off and on quickly used to leave
// the old loop running too, and every frame was sent for tracking twice
export let camGen = 0;
export function watchVideoFrames() {
  const gen = ++camGen, live = () => camOn && gen === camGen;
  if (video.requestVideoFrameCallback) {
    const onFrame = (_now: number, meta: VideoFrameCallbackMetadata) => { if (!live()) return; pumpFrame(meta); video.requestVideoFrameCallback(onFrame); };
    video.requestVideoFrameCallback(onFrame);
  } else {
    let last = -1;
    const poll = () => { if (!live()) return; if (video.currentTime !== last) { last = video.currentTime; pumpFrame(null); } requestAnimationFrame(poll); };
    poll();
  }
}
export async function loadHandModel() {
  setStatus("Loading hand tracking…", { sticky: true });
  await resolveAssets();
  try {
    let forceMain = false;
    try { forceMain = localStorage.getItem("airStrings.trackMain") === "1"; } catch {}
    try { if (forceMain) throw new Error("main thread chosen in the performance panel"); tracker = await startWorkerTracker(); }
    catch (e) { console.warn("Tracking on the main thread:", (e as Error).message || e); tracker = await startMainTracker(); }
    setStatus("Ready. Pinch with both hands and pull apart.");
    setLastHandsSeen(performance.now());
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(CALIB_KEY) || "null"); } catch {}
    if (!saved) calib.state = "offer-pending"; // offered the first time a hand shows up
  } catch (e) {
    console.error(e);
    setStatus("Hand tracking didn't load. Check your connection and reload. The mouse still works.", { error: true });
  }
}
