import { $ } from "../core/dom";
import { canvas, g } from "../core/stage";
import { actx, initAudio, recordTap } from "./engine";
import { BONE, DISPLAY_FONT, UI_FONT } from "../draw/draw";
import { setStatus } from "../ui/toast";

// ---------- clip recording ----------
// Records the stage canvas (camera, strings, sparks) plus the instrument's sound.
// The dock and messages are page UI, so the clip stays clean.

export let recorder: MediaRecorder | null = null, recChunks: Blob[] = [], recStart = 0, recTimer = 0;
const recBtn = $("recBtn"), recPill = $("recPill"), recTime = $("recTime");
const REC_TYPES = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
const REC_MAX_S = 120;
// Drawn exactly where the page wordmark sits (which hides while recording),
// so nothing changes on screen but the clip carries the title.
export function drawWatermark() {
  const mark = $("mark"), r = mark.getBoundingClientRect();
  g.textBaseline = "top";
  g.font = `400 26px ${DISPLAY_FONT}`;
  g.fillStyle = `rgb(${BONE})`;
  g.fillText("Air Strings", r.left, r.top + 1);
  const w = g.measureText("Air Strings").width;
  g.font = `400 13px ${UI_FONT}`;
  g.fillStyle = "#9C93B8";
  g.fillText("﹏𓊝﹏", r.left + w + 10, r.top + 6);
  g.textBaseline = "alphabetic";
}
export function startRecording() {
  if (recorder) return stopRecording();
  if (!window.MediaRecorder || !canvas.captureStream) { setStatus("This browser can't record clips. Try Chrome, Edge or Firefox.", { error: true }); return; }
  initAudio(); actx.resume();
  const type = REC_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...recordTap.stream.getAudioTracks()]);
  try { recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 }); }
  catch { recorder = new MediaRecorder(stream); }
  recChunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
  recorder.onstop = saveClip;
  recorder.start(1000);
  recStart = performance.now();
  document.body.classList.add("recording");
  recPill.hidden = false; recBtn.classList.add("recording"); recBtn.setAttribute("aria-label", "Stop recording");
  recTimer = setInterval(() => {
    const s = Math.floor((performance.now() - recStart) / 1000);
    recTime.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    if (s >= REC_MAX_S) stopRecording();
  }, 250);
}
function stopRecording() {
  if (!recorder) return;
  clearInterval(recTimer);
  const r = recorder; recorder = null;
  r.stop();
  document.body.classList.remove("recording");
  recPill.hidden = true; recBtn.classList.remove("recording"); recBtn.setAttribute("aria-label", "Record a clip");
}
function saveClip() {
  const type = recChunks[0]?.type || "video/webm";
  const blob = new Blob(recChunks, { type });
  const ext = type.includes("mp4") ? "mp4" : "webm";
  const d = new Date(), pad = (n: number) => String(n).padStart(2, "0");
  const name = `air-strings-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.${ext}`;
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  setStatus(`Clip saved to your downloads as ${name}.`);
  window.lastClip = blob; // handy for debugging
}

// Runs once at startup, in page order (main.ts calls it)
export function initClip() {
  recBtn.onclick = startRecording;
  $("recStop").onclick = stopRecording;
}
