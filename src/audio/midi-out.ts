import { $ } from "../core/dom";
import { H, W } from "../core/stage";
import { clamp } from "../core/util";
import { soundFreq, strings } from "../core/strings";
import { setBpm, setMetronome, tapTempo, tempo } from "./looper";
import { hands, pinchOn } from "../input/gestures";
import { saveSettings, SETTINGS_KEY, shareLayout } from "../features/settings";
import { setStatus } from "../ui/toast";
import type { GString } from "../types";

// ---------- MIDI out ----------
// Each string gets its own MIDI channel (skipping 10, the drum channel), so bends on one
// string don't bend the others. Bend range is the standard +/- 2 semitones.

export let midiAccess: MIDIAccess | null = null, midiOut: MIDIOutput | null = null;
const MIDI_CH = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14]; // channel 16 is kept for hand controls
const midiSel = $("midiSel");
function midiFloat(s: GString) { return 69 + 12 * Math.log2(soundFreq(s) / 440); }
function bendBytes(semis: number) { const v = clamp(Math.round(8192 + (semis / 2) * 8192), 0, 16383); return [v & 127, v >> 7]; }
export function midiNoteOn(s: GString, vel: number) {
  if (!midiOut) return;
  midiNoteOff(s);
  const ch = MIDI_CH[s.id % MIDI_CH.length], m = midiFloat(s), note = clamp(Math.round(m), 0, 127);
  midiOut.send([0xe0 | ch, ...bendBytes(m - note)]);
  midiOut.send([0x90 | ch, note, clamp(Math.round(vel * 127), 1, 127)]);
  Object.assign(s, { midiNote: note, midiCh: ch, midiVel: vel });
  s.midiTimer = setTimeout(() => midiNoteOff(s), 2500);
}
export function midiNoteOff(s: GString) {
  if (s.midiNote == null || !midiOut) return;
  clearTimeout(s.midiTimer);
  midiOut.send([0x80 | (s.midiCh ?? 0), s.midiNote, 0]);
  s.midiNote = null;
}
export function midiBend(s: GString) {
  if (s.midiNote == null || !midiOut) return;
  const d = midiFloat(s) - s.midiNote;
  // Beyond the +/- 2 semitone bend range, re-sound at the new note (like a hammer-on)
  if (Math.abs(d) > 2) midiNoteOn(s, s.midiVel ?? 0.6);
  else midiOut.send([0xe0 | (s.midiCh ?? 0), ...bendBytes(d)]);
}
// Hands as knobs: height, side to side, and how open the hand is, as MIDI control changes
export const midiCc = { on: false, last: {} as Record<number, number> }; // last value sent per controller
export function sendHandCC() {
  const out = midiOut;
  if (!out || !midiCc.on) return;
  const live = Object.values(hands).filter((h) => !h.ghost && h.palm).sort((p, q) => q.palm.x - p.palm.x); // right first
  live.slice(0, 2).forEach((h, i) => {
    const open = clamp((h.pd - pinchOn) / (1.2 - pinchOn), 0, 1);
    const vals = [[1 + i, 1 - h.palm.y / H], [74 + i, h.palm.x / W], [11 + i, open]];
    for (const [cc, v] of vals) {
      const n = clamp(Math.round(v * 127), 0, 127);
      if (midiCc.last[cc] === n) continue;
      midiCc.last[cc] = n;
      out.send([0xbf, cc, n]);
    }
  });
}
function listMidi() {
  if (!midiAccess) return;
  const outs = [...midiAccess.outputs.values()];
  midiSel.innerHTML = `<option value="">Off</option>` + outs.map((o) => `<option value="${o.id}">${(o.name || "MIDI output").replace(/[<>&"]/g, "")}</option>`).join("");
  midiSel.hidden = false;
  let wanted: MIDIOutput | null = null;
  try { wanted = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}").midi; } catch {}
  const keep = outs.find((o) => o.id === midiOut?.id) || outs.find((o) => o.name === wanted);
  midiOut = keep || null;
  midiSel.value = midiOut ? midiOut.id : "";
  return outs.length;
}
async function connectMidi() {
  if (!navigator.requestMIDIAccess) { setStatus("This browser doesn't support MIDI. Try Chrome or Edge.", { error: true }); return; }
  try {
    midiAccess = await navigator.requestMIDIAccess();
    midiAccess.onstatechange = listMidi;
    const n = listMidi();
    $("midiBtn").hidden = true;
    setStatus(n ? "MIDI connected. Choose where to send notes." : "MIDI is on, but no outputs were found. Open your music software, then reopen Setup.");
  } catch { setStatus("MIDI access was blocked. Allow it in the address bar to send notes.", { error: true }); }
}

// Other modules change these through setters (imports are read-only)
export function setMidiOut(v: typeof midiOut) { midiOut = v; return v; }

// Runs once at startup, in page order (main.ts calls it)
export function initMidiOut() {
  $("midiCcChk").onchange = (e) => {
    midiCc.on = (e.target as HTMLInputElement).checked; midiCc.last = {};
    setStatus(!midiCc.on ? "Hand controls off." : midiOut ? "Sending hand movements as controls on channel 16." : "Hand controls are on. Connect MIDI and choose an output to send them.");
  };
  midiSel.onchange = () => {
    for (const s of strings) midiNoteOff(s);
    midiOut = (midiAccess && midiSel.value && midiAccess.outputs.get(midiSel.value)) || null;
    saveSettings();
    if (midiOut) setStatus(`Sending notes to ${midiOut.name}.`);
  };
  $("midiBtn").onclick = connectMidi;
  $("bpm").oninput = (e) => setBpm(+(e.target as HTMLInputElement).value);
  $("tapBtn").onclick = tapTempo;
  $("metroChk").onchange = (e) => setMetronome((e.target as HTMLInputElement).checked);
  $("fitChk").onchange = (e) => (tempo.fit = (e.target as HTMLInputElement).checked);
  $("loopSnapChk").onchange = (e) => {
    tempo.snap = (e.target as HTMLInputElement).checked;
    setStatus(tempo.snap ? "Loop notes snap to the nearest sixteenth of a beat." : "Loop notes stay exactly where you played them.");
  };
  $("shareBtn").onclick = shareLayout;
}
