import type { GString, Pt } from "./types";
import { initStage, toScreen, videoRect } from "./core/stage";
import { chord, chordSet } from "./core/music";
import { actx, analyser, engine, engineUrl, INST_KEYS, INSTRUMENTS, renderOffline } from "./audio/engine";
import { addString, initStrings, loadLayout, soundFreq, strings } from "./core/strings";
import { buzz, pluck } from "./core/pluck";
import { loadLoop, looper, setBpm, setMetronome, tempo, toggleLoop, undoLayer } from "./audio/looper";
import { hands, initGestures, pinchOff, pinchOn, processHands, startCalibration } from "./input/gestures";
import { cym, initSand, sandOrder } from "./draw/sand";
import { applyPreset, encodeLayout, initSettings, openSharedLink, setKey } from "./features/settings";
import { initMidiOut, midiCc, midiOut, setMidiOut } from "./audio/midi-out";
import { initLearn, learn, SONGS, startLearn } from "./features/learn";
import { initChords, setChord, setChordMode } from "./features/chords";
import { initPhysics, setPhysics } from "./draw/physics";
import { drone, initDrone, setDrone } from "./audio/drone";
import { initStudy, startStudy, study } from "./features/study";
import { applyTheme, initLook, setBackdrop } from "./ui/look";
import { camOn, frame, layoutIntro, seedHarp, setCamOn, stats, strum } from "./core/frame";
import { camGen, tracker, trackerStalls } from "./input/tracking";
import { initCamera, setChordSide } from "./input/camera";
import { initControls, selectInstrument } from "./ui/controls";
import { initKeymap } from "./core/keymap";
import { initKeys } from "./features/keys";
import { initSong, songState } from "./features/song";
import { GROOVES, groove, startGroove, stopGroove } from "./audio/grooves";
import { analyse } from "./audio/song-analysis";
import { heardDelay, setMeasuredDelay } from "./audio/latency";
import { egg, eggNote, initEggs, noticeLateNight, signature } from "./ui/eggs";
import { initAssets } from "./core/assets";
import { initPointer } from "./input/pointer";
import { initClip } from "./audio/clip";
import { initSetup } from "./ui/setup";
import { initMidiImport } from "./features/midi-import";
import { initDock } from "./ui/dock";
import { initPrivacy } from "./ui/privacy";

initAssets();
initStage();
initStrings();
initGestures();
initPointer();
initSand();
initClip();
initSettings();
initMidiOut();
initSetup();
initLearn();
initMidiImport();
initChords();
initPhysics();
initDrone();
initStudy();
initLook();
initCamera();
initKeymap(INST_KEYS.map((key) => ({ key, name: INSTRUMENTS[key].name })));
initKeys();
initControls();
initSong();
initEggs();
initDock();
initPrivacy();

// ---------- go ----------
const freshVisit = loadLayout();
if (freshVisit) seedHarp();
openSharedLink();
addEventListener("hashchange", openSharedLink);
loadLoop();
layoutIntro();
document.fonts?.ready.then(layoutIntro);
addEventListener("resize", () => { if (document.body.classList.contains("intro")) layoutIntro(); });
requestAnimationFrame(frame);
// One opening moment: the harp strums itself (silently, the browser blocks sound until you click)
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setTimeout(() => strum(0.5), 500);

// Exposed for debugging in the browser console
window.airStrings = { latency: { heardDelay, setMeasuredDelay }, song: songState, grooves: { GROOVES, groove, startGroove, stopGroove }, analyse, midiCc, setMidiOut: (o: MIDIOutput | null) => { setMidiOut(o); }, buzz, chord, setChordMode, setChord, chordSet, drone, setDrone, SONGS, cym, sandOrder, setBackdrop, study, startStudy, applyTheme, learn, startLearn, setPhysics, looper, tempo, toggleLoop, undoLayer, setBpm, setMetronome, encodeLayout, setKey, applyPreset, midi: () => midiOut, tracker: () => tracker, debug: { toScreen: (lm: Pt) => toScreen(lm, videoRect()), forceCamera: () => { setCamOn(true); }, pinch: () => [pinchOn, pinchOff], startCalibration, renderOffline, add: (a: Pt, b: Pt) => addString(a, b, undefined, false), setInst: (k: string) => selectInstrument(k, false), pluck: (s: GString) => pluck(s, 0.5, 0.7, 'test'), pluckAt: (s: GString, t = 0.5) => pluck(s, t, 0.7, 'test'), hands: () => hands, soundFreq, engine: () => engine, analyser: () => analyser, egg, eggNote, noticeLateNight, setChordSide, camOn: () => camOn, camGen: () => camGen, trackerStalls: () => trackerStalls, engineUrl }, stats: () => stats, strings, processHands, instruments: INSTRUMENTS, actx: () => actx };

window.airStrings.signature = () => { signature(); return "﹏𓊝﹏"; };
window.airStrings.credits = () => {
  const lines = [
    "Air Strings ﹏𓊝﹏",
    "Made by Arush Giri (rush), github.com/404rush",
    "Hand tracking: MediaPipe Hand Landmarker by Google (Apache 2.0)",
    "Type: Gloock and Schibsted Grotesk (SIL Open Font License)",
    "Strings: Karplus and Strong, 1983. Sand: Ernst Chladni, 1787.",
    "MIT licensed. Take it apart, build something.",
  ];
  console.log("%c" + lines.join("\n"), "color:#D4A857;font-size:13px;line-height:1.6");
  return lines.join("\n");
};
console.log("%c﹏𓊝﹏  Air Strings by Arush Giri", "color:#D4A857;font-size:14px");
console.log("%cThere's more in here than the help says. Start with airStrings.signature().", "color:#9C93B8");
