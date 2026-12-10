// ﹏𓊝﹏ Things the build provides that TypeScript can't see on its own.

// "./file.ts?inline": that file bundled by itself, as text (see scripts/build.mjs)
declare module "*?inline" {
  const source: string;
  export default source;
}

// Older Safari only has the prefixed audio context
interface Window { webkitAudioContext?: typeof AudioContext }

// The console API (airStrings.signature(), airStrings.credits()), also used by the tests,
// and the last recorded clip, kept for debugging
interface Window { airStrings: Record<string, unknown>; lastClip?: Blob }
