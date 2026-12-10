import { $ } from "../core/dom";
import { SETTINGS_KEY } from "../features/settings";
import { study } from "../features/study";
import { camOn } from "../core/frame";
import { setStatus } from "./toast";

// ---------- simple dock ----------
// New players see the everyday controls. The dots show the rest, and the choice is remembered.

const dockEl = $("dock"), moreBtn = $("moreBtn");
function setFullDock(full: boolean, save = true) {
  dockEl.classList.toggle("full", full);
  moreBtn.setAttribute("aria-expanded", String(full));
  moreBtn.dataset.tip = full ? "Fewer controls" : "More controls";
  if (save) try { const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); st.dock = full ? "full" : "simple"; localStorage.setItem(SETTINGS_KEY, JSON.stringify(st)); } catch {}
  dispatchEvent(new Event("resize")); // the scroll hint on narrow screens
}

// ---------- first-run tips ----------
// Three steps, each cleared by doing it: pluck, make a string, pick an instrument.
// Plucking comes first, so the very first thing you do makes a sound straight away.
const COACH_KEY = "airStrings.coach.v1";
const coach = { step: 0, el: $("coach") };
const COACH_STEPS = [
  () => camOn ? "<b>Play:</b> swipe a fingertip through one of the strings." : matchMedia("(pointer: coarse)").matches ? "<b>Play:</b> swipe a finger across the strings." : "<b>Play:</b> sweep the pointer across the strings.",
  () => camOn ? "<b>Make a string:</b> pinch with both hands, pull apart, let go." : "<b>Make a string:</b> drag from one point to another on an empty part of the stage.",
  () => "<b>Change the sound:</b> pick an instrument at the bottom, or press 1 to 9.",
];
function coachShow() {
  if (coach.step >= COACH_STEPS.length) { coach.el.hidden = true; return; }
  $("coachText").innerHTML = COACH_STEPS[coach.step]();
  coach.el.hidden = false;
}
function coachDone() {
  coach.step = COACH_STEPS.length; coach.el.hidden = true;
  try { localStorage.setItem(COACH_KEY, "done"); } catch {}
}
export function coachEvent(kind: string) {
  if (coach.el.hidden || coach.step >= COACH_STEPS.length) return;
  if (["pluck", "string", "inst"][coach.step] !== kind) return;
  coach.step++;
  if (coach.step >= COACH_STEPS.length) { coachDone(); setStatus("That's the basics. Press ? any time for the rest."); return; }
  setTimeout(coachShow, 700);
}
export function coachStart() {
  let seen: string | null = null; try { seen = localStorage.getItem(COACH_KEY); } catch {}
  if (seen || study.active) return;
  coach.step = 0; setTimeout(coachShow, 1200);
}

// Runs once at startup, in page order (main.ts calls it)
export function initDock() {
  moreBtn.onclick = () => setFullDock(!dockEl.classList.contains("full"));
  try { setFullDock(JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}").dock === "full", false); } catch {}
  $("coachSkip").onclick = coachDone;
}
