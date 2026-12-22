import { $ } from "../core/dom";
import { concertA, keyRoot, NOTE_NAMES, SARGAM, scaleKey, SCALES } from "../core/music";
import { engine, initAudio, INSTRUMENTS, sendToEngine } from "./engine";
import { setStatus } from "../ui/toast";

// ---------- tanpura drone ----------
// Four strings off stage, plucked in the classic cycle: Pa (or Ma when the raga has no
// Pa), Sa, Sa, and low Sa. They follow the key, and because they live in the same engine
// they also set your strings ringing in sympathy.

export const drone = { on: false, timer: 0, i: 0, ids: [9001, 9002, 9003, 9004], lastPluck: 0 };
export const droneBtn = $("droneBtn");
function droneMidis() {
  const sa = 48 + keyRoot, sc = SCALES[scaleKey].notes;
  return [sc.includes(7) ? sa - 5 : sc.includes(5) ? sa - 7 : sa - 1, sa, sa, sa - 12];
}
export function droneTune() {
  if (!engine) return;
  const pans = [-0.35, -0.12, 0.12, 0.35];
  droneMidis().forEach((m, i) => sendToEngine({ type: "string", id: drone.ids[i], freq: concertA * Math.pow(2, (m - 69) / 12), pan: pans[i], p: INSTRUMENTS.tanpura.engine! }));
}
export function setDrone(on: boolean, announce = true) {
  initAudio();
  if (on && !engine) { setStatus("The drone needs a newer browser (AudioWorklet).", { error: true }); return; }
  drone.on = on;
  clearInterval(drone.timer);
  droneBtn.setAttribute("aria-pressed", String(on));
  if (on) {
    droneTune(); drone.i = 0;
    const tick = () => {
      sendToEngine({ type: "pluck", id: drone.ids[drone.i], pos: 0.3, vel: drone.i === 0 ? 0.6 : 0.45 });
      drone.i = (drone.i + 1) % 4; drone.lastPluck = performance.now();
    };
    tick(); drone.timer = setInterval(tick, 1150);
    const names = droneMidis().map((m) => SARGAM[(((m - keyRoot) % 12) + 12) % 12]);
    if (announce) setStatus(`Tanpura drone on: ${names[0]}, Sa, Sa, low Sa, in ${NOTE_NAMES[keyRoot]}.`);
  } else {
    for (const id of drone.ids) sendToEngine({ type: "mute", id, on: true });
    if (announce) setStatus("Drone off.");
  }
}

// Runs once at startup, in page order (main.ts calls it)
export function initDrone() {
  droneBtn.onclick = () => setDrone(!drone.on);
}
