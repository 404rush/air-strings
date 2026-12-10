import { $ } from "../core/dom";
import { clamp } from "../core/util";
import { chord, chordName, chordSet } from "../core/music";
import { retune, strings } from "../core/strings";
import { finishLearn, learn } from "./learn";
import { stopStudy, study } from "./study";
import { camOn } from "../core/frame";
import { setStatus } from "../ui/toast";

// ---------- chord mode ----------

const chordBar = $("chordBar"), chordBtn = $("chordBtn");
export function renderChordBar() {
  const set = chordSet();
  $("chordBtns").innerHTML = set.map((c, i) =>
    `<button class="chord" data-i="${i}" aria-pressed="${i === chord.idx}"><small>${i + 1}</small>${chordName(c)}</button>`).join("");
  for (const b of chordBar.querySelectorAll<HTMLElement>(".chord")) b.onclick = () => setChord(Number(b.dataset.i));
  $("chordHint").textContent = camOn ? "Show 1 to 5 fingers with your other hand, or press 1 to 5" : "Press 1 to 5, or tap a chord";
}
// Like pressing an autoharp's chord bar: strings retune to the chord, and the ones that
// had to change are damped, so the old chord doesn't keep ringing into the new one
export function setChord(i: number) {
  i = clamp(i, 0, 4);
  if (!chord.on || i === chord.idx) return;
  chord.idx = i;
  const now = performance.now();
  for (const s of strings) {
    if (s.intro) continue;
    if (s.fret) s.fret = null;
    if (retune(s, true)) s.dampT = now / 1000; // strings already on a chord note keep ringing
  }
  renderChordBar();
}
export function setChordMode(on: boolean, announce = true) {
  if (on && learn.active) finishLearn(true, "");
  if (on && study.active) stopStudy(false);
  chord.on = on;
  chordBar.hidden = !on;
  chordBtn.setAttribute("aria-pressed", String(on));
  document.body.classList.toggle("chording", on);
  const now = performance.now();
  for (const s of strings) { if (s.fret) s.fret = null; if (retune(s, true)) s.dampT = now / 1000; }
  if (on) renderChordBar();
  if (announce) setStatus(on ? `Chord mode. Every string plays a note of ${chordName(chordSet()[chord.idx])}. ${camOn ? "Hold up 1 to 5 fingers with one hand and strum with the other." : "Press 1 to 5 to change chord."}`
    : "Chord mode off. Strings follow the scale again.");
}

// Runs once at startup, in page order (main.ts calls it)
export function initChords() {
  chordBtn.onclick = () => setChordMode(!chord.on);
  $("chordOff").onclick = () => setChordMode(false);
}
