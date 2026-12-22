import { $ } from "../core/dom";
import { undoHint } from "../core/keymap";
import { g } from "../core/stage";
import { clamp } from "../core/util";
import { chord, noteName } from "../core/music";
import { actx } from "../audio/engine";
import { soundFreq, strings } from "../core/strings";
import { pluckFingers, predictMs, setPluckFingers, setPredictMs } from "../input/gestures";
import { stageLen } from "./settings";
import { toggleSetup } from "../ui/setup";
import { finishLearn, learn } from "./learn";
import { setChordMode } from "./chords";
import { stats } from "../core/frame";
import { setStatus } from "../ui/toast";
import { tracker } from "../input/tracking";
import { replaceLayout, snapshot } from "../ui/controls";
import type { GString } from "../types";

// ---------- study mode ----------
// Within-subjects 2 x 2: fingers (index only / all) x fingertip prediction (off / 16 ms).
// Block order comes from a balanced Latin square row picked by participant number, so
// order effects cancel out across every 4 participants. Each trial: a random wait, then
// a target string lights up; the first pluck after that is logged.

const STUDY_CONDS = [
  { fingers: "index", predict: 0, label: "index finger, no prediction" },
  { fingers: "index", predict: 16, label: "index finger, prediction on" },
  { fingers: "all", predict: 0, label: "all fingers, no prediction" },
  { fingers: "all", predict: 16, label: "all fingers, prediction on" },
];
const LATIN = [[0, 1, 3, 2], [1, 2, 0, 3], [2, 3, 1, 0], [3, 0, 2, 1]];
export const study = {
  active: false, running: false, pid: 1, perBlock: 20, order: [] as number[], block: 0, trial: 0,
  target: null as GString | null, lastTarget: null as GString | null, cueT: 0, timer: 0 as ReturnType<typeof setTimeout> | 0,
  rows: [] as Record<string, string | number>[],
  saved: null as { fingers: string; predict: number } | null, // settings to put back afterwards
  strings: [] as GString[],   // the strings the study started with
};
export const studyCard = $("studyCard"), studyPill = $("studyPill");
export function startStudy() {
  if (learn.active) finishLearn(true);
  if (chord.on) setChordMode(false, false);
  if (study.active) stopStudy(false);
  study.pid = Math.max(1, Math.round(+$("studyPid").value || 1));
  study.perBlock = clamp(Math.round(+$("studyTrials").value || 20), 4, 60);
  study.order = LATIN[(study.pid - 1) % 4];
  Object.assign(study, { active: true, running: false, block: 0, trial: 0, rows: [], saved: { fingers: pluckFingers, predict: predictMs } });
  snapshot();
  // Five well-spaced strings, so aiming is about the gesture, not squeezing between strings
  const notes = ["C4", "D4", "E4", "G4", "A4"];
  replaceLayout(notes.map((n, i) => { const L = stageLen(n, "harp"), x = 380 + i * 170; return { a: { x, y: 720 - L }, b: { x, y: 720 }, inst: "harp" }; }), 0, "pentatonic");
  study.strings = strings.filter((s) => !s.intro);
  toggleSetup(false);
  showBlockIntro();
}
function cond() { return STUDY_CONDS[study.order[study.block]]; }
function showBlockIntro() {
  const c = cond();
  setPluckFingers(c.fingers); setPredictMs(c.predict);
  $("studyTitle").textContent = `Block ${study.block + 1} of 4`;
  $("studyMsg").textContent = `This block: ${c.label}. When a string lights up, pluck it as quickly as you can while staying accurate. ${c.fingers === "index" ? "Only the index fingertip plays." : "Any fingertip plays."}`;
  $("studyTable").innerHTML = "";
  $("studyNext").textContent = "Start block"; $("studyNext").hidden = false;
  $("studyCsv").hidden = true;
  $("studyStop").hidden = false; $("studyClose").hidden = true;
  studyCard.hidden = false; studyPill.hidden = true;
}
function beginBlock() {
  studyCard.hidden = true; studyPill.hidden = false; study.running = true; study.trial = 0;
  $("spBlock").textContent = `Block ${study.block + 1} of 4`;
  $("spCond").textContent = cond().label;
  nextTrial();
}
function nextTrial() {
  study.target = null;
  if (study.trial >= study.perBlock) { study.running = false; study.block++; if (study.block >= 4) finishStudy(); else showBlockIntro(); return; }
  $("spTrial").textContent = `trial ${study.trial + 1} of ${study.perBlock}`;
  const real = study.strings.filter((s) => strings.includes(s));
  if (!real.length) { stopStudy(true, "The study's strings were removed, so the study stopped."); return; }
  study.timer = setTimeout(() => {
    let t; do { t = real[Math.floor(Math.random() * real.length)]; } while (real.length > 1 && t === study.lastTarget);
    study.target = study.lastTarget = t; study.cueT = performance.now();
    study.timer = setTimeout(() => logTrial(null, 0, "none"), 4000); // no response
  }, 800 + Math.random() * 800);
}
export function studyPluck(s: GString, vel: number, who: string) {
  if (!study.running || !study.target) return;
  clearTimeout(study.timer);
  logTrial(s, vel, who === "mouse" ? "mouse" : "hand");
}
function logTrial(hit: GString|null, vel: number, input: string) {
  const real = strings.filter((s) => !s.intro), c = cond(), t = study.target;
  if (!t) return;
  const audioMs = actx ? ((actx.baseLatency || 0) + (actx.outputLatency || 0)) * 1000 : 0;
  study.rows.push({
    participant: study.pid, block: study.block + 1, condition: c.label, fingers: c.fingers, prediction_ms: c.predict,
    trial: study.trial + 1, target_note: noteName(t.freq), target_index: real.indexOf(t),
    hit_note: hit ? noteName(soundFreq(hit)) : "", hit_index: hit ? real.indexOf(hit) : "", correct: hit === t ? 1 : 0,
    reaction_ms: hit ? Math.round(performance.now() - study.cueT) : "", est_latency_ms: tracker ? Math.round(33 + (stats.frameAge || 0) + audioMs - predictMs) : "",
    velocity: hit ? +vel.toFixed(2) : "", input, time: new Date().toISOString(),
  });
  study.trial++;
  nextTrial();
}
function finishStudy() {
  study.active = false; studyPill.hidden = true;
  if (study.saved) { setPluckFingers(study.saved.fingers); setPredictMs(study.saved.predict); }
  const rows = study.rows, table = STUDY_CONDS.map((c) => {
    const r = rows.filter((x) => x.condition === c.label), ok = r.filter((x) => x.correct);
    const rt = ok.length ? Math.round(ok.reduce((a, x) => a + Number(x.reaction_ms), 0) / ok.length) : "n/a";
    return `<tr><td>${c.label}</td><td>${Math.round((100 * ok.length) / Math.max(1, r.length))}% correct</td><td>${rt} ms average</td></tr>`;
  });
  $("studyTitle").textContent = "Study complete";
  $("studyMsg").textContent = `Participant ${study.pid}: ${rows.length} trials. Download the results before closing the page.`;
  $("studyTable").innerHTML = `<tr><th>Condition</th><th>Accuracy</th><th>Reaction time</th></tr>${table.join("")}`;
  $("studyNext").hidden = true; $("studyCsv").hidden = false;
  $("studyStop").hidden = true; $("studyClose").hidden = false;
  studyCard.hidden = false;
}
function downloadCsv() {
  const cols = Object.keys(study.rows[0] || {});
  const esc = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const csv = [cols.join(","), ...study.rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: `air-strings-study-p${study.pid}.csv` });
  document.body.appendChild(a); a.click(); a.remove();
}
export function stopStudy(announce = true, why = "") {
  clearTimeout(study.timer);
  if (!study.active) return;
  Object.assign(study, { active: false, running: false, target: null });
  setPluckFingers(study.saved?.fingers || "all"); setPredictMs(study.saved?.predict ?? 16);
  studyPill.hidden = true; studyCard.hidden = true;
  if (announce) setStatus(`${why ? why + " " : ""}Stopped after ${study.rows.length} trials. ${undoHint()} to get your layout back.`, { error: !!why });
}
// Clear, undo or a preset during a study: stop it rather than cue strings that are gone
export function guardStudy() {
  if (study.active && study.strings && study.strings.some((s) => !strings.includes(s))) stopStudy(true, "The study's strings changed.");
}
export function drawStudy(tNow: number) {
  const s = study.running && study.target;
  if (!s) return;
  const pulse = 0.5 + 0.5 * Math.sin(tNow * 8);
  g.save(); g.lineCap = "round";
  g.strokeStyle = `rgba(212,168,87,${0.45 + 0.35 * pulse})`; g.lineWidth = 30;
  g.beginPath(); g.moveTo(s.a.x, s.a.y); g.lineTo(s.b.x, s.b.y); g.stroke();
  g.restore();
}

// Runs once at startup, in page order (main.ts calls it)
export function initStudy() {
  $("studyGo").onclick = startStudy;
  $("studyNext").onclick = beginBlock;
  $("studyCsv").onclick = () => { downloadCsv(); studyCard.hidden = true; setStatus(`Results downloaded. ${undoHint()} to get your layout back.`); };
  $("spStop").onclick = () => stopStudy();
  $("studyStop").onclick = () => stopStudy();
  $("studyClose").onclick = () => { studyCard.hidden = true; };
}
