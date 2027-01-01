<p align="center">
  <img src="docs/brand/banner.png" alt="Air Strings: an instrument you string in the air" width="100%">
</p>

<p align="center">
  <a href="https://github.com/404rush/air-strings/actions/workflows/tests.yml"><img src="https://github.com/404rush/air-strings/actions/workflows/tests.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-D4A857.svg" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6.svg?logo=typescript&logoColor=white" alt="TypeScript, strict">
  <img src="https://img.shields.io/badge/runs%20in-the%20browser-9C93B8.svg" alt="Runs in the browser">
  <a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2F404rush%2Fair-strings"><img src="https://vercel.com/button" alt="Deploy with Vercel" height="20"></a>
</p>

<p align="center">
  <b><a href="https://airstrings-alpha.vercel.app">Play it in your browser</a></b>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="docs/media/demo.mp4">Watch the demo with sound</a>
  &nbsp;&nbsp;|&nbsp;&nbsp;
  <a href="docs/media/instrument-reel.mp3">Hear all the instruments</a>
</p>

Pinch the air with both hands and pull them apart: a string stretches between them. Sweep a finger through it and it rings. Short strings play high, long strings play low, and you can build a harp, a guitar or a sitar out of nothing in a few seconds.

Air Strings watches your hands through the webcam and plays real string physics, all inside the browser. Nothing is installed, and your camera picture never leaves your device.

<p align="center">
  <img src="docs/media/demo.webp" alt="Two hands sweep across a glowing harp on a dark stage, then pinch above it and stretch a new string into the air" width="100%">
</p>

## What you can do

- **Make strings** by pinching thumb and index on both hands and pulling apart. A new string sounds its note as it's made.
- **Play** with any fingertip, or sweep an open hand across several strings to strum.
- **Mute** a string by closing your hand into a fist over it. **Fret and bend** by resting a fingertip on a string and sliding.
- **Move or retune** a string: point at a brass peg, pinch and drag. Drop a peg on the bin to remove the string.
- **Chord mode**, like an autoharp: hold up 1 to 5 fingers with one hand to pick a chord while the other strums. Left-handed players can swap hands.
- **Nineteen instruments**: harp, guitar, bass, sitar with its buzzing bridge, synth, kalimba, koto, santoor, banjo, tanpura, music box, mandolin, oud, ukulele, marimba, handpan, and three you blow rather than pluck: bansuri, shakuhachi and pan flute, which keep sounding while your fingertip rests on the string. Every string keeps its own, so you can build a band.
- **Backing**: a drummer and bass player (four on the floor, boom bap, half-time, lo-fi) or a tabla player (Keherwa, Dadra, Teentaal, with the tanpura), all following your tempo and key. The kick shakes the sand, and loops line up with the bars.
- **Play along with your own song**: load an audio file and the app finds its tempo, beats, key and tuning in your browser (nothing is uploaded), tunes your strings to match, and can take the melody out so you play it. Add a MIDI file of the melody and Learn mode lights each note in time with the recording. If the tempo moves (live drums, a tempo change) it says so and follows along, and everything allows for the delay of Bluetooth headphones.
- **Keys you choose**: change any shortcut, and give strings keys of their own, so `1` to `8` can play eight strings like a keyboard.
- **Keys, scales and ragas**, from major, minor and the modes to harmonic minor, and ragas including Yaman, Bhupali, Bhairav, Kafi, Bhairavi and Malkauns, with strings labelled in sargam, and a tanpura drone that follows the raga.
- **Loops** with a metronome, layers you can undo, and notes that can snap to the beat.
- **Learn songs**: eleven built-in pieces, from Twinkle Twinkle and Sakura to Für Elise and Pachelbel's Canon, two of them raga exercises on the sitar. Or import your own MIDI file. Listen first, follow the lit strings, or play in time for a score. Your best scores and practice days are remembered.
- **Sand that listens**: the stage is a Chladni plate, and every note shakes the sand into a new figure. Turn it off for a plain stage, from the welcome screen, the sand button on the controls, or `B`. A physics view shows each string's harmonics.
- **Desk mode** for playing on a table, a **small moves** setting so your arms can rest, and phone support with a short buzz on each pluck.
- **Record a clip**, **share a layout** as a link, or **send MIDI** to music software, including your hand movements as controllers.
- **Privacy you can check**: a camera light with one-tap off, a card that says exactly what's fetched and stored, and a button to forget everything.

There are also a few things the help doesn't mention.

## Controls

| Gesture or key | What it does |
| --- | --- |
| Pinch both hands, pull apart, let go | Make a string |
| Swipe any fingertip through a string | Pluck it |
| Fist over a string | Mute it |
| Rest a fingertip on a string | Fret it (slide to bend) |
| Point at a peg, pinch and drag | Move or retune the string |
| Hold up 1 to 5 fingers (chord mode) | Pick a chord |
| `1` to `0`, `[` `]` | Pick an instrument (`I` shows them all) |
| `N` / `Shift`+`N` | Backing groove on or off / play along with a song |
| `Shift`+`K` | Change any key, or give strings keys of their own |
| `L` / `U` / `Shift`+`L` | Loop: record, stop, play / undo last layer / delete |
| `R` | Record a clip |
| `Z` / `C` | Undo / remove all strings |
| `P` | Setup: presets, key and scale, tempo, songs, sharing, MIDI |
| `O`, then `1` to `5` | Chord mode, then pick a chord |
| `B` | Sand on or off |
| `D` / `M` | Tanpura drone / mute everything |
| `?` | Every other shortcut (all of them can be changed) |

No camera? It works with a mouse or a touch screen too. Drag to make a string, sweep across to play, drag a peg to move it, and press on a string and pull it sideways to bend it, then let go to pluck.

## Run it yourself

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/404rush/air-strings.git
cd air-strings
npm ci
npm run dev        # http://localhost:8000, rebuilds when you save
```

The first build downloads the hand-tracking model (about 8 MB) into `public/models/`. The camera only works on `localhost` or `https://`, which the dev server takes care of.

| Command | What it does |
| --- | --- |
| `npm run dev` | Builds, serves at `localhost:8000` and rebuilds on every change |
| `npm run build` | Builds the site into `dist/`, exactly what gets deployed |
| `npm run preview` | Builds, then serves `dist/` as it is |
| `npm run typecheck` | Type-checks the app and the code that runs in other threads |
| `npm run lint` | Lints everything with ESLint |
| `npm test` | Runs the browser tests (see [Tests](#tests)) |
| `npm run check` | All three: types, lint and tests |

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2F404rush%2Fair-strings)

1. Push the repository to GitHub, or press the button above to copy it.
2. Import it at [vercel.com/new](https://vercel.com/new). There's nothing to configure: `vercel.json` sets the install command, the build and the output folder.
3. Every push to `main` deploys. Other branches and pull requests don't deploy by themselves: `vercel.json` turns that off, so Dependabot's pull requests don't each get a preview. To get a preview of a branch, create a deployment from its name in the Vercel dashboard (Deployments, then Create Deployment), or run `vercel deploy` from that branch with the Vercel CLI.

The build bundles the hand-tracking library and model with the site, so it never depends on a CDN and keeps working offline after the first visit. Each deploy gets its own cache name, so returning players always get the newest version. `vercel.json` also sets security headers and allows the camera for this site only.

If you deploy your own copy, change the `og:image` and `og:url` lines in `src/index.html` to your address, so link previews show the right picture. For a custom social preview on GitHub, upload `docs/brand/social-preview.png` under the repository's Settings.

Any static host works: run `npm run build` and upload `dist/`.

## How it works

```
webcam ─▶ tracking worker: MediaPipe hand landmarks, 21 points per hand
       ─▶ One Euro filter: steady when still, no lag when fast
       ─▶ gestures: pinch, fist, fret, swipe, finger count
       ─▶ strings on a fixed 1440 × 900 stage (pitch from length)
       ─▶ sound: AudioWorklet engine, Karplus-Strong strings and ringing tines
       ─▶ picture: canvas, standing waves, glow and the sand plate
```

The app is written in strict TypeScript and built with esbuild into **one self-contained page**: the styles, the app, the sound engine and the tracking worker are all inside `dist/index.html`.

```
src/
├── index.html, styles.css, main.ts   the page, its look, and startup
├── core/        strings, pitch and scales, the stage, plucking, the frame loop
├── audio/       the engine, loops and metronome, the drone, clips, MIDI out
├── input/       hand tracking, gestures, the camera, mouse and touch
├── draw/        strings, pegs and hands, the sand plate, the physics view
├── features/    lessons, MIDI import, chord mode, presets, study mode
├── ui/          controls, the dock, looks, privacy, easter eggs
├── workers/     code for other threads: the sound engine, the tracker, the offline cache
└── types.ts     the shapes everything shares: strings, hands, instruments, songs
public/          icons, fonts and other files copied as they are
scripts/         build, dev server and preview
tests/           browser tests (pytest + Playwright)
docs/            the case study, the user study plan, brand files and media
```

The page and the sound engine talk through typed messages (`src/workers/engine-protocol.ts`), so a message the engine doesn't understand is caught before anything runs. [docs/CASE_STUDY.md](docs/CASE_STUDY.md) tells how it was built and what broke along the way.

## Tests

```bash
pip install -r tests/requirements.txt
python -m playwright install chromium
npm test
```

There are 161 tests. They run against the built site in a real browser, with synthetic hands instead of a camera. They:

- render the sound engine offline and measure its tuning in cents
- feed the song analysis a made-up song with a known tempo, key and tuning, and check it hears them
- check that the output never clips
- run hand tracking against a fake camera, online and offline
- check that nothing can get stuck: every panel closes, every mode can be left, typing in a box never triggers a shortcut, and a long session stays fast
- pull the plug on purpose: the camera stopping, the tracker freezing, the camera switched off and on again and again

GitHub runs them, the type-check and the linter on every push.

## Contributing

Ideas, bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to set up, where things live and what makes a good change. Please read the [code of conduct](CODE_OF_CONDUCT.md). Found a security or privacy problem? See [SECURITY.md](SECURITY.md).

## Credits

Made by **Arush Giri** ([@404rush](https://github.com/404rush)) ﹏𓊝﹏

- Hand tracking: [MediaPipe Tasks Vision](https://developers.google.com/mediapipe) by Google (Apache 2.0)
- Typefaces: Gloock and Schibsted Grotesk (SIL Open Font License). The signature glyph is from Noto Sans Egyptian Hieroglyphs (SIL Open Font License).
- The string sound is the Karplus-Strong algorithm (1983); the sand figures are Ernst Chladni's (1787).

## License

Air Strings is free and open source under the [MIT License](LICENSE). Use it, change it, share it and build on it, privately or commercially, as long as the copyright notice comes along. The hand-tracking library, model and fonts keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<p align="center"><img src="docs/brand/mark.svg" alt="" width="48"></p>
