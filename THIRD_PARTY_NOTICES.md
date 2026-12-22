# Third-party notices

Air Strings itself is released under the MIT License (see [LICENSE](LICENSE)). The deployed site also
includes the following work by others, each under its own license.

| What | By | License | Where |
| --- | --- | --- | --- |
| MediaPipe Tasks Vision 0.10.14 (hand-tracking library and its WebAssembly) | Google | Apache License 2.0 | installed from npm (`@mediapipe/tasks-vision`); the build copies it to `vendor/mediapipe/` |
| Hand Landmarker model (`hand_landmarker.task`) | Google, released with MediaPipe | Apache License 2.0 | downloaded by the build into `public/models/`, deployed as `models/` |
| Gloock (display typeface) | The Gloock Project Authors | SIL Open Font License 1.1 | `public/fonts/`, license in `public/fonts/LICENSE-gloock.txt` |
| Schibsted Grotesk (text typeface) | The Schibsted Grotesk Project Authors | SIL Open Font License 1.1 | `public/fonts/`, license in `public/fonts/LICENSE-schibsted-grotesk.txt` |
| One glyph (𓊝) from Noto Sans Egyptian Hieroglyphs | Google and the Noto Project Authors | SIL Open Font License 1.1 | embedded in `src/styles.css` |

The Apache License 2.0 text, as published with MediaPipe, is in [licenses/MediaPipe-LICENSE.txt](licenses/MediaPipe-LICENSE.txt).
The build copies it next to the library and the model.

When the built `index.html` is opened on its own rather than from a deployed site, it loads the same
MediaPipe library from the jsDelivr CDN, the model from Google's servers and the fonts from Google Fonts.

The sound engine, the Karplus-Strong string model, the Chladni plate figures and everything else in
`src/` are original work by Arush Giri, as are the logo, banner and other files in `docs/brand/`.
The wordmark in the logo is set in Gloock, converted to outlines.
