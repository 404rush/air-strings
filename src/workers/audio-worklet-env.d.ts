// The audio thread's globals. TypeScript doesn't ship these, so here are the ones used.
// https://developer.mozilla.org/docs/Web/API/AudioWorkletGlobalScope
declare const sampleRate: number;
declare const currentTime: number;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: AudioWorkletNodeOptions);
  abstract process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean;
}
declare function registerProcessor(name: string, ctor: new (options: AudioWorkletNodeOptions) => AudioWorkletProcessor): void;
interface AudioWorkletNodeOptions { processorOptions?: { init?: import("./engine-protocol").EngineMessage[] } }
