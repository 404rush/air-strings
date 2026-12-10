# Changelog ﹏𓊝﹏

What changed in each version of Air Strings. Newest first.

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
