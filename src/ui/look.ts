import { $ } from "../core/dom";
import { actx } from "../audio/engine";
import { buzz } from "../core/pluck";
import { calibEl, lastHandsSeen, predictMs, setPredictMs } from "../input/gestures";
import { INK, setBONE, setBRASS, setGLOW_L, setGLOW_OP, setINK, setTheme, theme } from "../draw/draw";
import { backdrop, storeBackdrop } from "../draw/sand";
import { SETTINGS_KEY } from "../features/settings";
import { setupCard } from "./setup";
import { camOn, stats } from "../core/frame";
import { setStatus } from "./toast";
import { renderTimes, tracker, trackTimes } from "../input/tracking";
import { helpCard, toggleHelp } from "./controls";

// ---------- look: theme, focus mode, full screen ----------

export function applyTheme(name: string, announce = true) {
  setTheme(name === "workbench" ? "workbench" : "night");
  document.body.classList.toggle("workbench", theme === "workbench");
  if (theme === "workbench") { setBRASS("#8E6A2A"); setBONE("42,37,32"); setINK("#EADDC2"); setGLOW_OP("source-over"); setGLOW_L(45); }
  else { setBRASS("#D4A857"); setBONE("234,228,216"); setINK("#15102A"); setGLOW_OP("lighter"); setGLOW_L(60); }
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = INK;
  $("themeSel").value = theme;
  try { const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); st.theme = theme; localStorage.setItem(SETTINGS_KEY, JSON.stringify(st)); } catch {}
  if (announce) setStatus(theme === "workbench" ? "Workbench look: daylight and maple." : "Night stage look.");
}
export function setBackdrop(v: string, announce = true) {
  storeBackdrop(v === "sand" ? "sand" : "plain"); // older saves say "spotlight": that's plain now
  $("backSel").value = backdrop;
  $("sandBtn").setAttribute("aria-pressed", String(backdrop === "sand"));
  $("sandIntro").setAttribute("aria-pressed", String(backdrop === "sand"));
  $("sandIntro").textContent = backdrop === "sand" ? "Sand: on" : "Sand: off";
  try { const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); st.backdrop = backdrop; localStorage.setItem(SETTINGS_KEY, JSON.stringify(st)); } catch {}
  if (announce) setStatus(backdrop === "sand" ? "Sand on: each note shakes the sand into a new figure." : "Sand off: a plain stage.");
}

// Focus mode: with the camera on and hands in view, the dock fades after 4 seconds
// without mouse or keyboard. Any mouse move or key brings it back.
let lastPointerActivity = performance.now(), focusAllowed = true;
export function updateFocusMode(nowMs: number) {
  const panelOpen = !helpCard.hidden || !setupCard.hidden || !calibEl.hidden;
  const on = focusAllowed && camOn && !panelOpen && nowMs - lastPointerActivity > 4000 && nowMs - lastHandsSeen < 1500;
  if (document.body.classList.contains("focus") !== on) document.body.classList.toggle("focus", on);
}

// ---------- performance panel ----------
// Hand-to-sound estimate: one camera frame of exposure and transfer (~33 ms), plus frame
// age when the result arrives, plus the audio output delay, minus fingertip prediction.
export const perfEl = $("perf");
export const rate = (a: number[]) => (a.length > 1 ? (1000 * (a.length - 1)) / (a[a.length - 1] - a[0]) : 0);
let lastPerf = 0;
export function updatePerf(nowMs: number) {
  if (perfEl.hidden || nowMs - lastPerf < 250) return;
  lastPerf = nowMs;
  const audioMs = actx ? ((actx.baseLatency || 0) + (actx.outputLatency || 0)) * 1000 : 0;
  $("pfMode").textContent = tracker ? `${tracker.mode === "worker" ? "worker" : "main thread"}, ${tracker.delegate}` : camOn ? "loading" : "off";
  $("pfRate").textContent = `${Math.round(nowMs - (trackTimes.at(-1) || 0) < 1000 ? rate(trackTimes) : 0)} fps`;
  $("pfDetect").textContent = `${Math.round(stats.detectMs)} ms`;
  $("pfAge").textContent = `${Math.round(stats.frameAge || 0)} ms`;
  $("pfAudio").textContent = `${Math.round(audioMs)} ms`;
  $("pfDraw").textContent = `${Math.round(rate(renderTimes))} fps`;
  $("pfTotal").textContent = tracker && stats.detections ? `${Math.max(0, Math.round(33 + (stats.frameAge || 0) + audioMs - predictMs))} ms` : "n/a";
}
export function togglePerf(force?: boolean) { perfEl.hidden = !(force ?? perfEl.hidden); }

// Runs once at startup, in page order (main.ts calls it)
export function initLook() {
  $("themeSel").onchange = (e) => applyTheme((e.target as HTMLInputElement).value);
  $("backSel").onchange = (e) => setBackdrop((e.target as HTMLInputElement).value);
  $("sandBtn").onclick = $("sandIntro").onclick = () => setBackdrop(backdrop === "sand" ? "plain" : "sand");
  try { setBackdrop(JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}").backdrop || "sand", false); } catch {}
  try { applyTheme(JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}").theme || "night", false); } catch {}
  for (const ev of ["pointermove", "pointerdown", "keydown"]) addEventListener(ev, () => (lastPointerActivity = performance.now()));
  $("focusChk").onchange = (e) => (focusAllowed = (e.target as HTMLInputElement).checked);
  {
    const chk = $("buzzChk");
    $("buzzRow").hidden = !navigator.vibrate;
    try { const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); if (typeof st.buzz === "boolean") buzz.on = st.buzz; } catch {}
    chk.checked = buzz.on;
    chk.onchange = () => {
      buzz.on = chk.checked;
      try { const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); st.buzz = buzz.on; localStorage.setItem(SETTINGS_KEY, JSON.stringify(st)); } catch {}
    };
  }
  $("fullBtn").onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => setStatus("This browser won't go full screen here.", { error: true }));
  };
  $("pfPredict").oninput = (e) => { setPredictMs(+(e.target as HTMLInputElement).value); $("pfPredictVal").textContent = `${predictMs} ms`; };
  try { $("pfMain").checked = localStorage.getItem("airStrings.trackMain") === "1"; } catch {}
  $("pfMain").onchange = (e) => {
    try { localStorage.setItem("airStrings.trackMain", (e.target as HTMLInputElement).checked ? "1" : "0"); } catch {}
    setStatus("Saved. Reload the page to switch where hand tracking runs.");
  };
  $("perfOpen").onclick = () => { toggleHelp(false); togglePerf(true); };
}
