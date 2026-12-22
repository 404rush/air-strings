import { $ } from "../core/dom";
import { undoHint } from "../core/keymap";
import { chord, keyRoot, NOTE_NAMES, PITCH_K, scaleKey, SCALES, setKeyRoot, setScaleKey } from "../core/music";
import { currentInst, INSTRUMENTS } from "../audio/engine";
import { layoutData, removeString, retune, strings } from "../core/strings";
import { midiOut } from "../audio/midi-out";
import { renderKeyUI, toggleSetup } from "../ui/setup";
import { finishLearn, learn } from "./learn";
import { renderChordBar } from "./chords";
import { drone, droneTune } from "../audio/drone";
import { stopStudy, study } from "./study";
import { setStatus } from "../ui/toast";
import { replaceLayout, selectInstrument, snapshot } from "../ui/controls";
import type { Pt, StringData } from "../types";

// ---------- key, scale and settings ----------

export const SETTINGS_KEY = "airStrings.settings.v1";
export function saveSettings() {
  try {
    const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...st, root: keyRoot, scale: scaleKey, midi: midiOut?.name || null }));
  } catch {}
}
export function setKey(root: number, scale: string, announce = true) {
  setKeyRoot(((root % 12) + 12) % 12);
  setScaleKey(SCALES[scale] ? scale : "pentatonic");
  for (const s of strings) { if (s.fret) s.fret = null; retune(s); }
  if (typeof drone !== "undefined" && drone.on) droneTune();
  renderKeyUI();
  saveSettings();
  if (chord.on) renderChordBar();
  if (announce) setStatus(`Key of ${NOTE_NAMES[keyRoot]}, ${SCALES[scaleKey].name}.`);
}

// ---------- presets ----------
// Built in stage units. Each string is cut to the exact length for its note.
export const hz = (name: string) => {
  const m = name.match(/^([A-G]#?)(-?\d)$/);
  if (!m) throw new Error(`Not a note name: ${name}`);
  return 440 * Math.pow(2, (NOTE_NAMES.indexOf(m[1]) + (+m[2] + 1) * 12 - 69) / 12);
};
export const stageLen = (note: string, inst: string) => PITCH_K / (hz(note) / INSTRUMENTS[inst].octave);
function presetData(key: string) {
  const out: StringData[] = [];
  const add = (a: Pt, b: Pt, inst: string) => out.push({ a, b, inst, hue: undefined });
  if (key === "harp") {
    ["C4", "D4", "E4", "G4", "A4", "C5", "D5"].forEach((n, i) => {
      const L = stageLen(n, "harp"), k = L / Math.hypot(0.12, 1), bx = 520 + i * 100, by = 750 - i * 9;
      add({ x: bx - 0.12 * k, y: by - k }, { x: bx, y: by }, "harp");
    });
    return { root: 0, scale: "pentatonic", inst: "harp", strings: out };
  }
  if (key === "guitar") { // EADGBE, an octave up so it fits on screen; right ends line up like a bridge
    ["E3", "A3", "D4", "G4", "B4", "E5"].forEach((n, i) => {
      const L = stageLen(n, "guitar"), y = 610 - i * 64;
      add({ x: 1250 - L, y }, { x: 1250, y }, "guitar");
    });
    return { root: 4, scale: "minor-pentatonic", inst: "guitar", strings: out };
  }
  if (key === "bass") { // EADG
    ["E2", "A2", "D3", "G3"].forEach((n, i) => {
      const L = stageLen(n, "bass"), y = 600 - i * 95;
      add({ x: 1250 - L, y }, { x: 1250, y }, "bass");
    });
    return { root: 4, scale: "minor-pentatonic", inst: "bass", strings: out };
  }
  if (key === "sitar") { // Sa Pa Sa' playing strings, two high Sa drones, on a slanted neck
    const ang = (-16 * Math.PI) / 180, ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
    ["C3", "G3", "C4", "C5", "C5"].forEach((n, i) => {
      const L = stageLen(n, "sitar"), off = i * 34, end = { x: 1280 + nx * off, y: 360 + ny * off };
      add({ x: end.x - ux * L, y: end.y - uy * L }, end, "sitar");
    });
    return { root: 0, scale: "yaman", inst: "sitar", strings: out };
  }
  if (key === "kalimba") { // C major, longest tine in the middle, alternating outwards
    const notes = ["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6", "D6"], slots = [0, 1, -1, 2, -2, 3, -3, 4, -4];
    notes.forEach((n, i) => {
      const L = stageLen(n, "kalimba"), x = 720 + slots[i] * 74;
      add({ x, y: 720 - L }, { x, y: 720 }, "kalimba");
    });
    return { root: 0, scale: "major", inst: "kalimba", strings: out };
  }
  if (key === "synth") { // a fan of spokes
    ["C4", "D#4", "F4", "G4", "A#4", "C5", "D#5", "F5"].forEach((n, i) => {
      const L = stageLen(n, "synth"), ang = Math.PI * (1.08 + (i / 7) * 0.84), c = { x: 720, y: 640 };
      const a = { x: c.x + Math.cos(ang) * 70, y: c.y + Math.sin(ang) * 70 };
      add(a, { x: a.x + Math.cos(ang) * L, y: a.y + Math.sin(ang) * L }, "synth");
    });
    return { root: 0, scale: "minor-pentatonic", inst: "synth", strings: out };
  }
  if (key === "bansuri") { // Sa to high Sa, low to high from the left: number keys 1 to 8 play them in order
    ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"].forEach((n, i) => {
      const L = stageLen(n, "bansuri"), x = 370 + i * 100;
      add({ x, y: 700 - L }, { x, y: 700 }, "bansuri");
    });
    return { root: 0, scale: "bilawal", inst: "bansuri", strings: out };
  }
  return { root: keyRoot, scale: scaleKey, inst: currentInst, strings: [] };
}
export const PRESETS = [
  ["harp", "Harp", "7 strings, pentatonic"], ["guitar", "Guitar", "6 strings, EADGBE"],
  ["bass", "Bass", "4 strings, EADG"], ["sitar", "Sitar", "Sa, Pa, Sa and drones, Yaman"],
  ["kalimba", "Kalimba", "9 tines, C major"], ["synth", "Synth fan", "8 spokes, minor pentatonic"],
  ["bansuri", "Bansuri", "8 strings, Sa to Sa, Bilawal"],
  ["empty", "Empty stage", "Start from nothing"],
];
export function applyPreset(key: string) {
  if (learn.active) finishLearn(true, "");
  if (study.active) stopStudy(false);
  const p = presetData(key);
  snapshot();
  replaceLayout(p.strings, p.root, p.scale);
  selectInstrument(p.inst, false);
  toggleSetup(false);
  setStatus(key === "empty" ? "Empty stage. Pinch and pull to make strings." : `Loaded the ${PRESETS.find((x) => x[0] === key)?.[1].toLowerCase()}. ${undoHint()} to go back.`);
}

// ---------- share link ----------
// The layout, key and scale are packed into the link after "#l=", compressed when the
// browser can, so nothing is stored on a server.
const b64url = (bytes: Uint8Array) => { let bin = ""; bytes.forEach((b) => (bin += String.fromCharCode(b))); return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64url = (str: string) => Uint8Array.from(atob(str.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const pipe = async (bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function encodeLayout() {
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 2, root: keyRoot, scale: scaleKey, strings: layoutData() }));
  if (window.CompressionStream) return "z" + b64url(await pipe(bytes, new CompressionStream("deflate-raw")));
  return "j" + b64url(bytes);
}
async function decodeLayout(code: string) {
  let bytes = unb64url(code.slice(1));
  if (code[0] === "z") bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function shareLayout() {
  const url = `${location.origin}${location.pathname}#l=${await encodeLayout()}`;
  const out = $("shareOut");
  out.value = url; out.hidden = false;
  try { await navigator.clipboard.writeText(url); setStatus("Link copied. Whoever opens it gets this exact layout."); }
  catch { out.select(); setStatus("Copy the link from the box."); }
}
export async function openSharedLink() {
  const m = location.hash.match(/^#l=(.+)$/);
  if (!m) return;
  if (learn.active) finishLearn(true, "");
  if (study.active) stopStudy(false);
  try {
    const d = await decodeLayout(m[1]);
    snapshot();
    for (const s of strings.filter((x) => x.seed)) removeString(s, false);
    replaceLayout(d.strings || [], d.root ?? 0, d.scale);
    history.replaceState(null, "", location.pathname + location.search);
    setStatus(`Opened a shared layout. ${undoHint()} to go back to yours.`);
  } catch (e) {
    setStatus("That link's layout couldn't be read. It may have been cut off when copied.", { error: true });
  }
}

// Runs once at startup, in page order (main.ts calls it)
export function initSettings() {
  try {
    const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (st) { setKeyRoot(st.root ?? 0); setScaleKey(SCALES[st.scale] ? st.scale : "pentatonic"); }
  } catch {}
}
