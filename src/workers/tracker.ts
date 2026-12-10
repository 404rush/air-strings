// ﹏𓊝﹏ Air Strings hand tracking, in a worker so drawing and sound never wait for it.
// A classic worker: MediaPipe loads its WebAssembly with importScripts, which module
// workers don't allow. The CommonJS build writes to a global "exports", provided here.
import type { Category, HandLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";

type Vision = typeof import("@mediapipe/tasks-vision");
// The CommonJS bundle fills in a global "exports"
const scope = self as unknown as DedicatedWorkerGlobalScope & { exports: Partial<Vision> };
type Message =
  | { type: "init"; base: string; cjs: string; model: string }
  | { type: "frame"; bitmap: ImageBitmap; ts: number; captured: number };

let landmarker: HandLandmarker | null = null;
scope.onmessage = async (e: MessageEvent<Message>) => {
  const m = e.data;
  if (m.type === "init") {
    try {
      scope.exports = {};
      importScripts(m.cjs);
      const { FilesetResolver, HandLandmarker } = scope.exports as Vision;
      const files = await FilesetResolver.forVisionTasks(m.base + "/wasm");
      const opts = (delegate: "GPU" | "CPU") => ({
        baseOptions: { modelAssetPath: m.model, delegate }, runningMode: "VIDEO" as const, numHands: 2,
        minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.5,
      });
      let delegate = "GPU";
      try { landmarker = await HandLandmarker.createFromOptions(files, { ...opts("GPU"), canvas: new OffscreenCanvas(1, 1) }); }
      catch { delegate = "CPU"; landmarker = await HandLandmarker.createFromOptions(files, opts("CPU")); }
      postMessage({ type: "ready", delegate });
    } catch (err) {
      postMessage({ type: "error", message: String((err as Error)?.message || err) });
    }
  } else if (m.type === "frame") {
    const t0 = performance.now();
    let res: { landmarks: NormalizedLandmark[][]; handedness: Category[][] } = { landmarks: [], handedness: [] };
    try { if (landmarker) res = landmarker.detectForVideo(m.bitmap, m.ts); } catch {}
    m.bitmap.close();
    postMessage({ type: "result", landmarks: res.landmarks, handedness: res.handedness,
                  detectMs: performance.now() - t0, captured: m.captured, sent: m.ts });
  }
};
