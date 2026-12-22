import { $ } from "../core/dom";
import { canvas, W } from "../core/stage";
import { mid } from "../core/util";
import { chord, snapToScale } from "../core/music";
import { actx, initAudio } from "../audio/engine";
import { soundFreq, strings } from "../core/strings";
import { pluck } from "../core/pluck";
import { spawnSparks } from "../draw/sparks";
import { releaseGrab } from "../input/grab";
import { calib, calibEl, closeCalibration } from "../input/gestures";
import { dropBend, mouseBend, mouseDraft, mouseGrab, setMouseDraft, setMouseGrab } from "../input/pointer";
import { writeInSand } from "../draw/sand";
import { setupCard, toggleSetup } from "./setup";
import { setChordMode } from "../features/chords";
import { physicsView, setPhysics } from "../draw/physics";
import { study, studyCard } from "../features/study";
import { perfEl, togglePerf } from "./look";
import { strum } from "../core/frame";
import { setStatus } from "./toast";
import { camHelp } from "../input/camera";
import { helpCard, instCard, toggleHelp, toggleInstCard } from "./controls";
import { privacyCard } from "./privacy";
import { keysCard, toggleKeysCard } from "../features/keys";
import { backCard, toggleBackCard } from "../features/song";
import type { GString, Pt } from "../types";

// ---------- ﹏𓊝﹏ ----------
// A few things that aren't in the help. (If you're reading the source: hello.)
//   Click the ﹏𓊝﹏ next to the title, or type "rush" on the welcome screen: the sand writes it.
//   Up Up Down Down Left Right Left Right B A: every string, lowest to highest, in a shower of gold.
//   Drop your last string in the bin: 404, strings not found.
//   Stretch a string to exactly A440 with snapping off: concert pitch, by hand.
//   Run airStrings.signature() in the console. Or airStrings.credits().
//   Play Sa Re Ga Ma Pa Dha Ni Sa, going up.
//   Play all twelve notes before repeating one.
//   Type "crab" on the welcome screen.
//   Play between midnight and four in the morning.

export const egg = {
  keys: [] as string[], a440: false, sigClicks: [] as number[], notes: [] as { n: number; t: number }[],
  sargam: false, row: false, late: false,
  crab: null as { harp: GString[]; off: Pt; step: number; raf: number } | null,
};
const KONAMI = ["arrowup", "arrowup", "arrowdown", "arrowdown", "arrowleft", "arrowright", "arrowleft", "arrowright", "b", "a"];
export function signature(announce = true) {
  writeInSand();
  strum(0.35);
  if (announce) setStatus("﹏𓊝﹏  Air Strings, made by Arush Giri.");
}
function cheatCode() {
  initAudio();
  const list = strings.filter((s) => !s.intro).sort((p, q) => soundFreq(p) - soundFreq(q));
  if (!list.length) { setStatus("↑↑↓↓←→←→BA, but there are no strings to play. Make some first."); return; }
  list.concat(list.slice(0, -1).reverse()).forEach((s, i) => setTimeout(() => {
    if (!strings.includes(s)) return;
    s.last = {}; pluck(s, 0.5, 0.8, "egg", false);
    const m = mid(s.a, s.b); spawnSparks(m.x, m.y, 45, 1); spawnSparks(m.x, m.y - 40, 50, 0.8);
  }, i * 85));
  setStatus("↑↑↓↓←→←→BA. Every string, there and back.");
}
// Returns true when the key finished a code, so the shortcut it would also be is skipped
export function eggKey(k: string, onIntro: boolean) {
  egg.keys.push(k); if (egg.keys.length > 10) egg.keys.shift();
  const tail = (seq: string[]) => egg.keys.slice(-seq.length).join(" ") === seq.join(" ");
  if (tail(KONAMI)) { egg.keys = []; cheatCode(); return true; }
  if (tail(KONAMI.slice(0, 9))) return true; // the B in the code isn't the sand key
  if (onIntro && tail(["r", "u", "s", "h"])) { egg.keys = []; signature(false); return true; }
  if (onIntro && tail(["c", "r", "a", "b"])) { egg.keys = []; crabWalk(); return true; }
  return false;
}
// Listens to what you play (by hand or mouse) for a couple of tunes it knows
const SARGAM_STEPS = [2, 2, 1, 2, 2, 2, 1];
export function eggNote(s: GString, who: string) {
  if (who !== "mouse" && !who.startsWith("hand")) return;
  const now = performance.now(), n = Math.round(69 + 12 * Math.log2(soundFreq(s) / 440));
  const notes = egg.notes;
  if (notes.length && notes[notes.length - 1].n === n && now - notes[notes.length - 1].t < 250) return; // one note, two hits
  notes.push({ n, t: now }); if (notes.length > 12) notes.shift();
  const recent = (k: number, ms: number) => notes.length >= k && now - notes[notes.length - k].t < ms ? notes.slice(-k) : null;
  const eight = recent(8, 10000);
  if (!egg.sargam && eight && eight.slice(1).every((x, i) => x.n - eight[i].n === SARGAM_STEPS[i])) {
    egg.sargam = true;
    setStatus("Sa Re Ga Ma Pa Dha Ni Sa. शाबाश!");
    const m = mid(s.a, s.b); spawnSparks(m.x, m.y, 45, 1); spawnSparks(m.x, m.y, 30, 0.8);
    return;
  }
  const twelve = recent(12, 30000);
  if (!egg.row && twelve && new Set(twelve.map((x) => ((x.n % 12) + 12) % 12)).size === 12) {
    egg.row = true;
    setStatus("All twelve notes, none repeated. A tone row. Schoenberg would approve.");
  }
}
// "crab": the welcome harp scuttles sideways and back
function crabWalk() {
  if (egg.crab) return;
  initAudio(); actx.resume();
  const harp = strings.filter((x) => x.seed), t0 = performance.now(), dur = 2600;
  if (!harp.length) return;
  const c = egg.crab = { harp, off: { x: 0, y: 0 }, step: -1, raf: 0 };
  const move = (dx: number, dy: number) => { for (const st of c.harp) if (strings.includes(st)) { st.a = { x: st.a.x + dx, y: st.a.y + dy }; st.b = { x: st.b.x + dx, y: st.b.y + dy }; } };
  const tick = () => {
    if (egg.crab !== c) return;
    const t = (performance.now() - t0) / dur;
    if (t >= 1 || !document.body.classList.contains("intro")) { crabStop(); return; }
    const x = -Math.min(W * 0.18, 160) * Math.sin(Math.PI * t) * (0.6 + 0.4 * Math.cos(8 * Math.PI * t));
    const y = -6 * Math.abs(Math.sin(8 * Math.PI * t));
    move(x - c.off.x, y - c.off.y); c.off = { x, y };
    const step = Math.floor(t * 8); // a little click of the claws on every step
    if (step !== c.step) { c.step = step; const st = c.harp[(step * 3) % c.harp.length]; if (strings.includes(st)) { st.last = {}; pluck(st, 0.5, 0.25, "egg", false); } }
    c.raf = requestAnimationFrame(tick);
  };
  setStatus("Crab Labs was here. ﹏𓊝﹏");
  c.raf = requestAnimationFrame(tick);
}
export function crabStop() {
  const c = egg.crab; if (!c) return;
  egg.crab = null; cancelAnimationFrame(c.raf);
  for (const st of c.harp) if (strings.includes(st)) { st.a = { x: st.a.x - c.off.x, y: st.a.y - c.off.y }; st.b = { x: st.b.x - c.off.x, y: st.b.y - c.off.y }; }
}
// Playing very late: a gentle word about the neighbours
export function noticeLateNight() {
  const h = new Date().getHours();
  if (egg.late || h >= 4) return;
  egg.late = true;
  setTimeout(() => setStatus("Playing after midnight. If the house is asleep, M mutes every string at once."), 9000);
}
export function notice404() { // the bin just took the last string
  if (!strings.some((s) => !s.intro)) setStatus("404: strings not found. Pinch and pull to make a new one.");
}
export function noticeA440(s: GString) {
  if (egg.a440 || snapToScale || Math.abs(1200 * Math.log2(soundFreq(s) / 440)) > 3) return;
  egg.a440 = true;
  setStatus("A440, exactly. Concert pitch, by hand.");
  const m = mid(s.a, s.b); spawnSparks(m.x, m.y, 45, 1);
}

// Escape backs out of whatever is open, one sensible layer at a time
export function escapeAll() {
  if (mouseDraft || mouseGrab || mouseBend) { if (mouseGrab) releaseGrab(mouseGrab); dropBend(); setMouseDraft(null); setMouseGrab(null); return; }
  if (calib.active || !calibEl.hidden) { closeCalibration(!calib.active); return; }
  const anyOpen = !helpCard.hidden || !setupCard.hidden || !instCard.hidden || !keysCard.hidden || !backCard.hidden || !perfEl.hidden || (!studyCard.hidden && !study.active)
    || !camHelp.hidden || !privacyCard.hidden;
  toggleHelp(false); togglePerf(false); toggleSetup(false); toggleInstCard(false); toggleKeysCard(false); toggleBackCard(false);
  camHelp.hidden = true; privacyCard.hidden = true;
  if (!study.active) studyCard.hidden = true;
  if (!anyOpen && physicsView) setPhysics(false);
  else if (!anyOpen && chord.on) setChordMode(false);
}

// Runs once at startup, in page order (main.ts calls it)
export function initEggs() {
  for (const el of document.querySelectorAll(".sig")) el.addEventListener("click", () => {
    initAudio(); actx.resume();
    signature();
  });
  $("helpClose").onclick = () => toggleHelp(false);
  $("instClose").onclick = () => toggleInstCard(false);
  $("setupClose").onclick = () => toggleSetup(false);
  $("perfClose").onclick = () => togglePerf(false);
  $("physClose").onclick = () => setPhysics(false);
  // Tapping the stage closes the menus, like tapping outside any pop-up
  canvas.addEventListener("pointerdown", () => { toggleHelp(false); toggleSetup(false); toggleInstCard(false); });
  { // the dock's scroll hint
    const dock = $("dock");
    const hint = () => {
      dock.classList.toggle("more-right", dock.scrollLeft + dock.clientWidth < dock.scrollWidth - 4);
      dock.classList.toggle("more-left", dock.scrollLeft > 4);
    };
    dock.addEventListener("scroll", hint, { passive: true }); addEventListener("resize", hint); hint();
    // focusing a button that is scrolled out of view (Tab) brings it in
    dock.addEventListener("focusin", (e) => (e.target as HTMLInputElement).scrollIntoView?.({ block: "nearest", inline: "nearest" }));
  }
}
