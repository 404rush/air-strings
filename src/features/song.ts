import songWorkerSource from "../workers/song-worker.ts?inline";
import { $ } from "../core/dom";
import { concertA, keyRoot, NOTE_NAMES, scaleKey, SCALES, setConcertA } from "../core/music";
import { actx, backBus, initAudio } from "../audio/engine";
import { flashBeat, nowS, setBpm, setBpmExact, setMetronome, tempo } from "../audio/looper";
import { GROOVES, groove, hookGrooves, setGrooveVolume, startGroove, stopGroove } from "../audio/grooves";
import { analyse, type SongAnalysis } from "../audio/song-analysis";
import { setKey } from "./settings";
import { midiToSong, parseMidi } from "./midi-import";
import { finishLearn, learn, SONGS, startLearn } from "./learn";
import { cym } from "../draw/sand";
import { delayIsMeasured, heardDelay, setMeasuredDelay } from "../audio/latency";
import { click } from "../audio/looper";
import { setStatus } from "../ui/toast";

// ---------- the Backing card: grooves, and playing along with your own song ----------
// A song you load is decoded and analysed in this browser (audio/song-analysis.ts) and is
// never uploaded. The app then knows its tempo and beats (loops and the beat light follow
// it), its kicks (they shake the sand), its key and its tuning (your strings can match it).
// Taking the melody out is a best effort; it suits beat-driven music most.

export const backCard = $("backCard");
const song = { // the loaded song
  name: "", buf: null as AudioBuffer | null, bg: null as AudioBuffer | null, a: null as SongAnalysis | null,
  playing: false, pos: 0, startedAt: 0, src: null as AudioBufferSourceNode | null, gain: null as GainNode | null,
  timer: 0, kickIdx: 0, nextBeat: 0, grid: null as null | { bpm: number; beat: number }, before: null as null | { root: number; scale: string; a: number }, melodyBpm: 0, lead: 0,
};
const MAX_SECONDS = 600, SEPARATE_SECONDS = 360; // longer songs play, but keep their melody
const SONG_TRIM = 0.5; // released songs are mastered loud; this leaves room for your strings

export function toggleBackCard(force?: boolean) {
  const open = force ?? !!backCard.hidden;
  backCard.hidden = !open;
  $("backBtn").setAttribute("aria-expanded", String(open));
  if (open) renderGrooves();
}
export function openSong() { toggleBackCard(true); $("songPick").focus(); }

// ---------- grooves ----------
function renderGrooves() {
  const row = $("grooveRow");
  if (!row.childElementCount) {
    for (const [key, g] of Object.entries(GROOVES)) {
      const b = document.createElement("button");
      b.className = "groove"; b.setAttribute("role", "radio"); b.dataset.key = key;
      b.innerHTML = `${g.name}<small>${g.blurb}</small>`;
      b.onclick = () => { if (groove.on && groove.key === key) stopGroove(); else startGroove(key); };
      row.appendChild(b);
    }
  }
  for (const b of row.querySelectorAll<HTMLButtonElement>(".groove")) b.setAttribute("aria-checked", String(groove.on && groove.key === b.dataset.key));
}

// ---------- loading and listening ----------
async function loadSong(file: File) {
  initAudio();
  if (!actx) return;
  closeSong(false);
  const info = $("songInfo");
  $("songPanel").hidden = false; $("songName").textContent = file.name.replace(/\.[a-z0-9]+$/i, "");
  info.textContent = "Opening...";
  let buf: AudioBuffer;
  try { buf = await actx.decodeAudioData(await file.arrayBuffer()); }
  catch { info.textContent = "That file couldn't be opened as audio. Try an MP3, WAV, M4A or OGG."; return; }
  if (buf.duration > MAX_SECONDS) { info.textContent = "That's longer than 10 minutes. Try a shorter song or a cut of it."; return; }
  const separate = buf.duration <= SEPARATE_SECONDS;
  const copy = () => Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, c) => buf.getChannelData(c).slice());
  const shown = (stage: string, frac: number) => (info.textContent = `${stage}... ${Math.round(frac * 100)}%`);
  let a: SongAnalysis;
  try { a = await inWorker(copy(), buf.sampleRate, separate, shown); }
  catch { // no workers here (a page opened from a file, say): do it on the page; the stage pauses for a moment
    shown("Listening", 0);
    await new Promise((r) => setTimeout(r, 30));
    a = analyse(copy(), buf.sampleRate, separate); // a fresh copy: the worker may have taken the first
  }
  song.name = $("songName").textContent || "your song"; song.buf = buf; song.a = a;
  song.bg = null;
  if (a.bg) { song.bg = actx.createBuffer(a.bg.length, buf.length, buf.sampleRate); a.bg.forEach((d, c) => song.bg!.copyToChannel(d as Float32Array<ArrayBuffer>, c)); a.bg = null; }
  ($("songMelodyOff") as HTMLInputElement).disabled = !song.bg;
  if ($("songMatch").checked) matchStrings();
  setBpmExact(a.bpm);
  describe();
  song.pos = 0; renderPos();
  setStatus(`Loaded ${song.name}. Press play, then play along.`);
}
function inWorker(ch: Float32Array[], sr: number, separate: boolean, shown: (s: string, f: number) => void) {
  return new Promise<SongAnalysis>((resolve, reject) => {
    let w: Worker;
    try { w = new Worker(URL.createObjectURL(new Blob([songWorkerSource], { type: "text/javascript" }))); } catch (e) { reject(e); return; }
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === "progress") shown(m.stage, m.frac);
      else { w.terminate(); if (m.type === "done") resolve(m.out); else reject(new Error(m.message)); }
    };
    w.onerror = (e) => { w.terminate(); reject(e); };
    w.postMessage({ ch, sr, separate }, ch.map((c) => c.buffer));
  });
}
function describe() {
  const a = song.a!;
  const cents = Math.round(a.cents), tune = Math.abs(cents) < 4 ? "in tune with A440" : `${Math.abs(cents)} cents ${cents > 0 ? "sharp" : "flat"}`;
  const key = `${NOTE_NAMES[a.root]} ${SCALES[a.scale]?.name.toLowerCase() || a.scale}${a.keyConf < 0.08 ? " (a guess)" : ""}`;
  const beat = !a.beatSure ? " There's no clear, steady kick drum, so the beat is a best guess."
    : !a.steady ? " The tempo moves (live drums or a tempo change), so the beat light and loops follow it as it plays, and may slip now and then." : "";
  $("songInfo").textContent = `${Math.round(a.bpm * 10) / 10} bpm, ${key}, ${tune}.${beat}${song.bg ? "" : " Too long to take the melody out."}`;
}
// Tune the strings to the song: its key and mode, and A moved to where the song puts it
function matchStrings() {
  const a = song.a;
  if (!a) return;
  if (!song.before) song.before = { root: keyRoot, scale: scaleKey, a: concertA };
  setConcertA(440 * Math.pow(2, a.cents / 1200));
  setKey(a.root, a.scale, false);
}
function unmatchStrings() {
  if (!song.before) return;
  setConcertA(song.before.a);
  setKey(song.before.root, song.before.scale, false);
  song.before = null;
}

// ---------- playing ----------
const position = () => (song.playing ? song.pos + (actx.currentTime - song.startedAt) : song.pos);
function play(from = song.pos) {
  if (!song.buf || !backBus) return;
  stopSource();
  if (groove.on) stopGroove(false); // one backing at a time
  if (tempo.metronome) setMetronome(false);
  if (!song.gain) { song.gain = actx.createGain(); song.gain.connect(backBus); }
  song.gain.gain.value = (Number($("backVol").value) / 100) * SONG_TRIM;
  const useBg = $("songMelodyOff").checked && song.bg;
  const src = actx.createBufferSource();
  src.buffer = useBg ? song.bg : song.buf;
  src.connect(song.gain);
  song.pos = Math.max(0, Math.min(from, song.buf.duration - 0.05));
  song.startedAt = actx.currentTime + 0.03;
  src.start(song.startedAt, song.pos);
  src.onended = () => { if (song.src === src) { song.playing = false; song.pos = 0; song.src = null; renderPos(); } };
  song.src = src; song.playing = true;
  const a = song.a!;
  song.grid = null;
  follow(song.pos, nowS() + 0.03);    // the beats of loops, the beat light and the song line up
  tempo.clock = true;
  song.kickIdx = a.kicks.findIndex((k) => k >= song.pos); if (song.kickIdx < 0) song.kickIdx = a.kicks.length;
  song.nextBeat = beatAfter(song.pos - 0.001);
  clearInterval(song.timer);
  song.timer = setInterval(tick, 25);
  renderPos();
}
function stopSource() { if (song.src) { const s = song.src; song.src = null; try { s.stop(); } catch {} } }
function pause() { if (!song.playing) return; song.pos = position(); song.playing = false; tempo.clock = false; stopSource(); clearInterval(song.timer); renderPos(); }
// The beat grid at a point in the song: one tempo and grid for a steady song; for one that
// moves, the tempo and beats of the 16 s stretch around that point
function gridAt(pos: number) {
  const a = song.a!;
  if (a.steady || !a.local.length) return { bpm: a.bpm, beat: a.beat0 };
  let near = a.local[0];
  for (const l of a.local) if (Math.abs(l.t - pos) < Math.abs(near.t - pos)) near = l;
  return { bpm: near.bpm, beat: near.beat };
}
const beatAfter = (pos: number) => { const g = gridAt(pos), per = 60 / g.bpm; return g.beat + Math.ceil((pos - g.beat) / per) * per; };
// Set the app's tempo and beat clock to the song's grid here. perfNow: the page clock at song position pos.
function follow(pos: number, perfNow: number) {
  const g = gridAt(pos);
  if (song.grid && song.grid.bpm === g.bpm && song.grid.beat === g.beat) return;
  song.grid = g;
  setBpmExact(g.bpm);
  tempo.anchor = perfNow - (pos - g.beat);
}
// Kicks shake the sand and the beat light follows the song: scheduled a little ahead, and shown
// when you hear them (heardDelay), not when the app plays them
function tick() {
  const a = song.a, p = position(), ahead = p + 0.06, late = heardDelay() * 1000;
  if (!a) return;
  while (song.kickIdx < a.kicks.length && a.kicks[song.kickIdx] <= ahead) {
    const ms = (a.kicks[song.kickIdx] - p) * 1000 + late;
    setTimeout(() => { if (song.playing) cym.kick = Math.min(1.5, cym.kick + 0.45); }, Math.max(0, ms));
    song.kickIdx++;
  }
  if (!a.steady) follow(p, nowS());
  while (song.nextBeat <= ahead) { setTimeout(flashBeat, Math.max(0, (song.nextBeat - p) * 1000 + late)); song.nextBeat = beatAfter(song.nextBeat + 0.01); }
  renderPos();
}
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function renderPos() {
  const d = song.buf?.duration || 1, p = position();
  $("songPos").value = String(Math.round((p / d) * 1000));
  $("songTime").textContent = `${fmt(p)} / ${fmt(d)}`;
  $("songPlay").textContent = song.playing ? "Pause" : "Play";
}
function closeSong(announce = true) {
  pause();
  if (learn.active && SONGS.songMelody && learn.song === SONGS.songMelody) finishLearn(true, "");
  delete SONGS.songMelody;
  unmatchStrings();
  Object.assign(song, { buf: null, bg: null, a: null, pos: 0, melodyBpm: 0 });
  $("songPanel").hidden = true; $("songLesson").hidden = true; $("songOffsetRow").hidden = true;
  if (announce) setStatus("Song closed.");
}

// ---------- melody guide: a MIDI file of the melody, played as a lesson in time with the song ----------
async function loadMelody(file: File) {
  try {
    const m = parseMidi(await file.arrayBuffer()), s = midiToSong(m, `${song.name} (melody)`);
    SONGS.songMelody = { ...s, imported: false }; // not added to your saved songs
    song.melodyBpm = s.bpmExact || s.bpm; song.lead = s.lead || 0;
    $("songLesson").hidden = false; $("songOffsetRow").hidden = false;
    const off = Math.abs(song.melodyBpm - song.a!.bpm) / song.a!.bpm;
    setStatus(off > 0.03 && off < 0.97
      ? `The MIDI says ${Math.round(song.melodyBpm)} bpm but the song sounds like ${Math.round(song.a!.bpm)}. The lesson follows the MIDI; use the offset if it drifts.`
      : `Melody ready: ${s.notes.split(" ").length} notes. Press Start the lesson.`);
  } catch (e) { setStatus((e as Error).message || "That MIDI file couldn't be read.", { error: true }); }
}
function startLesson() {
  if (!SONGS.songMelody || !song.buf) return;
  // The MIDI's time 0 is the song's time 0. Start the song four beats before the first note.
  const offset = Number($("songOffset").value) / 1000, first = song.lead * (60 / song.melodyBpm) + offset;
  const from = Math.max(0, first - 4 * (60 / song.a!.bpm));
  play(from);
  const startAt = nowS() + 0.03 + (first - from);
  startLearn("songMelody", "timed", false, { startAt, bpm: song.melodyBpm });
  setStatus("Four beats of the song, then play each glowing string as its ring closes.");
  toggleBackCard(false);
}

// ---------- sound delay ----------
function showDelay() {
  const ms = Math.round(heardDelay() * 1000);
  $("delayInfo").textContent = `Sound delay: ${ms} ms (${delayIsMeasured() ? "measured" : "reported by your browser"}).`;
  $("delayReset").hidden = !delayIsMeasured();
}
// Twelve clicks at 100 bpm; tap along from the fifth. How late your taps land is how late you hear.
let measuring = false;
function measureDelay() {
  initAudio();
  if (!actx) return;
  measuring = true;
  const beat = 0.6, first = actx.currentTime + 0.4, offset = nowS() - actx.currentTime, taps: number[] = [];
  for (let i = 0; i < 12; i++) click(first + i * beat, i % 4 === 0);
  const btn = $("delayMeasure"), was = btn.textContent;
  btn.textContent = "Tap Space or here on each click";
  const tap = () => taps.push(nowS() - offset);
  const onKey = (e: KeyboardEvent) => { if (e.key === " ") { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) tap(); } };
  const onPress = (e: PointerEvent) => { e.preventDefault(); tap(); };
  addEventListener("keydown", onKey, true); btn.addEventListener("pointerdown", onPress);
  setTimeout(() => {
    removeEventListener("keydown", onKey, true); btn.removeEventListener("pointerdown", onPress);
    btn.textContent = was; measuring = false;
    const diffs = taps.map((t) => { const k = Math.round((t - first) / beat); return k >= 4 && k < 12 ? t - (first + k * beat) : NaN; })
      .filter((d) => Number.isFinite(d) && Math.abs(d) < 0.35).sort((x, y) => x - y);
    if (diffs.length < 5) { setStatus("Not enough taps in time with the clicks. Try again: tap on every click from the fifth one."); return; }
    setMeasuredDelay(Math.max(0, diffs[diffs.length >> 1]));
    showDelay();
    setStatus(`Sound delay set to ${Math.round(heardDelay() * 1000)} ms. The beat light, the sand, lessons and loops allow for it.`);
  }, (12 * beat + 0.4 + 0.5) * 1000);
}

// Runs once at startup, in page order (main.ts calls it)
export function initSong() {
  hookGrooves({ locked: () => song.playing, setBpm, render: renderGrooves, beforeStart: pause });
  $("backClose").onclick = () => toggleBackCard(false);
  $("backBpm").oninput = (e) => { groove.touched = true; setBpm(+(e.target as HTMLInputElement).value); };
  $("backVol").oninput = (e) => { const v = +(e.target as HTMLInputElement).value / 100; setGrooveVolume(v); if (song.gain) song.gain.gain.value = v * SONG_TRIM; };
  $("songPick").onclick = () => $("songFile").click();
  $("songFile").onchange = (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) loadSong(f); (e.target as HTMLInputElement).value = ""; };
  $("songPlay").onclick = () => (song.playing ? pause() : play());
  $("songPos").oninput = (e) => { const p = (+(e.target as HTMLInputElement).value / 1000) * (song.buf?.duration || 0); if (song.playing) play(p); else { song.pos = p; renderPos(); } };
  $("songMelodyOff").onchange = () => { if (song.playing) play(position()); };
  $("songMatch").onchange = (e) => { if ((e.target as HTMLInputElement).checked) matchStrings(); else unmatchStrings(); };
  const scaleTempo = (k: number) => { const a = song.a!; a.bpm *= k; a.local = a.local.map((l) => ({ ...l, bpm: l.bpm * k })); describe(); if (song.playing) play(position()); else setBpmExact(a.bpm); };
  $("songHalf").onclick = () => { if (song.a) scaleTempo(0.5); };
  $("songDouble").onclick = () => { if (song.a && song.a.bpm * 2 <= 220) scaleTempo(2); };
  $("delayMeasure").onclick = () => (measuring ? null : measureDelay());
  $("delayReset").onclick = () => { setMeasuredDelay(null); showDelay(); setStatus("Using the delay your browser reports."); };
  showDelay();
  $("songClose").onclick = () => closeSong();
  $("songMidiPick").onclick = () => $("songMidi").click();
  $("songMidi").onchange = (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) loadMelody(f); (e.target as HTMLInputElement).value = ""; };
  $("songLesson").onclick = startLesson;
  $("songOffset").oninput = (e) => ($("songOffsetVal").textContent = `${(e.target as HTMLInputElement).value} ms`);
}
// For the tests
export const songState = () => ({ ...song, buf: !!song.buf, bg: !!song.bg, src: !!song.src, gain: null, position: position() });
