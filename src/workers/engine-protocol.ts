// ﹏𓊝﹏ What the page and the sound engine (audio-worklet.ts) say to each other.
// Both sides use these types, so a message the engine doesn't understand is a type error.

/** Settings for one instrument's strings in the engine. */
export interface EngineParams {
  kind: "ks" | "modal" | "wind";     // Karplus-Strong string, ringing modes (tines and bars), or a blown pipe
  bus: number; gain: number; sympathy: number;
  decay?: number; decayHigh?: number; bright?: number; smooth?: number;
  noise?: [number, number]; posMap?: [number, number];
  attackMs?: number; click?: number; twang?: number; glide?: number;
  buzz?: number; buzzRamp?: number; hammer?: boolean; course?: number;
  /** For tines: [frequency ratio, ring time, amplitude, extra amplitude when hit hard] */
  modes?: [number, number, number, number][];
  /** Wind: harmonic amplitudes (1st, 2nd, ...), breath noise, vibrato depth in cents,
   *  the scoop up into the note in cents, how long a quick touch sounds, the release */
  harm?: number[]; breath?: number; band?: number; vib?: number; scoop?: number; chiff?: number; tapMs?: number; releaseMs?: number;
}

export type EngineMessage =
  | { type: "string"; id: number; freq: number; pan: number; p: EngineParams } // add or update a string
  | { type: "pluck"; id: number; pos: number; vel: number }
  | { type: "freq"; id: number; freq: number }      // glide to a new pitch (a bend)
  | { type: "retune"; id: number; freq: number }    // damp, then jump to a new note (a chord change)
  | { type: "mute"; id: number; on: boolean }
  | { type: "hold"; id: number; on: boolean }     // a wind note keeps sounding while held
  | { type: "remove"; id: number }
  | { type: "clear" };
