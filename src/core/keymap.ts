// ---------- the key map ----------
// Every keyboard key the app answers to, and what it does. You can change any of them in
// the Keys card (help card, or Shift+K): each instrument, each shortcut, and keys that play
// strings. Strings are counted from the left, so "string 3" is the third string across.
// Only your changes are saved; everything else follows the defaults.

import type { GString } from "../types";

export interface KeyAction { id: string; label: string; group: "strings" | "instruments" | "shortcuts"; def: string; el?: string }

// The shortcuts, with the dock button each one belongs to (its tooltip shows the key)
export const SHORTCUTS: KeyAction[] = ([
  ["undo", "Undo last string", "z", "undo"],
  ["clear", "Remove all strings", "c", "clear"],
  ["applyAll", "Apply instrument to all strings", "a", "applyAll"],
  ["instCard", "All instruments", "i"],
  ["prevInst", "Previous instrument", "["],
  ["nextInst", "Next instrument", "]"],
  ["loop", "Loop", "l", "loop"],
  ["undoLayer", "Undo last layer", "u", "undoLayer"],
  ["clearLoop", "Delete the loop", "shift+l", "clearLoop"],
  ["backing", "Backing groove", "n", "backBtn"],
  ["song", "Play along with a song", "shift+n"],
  ["drone", "Tanpura drone", "d", "droneBtn"],
  ["chords", "Chord mode", "o", "chordBtn"],
  ["snap", "Snap notes to a scale", "s", "snap"],
  ["mute", "Mute all", "m"],
  ["record", "Record a clip", "r", "recBtn"],
  ["setup", "Setup", "p", "setupBtn"],
  ["sand", "Sand on or off", "b", "sandBtn"],
  ["stage", "Stage light", "g", "stage"],
  ["skel", "Hand outline", "h", "skel"],
  ["theme", "Light or dark look", "t"],
  ["physics", "Physics view", "f"],
  ["calib", "Tune the pinch", "k"],
  ["perf", "Performance", "`"],
  ["keys", "Change keys", "shift+k"],
  ["help", "How to play", "?", "helpBtn"],
] as [string, string, string, string?][]).map(([id, label, def, el]) => ({ id, label, def, el, group: "shortcuts" }));

export const STRING_SLOTS = 16;
const KEY_STORE = "airStrings.keys.v1";
let actions: KeyAction[] = [];
const changed: Record<string, string> = {}; // id -> key ("" = unbound), only where you changed it
const byKey = new Map<string, string>();     // key -> id
const listeners: (() => void)[] = [];

// Called once the instrument list is known (it lives in the audio engine)
export function initKeymap(instruments: { key: string; name: string }[]) {
  const inst = instruments.map(({ key, name }, i): KeyAction => ({ id: `inst:${key}`, label: name, group: "instruments", def: i < 9 ? String(i + 1) : i === 9 ? "0" : "" }));
  const strs = Array.from({ length: STRING_SLOTS }, (_, i): KeyAction => ({ id: `str:${i + 1}`, label: `String ${i + 1}`, group: "strings", def: "" }));
  actions = [...strs, ...inst, ...SHORTCUTS];
  try { Object.assign(changed, JSON.parse(localStorage.getItem(KEY_STORE) || "{}")); } catch {}
  for (const id in changed) if (!actions.some((a) => a.id === id)) delete changed[id];
  rebuild();
}
let anyStringKey = false;
function rebuild() {
  byKey.clear();
  for (const a of actions) { const k = keyOf(a.id); if (k && !byKey.has(k)) byKey.set(k, a.id); }
  anyStringKey = actions.some((a) => a.group === "strings" && keyOf(a.id));
}
export const hasStringKeys = () => anyStringKey;
function save() {
  try { localStorage.setItem(KEY_STORE, JSON.stringify(changed)); } catch {}
  rebuild();
  for (const f of listeners) f();
}
export const onKeysChanged = (f: () => void) => listeners.push(f);
export const allActions = () => actions;
export const keyOf = (id: string) => (id in changed ? changed[id] : actions.find((a) => a.id === id)?.def ?? "");
export const actionFor = (key: string) => byKey.get(key);
export const isCustom = () => Object.keys(changed).length > 0;

// A key press as one token: "a", "shift+l", "?", "1", "space"
export function keyToken(e: KeyboardEvent) {
  const k = e.key === " " ? "space" : e.key.toLowerCase();
  return e.shiftKey && /^[a-z]$/.test(k) ? `shift+${k}` : k;
}
// ...and how it reads on screen
export function keyLabel(token: string) {
  if (!token) return "";
  if (token === "space") return "Space";
  return token.split("+").map((p) => (p === "shift" ? "Shift" : p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1))).join("+");
}
// Keys that can't be taken: Escape always closes things, the arrows move through menus,
// Tab and Enter move around the page.
export const RESERVED = new Set(["escape", "tab", "enter", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift", "control", "alt", "meta", "capslock", "contextmenu"]);

// Put a key on an action. If another action had it, the two swap keys (or the other one is
// left without a key when this one had none). Returns the action that lost the key, if any.
export function bindKey(id: string, key: string): string | undefined {
  const old = keyOf(id), other = key ? byKey.get(key) : undefined;
  if (other === id) return;
  setKey(id, key);
  if (other) setKey(other, old);
  save();
  return other;
}
function setKey(id: string, key: string) {
  const def = actions.find((a) => a.id === id)?.def ?? "";
  if (key === def) delete changed[id]; else changed[id] = key;
}
// Number keys play strings 1 to 10 (0 is the tenth). Instruments lose those keys; [ and ] still step through them.
export function numberKeysPlayStrings() {
  for (let i = 1; i <= 10; i++) {
    const key = i === 10 ? "0" : String(i), other = byKey.get(key);
    if (other && other !== `str:${i}`) setKey(other, "");
    setKey(`str:${i}`, key);
    rebuild();
  }
  save();
}
export function clearStringKeys() {
  for (let i = 1; i <= STRING_SLOTS; i++) setKey(`str:${i}`, "");
  save();
}
export function resetKeys() {
  for (const id in changed) delete changed[id];
  save();
}

// Strings are numbered left to right by their middle, so the numbers match what you see
export function stringNumber(s: GString, all: GString[]) {
  const mx = (s.a.x + s.b.x) / 2;
  let n = 1;
  for (const o of all) if (!o.intro && o !== s && ((o.a.x + o.b.x) / 2 < mx || ((o.a.x + o.b.x) / 2 === mx && o.id < s.id))) n++;
  return n;
}
export function stringForNumber(n: number, all: GString[]) {
  return all.filter((s) => !s.intro).sort((p, q) => (p.a.x + p.b.x) / 2 - (q.a.x + q.b.x) / 2 || p.id - q.id)[n - 1];
}
export const stringKeys = { show: false }; // the Keys card is open: number every string

// "Press Z" in messages, or the undo button when undo has no key
export const undoHint = () => (keyOf("undo") ? `Press ${keyLabel(keyOf("undo"))}` : "Use the undo button");
