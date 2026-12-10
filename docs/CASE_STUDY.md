# Air Strings: how it was built

Air Strings started from a short video of someone stretching glowing strings between their fingers and plucking them in mid-air. This write-up covers how the browser version works and, more usefully, the problems that only showed up once things were measured instead of eyeballed.

## The pieces

1. **Seeing hands.** MediaPipe's hand landmarker finds 21 points per hand in each camera frame.
2. **Understanding gestures.** Those points become pinches, fists, resting fingers and swipes.
3. **Making sound.** Each string is a small physical model that runs on the browser's audio thread.
4. **Drawing.** A canvas shows the strings vibrating in the same shape the physics predicts.

## Sound

### A string in twenty lines

Plucked strings use the Karplus-Strong algorithm. A short delay line, one period of the note long, is filled with a pluck shape: a triangle peaking where the string was plucked, mixed with some noise. It then plays on a loop through a gentle low-pass filter. Every trip round the loop loses a little high-frequency energy, which is what a real string does, so the result sounds plucked rather than synthetic.

Instruments are variations on that loop. The guitar uses a brighter filter and body resonances. The bass starts from a smoothed shape for a round attack. The kalimba is different: a metal tine has overtones that are not whole-number multiples of the note (about 5.9 and 13.3 times), so it is built from three decaying sine waves instead.

### The tuning bug that listening missed

The delay line has to be exactly one period long, but periods are rarely a whole number of samples, so an allpass filter supplies the fraction. The first version counted the low-pass filter's delay in the wrong direction. Notes were sharp by one sample per period: inaudible on low notes, up to about a third of a semitone on high ones.

Nobody would have noticed by ear. It showed up because every instrument was rendered and its pitch measured by autocorrelation. After the fix every instrument measures within about 2 cents (hundredths of a semitone) of the target.

### The sitar that didn't buzz

A sitar's sound comes from its jawari, a broad curved bridge that the string grazes as it vibrates, adding a buzzing shimmer. The first attempt clipped the wave inside the feedback loop. It sounded plausible, but counting overtones at 1.5 seconds gave the same number as the guitar: the loop's filter smoothed the buzz away within a second.

The working version moves the buzz outside the loop. The part of the wave above a "graze point" is turned into a train of small clicks, and the graze point follows the string's own loudness, so the buzz lasts as long as the note. Measured, the sitar now keeps more than twice the harp's strong overtones late in the note. Because the clicks are sharpest on low notes, the level is matched on the sustained part of the note and the attack soft-limited.

### Moving to the audio thread

The first engine computed each pluck's full 3 to 4 seconds of audio the moment it was plucked. That made pitch bends impossible and could stutter on slow machines. The engine now runs in an AudioWorklet: every string is a live delay line computed sample by sample on the audio thread.

That also made **sympathetic resonance** possible: strings you didn't pluck pick up a little of the ones you did, the way a sitar's drone strings shimmer. Feeding every string into every other string can run away (twelve strings on the same note made a loop with gain above 1), so the coupling only goes one way, from recently plucked strings to the rest. A test plucks one of twelve identical strings and checks the sound decays instead of growing.

### Compressors that add gain

Heavy strumming clipped. Adding a limiter didn't help, because Web Audio's compressor applies automatic make-up gain and pushes the level back up to full scale. The fix is a soft-clip curve at the very end. A second surprise: a WaveShaper only reads inputs from -1 to 1, so the first curve effectively added four times the gain. The signal now goes in at a quarter level and the curve undoes it. Under the heaviest strumming in the tests, peaks stay around -4 dB.

### When the measurement is the thing that's wrong

The music box measured 46 cents sharp, almost a quarter-tone. Its engine draws the fundamental from an exact rotation, so the error had to be somewhere else. It was in the measuring: autocorrelation assumes overtones at whole-number multiples of the note, and a steel comb's second overtone sits at about 6.3 times the fundamental. Measuring the fundamental's spectral peak instead put it within a cent. Tines are now tested that way.

The santoor showed the opposite lesson. Each of its notes is a pair of strings tuned a few cents apart, which gives the shimmer. With the second string simply tuned sharp, the pair averaged 3.5 cents sharp. Tuning the two either side of the note fixed it.

### "They sound the same"

After the koto, santoor, banjo, tanpura and music box were added, the first report was that they sounded alike. Two things were behind it.

The first was a real bug. Opened by double-clicking the HTML file, the page has a "null" origin, and browsers refuse to load an AudioWorklet from a blob:null address. The engine failed silently and fell back to the older pre-rendered voices, where the new instruments were barely more than the harp (and the music box was literally the kalimba). The engine now loads from a data URL, which works from a file too.

The second was design. Every test so far had checked tuning, never character, and most instruments shared one register, rang for about the same time and differed only in brightness. Each instrument now differs on several axes at once: register (tanpura an octave down, santoor an octave up, music box two up), ring time set from a target (banjo about 0.4 seconds, guitar about 2, tanpura about 9), attack (pick and hammer clicks, and a "twang" where a hard pluck starts the note slightly sharp), body filters, and special behaviour like the santoor's beating string pairs and the tanpura's buzz. A test now measures register, brightness, ring time, shimmer and buzz through the real body filters, and fails if any two instruments come too close. It caught guitar and koto on its first run.

Listening still found two pairs too close: harp and guitar, and kalimba and music box. A second measure was added, comparing the overall shape of the spectrum over time (mel bands, the same idea speech and music software use), with loudness removed and both instruments on the same note. It agreed with the ears: those were two of the three closest pairs. The fixes came from the real instruments:

- **Harp:** fingers pluck near the middle of the string, which cancels the even overtones and gives a hollow, round tone, with a soft onset and a long ring.
- **Guitar:** a pick right by the bridge brings out every overtone, with a click, a slight twang and a wooden body resonance.
- **Kalimba:** a soft thumb, a woody box resonance and a faint rattle.
- **Music box:** a hard steel pin, a bright tick, strong high overtones and a short ring.
- **Tanpura:** soft finger plucks, with the buzz blooming in over a third of a second, where a sitar's buzz hits at once.

Harp and guitar went from 3.1 to 5.3 on that measure, and kalimba and music box from 4.3 to 8.6, against a median of about 8 across all pairs. Both pairs now have their own test.

## Sand that listens

The background is a Chladni figure. On a vibrating plate, sand gathers along the lines that stay still. For a square plate those lines are where cos(nπx)cos(mπy) - cos(mπx)cos(nπy) is zero. Each grain hops randomly by an amount proportional to how much the plate moves under it, so grains wander off the moving areas and stay on the still lines. No path-finding, just physics. Each note picks a mode (n, m), with higher notes giving busier figures, and louder playing shakes harder. A test checks that the grains' average distance from the lines drops by more than half within six seconds.

## Hands

### Steady but quick

Raw landmarks jitter by a few pixels, which is enough to pluck a string you are only hovering near. A plain average would add lag and make plucks late. The One Euro filter adapts instead: it smooths heavily when a fingertip is still and barely at all when it moves fast.

### Telling gestures apart

- **Pinch** is the gap between thumb tip and index tip divided by hand size, so it works near or far from the camera. It has separate on and off thresholds so it doesn't flicker, and a 5-second calibration measures your own open hand and pinch.
- **Fist** can't use "fingers close to the palm", because some people pinch with the other fingers curled. A finger counts as curled when its tip is closer to the wrist than its middle knuckle is. In a pinch the index finger stays extended, so a pinch is never mistaken for a fist.
- **Strum:** every fingertip can pluck, but each hand can pluck a given string only once per sweep, so an open-hand sweep is a strum rather than four quick repeats.
- **Fret:** a fingertip that rests slowly on a string for about 90 ms frets it. The pitch follows the longer side of the string. With snapping on it jumps between scale notes like frets; with it off it glides, which on the sitar is a meend.

### Hovering is not plucking

The first pluck test asked only whether the pointer's path crossed a string line. Right after pulling a string, though, the cursor sits exactly on that line, and a slightly shaky hand crosses it back and forth. In a test, one second of hovering fired 8 to 11 plucks. Each one restarted the string with a burst of noise, which sounds like TV static, and where two strings crossed it doubled. A pluck now needs a clear change of side: the fingertip has to be at least 6 px from the string on one side and then 6 px past it on the other. Each fingertip remembers its own side of every string, the ends of a string don't play, and the memory resets when a drag starts or ends. The same second of hovering now fires nothing, while a real swipe still plucks every string it passes.

### Keeping the page smooth

Hand tracking first ran on the main thread. In a slow test environment one detection took over a second, and the whole page froze with it. Tracking now runs in a Web Worker on frames shrunk to 640 px, with only one frame in flight at a time. In the same environment the page kept drawing at 20 to 30 frames per second while each detection still took a second.

Two details made the worker hard. MediaPipe loads its WebAssembly with `importScripts`, which module workers don't allow, so it is a classic worker using MediaPipe's CommonJS build. Then, served from a normal web server, the worker still failed: servers label `.cjs` files with a type that `importScripts` refuses. The offline copy is saved with a `.js` name.

### Latency

Hand to sound is roughly one camera frame (about 33 ms), plus the time for the result to arrive, plus the audio output delay. Each fingertip is extrapolated forward along its motion (16 ms by default) to win some of that back. The performance panel (`` ` ``) shows the live estimate. Whether prediction actually helps players is the question the study mode is built to answer.

## Layout

Strings were first stored in screen pixels, and pitch came from length relative to window width. Open a saved layout on another screen and strings landed off-screen, or the same layout played different notes. Strings now live on a fixed 1440 by 900 stage scaled to fit the window, and pitch comes from length on that stage. A test reloads a guitar layout on a different screen size and checks it still plays EADGBE.

The same rule gives the physics view something real to show: frequency times length is the same number for every string.

## When the songs didn't sound like the songs

The song presets were reported as wrong or unrecognisable. Four separate faults were behind it.

- **Every song was strung for the harp.** String lengths were cut for the harp's register, then given another instrument, so a kalimba or santoor tune came out one or two octaves above where it was written. Lengths now come from the song's own instrument, and long strings lie sideways like a guitar neck rather than being transposed up. Only the music box still moves up, because a real one can't play much below C5.
- **Rhythms were wrong in places.** Greensleeves was written in eighth notes but played at a quarter-note tempo, so it ran at half speed. Für Elise had the same problem. Sakura's last line had a short note where the original holds.
- **One melody was wrong.** The third line of Amazing Grace ("I once was lost") was an ornamented variant. It now follows the standard hymnal tune, which mirrors the first line from the high D.
- **The koto bent every note.** A hard pluck started 70 cents sharp and slid down slowly, so a melody sounded out of tune. The bend is now 22 cents and settles almost at once.

Two tests guard this: every string must sound its written note in the written octave, and every song's rhythm must fill whole bars.

## Testing without a camera

- **Gestures** are driven by synthetic hand landmarks: a fake open hand sweeping across three strings should produce exactly three plucks, a fake fist should mute and never pinch.
- **Sound** is rendered offline through the real engine and measured: pitch in cents, overtone counts, resonance, stability, muting.
- **Tracking** runs against a fake camera to check the worker starts, falls back to the main thread when it can't, and works offline after one visit.

133 automated tests cover these, and run on every push.

## Hunting for softlocks

Before adding more, the whole app went through a bug hunt. Three tools did most of the work.

- **A linter** over the app, the sound engine and the tracking worker found a duplicated key and some dead code, and nothing worse.
- **A sweep** opened the app in eleven states (each learn mode, a study between blocks and mid-trial, a playing loop, recording, calibration and others), clicked every visible control once in each, then acted like a user trying to get out: Escape, then any Stop or Close in sight. After every click the stage had to accept a new string and play it. That was 157 clicks.
- **A random tester** ran thousands of mixed actions (clicks, keys, drags, pegs into the bin, fake hands pinching and making fists, window resizes) and checked after each one for errors, a stalled frame loop or a state the user couldn't leave.

What they found:

- The physics panel had no close button and ignored Escape, so on a touch screen it could not be closed. The performance panel had the same problem. Every panel now has a close button, Escape backs out of everything in order, and tapping the stage closes menus.
- Between study blocks the only button was "Start block", so a study could not be abandoned without finishing it. Clearing the stage mid-study left a timer cueing strings that no longer existed, which threw an error.
- Clearing, undoing or loading a preset during a lesson left it waiting for strings that were gone. Stopping during "Listen" could still start "Follow" a second later. A lesson and a study could run at once. Each of these now ends cleanly, with a message saying why.
- Shortcuts fired while typing in a box: typing a participant number like "3" switched instruments, and "c" in a menu cleared the stage.
- A three-minute soak test with a loop playing found the real slowdown. Every overdubbed note was kept for good, and the loop button drew a tick for each, so after a long jam it held thousands of notes and the frame rate fell from 50 to 12. Loops now keep up to twelve layers (dropping the oldest overdub, never the first take), and the button draws at most 90 ticks. The same test now holds steady.
- On phones the starter harp's lower pegs sat under the control dock and couldn't be grabbed, and nothing showed that the dock scrolls. The harp now stops above the dock, and the dock fades at whichever edge has more buttons.

## Sand that wouldn't move

The sand background was reported as getting stuck. Measuring it showed two causes.

- **A line that never moved.** Each figure is two wave patterns subtracted, and that difference is zero along the whole diagonal for every possible note. Sand that wandered onto the diagonal could never leave, so after sixteen seconds of playing, 42% of all the sand sat on one line, against about 2% by chance. The plate now alternates between the subtracted and the added pattern on odd and even notes (the added one moves along the diagonal), and a faint jiggle everywhere means no still spot holds sand for good. With a figure that has no diagonal, the share now drops back to 2 to 3%.
- **The signature froze in place.** After the sand wrote ﹏𓊝﹏, a single knock was meant to shake it loose, but it faded in half a second and the sand barely moved until you played again. The plate now keeps shaking for three and a half seconds after the signature, and the sand settles into a clean figure.

## Grabbing a peg made a new string

Reported: trying to grab a string with your hand created a new one. A test that copies how a hand really grabs (point the index fingertip at a peg, then close thumb to index over a few frames) failed the same way.

The cause was the moment of decision. A grab only happened if the point between thumb and index was within 34 px of a peg on the exact frame the pinch registered. But as the fingers close, that point moves 30 to 60 px from where the fingertip was aiming, and the smoothing filter trails a fast movement. Missing the peg fell straight through to "start a new string", so the drag that followed made one.

Three more things could break a grab partway through:

- MediaPipe's "Left"/"Right" label sometimes flips for a frame. Hands were keyed by that label, so a flip looked like one hand vanishing and another appearing: the grab dropped, or a half-made string was committed.
- A single frame with no hand released everything at once.
- A single jittery frame where the fingers looked slightly apart ended the pinch.

The fixes:

- **Aim, then grab.** While your hand is open, the app keeps track of the peg your fingertip is pointing at, and shows it with a ring joined to your hand. The ring tightens as your fingers close, and the aim slides from the fingertip to the pinch point. A pinch within a third of a second of aiming grabs that peg. Reach also scales with the size of your hand on screen (40 to 90 px), instead of a fixed 34 px.
- **No jump.** A picked-up peg keeps its place relative to your pinch and glides under it, with a short pulse to show you've got it.
- **Steady hands.** Hands are matched to the previous frame by position, not by label. A hand missing for under a quarter of a second keeps its pinch, grab and frets. Letting go needs two open frames in a row.
- **No stray strings.** A string needs a pinch held for a quarter of a second, and a hand the tracker has only just found can't pinch in its first 120 ms. A new string plays its note softly as it's made.

To check this against real movement rather than synthetic hands, the hand positions in a 73-second demo video were extracted once and replayed through the old and new code. The old code turned two "adjust this string" pinches into extra strings, and never grabbed anything. The new code read both as grabs, kept the three intended strings, and ignored a blurred mid-strum "pinch" that otherwise made a stray string.

## What players of air instruments asked for

Comments on Hacker News, Product Hunt and Hackaday about other webcam and laser-harp instruments, and reviews of hand-tracking music apps, kept raising the same wishes. Each became a feature:

- **Nothing to feel, and tired arms.** Desk mode points the camera at a table so fingertips slide across strings on a real surface, with the wrists resting. Small moves spreads the middle of the camera picture over the whole stage. On phones, each pluck gives a short buzz.
- **Waving through a scale isn't an instrument.** Chord mode works like an autoharp. Fingers held up on one hand (counted from the fingertips and the thumb, and held for 120 ms so passing through a number doesn't flash a chord) pick one of five chords in the key. Every string retunes to the chord, and strings that had to change are damped, the way an autoharp's chord bar damps the strings it doesn't want. The hand showing the chord doesn't pluck.
- **Latency puts beginners off.** Loops can snap to the nearest sixteenth of a beat, so a loop sounds tight even though a camera hears a hand a few frames late. The first-run tips start with a pluck, so the first thing a new player does makes a sound straight away.
- **Cluttered screens.** The dock now shows the everyday controls, with the rest behind one button, and three short tips (pluck, make a string, pick an instrument) each clear when you do them.
- **Webcam trust.** A camera light with a one-tap off is always visible while the camera is on. A privacy card says exactly what is fetched (fonts, and the hand-tracking code and model when they aren't stored with the page), that nothing from the camera is sent or saved, what the browser keeps, and offers to erase it.
- **The camera won't start.** Apps like Instagram and TikTok open links in their own browser, where the camera usually fails, so the welcome screen says so and offers to copy the link. When a browser blocks the camera, a card gives the steps for that browser and tries again by itself once the camera is allowed.
- **Phones.** A front and back camera switch (the back camera isn't mirrored) and a tip to prop the phone up.
- **Tracking in bad conditions.** The camera light shows the tracking rate and turns amber below 15 frames a second, with a one-time tip about light. A hand seen side-on (palm width small against its length) gets a tip to turn the palm toward the camera.
- **Making it a controller.** Hands can send MIDI control changes on channel 16: height, side to side, and how open the hand is.
- **Learning that sticks.** Best scores and the days you played are kept, with a streak. In "In time" mode each note travels down its string and reaches the middle on the beat. A MIDI file can be imported as a song: the busiest part is taken as the melody, one note at a time, with the rhythm rounded to sixteenths.

## Chord changes that tore

Reported: chord mode sounded like tearing. Rendering a chord change offline showed why. A string that had to move to a new note was sent the new pitch the same way a bend is, so it slid there over about 50 ms, a whole tone or more, while a mute faded it. Every string that changed did this at once, so each chord change was a chorus of short zips, and a flickering finger count repeated it.

An autoharp does the opposite: its chord bar presses felt onto the strings that don't belong, and they stop. The engine now has a damped retune for that. The string fades out over 12 ms with no change of pitch, its old vibration is cleared, and it jumps silently to the new note, ready for the next strum. Strings already on a note of the new chord keep ringing. A pluck in the middle of the fade starts cleanly on the new note.

The chord hand also got steadier. It keeps its role while both hands are up, so a strum that sweeps past it no longer hands the chord to the strumming hand. A finger count has to hold for 180 ms, and a hand moving fast enough to blur doesn't change chord at all.

While testing this, the offline test harness turned out to drop the second of two messages sent at the same instant, which briefly made it look as if muting was broken. Messages in tests are now sent one audio block apart.

## A second bug hunt, before shipping

Before putting it online, the same three tools went over everything again, now with chord mode, the camera controls and the learning features in place. The sweep covered seventeen states and 164 clicks with no failures. Reading the code found what clicking couldn't:

- **Two frame loops.** Turning the camera off and on started a second loop feeding frames to the tracker, without stopping the first. Each toggle added another, so a few toggles in, the tracker was asked for every frame several times over. Each camera session now has a number, and a loop from an older session stops itself.
- **A tracker that died quietly.** If the tracking worker crashed or stopped answering, the app waited for its answer forever: the hands simply stopped working, with no message. The app now notices when an answer is two seconds late. After three of those it restarts tracking (in a worker if it can, on the main thread if not) and says so. The main-thread tracker got the same treatment: three seconds of failed frames restarts it, where before each failure was skipped forever.
- **A camera that stopped by itself.** Unplugging a webcam, or another app taking it, left the stage frozen on the last picture with old advice to reload. The app now hears the camera stop, turns it off properly and says how to turn it back on.
- **The offline cache answered every address with the app.** Once the app had been opened, a mistyped link showed the app instead of the 404 page. Only the app's own address comes from the cache now; anything else goes to the network, and to the app only when offline.

Tests now pull each of these plugs on purpose, and the random tester learned to pull strings sideways and let go of them in awkward moments (mid-pull Escape, clearing the stage, binning everything) and checks that no string is ever left bent.

## Pulling a string sideways

Pitch bends used to need Shift and a slide along the string. Now, with a mouse or a finger, you can press on a string and pull it to one side. A string pulled sideways is stretched, and a stretched string sounds sharp, so the pitch rises with the square of the pull, up to a whole tone at about a fifth of the string's length. Let go and it plucks, harder the further it was pulled, the way a real string does. On a touch screen this became the most natural way to play, since sweeping a finger would otherwise start a new string.

Hands don't do this. A hand pulling sideways looks too much like a hand strumming, and the cost of mixing them up (a string that never stops bending) is worse than not having the gesture.

Chord mode also gained a setting for which hand holds the chords, by its side of the screen, for left-handed players.

## Getting it online

The site deploys to Vercel from GitHub. A small build script copies the app into `dist/`, downloads the hand-tracking library and model next to it so the live site never depends on a CDN, and gives the offline cache a new name on every deploy, so returning visitors get the new version instead of the one in their cache. `vercel.json` sets security headers and allows the camera only for the site itself.

Air Strings is MIT licensed: anyone can use it, change it and build on it, privately or commercially, as long as the copyright notice stays. The hand-tracking library and model are Apache 2.0, and their license travels with the copies the build makes.

## Moving to TypeScript

By the time it was ready to share, the app was 4,500 lines in one HTML file. That had been a strength (open it anywhere, read it top to bottom) and was becoming a cost: finding where chord mode lived meant searching, and nothing checked that the page and the sound engine agreed on their messages.

The move was done in two steps, so that behaviour could be checked between them.

**First, modules, with no changes to behaviour.** A script using the TypeScript compiler's own symbol table split the code along its existing sections into 35 modules, worked out every import and export, and found the 23 variables that one part of the code changed and another owned. ES module imports are read-only, so those writes became small setters (`setCamOn(true)`). Code that ran at load time moved into an `init` function per module, called in the original order, so startup happens exactly as before. Two things needed fixing by hand. A shorthand property (`{ midiCc }`) refers to a variable in a way the first pass missed. And two generated setters, `setCamView` and `setBackdrop`, collided with functions that already had those names, so the camera setting called itself until the stack ran out. The test suite caught both. Then all 127 tests passed on the split version.

**Then, strict types.** Turning on strict mode reported about 1,400 errors. Most came in a few patterns, so the fixes were mostly mechanical:

- **The canvas drawing context:** 350 of the errors were "might be null". It's now fetched once, by a function that fails loudly if the browser can't draw.
- **Element lookups:** a generated list of every element in the page with its type means `$("tempoInput").value` is known to be a number box.
- **Parameter types:** inferred by the compiler from how each function is called, then checked by hand. A few guesses were wrong and got replaced with named types.
- **Shared types:** the shapes everything shares are written out once in `src/types.ts`: a string, a hand, an instrument, a song.

The strict pass also found real gaps. The loop has a "ready" state (loaded, not playing) and lessons have a "timed" mode, both missing from the first draft of the types, which the compiler caught when code compared against them. Offline, the service worker could hand the browser nothing for an uncached file instead of a network error. The sound engine read some settings that only plucked strings have; each voice now starts with complete settings. Afterwards there was no `any` left in the app.

The three pieces that run in other threads (the sound engine, the hand tracker and the offline cache) have their own settings, since they have no page. TypeScript doesn't ship the audio thread's globals, so the few the engine uses are declared by hand. The page and the engine now share one list of messages, so a change to one side that the other doesn't understand is a type error.

The build bundles everything with esbuild back into one self-contained page, as before, in about a third of a second. The tests now run against the built page, and all 127 still passed, plus two new ones: that every element in the page is typed, and that the built page really is one file.

## What's next

- Multiplayer: two people on one stage over WebRTC.
- Run the user study in [STUDY_PLAN.md](STUDY_PLAN.md) and tune the gesture thresholds from real data.
