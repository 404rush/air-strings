import { $ } from "../core/dom";
import { allActions, bindKey, clearStringKeys, isCustom, keyLabel, keyOf, keyToken, numberKeysPlayStrings, onKeysChanged, RESERVED, resetKeys, SHORTCUTS, stringForNumber, stringKeys } from "../core/keymap";
import { noteName } from "../core/music";
import { soundFreq, strings } from "../core/strings";
import { pluck } from "../core/pluck";
import { holdString, releaseString } from "../core/hold";
import { setStatus } from "../ui/toast";
import type { GString } from "../types";

// ---------- the Keys card ----------
// Click a key, press the new one. Delete or Backspace leaves the action without a key.

export const keysCard = $("keysCard");
const rows = { strings: $("keyStrings"), instruments: $("keyInsts"), shortcuts: $("keyShorts") };
let listening: HTMLButtonElement | null = null;

export function toggleKeysCard(force?: boolean) {
  const open = force ?? !!keysCard.hidden;
  if (!open) stopListening();
  keysCard.hidden = !open;
  stringKeys.show = !!open;
  if (open) render();
}

function labelFor(id: string, fallback: string) {
  if (!id.startsWith("str:")) return fallback;
  const s = stringForNumber(+id.slice(4), strings);
  return s ? `${fallback}, ${noteName(soundFreq(s))}` : fallback;
}
function render() {
  if (keysCard.hidden) return;
  const real = strings.filter((s) => !s.intro).length;
  for (const group of ["strings", "instruments", "shortcuts"] as const) {
    const list = allActions().filter((a) => a.group === group)
      .filter((a) => group !== "strings" || +a.id.slice(4) <= Math.max(8, real) || keyOf(a.id));
    rows[group].innerHTML = "";
    for (const a of list) {
      const row = document.createElement("div"); row.className = "keyRow";
      const name = document.createElement("span"); name.textContent = labelFor(a.id, a.label);
      const b = document.createElement("button"); b.className = "keyBtn"; b.dataset.id = a.id;
      showKey(b);
      b.onclick = () => (listening === b ? stopListening() : startListening(b));
      row.append(name, b);
      rows[group].appendChild(row);
    }
  }
  $("keysReset").toggleAttribute("disabled", !isCustom());
}
function showKey(b: HTMLButtonElement) {
  const k = keyOf(b.dataset.id!), name = b.parentElement?.firstChild?.textContent || "";
  b.innerHTML = k ? `<kbd>${keyLabel(k)}</kbd>` : `<span class="unset">Set key</span>`;
  b.setAttribute("aria-label", k ? `${name}: ${keyLabel(k)}. Change` : `${name}: no key. Set one`);
}
function startListening(b: HTMLButtonElement) {
  stopListening();
  listening = b;
  b.classList.add("listening");
  b.innerHTML = `<span class="unset">Press a key</span>`;
}
function stopListening() {
  if (!listening) return;
  listening.classList.remove("listening");
  showKey(listening);
  listening = null;
}
const nameOf = (id: string) => labelFor(id, allActions().find((a) => a.id === id)?.label || id);

// While a key button is waiting, the next key press is the new key and nothing else sees it
function captureKey(e: KeyboardEvent) {
  if (!listening) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const id = listening.dataset.id!, k = e.key.toLowerCase();
  if (k === "escape") { stopListening(); return; }
  if (k === "backspace" || k === "delete") { bindKey(id, ""); setStatus(`${nameOf(id)} has no key now.`); stopListening(); return; }
  if (RESERVED.has(k)) return; // wait for a usable key
  const token = keyToken(e), before = keyOf(id), other = bindKey(id, token);
  listening = null;
  render();
  if (other) setStatus(before ? `${keyLabel(token)} plays ${nameOf(id)} now. ${nameOf(other)} moved to ${keyLabel(before)}.` : `${keyLabel(token)} plays ${nameOf(id)} now. ${nameOf(other)} has no key.`);
  else setStatus(`${keyLabel(token)}: ${nameOf(id)}.`);
}

// ---------- string keys ----------
// A key bound to a string plays it, like plucking at its middle. Wind instruments keep
// sounding for as long as the key is held.
const down = new Map<string, GString>(); // key token -> the string it is holding
export function pressStringKey(n: number, token: string) {
  const s = stringForNumber(n, strings);
  if (!s) { setStatus(`There's no string ${n} yet. Strings count from the left.`); return; }
  pluck(s, 0.5, 0.75, "key");
  holdString(s, `key:${token}`);
  down.set(token, s);
}
export function releaseStringKey(token: string) {
  const s = down.get(token);
  if (!s) return;
  down.delete(token);
  releaseString(s, `key:${token}`);
}
function releaseAllKeys() { for (const t of [...down.keys()]) releaseStringKey(t); }

// The help card's key list, written from the key map so it always matches
export function renderHelpKeys() {
  const kb = (id: string) => `<kbd>${keyLabel(keyOf(id))}</kbd>`;
  const NUM = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
  // A run of number keys in order reads as a range: "1 to 0"
  const group = (ids: string[], what: (ids: string[]) => string) => {
    if (!ids.length) return "";
    const keys = ids.map(keyOf);
    if (ids.length > 2 && keys.every((k, i) => k === NUM[i])) return `${kb(ids[0])} to ${kb(ids[ids.length - 1])} ${what(ids)}`;
    return ids.map((id) => `${kb(id)} ${what([id])}`).join(", ");
  };
  const strs = allActions().filter((a) => a.group === "strings" && keyOf(a.id)).map((a) => a.id);
  const insts = allActions().filter((a) => a.group === "instruments" && keyOf(a.id)).map((a) => a.id);
  const parts = [
    group(strs, (ids) => (ids.length > 1 ? `play strings 1 to ${ids.length}` : `string ${ids[0].slice(4)}`)),
    group(insts, (ids) => (ids.length > 1 ? "pick instruments" : allActions().find((a) => a.id === ids[0])!.label.toLowerCase())),
    ...SHORTCUTS.filter((a) => keyOf(a.id)).map((a) => `${kb(a.id)} ${a.label.toLowerCase()}`),
  ].filter(Boolean);
  $("helpKeys").innerHTML = parts.join(", ");
}

// Tooltips on the dock show the current key
function retip() {
  for (const a of SHORTCUTS) {
    const el = a.el ? document.getElementById(a.el) : null;
    if (!el?.dataset.tip) continue;
    const base = el.dataset.tip.replace(/ \([^)]*\)$/, "");
    el.dataset.tip = keyOf(a.id) ? `${base} (${keyLabel(keyOf(a.id))})` : base;
  }
  const prev = keyOf("prevInst"), next = keyOf("nextInst"), ib = $("instBtn");
  ib.dataset.tip = prev && next ? `Instrument for new strings (${keyLabel(prev)} and ${keyLabel(next)})` : "Instrument for new strings";
}

// Runs once at startup, in page order (main.ts calls it)
export function initKeys() {
  addEventListener("keydown", captureKey, true);
  addEventListener("keyup", (e) => releaseStringKey(keyToken(e)));
  addEventListener("keyup", (e) => { if (e.key === "Shift") releaseAllKeys(); }); // Shift+A then letting go of Shift first
  addEventListener("blur", releaseAllKeys);
  $("keysClose").onclick = () => toggleKeysCard(false);
  $("keysNumbers").onclick = () => { numberKeysPlayStrings(); render(); setStatus("1 to 9 and 0 play strings 1 to 10. Use [ and ] for instruments."); };
  $("keysClearStr").onclick = () => { clearStringKeys(); render(); setStatus("No keys play strings now."); };
  $("keysReset").onclick = () => { resetKeys(); render(); setStatus("All keys are back to the defaults."); };
  onKeysChanged(() => { renderHelpKeys(); retip(); });
  renderHelpKeys(); retip();
}
