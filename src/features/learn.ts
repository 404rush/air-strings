import { $ } from "../core/dom";
import { heardDelay } from "../audio/latency";
import { undoHint } from "../core/keymap";
import { chord, NOTE_NAMES } from "../core/music";
import { actx, initAudio, INSTRUMENTS } from "../audio/engine";
import { strings } from "../core/strings";
import { pluck } from "../core/pluck";
import { beatLen, click, nowS, setBpm } from "../audio/looper";
import { hz, stageLen } from "./settings";
import { toggleSetup } from "../ui/setup";
import { setChordMode } from "./chords";
import { drone, setDrone } from "../audio/drone";
import { stopStudy, study } from "./study";
import { setStatus } from "../ui/toast";
import { replaceLayout, selectInstrument, snapshot } from "../ui/controls";
import type { GString, Pop, Song, SongNote } from "../types";

// ---------- learn mode ----------
// A song strings exactly the notes it needs (lowest on the left). "Follow" waits for you;
// "In time" counts in four beats and rates each note by how close it is to the beat.
// Public-domain and traditional melodies. "NOTE:beats" (1 beat when no number).
// inst: the instrument it is strung on; drone: start the tanpura drone with it.

export const SONGS: Record<string, Song> = {
  twinkle: { name: "Twinkle, Twinkle", inst: "kalimba", bpm: 100, notes: "C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2 G4 G4 F4 F4 E4 E4 D4:2 G4 G4 F4 F4 E4 E4 D4:2 C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2" },
  ode: { name: "Ode to Joy", inst: "harp", bpm: 100, notes: "E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4:1.5 D4:0.5 D4:2 E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 D4:1.5 C4:0.5 C4:2" },
  frere: { name: "Frère Jacques", inst: "guitar", bpm: 110, notes: "C4 D4 E4 C4 C4 D4 E4 C4 E4 F4 G4:2 E4 F4 G4:2 G4:0.5 A4:0.5 G4:0.5 F4:0.5 E4 C4 G4:0.5 A4:0.5 G4:0.5 F4:0.5 E4 C4 C4 G3 C4:2 C4 G3 C4:2" },
  jingle: { name: "Jingle Bells", inst: "musicbox", bpm: 150, notes: "E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:0.5 E4:4 F4 F4 F4:1.5 F4:0.5 F4 E4 E4 E4:0.5 E4:0.5 E4 D4 D4 E4 D4:2 G4:2 E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:0.5 E4:4 F4 F4 F4:1.5 F4:0.5 F4 E4 E4 E4:0.5 E4:0.5 G4 G4 F4 D4 C4:4" },
  // Greensleeves is in 6/8, written here in eighth notes, so one beat is an eighth.
  greensleeves: { name: "Greensleeves", inst: "guitar", bpm: 165, notes: "A4 C5:2 D5 E5:1.5 F5:0.5 E5 D5:2 B4 G4:1.5 A4:0.5 B4 C5:2 A4 A4:1.5 G#4:0.5 A4 B4:2 G#4 E4:2 A4 C5:2 D5 E5:1.5 F5:0.5 E5 D5:2 B4 G4:1.5 A4:0.5 B4 C5:1.5 B4:0.5 A4 G#4:1.5 F#4:0.5 G#4 A4:3" },
  grace: { name: "Amazing Grace", inst: "harp", bpm: 84, notes: "D4 G4:2 B4:0.5 G4:0.5 B4:2 A4 G4:2 E4 D4:2 D4 G4:2 B4:0.5 G4:0.5 B4:2 A4 D5:5 B4 D5:2 B4:0.5 G4:0.5 B4:2 A4 G4:2 E4 D4:2 D4 G4:2 B4:0.5 G4:0.5 B4:2 A4 G4:3" },
  sakura: { name: "Sakura Sakura", inst: "koto", bpm: 80, notes: "A4 A4 B4:2 A4 A4 B4:2 A4 B4 C5 B4 A4 B4:0.5 A4:0.5 F4:2 E4 C4 E4 F4 E4 E4:0.5 C4:0.5 B3:2 A4 B4 C5 B4 A4 B4:0.5 A4:0.5 F4:2 E4 C4 E4 F4 E4 E4:0.5 C4:0.5 B3:2 A4 A4 B4:2 A4 A4 B4:3 E4 F4:2 B4:0.5 A4:0.5 F4 E4:3" },
  elise: { name: "Für Elise (opening)", inst: "santoor", bpm: 120, notes: "E5:0.5 D#5:0.5 E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 A4:1.5 C4:0.5 E4:0.5 A4:0.5 B4:1.5 E4:0.5 G#4:0.5 B4:0.5 C5:1.5 E4:0.5 E5:0.5 D#5:0.5 E5:0.5 D#5:0.5 E5:0.5 B4:0.5 D5:0.5 C5:0.5 A4:1.5 C4:0.5 E4:0.5 A4:0.5 B4:1.5 E4:0.5 C5:0.5 B4:0.5 A4:2" },
  canon: { name: "Canon in D (melody)", inst: "harp", bpm: 96, notes: "F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2 D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 G4:2 E4:2" },
  sargam: { name: "Sa Re Ga Ma", inst: "sitar", bpm: 80, drone: true, scale: "bilawal", notes: "C4 D4 E4 F4 G4 A4 B4 C5:2 B4 A4 G4 F4 E4 D4 C4:2" },
  yaman: { name: "Raga Yaman pakad", inst: "sitar", bpm: 66, drone: true, scale: "yaman", notes: "B3 D4 E4:2 D4 B3 D4 C4:2 G4 F#4 E4 D4:2 B3 D4 C4:2 E4 F#4 A4 B4 C5:2 B4 A4 G4 F#4 E4 D4 C4:3" },
};
export const learn = {
  active: false, song: null as Song | null, notes: [] as SongNote[], idx: 0, mode: "follow" as "listen" | "follow" | "timed",
  hits: 0, misses: 0, streak: 0, best: 0, points: 0, start: 0,
  due: [] as number[],                    // when each note is due, in "listen" and "play"
  byNote: {} as Record<string, GString>,  // the string for each note name
  pops: [] as Pop[],
  handoff: 0 as ReturnType<typeof setTimeout> | 0, // back to your layout after the lesson
};
const learnPill = $("learnPill");
function parseSong(str: string) { return str.split(" ").map((t) => { const [n, b] = t.split(":"); return { note: n, beats: b ? +b : 1 }; }); }
const toMidi = (name: string) => Math.round(69 + 12 * Math.log2(hz(name) / 440));
export const midiName = (m: number) => NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
// Shift a song by octaves so its strings fit on stage for the chosen instrument
function fitSong(notes: SongNote[], inst: string) {
  const ms = notes.map((n) => toMidi(n.note));
  let shift = 0;
  const len = (m: number) => stageLen(midiName(m + shift), inst);
  for (let k = 0; k < 4 && len(Math.min(...ms)) > 1180; k++) shift += 12; // only if it can't fit even lying sideways
  for (let k = 0; k < 4 && len(Math.max(...ms)) < 100 && len(Math.min(...ms)) * 2 <= 1180; k++) shift -= 12;
  return notes.map((n, i) => ({ ...n, note: midiName(ms[i] + shift) }));
}
export type LearnMode = typeof learn.mode;
// at: start in time with a song that is playing: the first beat at startAt, at the song's exact tempo
export function startLearn(key: string, mode: LearnMode, keepUndo = false, at?: { startAt: number; bpm: number }) {
  const song = SONGS[key];
  if (!song) return;
  if (study.active) stopStudy(false);
  if (chord.on) setChordMode(false, false);
  clearTimeout(learn.handoff); learn.active = false;
  const inst = song.inst || "harp", notes = fitSong(parseSong(song.notes), inst);
  const distinct = [...new Set(notes.map((n) => n.note))].sort((x, y) => hz(x) - hz(y));
  if (!keepUndo) snapshot();
  // Short enough: upright, like a harp. Longer: lying sideways like a guitar neck, lowest at the bottom.
  const longest = Math.max(...distinct.map((n) => stageLen(n, inst))), upright = longest <= 640;
  const list = distinct.map((n, i) => {
    const L = stageLen(n, inst);
    if (!upright) {
      const gap = Math.min(64, 560 / Math.max(1, distinct.length - 1)), y = 720 - i * gap;
      return { a: { x: 1320 - L, y }, b: { x: 1320, y }, inst };
    }
    const k = L / Math.hypot(0.12, 1); // cut for THIS instrument's register
    const span = Math.min(110, 760 / Math.max(1, distinct.length - 1)), bx = 720 - (span * (distinct.length - 1)) / 2 + i * span + 0.06 * k;
    return { a: { x: bx - 0.12 * k, y: 760 - k }, b: { x: bx, y: 760 }, inst };
  });
  replaceLayout(list, 0, song.scale || "chromatic");
  selectInstrument(inst, false);
  if (song.bpm && mode !== "follow" && !at) setBpm(song.bpm);
  if (song.drone && !drone.on) setDrone(true, false);
  const real = strings.filter((s) => !s.intro);
  Object.assign(learn, { active: true, song, notes, idx: 0, mode, hits: 0, misses: 0, streak: 0, best: 0, points: 0, pops: [],
    byNote: Object.fromEntries(distinct.map((n, i) => [n, real[i]])) });
  if (mode === "listen") { // the instrument plays it for you first
    learn.start = nowS() + 1;
    let t = learn.start; learn.due = notes.map((n) => { const d = t; t += n.beats * beatLen(); return d; });
  }
  if (mode === "timed" && at) { // the song is the count-in
    const beat = 60 / at.bpm;
    learn.start = at.startAt;
    let t = learn.start; learn.due = notes.map((n) => { const d = t; t += n.beats * beat; return d; });
  } else if (mode === "timed") {
    initAudio();
    learn.start = nowS() + 4 * beatLen(); // four-beat count-in
    let t = learn.start; learn.due = notes.map((n) => { const d = t; t += n.beats * beatLen(); return d; });
    const run = learn.start; // count-in clicks stop if the lesson is stopped or restarted
    for (let i = 0; i < 4; i++) setTimeout(() => { if (learn.active && learn.start === run) click(actx.currentTime + 0.01, i === 0); }, i * beatLen() * 1000);
  }
  if (mode === "timed") { const late = heardDelay(); learn.due = learn.due.map((d) => d + late); } // you play to what you hear, which is late
  toggleSetup(false);
  document.body.classList.add("learning");
  learnPill.hidden = false;
  $("lpSong").textContent = song.name;
  updateLearnPill();
  setStatus(mode === "listen" ? `Listen to ${song.name} on the ${INSTRUMENTS[inst].name.toLowerCase()}, then try it yourself.`
    : mode === "timed" ? "Four clicks, then play each glowing string as its ring closes." : "Pluck the glowing string. The next one lights up when you get it.");
}
export function learnTarget() { const n = learn.notes[learn.idx]; return n && learn.byNote[n.note]; }
export function learnPluck(s: GString) {
  if (learn.mode === "listen") return; // the instrument is playing it; your plucks don't count yet
  const target = learnTarget();
  if (!target) return;
  const mp = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
  if (s !== target) { learn.misses++; learn.streak = 0; learn.pops.push({ x: mp.x, y: mp.y, text: "Not that one", t: nowS(), bad: true }); updateLearnPill(); return; }
  let text = "Yes";
  if (learn.mode === "timed") {
    const dt = nowS() - learn.due[learn.idx], adt = Math.abs(dt);
    if (adt > 0.45) { learn.pops.push({ x: mp.x, y: mp.y, text: dt < 0 ? "Too early" : "Too late", t: nowS(), bad: true }); return; }
    text = adt < 0.08 ? "Perfect" : adt < 0.2 ? "Good" : dt < 0 ? "Early" : "Late";
    learn.points += adt < 0.08 ? 100 : adt < 0.2 ? 60 : 30;
  }
  learn.hits++; learn.streak++; learn.best = Math.max(learn.best, learn.streak);
  learn.pops.push({ x: mp.x, y: mp.y, text, t: nowS() });
  learn.idx++;
  updateLearnPill();
  if (learn.idx >= learn.notes.length) finishLearn();
}
export function runLearn() { // timed mode: notes you let pass count as missed. Listen mode: plays them.
  // Clear, undo, a preset or dragging a song string into the bin pulls the song out from under you
  if (learn.active && Object.values(learn.byNote).some((s) => !strings.includes(s))) {
    finishLearn(true, `The song's strings changed, so the lesson stopped. ${undoHint()} to get them back.`);
    return;
  }
  if (learn.active && learn.mode === "listen") {
    while (learn.idx < learn.notes.length && nowS() >= learn.due[learn.idx]) {
      const s = learnTarget();
      if (s) { s.last = {}; pluck(s, 0.5, 0.55, "song", false); }
      learn.idx++; updateLearnPill();
    }
    if (learn.idx >= learn.notes.length && nowS() > (learn.due.at(-1) ?? 0) + 1.2) finishLearn();
    return;
  }
  if (!learn.active || learn.mode !== "timed") return;
  while (learn.idx < learn.notes.length && nowS() > learn.due[learn.idx] + 0.45) {
    const s = learnTarget();
    if (s) learn.pops.push({ x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2, text: "Missed", t: nowS(), bad: true });
    learn.misses++; learn.streak = 0; learn.idx++; updateLearnPill();
  }
  if (learn.idx >= learn.notes.length) finishLearn();
}
function updateLearnPill() {
  $("lpProgress").textContent = `${Math.min(learn.idx + 1, learn.notes.length)} of ${learn.notes.length}`;
  $("lpScore").textContent = learn.mode === "listen" ? "listening" : learn.mode === "timed" ? `${learn.points} points` : `${learn.hits} right`;
  $("lpStreak").textContent = learn.mode === "listen" ? "" : `streak ${learn.streak}`;
}
// ---------- progress ----------
// Kept in this browser: best score per song and the days you played, for a streak.
const PROGRESS_KEY = "airStrings.progress.v1";
const dayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function loadProgress() {
  try { const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null"); if (p && p.songs && p.days) return p; } catch {}
  return { songs: {}, days: [] };
}
function dayStreak(days: string[]) { // days in a row, ending today (or yesterday, if you haven't played yet today)
  const set = new Set(days), d = new Date();
  if (!set.has(dayStr(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(dayStr(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function recordProgress(key: string, mode: string, pct: number, points: number) {
  const p = loadProgress(), r = (p.songs[key] ||= { plays: 0, bestPct: 0, bestPoints: 0 });
  const best = r.plays > 0 && (pct > r.bestPct || (mode === "timed" && points > r.bestPoints));
  r.plays++; r.bestPct = Math.max(r.bestPct, pct); if (mode === "timed") r.bestPoints = Math.max(r.bestPoints, points);
  r.last = dayStr();
  if (!p.days.includes(r.last)) p.days.push(r.last);
  p.days = p.days.slice(-400);
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch {}
  renderSongList(); renderProgressNote();
  return { best, streak: dayStreak(p.days) };
}
export function renderProgressNote() {
  const p = loadProgress(), played = Object.keys(p.songs).filter((k) => SONGS[k]).length, streak = dayStreak(p.days);
  const el = $("progressNote");
  el.hidden = !played;
  el.textContent = played ? `You've played ${played} song${played === 1 ? "" : "s"} to the end${streak > 1 ? `, ${streak} days in a row` : ""}.` : "";
}
export function renderSongList() {
  const sel = $("songSel"), keep = sel.value, prog = loadProgress().songs;
  sel.replaceChildren(...Object.entries(SONGS).map(([k, v]) => {
    const o = document.createElement("option"), r = prog[k];
    o.value = k; o.textContent = `${v.name} (${INSTRUMENTS[v.inst]?.name.toLowerCase() || "harp"})${r ? `, best ${r.bestPct}%` : ""}`;
    return o;
  }));
  if (keep && SONGS[keep]) sel.value = keep;
  $("songRemove").hidden = !SONGS[sel.value]?.imported;
}
export function finishLearn(stopped = false, why = `Stopped. ${undoHint()} to get your layout back.`) {
  clearTimeout(learn.handoff);
  if (!learn.active) return;
  learn.active = false;
  document.body.classList.remove("learning");
  learnPill.hidden = true;
  if (stopped) { if (why) setStatus(why); return; }
  if (learn.mode === "listen") {
    const songKey = Object.keys(SONGS).find((k) => SONGS[k] === learn.song);
    setStatus("Now you try. Follow the glowing strings.");
    // Only hand over if nothing else started meanwhile and the song's strings are still there
    const keep = Object.values(learn.byNote);
    learn.handoff = setTimeout(() => {
      if (!learn.active && !study.active && keep.every((s) => strings.includes(s)) && songKey) startLearn(songKey, "follow", true);
    }, 900);
    return;
  }
  const total = learn.notes.length, pct = Math.round((100 * learn.hits) / Math.max(1, learn.hits + learn.misses));
  const extra = learn.mode === "timed" ? `${learn.points} points, ` : "";
  const songKey = Object.keys(SONGS).find((k) => SONGS[k] === learn.song);
  const pr = songKey ? recordProgress(songKey, learn.mode, pct, learn.points) : { best: false, streak: 0 };
  setStatus(`${learn.song?.name}: ${learn.hits} of ${total} notes, ${extra}${pct}% accurate, best streak ${learn.best}.${pr.best ? " A new best!" : ""}${pr.streak > 1 ? ` ${pr.streak} days in a row.` : ""} ${undoHint()} for your layout.`);
}

// Runs once at startup, in page order (main.ts calls it)
export function initLearn() {
  $("lpStop").onclick = () => finishLearn(true);
  $("learnGo").onclick = () => startLearn($("songSel").value, $("learnMode").value as LearnMode);
}
