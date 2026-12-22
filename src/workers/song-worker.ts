// ﹏𓊝﹏ Listens to a song you loaded, off the main thread so the stage keeps drawing.
// Gets the channels and sample rate, sends back progress and then the analysis.
import { analyse } from "../audio/song-analysis";

self.onmessage = (e: MessageEvent<{ ch: Float32Array[]; sr: number; separate: boolean }>) => {
  const { ch, sr, separate } = e.data;
  try {
    const out = analyse(ch, sr, separate, (stage, frac) => self.postMessage({ type: "progress", stage, frac }));
    self.postMessage({ type: "done", out }, { transfer: out.bg ? out.bg.map((b) => b.buffer) : [] });
  } catch (err) {
    self.postMessage({ type: "error", message: String((err as Error)?.message || err) });
  }
};
