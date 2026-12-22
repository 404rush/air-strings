import { $ } from "../core/dom";
import { CAM_VIEWS, camViewKey, reachGain, setCamViewKey, setReachGain, storeCamView, video } from "../core/stage";
import { chord } from "../core/music";
import { actx, initAudio } from "../audio/engine";
import { removeString, saveLayout, strings } from "../core/strings";
import { processHands } from "./gestures";
import { applyPreset, SETTINGS_KEY } from "../features/settings";
import { toggleSetup } from "../ui/setup";
import { camOn, setCamOn, strum } from "../core/frame";
import { setStatus } from "../ui/toast";
import { loadHandModel, tracker, watchVideoFrames } from "./tracking";
import { toggleHelp } from "../ui/controls";
import { crabStop, noticeLateNight } from "../ui/eggs";
import { coachStart } from "../ui/dock";

// ---------- camera ----------

export const camPill = $("camPill"), camToggle = $("camToggle"), camSwitch = $("camSwitch");
let camFacing = "user", camStream: MediaStream|null = null;
async function openCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: camFacing }, audio: false,
  });
  camStream = stream;
  for (const t of stream.getVideoTracks()) t.onended = () => { if (camStream === stream && camOn) cameraLost(); }; // unplugged, or taken by another app
  video.srcObject = stream;
  await video.play();
  setCamOn(true);
  watchVideoFrames();
  camPill.hidden = false; camPill.classList.remove("off");
  $("camState").textContent = "Camera on, stays on this device";
  camToggle.textContent = "Turn off";
  try { // a second camera (a phone's back camera, say) gets a switch
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
    camSwitch.hidden = cams.length < 2;
  } catch { camSwitch.hidden = true; }
}
function closeCamera() {
  setCamOn(false);
  for (const t of camStream?.getTracks() || []) t.stop();
  camStream = null; video.srcObject = null;
  processHands({ landmarks: [] }, performance.now(), true); // let go of anything a hand was holding
  camPill.classList.add("off");
  $("camState").textContent = "Camera off";
  $("camQuality").textContent = "";
  camToggle.textContent = "Turn on"; camSwitch.hidden = true;
}
function cameraLost() {
  closeCamera();
  setStatus("The camera stopped (unplugged, or another app took it). Press Turn on at the top to try again.", { error: true });
}
async function cameraOn() {
  try { await openCamera(); if (!tracker) await loadHandModel(); else setStatus("Camera back on."); }
  catch (e) { cameraError(e); }
}
function setCamView(key: string, announce = true) {
  setCamViewKey(CAM_VIEWS[key] ? key : "mirror"); storeCamView(CAM_VIEWS[camViewKey]);
  $("camViewSel").value = camViewKey;
  processHands({ landmarks: [] }, performance.now(), true); // old hand positions were in the old orientation
  saveCamSettings();
  if (announce) setStatus(({ mirror: "Camera facing you, mirrored.", plain: "Camera facing you, not mirrored.",
    above: "Camera looking down at the desk from above.", across: "Camera looking down at the desk from the far side." } as Record<string, string>)[camViewKey] ?? null);
}
function setReach(key: string, announce = true) {
  setReachGain(key === "small" ? 1.6 : 1);
  $("reachSel").value = reachGain === 1 ? "full" : "small";
  saveCamSettings();
  if (announce) setStatus(reachGain === 1 ? "Full reach." : "Small moves: the middle of the picture covers the whole stage, so your hands travel less.");
}
function saveCamSettings() {
  try { const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); Object.assign(st, { camView: camViewKey, reach: reachGain === 1 ? "full" : "small" }); localStorage.setItem(SETTINGS_KEY, JSON.stringify(st)); } catch {}
}
// Desk mode: camera pointed down at a table, strings laid out like a zither, small moves
function deskMode() {
  setCamView("above", false); setReach("small", false);
  applyPreset("harp");
  toggleSetup(false);
  setStatus("Desk mode. Point the camera down at the table, rest your wrists, and slide your fingertips across the strings.");
}
// Which hand holds chords, by where it is on screen (left-handed players often want the right)
export function setChordSide(side: string, save = true) {
  chord.side = side === "right" ? "right" : "left";
  chord.handKey = null; // pick again on the next frame
  $("chordSideSel").value = chord.side;
  if (save) try { const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); st.chordSide = chord.side; localStorage.setItem(SETTINGS_KEY, JSON.stringify(st)); } catch {}
}

async function start(useCamera: boolean) {
  crabStop();
  noticeLateNight();
  initAudio();
  await actx.resume();
  for (const s of strings.filter((x) => x.intro)) removeString(s, false);
  for (const s of strings) delete s.seed;
  saveLayout();
  document.body.classList.remove("intro");
  strum(0.4);
  coachStart();
  if (!useCamera) { setStatus("Drag to make a string. Sweep across to play."); return; }
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus(window.isSecureContext ? "This browser can't use a camera. Keep playing with the mouse."
      : "The camera only works on https or localhost. Open this page from a server, or keep playing with the mouse.", { error: true });
    return;
  }
  try {
    await openCamera();
    await loadHandModel();
  } catch (e) {
    camPill.hidden = false; camPill.classList.add("off");
    $("camState").textContent = "Camera off"; camToggle.textContent = "Turn on";
    cameraError(e);
  }
}
// Apps like Instagram and TikTok open links in their own browser, where the camera usually fails
const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Bytedance|Snapchat|LinkedInApp|Line\/|WhatsApp|Twitter|MicroMessenger/i;
// Step by step, for the browser in use, then try again by itself once the camera is allowed
export const camHelp = $("camHelp");
function cameraSteps() {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) return ["Tap the aA button (or the icon left of the address).", "Tap Website Settings.", "Set Camera to Allow, then tap Try again."];
  if (/Firefox\//.test(ua)) return ["Click the camera icon with a line through it, at the left of the address bar.", "Remove the block for the camera.", "Click Try again."];
  if (/Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)) return ["Open the Safari menu and choose Settings for This Website.", "Set Camera to Allow.", "Click Try again."];
  if (/Android/.test(ua)) return ["Tap the icon at the left of the address bar.", "Tap Permissions, then Camera, and choose Allow.", "Tap Try again."];
  return ["Click the camera icon at the right of the address bar (or the icon at its left).", "Choose to always allow the camera on this page.", "Click Try again."];
}
let permWatch: PermissionStatus|null = null;
function showCamHelp() {
  $("camHelpSteps").innerHTML = cameraSteps().map((t) => `<li>${t}</li>`).join("");
  toggleSetup(false); toggleHelp(false);
  camHelp.hidden = false;
  if (!permWatch && navigator.permissions?.query) {
    navigator.permissions.query({ name: "camera" }).then((st) => {
      permWatch = st;
      st.onchange = () => { if (st.state === "granted" && !camHelp.hidden) { camHelp.hidden = true; cameraOn(); } };
    }).catch(() => {});
  }
}
function cameraError(err: unknown) {
  const e = err as DOMException;
  if (e.name === "NotAllowedError" || e.name === "SecurityError") { showCamHelp(); return; }
  {
    const msg = ({
      NotAllowedError: "Camera access was blocked. Allow it in the address bar and reload, or keep playing with the mouse.",
      NotReadableError: "Another app is using the camera. Close it (video calls, other tabs), then press Turn on in the top corner.",
      NotFoundError: "No camera found. Plug one in and reload, or keep playing with the mouse.",
      OverconstrainedError: "This camera doesn't support the video size needed. Try another camera.",
    } as Record<string, string>)[e.name] || `The camera didn't start (${e.name || e.message}). Keep playing with the mouse.`;
    setStatus(msg, { error: true });
  }
}

// Any click wakes the sound, so the intro harp can be heard before you start
function wakeAudio() { initAudio(); actx.resume(); }

// Runs once at startup, in page order (main.ts calls it)
export function initCamera() {
  camToggle.onclick = () => { if (camOn) { closeCamera(); setStatus("Camera off. Nothing is being seen or tracked."); } else cameraOn(); };
  camSwitch.onclick = async () => {
    closeCamera();
    camFacing = camFacing === "user" ? "environment" : "user";
    // the front camera works like a mirror, the back one doesn't
    if (camViewKey === "mirror" || camViewKey === "plain") setCamView(camFacing === "user" ? "mirror" : "plain", false);
    await cameraOn();
  };
  $("camViewSel").onchange = (e) => setCamView((e.target as HTMLInputElement).value);
  $("reachSel").onchange = (e) => setReach((e.target as HTMLInputElement).value);
  $("deskBtn").onclick = deskMode;
  $("chordSideSel").onchange = (e) => {
    setChordSide((e.target as HTMLInputElement).value);
    setStatus(`Chords now come from the hand on the ${chord.side} of the screen.`);
  };
  try { setChordSide(JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}").chordSide || "left", false); } catch {}
  try { const st = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"); setCamView(st.camView || "mirror", false); setReach(st.reach || "full", false); } catch {}
  // On a touch screen, say touch
  if (matchMedia("(pointer: coarse)").matches && !matchMedia("(pointer: fine)").matches) {
    document.querySelector("#intro .try")!.textContent = "Tap anywhere to turn on sound, then swipe a finger across the harp.";
    $("mouseOnly").textContent = "Play with touch";
  }
  {
    const m = navigator.userAgent.match(IN_APP);
    if (m) {
      const name = { fban: "Facebook", fbav: "Facebook", fb_iab: "Facebook", musical_ly: "TikTok", bytedance: "TikTok", linkedinapp: "LinkedIn", "line/": "LINE", micromessenger: "WeChat" }[m[0].toLowerCase()] || m[0];
      $("inAppTitle").textContent = `This is ${name}'s built-in browser.`;
      $("inApp").hidden = false;
    }
    $("inAppCopy").onclick = async () => {
      try { await navigator.clipboard.writeText(location.href); setStatus("Link copied. Paste it into Chrome or Safari."); }
      catch { setStatus(location.href, { sticky: true }); }
    };
  }
  $("camHelpRetry").onclick = () => { camHelp.hidden = true; cameraOn(); };
  $("camHelpMouse").onclick = () => { camHelp.hidden = true; setStatus("Drag to make a string. Sweep across to play."); };
  $("camHelpClose").onclick = () => { camHelp.hidden = true; };
  // If the camera is unplugged or taken by another app mid-session
  video.addEventListener("emptied", () => { if (camOn) cameraLost(); });
  $("go").onclick = () => start(true);
  $("mouseOnly").onclick = () => start(false);
  addEventListener("pointerdown", wakeAudio);
  addEventListener("keydown", wakeAudio);
}
