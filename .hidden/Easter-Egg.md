# Easter eggs ﹏𓊝﹏

You found the list. Everything Air Strings does that the help doesn't mention, how to set it off, and what happens. Spoilers, obviously.

Most of them live in `src/ui/eggs.ts`. The tune, A440 and late-night ones show once per visit; the rest work every time.

## On the welcome screen

| Do this | What happens |
| --- | --- |
| Type `rush` | The sand rearranges itself to write ﹏𓊝﹏, and the harp strums. |
| Type `crab` | The welcome harp scuttles sideways and back like a crab, its claws clicking a note on every step. "Crab Labs was here." Starting the app mid-scuttle puts the harp back where it was. |
| Click the ﹏𓊝﹏ after "Made by Arush Giri" | Same as typing `rush`, with a message: "Air Strings, made by Arush Giri." |

## While playing

| Do this | What happens |
| --- | --- |
| Click the ﹏𓊝﹏ next to the title in the top corner | The sand writes the signature and the strings strum. Works any time. |
| Press ↑ ↑ ↓ ↓ ← → ← → B A | Every string plays, lowest to highest and back down, each in a shower of gold sparks. Works any time you have strings. The B in the code doesn't toggle the sand, and the A doesn't apply the instrument to all strings. |
| Play Sa Re Ga Ma Pa Dha Ni Sa, going up | A major scale, eight notes in a row within ten seconds, in any key: "Sa Re Ga Ma Pa Dha Ni Sa. शाबाश!" and a burst of sparks. |
| Play all twelve notes before repeating one | A twelve-tone row, within thirty seconds: "All twelve notes, none repeated. A tone row. Schoenberg would approve." |
| Stretch a string to exactly A440, with Snap to scale off | Within 3 cents of concert pitch: "A440, exactly. Concert pitch, by hand." Turn snapping off with `S` or the note button. |
| Drop your last string in the bin | "404: strings not found. Pinch and pull to make a new one." |
| Start playing between midnight and 4 in the morning | After a few seconds: "Playing after midnight. If the house is asleep, M mutes every string at once." |

The two tune eggs listen only to what you play with your hands or the mouse. Loops, lessons, the study and the eggs themselves don't count, and neither does a lesson in progress.

## In the browser console

Open the developer tools (F12) and look at the console.

| Type this | What happens |
| --- | --- |
| (nothing) | A gold "﹏𓊝﹏ Air Strings by Arush Giri" greets you when the page loads, with a nudge to try `airStrings.signature()`. |
| `airStrings.signature()` | The sand writes the signature and the strings strum. Returns ﹏𓊝﹏. |
| `airStrings.credits()` | Prints the credits in gold: who made it, the hand tracking, the typefaces, and the two old ideas it's built on (Karplus and Strong, 1983; Ernst Chladni, 1787). |

## Around the site

- **The 404 page.** Visit any address on the site that doesn't exist: "404: strings not found", with one string you can pluck by sweeping across it, or with Space or Enter.
- **humans.txt.** `/humans.txt` credits the people behind the site and drops a hint about the welcome screen.
- **Recorded clips.** Every clip you record with `R` has a small Air Strings ﹏𓊝﹏ mark in the corner.
- **The source.** `src/ui/eggs.ts` starts with "If you're reading the source: hello." The built page has an HTML comment at the top, and so does the 404 page.

## Where the signature hides

﹏𓊝﹏ is Arush Giri's signature. Besides the places above, it's in:

- the page: the title mark and the welcome screen credit (both clickable), and the 404 page
- the code: the top of several source files, the build banner at the top of every bundled script, `tsconfig.json`, `eslint.config.js`, `.editorconfig` and most test files
- the brand files: the logo, the mark and the icon (as a comment inside each SVG)
- the docs: the README, the changelog, the case study and this file

The 𓊝 glyph is embedded in the page from Noto Sans Egyptian Hieroglyphs, so it shows up even where the system has no font for it.
