import { actx } from "./engine";
import { clamp } from "../core/util";

// ---------- how late you hear the sound ----------
// Between the app playing a sound and it reaching your ears there is a delay: a few
// milliseconds on wired speakers, often 150 to 250 on Bluetooth. Anything you see or do in
// time with the sound has to allow for it: the beat light and the sand wait for it, a
// lesson expects your note that much later, and a loop takes it off what you recorded.
// The browser reports the delay; if it gets it wrong (Bluetooth often does), a tap-along
// measurement in the Backing card replaces it. ﹏𓊝﹏

const KEY = "airStrings.audioDelay.v1";
let measured: number | null = null;
try { const v = localStorage.getItem(KEY); if (v !== null && Number.isFinite(+v)) measured = clamp(+v, 0, 0.5); } catch {}

const reported = () => clamp((actx?.outputLatency || 0) + (actx?.baseLatency || 0), 0, 0.5);
/** Seconds between the app playing a sound and you hearing it */
export const heardDelay = () => measured ?? reported();
export const delayIsMeasured = () => measured !== null;
export function setMeasuredDelay(v: number | null) {
  measured = v === null ? null : clamp(v, 0, 0.5);
  try { if (measured === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, String(measured)); } catch {}
}
