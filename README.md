# Midline

**Status: Alpha** (`0.2.137-alpha`). An early release for people who want
to try it and report what breaks. Formats and features can still change.

Versions follow [semantic versioning](https://semver.org): each alpha release
bumps the last number. Beta (`0.3.0-beta.1`) starts once the beta checklist
in [ROADMAP.md](ROADMAP.md) passes. Releases up to v6.57 used internal build
numbers; see [CHANGELOG.md](CHANGELOG.md).

New here? Read the [user guide](docs/user-guide.md). For how Midline compares
with Storyline, Rise, Lectora, iSpring and the newer tools, see
[docs/launch/comparison.md](docs/launch/comparison.md).

Formerly eLearnForge. A few internal storage names still use the old name so
nothing saved before the rename is lost.

Live: https://natestoker.github.io/midline/ · Source: https://github.com/natestoker/midline

A browser authoring tool for interactive e-learning: Rise-style content blocks
on a Storyline-style canvas with layers, a timeline and a trigger engine.
React + TypeScript + Vite + Zustand. Everything runs in the browser and
publishes to a single offline file.

## Run

    npm install
    npm run dev        # editor at localhost:5173, player at /player.html
    npm test           # unit tests (scoring, tracking, triggers, resume, checks, path tools)
    npm run test:e2e   # browser suites in real Chromium (needs: npx playwright install chromium)
                       # the xAPI suite also needs a running LRS; see tests/e2e/xapi-lrs.e2e.mjs
    npm run build      # production build to dist/ (editor and player)

The build produces exactly two self-contained files in `dist/`: `index.html`
(the editor) and `player.html` (the runtime). All JS and CSS are inlined by
`vite-plugin-singlefile`, so they work from any folder, any host, or straight
from disk via `file://`. The player builds first and the editor bakes it in as
a string, which is how publishing works offline. Publishing from `npm run dev`
is disabled; publish from the built `dist/index.html`.

`dist/` is committed on purpose: the editor is distributed as that one file,
so people can open it without a build. GitHub Pages rebuilds it on every push
to `main`, after the tests pass.

## What it does

- **Authoring:** slides with layers (including modal layers), scenes, slide
  and feedback masters, lightbox slides, a per-slide and per-layer timeline
  with entrance, exit, emphasis and motion-path animation, and block types
  for text, tables, shapes, pictures, characters, video (with trimming and
  screen recording), audio (with an editor), 3D models with hotspots,
  buttons, hotspots, panels, sliders, dials, timers, checklists, code and
  results.
- **Questions:** pick one and pick many, true/false, matching, fill in the
  blank, word bank, numeric entry, drag and drop, sequence, hotspot, essay,
  survey and freeform questions on any slide, with question banks, several
  quizzes, attempts, a quiz timer, review and blended results.
- **Logic:** triggers on slides (when X happens, if conditions, then
  actions) written as plain sentences, variables and built-in values, object
  states, Execute JavaScript and Storyline's JavaScript API, key presses,
  and a Why? panel in Preview that says why a trigger did or did not run.
- **Checks:** an issues list while you work, publish checks (Logic Guard,
  contrast, alt text, reachability, resume size), an autopilot that plays
  the course right and wrong, and a course report.
- **Narration and AI:** text to speech in the browser (Kokoro), captions from
  speech, sync to narration, and an optional AI assistant that edits the
  course on the AI service each author chooses (including a model on your
  own computer). Midline does not supply or require one.
- **Import:** PowerPoint, Storyline `.story` files, questions from Excel or
  CSV, translations as CSV or XLIFF.
- **Publish:** web (single HTML), SCORM 1.2, SCORM 2004 (2nd to 4th
  edition), xAPI, cmi5, AICC, Storyline web object, Rise code block, video,
  a Word storyboard, and Save as Storyline `.story`. SCORM was checked
  against scorm-again, Moodle and SCORM Cloud; xAPI against a real LRS.
- **Player:** keyboard and screen-reader support (axe-clean, tested with
  Orca), a phone layout that reflows text and quiz slides, captions, learner
  text size, and player labels in 18 languages including right to left.

Version-by-version detail is in [CHANGELOG.md](CHANGELOG.md).

## Architecture decisions
1. **Undo/redo** - snapshot history behind a single `record()` gate in the store.
   Gestures (drag, resize, arrow nudge) record once at the start, then mutate
   silently, so a whole drag is one undo step. Cap 100 snapshots.
2. **Property panels** - hand-built per block, sharing field primitives from
   `src/editor/fields.tsx`. Each block's three renderers (canvas, properties,
   runtime) live in `src/blocks/<name>/`, registered in `src/blocks/registry.ts`.
3. **Persistence** - IndexedDB autosave (debounced) plus explicit JSON
   export/import. Media embeds as data URLs, so keep files small. Every course
   and its earlier versions are in a second database (`src/state/library.ts`),
   where each picture, sound or video is stored once.
4. **Tracking** - the engine emits semantic events (slide viewed, interaction,
   scored, completed) and knows nothing about protocols; each publish target is
   one adapter in `src/tracking/`.

## Schema notes
- Triggers live on the **Slide**. Variables live on the **Project**.
- `layers[0]` is the base layer: always visible, cannot be deleted.
- Question blocks create a boolean variable on insert (for example
  `mc_{blockId}_correct`). Keep these names; the player looks them up by name.
  The editor shows a readable label instead.

## Key paths
- `src/schema/`      types, factories, demo project
- `src/state/`       Zustand project store, IndexedDB persistence, UI store
- `src/engine/`      runtime and trigger engine (framework-free), scoring, validation
- `src/blocks/`      one folder per block: Canvas / Properties / Runtime
- `src/editor/`      canvas, panels, ribbon, Triggers panel, Publish dialog
- `src/runtime/`     standalone player (`player.html` entry)
- `src/tracking/`    SCORM 1.2 / 2004, xAPI, cmi5, AICC, Storyline bridge adapters
- `src/publish/`     packaging, manifests, publish checks, PPTX import
- `tests/`           unit tests (`npm test`); `tests/e2e/` browser suites (`npm run test:e2e`);
                     `tests/screen-reader/` real screen-reader pass (Linux, not in CI);
                     `tests/lms-moodle/` publish and play in a real Moodle (Docker, not in CI)
- `fixtures/`        sample PowerPoint files for the importer

## Invariants to preserve
**Layer hit-testing.** Layer wrappers are transparent full-stage divs stacked
in order. They are `pointer-events: none` with blocks re-enabling
`pointer-events: auto`, otherwise the topmost layer masks every block beneath
it. This applies to the editor stage and the player. A modal layer adds a
backdrop that does take pointer events and makes the layers under it `inert`.

**Player hit-testing.** Player block wrappers are `pointer-events: none` unless
the block is a click-trigger source; native controls (button, input, video...)
inside any block re-enable themselves.

## License
Midline is licensed under the [Mozilla Public License 2.0](LICENSE).
Copyright (c) 2026 Nathan Stoker and contributors.

In short: you can use, change and ship Midline, including inside a commercial
product. If you change Midline's own files and distribute the result, those
files stay under MPL-2.0 and their source must be available. Code of your own
that only sits alongside Midline can carry any license.

Contributions are welcome and are accepted under the same license; see
[CONTRIBUTING.md](CONTRIBUTING.md). Licenses of the libraries Midline uses are
in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Other docs
- [CHANGELOG.md](CHANGELOG.md) - every release
- [ROADMAP.md](ROADMAP.md) - planned work, starting with opening and saving Storyline `.story` files
- [AUDIT.md](AUDIT.md) - the November 2026 review by an instructional designer and a Storyline engineer, with status
