# Changelog ﹏𓊝﹏

What changed in each version of Air Strings. Newest first.

## Unreleased

### Changed

- Only `main` deploys to Vercel by itself. Branches and pull requests no longer get a preview deployment automatically; make one from the Vercel dashboard or the CLI when you want it.
- TypeScript stays on 6.x, since typescript-eslint 8 doesn't support TypeScript 7 yet. Dependabot now leaves TypeScript's major versions alone.

### Fixed

- The tests failed to install after Dependabot moved TypeScript to 7.1.2.
- The frame-loop test failed on slow CI runners. It compared frame rates, which change with the machine's speed and while tracking warms up. It now counts frame-loop callbacks for each camera frame, which is 1 with one loop whatever the speed.

## 1.3.2 (2026-12-11)

### Added

- **Sound delay**: everything timed to the music now allows for how late you hear it (often 150 to 250 ms on Bluetooth). The beat light and the sand wait for it, lessons expect your notes that much later, and loops take it off what you record so layers land where you meant them. The browser's own figure is used until you measure yours: Backing card, Measure it, then tap along to eight clicks. The measurement stays on this device; "Use the browser's value" goes back.
- **Songs whose tempo moves**: the play-along check fits a tempo to each 16 s stretch of the song. A steady production gets no message. Live drums that wander, or a tempo change, get a note in the card, and the beat light, loops and the sand's timing follow the song's tempo stretch by stretch as it plays. A song with no clear kick drum says its beat is a best guess.
- 9 tests for these.

### Fixed

- Loops started on the beat only with the metronome on. They now also start on the beat of a groove or a playing song.
- A test of MIDI melody import could check the file before it had finished loading.

## 1.3.1 (2026-12-10)

Tested play-along on four real tracks (phonk and trap at 140 to 170 bpm) against an independent analysis.

### Fixed

- The beat light on the loop button only flashed for the metronome, never for a groove or a song.
- Key finding is more reliable on beat-driven music: the bass now counts, and drums and cowbell count much less. One test track came out as C# minor when it uses D, not D#.
- Half or double tempo: if lots of kicks fall between the beats, the faster tempo wins. A melody that moves every other beat could make a 150 bpm song read as 75.

### Added

- Harmonic minor and phrygian dominant scales. Play-along can now recognise them (trap and phonk use them a lot), so a song in F# harmonic minor gives you E# strings instead of E.
- 2 tests for these.

## 1.3.0 (2026-12-10)

### Added

- **Eight instruments**: mandolin, oud, ukulele, marimba, handpan, bansuri, shakuhachi and pan flute. The last three are wind instruments, made by a new voice in the sound engine (harmonics, breath, a chiff at the start, vibrato on long notes). Their notes last while your fingertip rests on the string, while the mouse stays on it, or while you hold its key.
- A Bansuri preset: eight strings from Sa to high Sa, in order from the left.
- **Backing**: the drum button on the controls, or `N`. Four on the floor, boom bap, half-time and lo-fi with drums and bass, or the tabla thekas Keherwa, Dadra and Teentaal with the tanpura. Everything is made in code, follows your tempo and key, shakes the sand on the kick, and loops line up with it.
- **Play along with a song** (`Shift`+`N`): load an audio file and the app finds its tempo and beats, its kicks, its key and mode, and how far it is tuned from A440. It can tune your strings to match, and take the melody out so you play it. All of it happens in your browser; the song is never uploaded or kept.
- A melody guide for a loaded song: add a MIDI file of its melody, and Learn mode starts four beats before the first note and lights each one in time with the recording.
- **Keys you choose** (`Shift`+`K`, or Change keys in the help): every shortcut and instrument key can be changed, a taken key swaps over, and Delete leaves an action without one. Keys can play strings, counted from the left; "Number keys play strings" sets `1` to `0` in one go. The help, the tooltips and the messages show your keys.
- Dorian, Phrygian, Lydian and Mixolydian scales.
- 17 tests for all of this.

### Changed

- The sand forms a figure from a single note. The plate now keeps humming while the note rings, as a real plate does, instead of stopping straight after the pluck.
- With reduced motion turned on in your system settings, the sand no longer barely moves (it needed about five notes to show a figure). It glides smoothly onto the figure's lines instead of jittering.
- The sand moves at the same speed at any frame rate, and is a little stronger over the camera.
- Imported MIDI songs keep time over long pieces: note starts are rounded to sixteenths, not note lengths, and rests can be up to 16 beats.

## 1.2.1 (2026-12-10)

### Added

- A "Sand: on / off" switch on the welcome screen, under the start buttons. It's the same setting as the sand button on the controls, and the choice is remembered.
- `S` (snap to scale) and `?` (the help card) are now listed with the other shortcuts in the help.

### Changed

- The deployed site no longer contacts Google Fonts. It already served the same fonts itself, but the page asked Google too. Google Fonts is now only used when `index.html` is opened on its own, and the privacy card says which case you're in.
- The tagline says "sweep a finger through it" everywhere (it said "swipe" in some places).

### Fixed

- Typing the ↑↑↓↓←→←→BA code also turned the sand off, since `B` became the sand key in 1.2.0. The code's `B` no longer counts as the sand key.

## 1.2.0 (2026-12-09)

### Changed

- The stage is one flat colour now, in both looks: no spotlight, no glow under the strings, no light falling across the light theme, and no vignette or colour wash over the camera. The 404 page is flat too.
- With the sand off, the stage is completely plain (the old "plain spotlight" setting).

### Added

- A sand button on the main controls, and the `B` key, to turn the sand on or off. The choice is remembered.
- A test that the stage really is one colour with the sand off.

## 1.1.0 (2026-12-09)

Air Strings is now written in TypeScript. It plays exactly as before: all the tests that passed on the old version pass on this one.

### Changed

- The app is strict TypeScript in `src/`, split into 35 modules by what they do (sound, input, drawing, features, interface), and bundled by esbuild into one self-contained page, as before.
- The sound engine, the hand tracker and the offline cache are typed too. The page and the sound engine share one typed list of messages, so a message the engine doesn't understand is caught before anything runs.
- The hand-tracking library is now an npm dependency, and the build downloads the model itself, so `npm run build` is the only step. `scripts/fetch-assets.sh` and `scripts/build.sh` are gone.
- New commands: `npm run dev` (rebuilds when you save), `npm run typecheck`, `npm run lint` and `npm run check`.
- GitHub runs the type-check, the linter, a build and the tests on every push.
- The documentation lives in `docs/`, static files in `public/`.

### Added

- A logo, a README banner, a GitHub social preview and a new link preview, all rendered by the app itself.
- A new demo, recorded from the app with synthetic hands, less than half the size of the old one.
- Tests that every element id in the page is typed, and that the built page really is one file.

### Fixed

Turning on strict types found a few rough edges, now fixed:

- Offline, a request for a file that wasn't cached handed the browser nothing instead of a proper network error.
- A song note that couldn't be read raised a confusing error deep in the lesson code; it now says which note.
- Logging a study trial with no target string could throw an error; such a trial is now skipped.

## 1.0.0 (2026-12-09)

The first public release, ready to deploy on Vercel.

### Added

- Pull a string sideways with the mouse or a finger to bend it up, as far as a whole tone, and let go to pluck it.
- A Setup option for which hand holds the chords in chord mode, for left-handed players.
- Vercel deployment: `vercel.json`, a build script, and a cache name stamped on every deploy so returning visitors get the new version.
- A 404 page with a string you can pluck.
- MIT license, third-party notices, a contributing guide, a security policy, a code of conduct, and issue and pull request templates.
- A few more things that aren't in the help.

### Fixed

- Turning the camera off and on no longer starts an extra frame loop each time.
- If hand tracking freezes or crashes, it restarts by itself and says so, in a worker or on the main thread.
- If the camera stops on its own (unplugged, or taken by another app), the app turns it off properly and says how to turn it back on.
- Once the app had been opened, a link to any other page on the site showed the app instead. Only the app's own address comes from the offline cache now.
- The asset script found the project's license file only by luck when building into `dist/`. It also reuses an already-downloaded hand model when the download fails.

## Before 1.0.0

Built in rounds, each described in [docs/CASE_STUDY.md](docs/CASE_STUDY.md): the instrument, the sound engine and the eleven instruments; songs, loops, ragas and the tanpura drone; the sand background and the physics view; steadier hand tracking and grabbing; chord mode, desk mode, small moves, camera controls and privacy; learning that remembers your progress, falling notes and MIDI import; and two bug hunts for anything that could get stuck.
