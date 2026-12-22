import { $ } from "../core/dom";
import { g } from "../core/stage";
import { clamp } from "../core/util";
import { currentInst } from "../audio/engine";
import { beatLen, nowS } from "../audio/looper";
import { BONE, DISPLAY_FONT } from "../draw/draw";
import { learn, learnTarget, midiName, renderProgressNote, renderSongList, SONGS, startLearn } from "./learn";
import { setStatus } from "../ui/toast";
import type { GString, Song } from "../types";

// ---------- your own songs, from MIDI files ----------

const MY_SONGS_KEY = "airStrings.songs.v1";
function loadMySongs() {
  try { for (const m of JSON.parse(localStorage.getItem(MY_SONGS_KEY) || "[]")) SONGS[m.key] = { ...m, imported: true }; } catch {}
}
function saveMySongs() {
  const mine = Object.entries(SONGS).filter(([, v]) => v.imported).map(([key, v]) => ({ key, name: v.name, inst: v.inst, bpm: v.bpm, notes: v.notes }));
  try { localStorage.setItem(MY_SONGS_KEY, JSON.stringify(mine)); } catch {}
}
// A small Standard MIDI File reader: note-ons per track and channel, plus the first tempo
export function parseMidi(buf: ArrayBuffer) {
  const d = new DataView(buf), tag = (at: number) => String.fromCharCode(d.getUint8(at), d.getUint8(at + 1), d.getUint8(at + 2), d.getUint8(at + 3));
  if (buf.byteLength < 14 || tag(0) !== "MThd") throw new Error("That isn't a MIDI file.");
  const ntr = d.getUint16(10), div = d.getUint16(12);
  if (div & 0x8000) throw new Error("This MIDI file uses film timecode timing, which isn't supported.");
  let p = 8 + d.getUint32(4), usPerBeat = 0;
  const groups = new Map<string, { tick: number; note: number }[]>();
  for (let t = 0; t < ntr && p + 8 <= buf.byteLength; t++) {
    if (tag(p) !== "MTrk") break;
    let q = p + 8, tick = 0, run = 0;
    const end = Math.min(buf.byteLength, q + d.getUint32(p + 4));
    const vlq = () => { let v = 0, b; do { b = d.getUint8(q++); v = (v << 7) | (b & 0x7f); } while (b & 0x80 && q < end); return v; };
    while (q < end) {
      tick += vlq();
      let st = d.getUint8(q);
      if (st & 0x80) q++; else st = run;
      if (st === 0xff) { const type = d.getUint8(q++), len = vlq(); if (type === 0x51 && !usPerBeat) usPerBeat = (d.getUint8(q) << 16) | (d.getUint8(q + 1) << 8) | d.getUint8(q + 2); q += len; continue; }
      if (st === 0xf0 || st === 0xf7) { q += vlq(); continue; }
      run = st;
      const type = st & 0xf0, ch = st & 0x0f, a = d.getUint8(q++), b = type === 0xc0 || type === 0xd0 ? 0 : d.getUint8(q++);
      if (type === 0x90 && b > 0 && ch !== 9) { // channel 10 is drums
        const k = `${t}:${ch}`;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k)!.push({ tick, note: a });
      }
    }
    p = end;
  }
  return { div, bpm: usPerBeat ? 60e6 / usPerBeat : 120, groups: [...groups.values()] };
}
// The melody: the busiest part, one note at a time (the highest when several start together),
// rhythm rounded to sixteenths, at most 20 different notes so it fits on the stage
export function midiToSong(m: { div: number; bpm: number; groups: { tick: number; note: number }[][] }, name: string): Song {
  const part = m.groups.sort((a, b) => b.length - a.length)[0];
  if (!part || part.length < 3) throw new Error("No melody was found in that file.");
  part.sort((a, b) => a.tick - b.tick || b.note - a.note);
  const mono = part.filter((n, i) => i === 0 || n.tick !== part[i - 1].tick).slice(0, 200);
  const out = [], seen = new Set();
  for (let i = 0; i < mono.length; i++) {
    const nm = midiName(clamp(mono[i].note, 24, 108));
    if (!seen.has(nm) && seen.size >= 20) break;
    seen.add(nm);
    // Round where each note starts (not each length), so long songs don't drift; rests up to 16 beats
    const q = (tick: number) => Math.round((tick / m.div) * 4) / 4, next = mono[i + 1], beats = next ? clamp(q(next.tick) - q(mono[i].tick), 0.25, 16) : 2;
    out.push(beats === 1 ? nm : `${nm}:${beats}`);
  }
  if (out.length < 3) throw new Error("No melody was found in that file.");
  // lead: beats of silence before the first note, so a lesson can start in time with a recording
  return { name: name.slice(0, 40), inst: currentInst, bpm: clamp(Math.round(m.bpm), 40, 220), notes: out.join(" "), imported: true, lead: mono[0].tick / m.div, bpmExact: m.bpm };
}
async function importMidi(file: File) {
  try {
    const song = midiToSong(parseMidi(await file.arrayBuffer()), file.name.replace(/\.midi?$/i, "").replace(/[_-]+/g, " ").trim() || "My song");
    const key = `my_${Date.now().toString(36)}`;
    SONGS[key] = song; saveMySongs(); renderSongList();
    $("songSel").value = key;
    $("songRemove").hidden = false;
    startLearn(key, "listen");
    setStatus(`Imported "${song.name}": ${song.notes.split(" ").length} notes. Listen first, then it's your turn.`);
  } catch (err) {
    const e = err as Error;
    setStatus(e.message && !/DataView|offset|bounds/i.test(e.message) ? e.message : "That MIDI file couldn't be read.", { error: true });
  }
}

// Glow on the string to play, a ring that closes on the beat (timed), and feedback words
export function drawLearn(tNow: number) {
  if (!learn.active && !learn.pops.length) return;
  const target = learn.active ? learnTarget() : null, next = learn.active && learn.notes[learn.idx + 1] && learn.byNote[learn.notes[learn.idx + 1].note];
  const pulse = 0.5 + 0.5 * Math.sin(tNow * 6);
  for (const [s, strong] of [[next, false], [target, true]] as [GString | false | undefined, boolean][]) {
    if (!s || (!strong && s === target)) continue;
    g.save();
    g.lineCap = "round";
    g.strokeStyle = strong ? `rgba(212,168,87,${0.35 + 0.35 * pulse})` : "rgba(156,147,184,.35)";
    g.lineWidth = strong ? 26 : 14;
    g.beginPath(); g.moveTo(s.a.x, s.a.y); g.lineTo(s.b.x, s.b.y); g.stroke();
    g.restore();
  }
  if (target && learn.mode === "timed") {
    const left = learn.due[learn.idx] - nowS(), m = { x: (target.a.x + target.b.x) / 2, y: (target.a.y + target.b.y) / 2 };
    if (left < 1.5 * beatLen()) {
      const r = 16 + Math.max(0, left) * 70;
      g.beginPath(); g.arc(m.x, m.y, r, 0, Math.PI * 2);
      g.strokeStyle = `rgba(212,168,87,${clamp(1 - left / (1.5 * beatLen()), 0.2, 1)})`; g.lineWidth = 2.5; g.stroke();
      g.beginPath(); g.arc(m.x, m.y, 16, 0, Math.PI * 2);
      g.strokeStyle = `rgba(${BONE},.6)`; g.lineWidth = 1.2; g.stroke();
    }
  }
  if (learn.active && learn.mode === "timed") {
    const look = 2.5 * beatLen(), now = nowS();
    for (let k = learn.idx; k < Math.min(learn.notes.length, learn.idx + 12); k++) {
      const left = learn.due[k] - now;
      if (left > look) break;
      const s = learn.byNote[learn.notes[k].note];
      if (!s) continue;
      const u = clamp(1 - left / look, 0, 1), m = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }, top = s.a.y <= s.b.y ? s.a : s.b;
      g.beginPath(); g.arc(top.x + (m.x - top.x) * u, top.y + (m.y - top.y) * u, 5 + 4 * u, 0, Math.PI * 2);
      g.fillStyle = `rgba(212,168,87,${0.2 + 0.7 * u})`; g.fill();
    }
  }
  g.textAlign = "center";
  learn.pops = learn.pops.filter((p) => tNow - p.t < 0.9);
  for (const p of learn.pops) {
    const a = 1 - (tNow - p.t) / 0.9;
    g.font = `400 ${p.bad ? 18 : 24}px ${DISPLAY_FONT}`;
    g.fillStyle = p.bad ? `rgba(156,147,184,${a})` : `rgba(212,168,87,${a})`;
    g.fillText(p.text, p.x, p.y - 30 - (1 - a) * 30);
  }
  g.textAlign = "start";
}

// Runs once at startup, in page order (main.ts calls it)
export function initMidiImport() {
  $("midiImportBtn").onclick = () => $("midiFile").click();
  $("midiFile").onchange = (e) => { const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ""; if (f) importMidi(f); };
  $("songSel").onchange = () => { $("songRemove").hidden = !SONGS[$("songSel").value]?.imported; };
  $("songRemove").onclick = () => {
    const sel = $("songSel"), k = sel.value;
    if (!SONGS[k]?.imported) return;
    const name = SONGS[k].name;
    delete SONGS[k]; saveMySongs(); renderSongList(); renderProgressNote();
    setStatus(`Removed "${name}".`);
  };
  loadMySongs();
  renderSongList();
  renderProgressNote();
}
