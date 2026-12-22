# Contributing to Air Strings

Thanks for wanting to help. Bug reports, ideas and pull requests are all welcome, and so are small things: a clearer sentence, a better default, a song that's out of tune.

## Set up

You need [Node.js](https://nodejs.org) 20 or newer, and Python 3.10 or newer for the tests.

```bash
git clone https://github.com/404rush/air-strings.git
cd air-strings
npm ci
npm run dev        # http://localhost:8000, rebuilds when you save
```

Reload the page after a change. The camera needs `localhost` or `https://`, so always use the dev server rather than opening a file.

## Where things live

The app is strict TypeScript in `src/`, bundled by esbuild (`scripts/build.mjs`) into one self-contained page.

| If you want to change | Look in |
| --- | --- |
| How a gesture is recognised (pinch, fist, strum, fret) | `src/input/gestures.ts` |
| How an instrument sounds | `INSTRUMENTS` in `src/audio/engine.ts`, and the engine in `src/workers/audio-worklet.ts` |
| How strings, pegs and hands are drawn | `src/draw/draw.ts` |
| Songs, lessons and scoring | `src/features/learn.ts` |
| Presets, keys and share links | `src/features/settings.ts` |
| Buttons and the help card | `src/ui/controls.ts` and `src/index.html` |
| Which key does what (and the Keys card) | `src/core/keymap.ts` and `src/features/keys.ts` |
| Held wind notes | `src/core/hold.ts` |
| Backing grooves, drums and tabla | `src/audio/grooves.ts` |
| Playing along with a song: tempo, key, tuning, melody out | `src/features/song.ts` and `src/audio/song-analysis.ts` |
| How late the sound is heard (Bluetooth) | `src/audio/latency.ts` |
| The shapes everything shares | `src/types.ts` |

Code that runs in its own thread (the sound engine, the hand tracker, the song listener and the offline cache) is in `src/workers/` and is type-checked with its own settings, since it has no page. The page and the sound engine talk through the messages in `src/workers/engine-protocol.ts`: add a message there first and TypeScript will show you both ends.

Each module keeps its own state. Another module can read it, but changes it through a setter (for example `setCamOn(true)`), because imported variables are read-only. If you add an element with an `id` to `src/index.html`, add it to `PageElements` in `src/core/dom.ts` too, so `$("yourId")` knows its type. A test checks the two stay in step.

[docs/CASE_STUDY.md](docs/CASE_STUDY.md) explains why things are built the way they are, including the bugs that shaped them.

## Check your change

```bash
pip install -r tests/requirements.txt
python -m playwright install chromium
npm run check      # type-check, lint, then the browser tests
```

The tests drive a real browser with synthetic hands (`tests/fakehands.js`), render the sound offline and measure it, and check that every panel and mode can be left. Please add a test with any fix, ideally one that fails before your change and passes after it. To test a build you already have without rebuilding, set `AIR_STRINGS_NO_BUILD=1`.

## Pull requests

- One change per pull request, with a sentence on what it fixes or adds and how you checked it.
- Keep `npm run check` passing. GitHub runs it on every push.
- Keep the words in the app plain and short, and say what a button does ("Turn on", not "Submit"). No em dashes, please.
- No `any`. If a type is hard to write, that's usually worth a comment explaining the shape.
- New runtime dependencies need a good reason. Today there is one: the hand-tracking library.

## Reporting a bug

Open an issue with your browser and device, what you did, what you expected and what happened. The performance panel (press the backtick key, `` ` ``) shows the tracking mode and frame rates, which helps a lot.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
