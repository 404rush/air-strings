import { $ } from "../core/dom";
import { undoHint } from "../core/keymap";
import { chord, keyRoot, scaleKey, SCALES, setSnapToScale, snapToScale } from "../core/music";
import { currentInst, engineString, INST_KEYS, INSTRUMENTS, setCurrentInst, stopVoice } from "../audio/engine";
import { addFromData, layoutData, removeString, retune, saveLayout, shadeFor, strings } from "../core/strings";
import { clearLoop, lastBeatFlash, loopBtn, looper, nowS, toggleLoop, undoLayer } from "../audio/looper";
import { muteString, startCalibration } from "../input/gestures";
import { setShowSkeleton, setStageLight, showSkeleton, stageLight, theme } from "../draw/draw";
import { startRecording } from "../audio/clip";
import { setKey } from "../features/settings";
import { toggleSetup } from "./setup";
import { setChord, setChordMode } from "../features/chords";
import { physicsView, setPhysics } from "../draw/physics";
import { drone, droneBtn, setDrone } from "../audio/drone";
import { study } from "../features/study";
import { applyTheme, setBackdrop, togglePerf } from "./look";
import { setStatus } from "./toast";
import { eggKey, escapeAll } from "./eggs";
import { coachEvent } from "./dock";
import type { HistoryEntry, StringData } from "../types";
import { backdrop } from "../draw/sand";
import { actionFor, keyLabel, keyOf, keyToken, onKeysChanged } from "../core/keymap";
import { keysCard, pressStringKey, toggleKeysCard } from "../features/keys";
import { toggleBacking } from "../audio/grooves";
import { backCard, openSong, toggleBackCard } from "../features/song";

// ---------- loop button ----------

const loopProg = loopBtn.querySelector<SVGElement>(".prog")!;
const loopTicks = loopBtn.querySelector<SVGElement>(".ticks")!;
const loopLabel = loopBtn.querySelector<HTMLElement>(".loop-label")!;
const undoLayerBtn = $("undoLayer"), clearLoopBtn = $("clearLoop");
let tickSig = "", lastLabel = "", loopUiN = -1, loopUiLayers = 0;
const LOOP_ARIA: Record<typeof looper.state, string> = { idle: "Record a loop", rec: "Stop recording and start looping", play: "Stop the loop", ready: "Play the loop" };
export function updateLoopUI() {
  const st = looper.state;
  if (loopBtn.dataset.state !== st) {
    loopBtn.dataset.state = st;
    loopBtn.setAttribute("aria-label", LOOP_ARIA[st]);
    undoLayerBtn.hidden = clearLoopBtn.hidden = !(st === "play" || st === "ready");
  }
  const n = looper.events.length;
  if (n !== loopUiN) { loopUiN = n; loopUiLayers = new Set(looper.events.map((e) => e.layer)).size; }
  const layers = loopUiLayers;
  let label = "Loop";
  if (st === "rec") label = `Recording ${(nowS() - looper.start).toFixed(1)}s`;
  if (st === "play") label = `${n} note${n === 1 ? "" : "s"}, ${layers} layer${layers === 1 ? "" : "s"}`;
  if (st === "ready") label = `Play loop`;
  loopProg.style.strokeDashoffset = st === "play" ? String(100 - (looper.phase / looper.length) * 100) : "";
  if (label !== lastLabel) { loopLabel.textContent = label; lastLabel = label; }
  loopBtn.classList.toggle("beat", performance.now() - lastBeatFlash < 90); // the metronome, a groove or a song sets it
  droneBtn.classList.toggle("beat", drone.on && performance.now() - drone.lastPluck < 120);
  const sig = st === "play" || st === "ready" ? `${n}:${looper.length}` : "";
  if (sig !== tickSig) {
    tickSig = sig;
    const slots = new Map<number, number>(); // one tick per 1/90 of the ring is all the button can show anyway
    for (const ev of looper.events) slots.set(Math.round((ev.t / looper.length) * 90) % 90, ev.s.hue);
    loopTicks.innerHTML = !sig ? "" : [...slots].map(([k, hue]) => {
      const ang = (k / 90) * Math.PI * 2 - Math.PI / 2, c = Math.cos(ang), s = Math.sin(ang);
      return `<line x1="${22 + c * 12}" y1="${22 + s * 12}" x2="${22 + c * 15}" y2="${22 + s * 15}" stroke="hsl(${hue},90%,66%)"/>`;
    }).join("");
  }
}

// ---------- controls ----------
// Undo history: single strings you made, and whole layouts replaced by clear, presets,
// "apply to all" or opening a shared link.
const undoStack: HistoryEntry[] = [];
export function pushHistory(h: HistoryEntry) { undoStack.push(h); if (undoStack.length > 40) undoStack.shift(); }
export function snapshot() { pushHistory({ kind: "layout", data: layoutData(), root: keyRoot, scale: scaleKey }); }
export function replaceLayout(list: StringData[], root = keyRoot, scale = scaleKey) {
  for (const s of strings.filter((x) => !x.intro)) removeString(s, false);
  setKey(root, scale, false);
  addFromData(list);
  saveLayout();
}
const undo = () => {
  const h = undoStack.pop();
  if (!h) { setStatus("Nothing to undo."); return; }
  if (h.kind === "add") { if (strings.includes(h.s)) removeString(h.s); else undo(); return; }
  replaceLayout(h.data, h.root, h.scale);
  setStatus("Went back to the previous layout.");
};
const clearAll = () => {
  snapshot();
  for (const s of strings.filter((x) => !x.intro)) removeString(s, false);
  saveLayout();
  setStatus(`All strings removed. ${undoHint()} to bring them back.`);
};
const snapBtn = $("snap"), skelBtn = $("skel"), stageBtn = $("stage");
const toggleSnap = () => {
  setSnapToScale(!snapToScale); snapBtn.setAttribute("aria-pressed", String(snapToScale)); strings.forEach((s) => retune(s));
  setStatus(snapToScale ? `Notes snap to ${SCALES[scaleKey].name.toLowerCase()}.` : "Notes follow string length exactly.");
};
const toggleSkel = () => { setShowSkeleton(!showSkeleton); skelBtn.setAttribute("aria-pressed", String(showSkeleton)); };
const toggleStage = () => {
  setStageLight(!stageLight); stageBtn.setAttribute("aria-pressed", String(stageLight));
  setStatus(stageLight ? "Stage light on." : "Stage light off. Showing your camera's own colours.");
};

// Help card
export const helpBtn = $("helpBtn"), helpCard = $("helpCard");
export function toggleHelp(force?: boolean) {
  const open = force ?? helpCard.hidden;
  if (open) { toggleSetup(false); toggleInstCard(false); toggleKeysCard(false); toggleBackCard(false); }
  helpCard.hidden = !open;
  helpBtn.setAttribute("aria-expanded", String(open));
  helpBtn.setAttribute("aria-pressed", String(open));
}

// Instrument picker: each option shows its real string, colour and thickness
const instRow = $("instRow");
const instButtons: Record<string, HTMLButtonElement> = {};
const INST_BLURB: Record<string, string> = {
  harp: "Soft nylon pluck", guitar: "Steel and wound strings", bass: "Deep and round", sitar: "Jawari buzz, drones ring",
  synth: "Neon saw pluck", kalimba: "Metal tines", koto: "Bright, plucked near the bridge", santoor: "Hammered string pairs",
  banjo: "Drum-skin twang", tanpura: "Long buzzing drone", musicbox: "Tiny steel comb",
  mandolin: "Paired steel strings", oud: "Dark, woody lute", ukulele: "Small and sunny", marimba: "Wooden bars, warm",
  handpan: "Steel, soft hands", bansuri: "Bamboo flute, hold to sustain", shakuhachi: "Airy, deep bends", panflute: "Breathy pipes, hold to sustain",
};
export const instCard = $("instCard"), instBtn = $("instBtn");
export function toggleInstCard(force?: boolean) {
  const open = force ?? instCard.hidden;
  instCard.hidden = !open;
  instBtn.setAttribute("aria-expanded", String(open));
  if (open) { toggleHelp(false); toggleSetup(false); toggleKeysCard(false); toggleBackCard(false); instButtons[currentInst].focus({ preventScroll: true }); }
}
export function selectInstrument(key: string, announce = true) {
  setCurrentInst(key);
  for (const k in instButtons) {
    instButtons[k].setAttribute("aria-checked", String(k === key));
    instButtons[k].tabIndex = k === key ? 0 : -1;
  }
  const inst = INSTRUMENTS[key];
  instBtn.style.setProperty("--c", `hsl(${inst.hue},95%,62%)`);
  instBtn.style.setProperty("--t", `${(2 * inst.width).toFixed(1)}px`);
  $("instName").textContent = inst.name;
  if (announce) { setStatus(`New strings will be ${inst.name}.`); coachEvent("inst"); }
}
const stepInstrument = (d: number) => selectInstrument(INST_KEYS[(INST_KEYS.indexOf(currentInst) + d + INST_KEYS.length) % INST_KEYS.length]);
function applyToAll() {
  const real = strings.filter((s) => !s.intro);
  if (real.length) snapshot();
  for (const s of real) { stopVoice(s); s.inst = currentInst; s.hue = shadeFor(currentInst); retune(s); engineString(s); }
  saveLayout();
  setStatus(real.length ? `Every string is now ${INSTRUMENTS[currentInst].name}.` : "There are no strings yet. Make one first.");
}

// Runs once at startup, in page order (main.ts calls it)
export function initControls() {
  undoLayerBtn.onclick = undoLayer;
  clearLoopBtn.onclick = clearLoop;
  helpBtn.onclick = () => toggleHelp();
  INST_KEYS.forEach((key) => {
    const inst = INSTRUMENTS[key];
    const b = document.createElement("button");
    b.className = "inst";
    b.setAttribute("role", "radio");
    b.style.setProperty("--c", `hsl(${inst.hue},95%,62%)`);
    b.style.setProperty("--t", `${(2 * inst.width).toFixed(1)}px`);
    b.innerHTML = `<span class="lane"><span class="swatch"></span></span>${inst.name}<small>${INST_BLURB[key] || ""}</small>`;
    b.onclick = () => { selectInstrument(key); toggleInstCard(false); };
    instRow.appendChild(b);
    instButtons[key] = b;
  });
  instBtn.onclick = () => toggleInstCard();
  instRow.addEventListener("keydown", (e) => { // arrow keys move through the radio group
    if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const i = INST_KEYS.indexOf(currentInst), j = (i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1) + INST_KEYS.length) % INST_KEYS.length;
    selectInstrument(INST_KEYS[j]);
    instButtons[INST_KEYS[j]].focus();
  });
  selectInstrument(currentInst, false);
  showInstKeys();
  $("applyAll").onclick = applyToAll;
  $("undo").onclick = undo;
  $("clear").onclick = clearAll;
  loopBtn.onclick = toggleLoop;
  snapBtn.onclick = toggleSnap;
  skelBtn.onclick = toggleSkel;
  stageBtn.onclick = toggleStage;
  // What each shortcut does. Which key runs it lives in the key map (core/keymap.ts).
  const RUN: Record<string, () => void> = {
    undo, clear: clearAll, snap: toggleSnap, skel: toggleSkel, stage: toggleStage, loop: toggleLoop, clearLoop, undoLayer,
    applyAll: applyToAll, help: () => toggleHelp(), calib: startCalibration, record: startRecording, perf: () => togglePerf(),
    setup: () => toggleSetup(), physics: () => setPhysics(!physicsView), theme: () => applyTheme(theme === "night" ? "workbench" : "night"),
    drone: () => setDrone(!drone.on), sand: () => setBackdrop(backdrop === "sand" ? "plain" : "sand"),
    mute: () => { for (const s of strings) muteString(s, performance.now()); }, chords: () => setChordMode(!chord.on),
    nextInst: () => stepInstrument(1), prevInst: () => stepInstrument(-1), instCard: () => toggleInstCard(),
    keys: () => openKeys(), backing: () => toggleBacking(), song: () => { closeCards(); openSong(); },
  };
  addEventListener("keydown", (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") { escapeAll(); return; }
    // Typing in a box (participant number, a menu with the keyboard) must not trigger shortcuts
    const el = e.target as HTMLInputElement | null, tag = el?.tagName;
    if (tag === "INPUT" && el!.type !== "checkbox" && el!.type !== "range" || tag === "SELECT" || tag === "TEXTAREA") return;
    if (study.active) return; // keep the keyboard quiet during a study
    const onIntro = document.body.classList.contains("intro");
    if (eggKey(e.key.toLowerCase(), onIntro) || onIntro) return;
    const k = e.key.toLowerCase(), token = keyToken(e);
    if (chord.on && k >= "1" && k <= "5" && !e.shiftKey) { setChord(+k - 1); return; } // chord mode borrows 1 to 5
    const id = actionFor(token) ?? (token === "/" && keyOf("help") === "?" ? "help" : undefined); // ? without Shift on some layouts
    if (!id) return;
    if (id.startsWith("str:")) { e.preventDefault(); pressStringKey(+id.slice(4), token); return; }
    if (id.startsWith("inst:")) { selectInstrument(id.slice(5)); return; }
    if (token === "space") e.preventDefault(); // Space on a button would also click it
    RUN[id]?.();
  });
  onKeysChanged(showInstKeys);
  $("keysOpen").onclick = () => openKeys();
  $("backBtn").onclick = () => openBack();
}
function closeCards() { toggleHelp(false); toggleInstCard(false); toggleSetup(false); toggleKeysCard(false); toggleBackCard(false); }
function openKeys() {
  const open = !!keysCard.hidden;
  if (open) closeCards();
  toggleKeysCard(open);
}
function openBack() {
  const open = !!backCard.hidden;
  if (open) closeCards();
  toggleBackCard(open);
}
// The key badge on each instrument in the picker
function showInstKeys() {
  for (const key of INST_KEYS) {
    const b = instButtons[key], k = keyOf(`inst:${key}`);
    b.querySelector("kbd")?.remove();
    if (k) { const kb = document.createElement("kbd"); kb.textContent = keyLabel(k); b.appendChild(kb); }
  }
}
