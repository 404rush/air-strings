// ﹏𓊝﹏ The shapes of the things Air Strings is made of.
import type { OneEuro } from "./core/one-euro";
import type { EngineParams } from "./workers/engine-protocol";

export type { EngineParams };

/** A point on the stage, in stage units (see core/stage.ts) or screen pixels. */
export interface Pt { x: number; y: number }

/** Who plucked: "mouse", "hand0" / "hand1", "loop", "learn", "test", "egg" and so on. */
export type Who = string;

/** A finger (or the mouse with Shift) stopping a string partway along. */
export interface Fret { t: number; freq: number; owner: string }

/** A string held to one side by the mouse or a finger on a touch screen. */
export interface Pull { t: number; d: number }

/** A Web Audio voice, for instruments played without the worklet engine. */
export interface VoiceSource {
  out: AudioNode;
  buffer?: AudioBuffer;
  stop: (when: number) => void;
  bend?: (freq: number) => void;
}
export interface Voice { src: VoiceSource; gain: GainNode }

/** One string on the stage. */
export interface GString {
  id: number;
  a: Pt; b: Pt;           // its two pegs
  inst: string;           // key into INSTRUMENTS
  hue: number;
  len: number;            // stage units between the pegs
  freq: number;           // open pitch in Hz
  fv: number;             // how fast it wobbles on screen
  // the picture of the vibration
  t0: number; amp: number; pos: number; modes: number[];
  last: Record<string, number>;   // when each player last plucked it, for debouncing
  voice: Voice | null;
  fret?: Fret | null;
  pull?: Pull | null;
  bend?: number;          // pitch ratio while pulled sideways
  dampT?: number; muteT?: number;
  midiNote?: number | null; midiCh?: number; midiVel?: number; midiTimer?: ReturnType<typeof setTimeout>;
  intro?: boolean;        // the bass string on the welcome screen
  seed?: boolean;         // the welcome harp, until you start
}

/** One of the instruments (see INSTRUMENTS in audio/engine.ts). */
export interface Instrument {
  name: string;
  hue: number; width: number; amp: number; visDecay: number;   // how the string looks
  octave: number; level: number;                               // how it sounds
  sustain?: boolean;                                           // a wind instrument: sounds while the string is held
  engine?: EngineParams;
  chain?: () => BiquadFilterNode[];
  voice: (freq: number, pos: number, vel: number, t: number) => VoiceSource;
}

export interface Scale { name: string; notes: number[]; raga?: boolean }

/** A song in the library: notes written as "C4 D4:2 E4:0.5", lengths in beats. */
export interface Song {
  name: string; inst: string; bpm: number; notes: string;
  imported?: boolean;     // from a MIDI file
  scale?: string;         // the scale its strings are laid out in
  drone?: boolean;        // starts the tanpura drone
  lead?: number;          // MIDI imports: beats before the first note
  bpmExact?: number;      // MIDI imports: the file's own tempo
}

/** A string end ("peg"): a or b. */
export type End = "a" | "b";

/** A peg being dragged, by a hand or the mouse. `off` eases to zero so pick-up doesn't jump. */
export interface Grab { s: GString; end: End; off: Pt; t0: number }

/** How the camera picture maps onto the screen (see core/stage.ts). */
export interface VideoRect { s: number; vw: number; vh: number; ox: number; oy: number }

/** Everything remembered about one tracked hand between frames. */
export interface Hand {
  pinching: boolean; fist: boolean; grab: Grab | null;
  cur: Record<number, Pt>;              // smoothed fingertip positions, by landmark number
  prev: Record<number, Pt | undefined>;
  raw?: Record<number, Pt>;
  speed: Record<number, number>;
  tipT: number;
  filters: [OneEuro, OneEuro][];        // x and y filters for all 21 landmarks
  seenT: number; bornT: number; ghost: boolean;
  size: number;                         // on screen, wrist to middle knuckle
  pts: Pt[];                            // all 21 landmarks on screen
  pd: number;                           // thumb-to-index gap, relative to size
  openFrames: number;
  anchor?: Pt; label?: string; tip?: Pt;
  pinchPoint: Pt;                       // between thumb and index tips
  aim?: { s: GString; end: End; t: number; since: number } | null; aimPoint?: Pt | null;
  fretCand?: Record<number, { s: GString; since: number } | null>;
  // chord mode
  chordHand: boolean; fingers: number; chordCand: number; chordCandT: number;
  palm: Pt; palmPrev?: Pt; palmT: number;
}

/** A note recorded into the loop. */
export interface LoopEvent { t: number; s: GString; pos: number; vel: number; layer: number }

/** A note of a song: its name ("C4") and length in beats. */
export interface SongNote { note: string; beats: number }

/** Words that pop up over a string during a lesson ("Too early"). */
export interface Pop { x: number; y: number; text: string; t: number; bad?: boolean }

export interface Spark { x: number; y: number; vx: number; vy: number; life: number; hue: number }

/** A new string being stretched between pinches (or one pinch and the start point). */
export interface Draft { a: Pt; b: Pt; two: boolean; t0: number }

/** A string being pulled sideways with the mouse or a finger. */
export interface Bend { s: GString; from: Pt }

/** A string as saved in a layout, a share link or a lesson (stage units). */
export interface StringData { a: Pt; b: Pt; inst: string; hue?: number }

/** One step of undo: a string was added, or the whole layout changed. */
export type HistoryEntry = { kind: "add"; s: GString } | { kind: "layout"; data: StringData[]; root: number; scale: string };
