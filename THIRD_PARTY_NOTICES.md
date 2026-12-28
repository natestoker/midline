# Third-party notices

Midline's own source is licensed under the Mozilla Public License 2.0 (see
[LICENSE](LICENSE)). It builds on the work below, each under its own license.
The built files in `dist/` contain the runtime dependencies inlined.

Generated from `npx license-checker --production` on 2026-11-29 and checked
by hand. Update it when a dependency is added or removed.

## Runtime dependencies (inlined into the build)

| Package | License | Notes |
| --- | --- | --- |
| react, react-dom | MIT | |
| zustand | MIT | |
| jszip | MIT OR GPL-3.0-or-later | Used under MIT |
| gsap | GSAP Standard "no charge" license | Not an open-source license. See open questions |
| @breezystack/lamejs | LGPL-3.0 | MP3 encoder. See open questions |
| @anthropic-ai/sdk | MIT | The AI Assistant's requests to Claude (editor only) |
| polygon-clipping, splaytree | MIT | Merge shapes: union, intersect and so on (editor only) |
| kokoro-js | Apache-2.0 | Text to speech |
| @huggingface/transformers | Apache-2.0 | Pulled in by kokoro-js |
| onnxruntime-web, onnxruntime-common | MIT | Pulled in by kokoro-js |
| phonemizer | Apache-2.0 | Pulled in by kokoro-js |
| three | MIT | 3D engine. Built into `dist/three-engine.js`, which goes into the editor and into published courses that contain a 3D model. Includes fflate (MIT), used by its FBX loader |

Their own dependencies are MIT, BSD-3-Clause, Apache-2.0, ISC, BlueOak-1.0.0,
Zlib or CC0. `sharp` and `sharp-libvips` (Apache-2.0 and LGPL-3.0-or-later)
are installed by the tree for Node use and are not part of the browser build.

## Artwork stored in this repo

| Work | License | Notes |
| --- | --- | --- |
| Open Peeps by Pablo Stanley (openpeeps.com) | CC0 1.0 | Character parts in `src/editor/characters/openPeepsParts.json` (editor only) |
| Open Peeps, added shapes | CC0 1.0 (same as the art) | Hand, bare skin and shoe shapes traced from the Open Peeps outlines by `scripts/build-open-peeps-fills.mjs` into `src/editor/characters/openPeepsFills.json` |
| react-peeps by Emre Cakir | MIT | The part data was read out of this package by `scripts/build-open-peeps.mjs`; none of its code is used |
| Fluent Emoji by Microsoft (github.com/microsoft/fluentui-emoji), Flat style | MIT, Copyright (c) Microsoft Corporation | 31 icons embedded as SVG data URLs in `src/schema/demoIcons.ts` for the Galactic Pizza sample course, and 32 in `src/schema/demos/icons.ts` for the other sample courses; each picture's credit names it |

## Loaded at run time, not stored in this repo

| Item | License | Notes |
| --- | --- | --- |
| Kokoro-82M v1.0 ONNX model and voices (`onnx-community/Kokoro-82M-v1.0-ONNX`) | Apache-2.0 | Downloaded from Hugging Face when an author first uses text to speech |
| Whisper base speech recognition, ONNX builds (`Xenova/whisper-base.en`, `Xenova/whisper-base`) | Apache-2.0 | Downloaded from Hugging Face when an author first generates captions. Run with @huggingface/transformers (Apache-2.0), loaded from jsDelivr |
| Inter, JetBrains Mono | SIL Open Font License 1.1 | From Google Fonts |
| Material Symbols Outlined | Apache-2.0 | From Google Fonts |

## Copied into the source

| Item | License | Where |
| --- | --- | --- |
| Lucide icons | ISC | `src/editor/lucide.tsx` |
| Inter (variable, Latin subset) | SIL Open Font License 1.1 | `src/assets/fonts/`, bundled for the editor interface only; license text in `OFL.txt` beside it |

## Open questions for the maintainer

These are not clearly fine to redistribute under MPL-2.0 as they stand. None
has been removed; each needs a decision.

1. **GSAP.** GSAP's standard license is free of charge, including for
   commercial use, but it is not an open-source license and it restricts some
   uses, including in tools that compete with Webflow's visual animation
   products. Midline is an authoring tool with a visual timeline, and `dist/`
   ships GSAP inlined. Read https://gsap.com/community/standard-license/ and
   decide whether Midline's use is allowed, or ask GreenSock.
2. **lamejs (LGPL-3.0).** The MP3 encoder is inlined into a single HTML file.
   LGPL asks that a user can swap in a modified copy of the library. The
   source is public, which helps, but confirm this is enough or load the
   encoder as a separate file.
3. **`src/publish/storyShell.ts`.** This is a blank project saved by
   Articulate Storyline, stored as base64, and Save as Storyline starts from
   it. The file was produced by Articulate's software and holds its default
   theme and layouts. Whether it can be redistributed under an open license is
   unclear.
4. **`fixtures/*.pptx`.** Confirm both sample decks, and every image and font
   inside them, are your own work or freely licensed.
5. **`src/assets/icons/*.svg`.** The origin of these icons is not recorded.
   Confirm where they came from.
