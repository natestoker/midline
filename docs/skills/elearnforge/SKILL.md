---
name: elearnforge
description: Use whenever building, debugging, extending, or reasoning about Midline (formerly eLearnForge), the browser-based eLearning authoring tool (React + TypeScript + Vite + Zustand) that compiles to a single offline-capable HTML file. It is a Rise/Storyline hybrid combining prebuilt content blocks with a canvas, layers, and a trigger engine, and it opens and saves Storyline .story files. Trigger on "Midline", "eLearnForge", "the authoring tool", "canvas-per-slide", "block library", "trigger engine", "player options", "image clip / pen tool", "PPTX import", "Kokoro TTS", "Open Storyline", "Save as Storyline", "story import / export", "question bank", "lightbox slide", "SCORM / xAPI publish", or the architecture brief. Read this BEFORE writing feature or renderer code so you honor the existing architecture and conventions instead of reinventing them.
---

# Midline (formerly eLearnForge): Authoring Tool Build Knowledge

A browser-based eLearning authoring tool positioned as a **hybrid of
Articulate Rise and Storyline**: Rise-style prebuilt **blocks** on a
Storyline-style **canvas with layers and a trigger engine**. React,
TypeScript, Vite, Zustand, compiled to a **single offline-capable HTML file**.

**Current state: 0.2.184-alpha on `main`** (13 December 2026; PRs up to
#200 merged). `CHANGELOG.md`'s tail is the truth; this paragraph goes stale
fast. Several sessions often work on the repo at once: two PRs can claim the
same version, so the one merged second takes the next number and its
changelog entry moves after the other's (merge `origin/main` into the
branch, take main's `package*.json` and `dist/index.html`, bump, rebuild,
re-run the suites). Write the changelog as UTF-8; one merge script once
saved a character in the wrong encoding. When several sessions share the
main folder, do the work in a separate worktree and update local `main`
with `git fetch origin main:main` instead of switching its branch. PRs get
an automatic Codex review on GitHub when the quota allows; read it before
merging.

**Versions** (from 0.2.0-alpha, which was v6.57): semantic versioning in
`package.json`. Each release bumps the last number (`0.2.3-alpha`,
`0.2.4-alpha` ...) and gets a `# 0.2.N-alpha` CHANGELOG heading.
`vite.config.ts` injects the version; `src/version.ts` `versionLabel()`
shows "Alpha 0.2.3" in the status bar (`.status-version`). Beta is
`0.3.0-beta.1` when the ROADMAP beta checklist passes (aimed at about
0.2.20), not on a count. Never hard-code the version in a test. The repo is `natestoker/midline` and the
product name is Midline; some storage keys still say `elearnforge`.
Licensed MPL-2.0 (`LICENSE`, `CONTRIBUTING.md`, `THIRD_PARTY_NOTICES.md`). `CHANGELOG.md` has every release;
read its tail before assuming what exists. This skill is the map; confirm
specifics against the code.

## The single-file rule is inverted here

Nathan's other tools are hand-authored single HTML files with no build step.
**eLearnForge is the deliberate exception:** a multi-file React/TS app that
*compiles to* a single offline HTML file. Do not force it back into a
hand-rolled single file and do not add runtime CDN dependencies. The output
is still self-contained; the bundler does that.

## Layout

| Path | What |
| --- | --- |
| `index.html`, `player.html` | editor and player entry points |
| `src/schema/types.ts` | the data model: Project, Slide, Layer, Block, Trigger, Action |
| `src/schema/factory.ts` | new blocks and the demo course |
| `src/engine/runtime.ts` | the player runtime: variables, layers, triggers, navigation |
| `src/engine/validate.ts` | trigger validation shown in the editor |
| `src/blocks/<type>/` | one folder per block: `Canvas.tsx`, `Runtime.tsx`, `Properties.tsx` |
| `src/editor/` | editor UI (Toolbar, TriggersPanel, LayersPanel, StoryView ...) |
| `src/runtime/` | player UI (Player, PlayerChrome, Lightbox) |
| `src/publish/` | SCORM / xAPI packaging, PPTX import, Storyline import and export |
| `src/state/` | Zustand stores (`__forgeStore` is exposed on `window` for tests) |
| `docs/storyline-import.md` | what maps to what between eLearnForge and Storyline |
| `src/engine/describeTrigger.ts` | one plain sentence per trigger; the only place that wording lives |
| `src/publish/courseText.ts` | the list of learner-facing text; find and replace and translation both use it |
| `src/editor/IssuesPill.tsx`, `CommandPalette.tsx`, `FindReplaceDialog.tsx`, `TranslateDialog.tsx` | toolbar issues list, Ctrl+K, Ctrl+H, File > Translate |
| `docs/design/TOKENS.md` | design tokens, including the light theme rules |

## Model

- **Canvas per slide.** A slide has a size, a background (colour, gradient or
  image), layers, triggers and a timeline. The first layer is the base layer.
- **Blocks** are positioned in slide pixels with `x, y, w, h`. Text blocks pad
  their content by 8px.
- **Block types (27, with symbol):** text, image, shape, button, statement, video, audio,
  hotspot, labeledGraphic, tabs, flashcards, checklist, code, timer, progress,
  varDisplay, slider, scenario, results, group, and the questions:
  multipleChoice, matching, dragDrop, sequence, fillBlank, textEntry.
- **Also:** lightbox slides, question banks, modal layers, block states
  (normal, hover, selected, visited, disabled, hidden), per-slide Next / Back
  overrides.
- Image and shape geometry share a **0..100 coordinate space** with Layer Lift
  and PPTX Narrator (preset shapes, clip masks, custom polygons). If a
  rendering capability exists in that lineage, it is fair game here; do not
  defer a feasible feature with complexity excuses.

## Characters (0.2.187-alpha)

Insert > Image > Character. Generators register in
`src/editor/characters/generators.ts`; the builder is `CharacterDialog.tsx`,
the inspector section `CharacterSection.tsx`, the library `library.ts`.

- **Midline people** (`midline.ts`, id `midline`, listed first) is Midline's
  own flat set: limbs are round-capped strokes between joints, so a pose is
  just elbow, wrist, knee and ankle points. Head parts are scaled 1.12 round
  the chin. Fixed frame `MIDLINE_VIEW` (generator `viewBox`). Drawn in
  Nathan's own persona style (0.2.189-alpha; the `nathan-art-style` user
  skill describes it): no outlines, the side turned away one tone darker
  (`shade`), dot eyes, a nose drawn as one line and a matching dark line inside
  the ear (no light jaw line since 0.2.190-alpha). No loose echo strokes: Nathan dropped them (they don't follow the
  hair or face well on generated parts).
  The palette is his, measured from his files; keep new parts in it.
  Draw anything that must line up with the neck or body (the jaw shadow)
  outside the scaled head group, in body coordinates. Shoes are
  three-quarter view and drawn after the legs.
  The far (darker) arm is drawn before the torso (`farArm` group) unless
  its wrist crosses the body or the pose marks it `front`. Necklines
  (`neckline` slot) apply to t-shirt and long sleeves only.
  Brows, nose and mouth are their own slots (`FaceLook` passed to
  `faceMarkup`), mixed with any expression; an expression sets eye, brow
  and mouth positions, the look sets their shapes.
- **Theme colors on characters**: a color other than skin may be a theme
  reference (`theme:accent2`). The choice keeps the reference;
  `resolveCharacterColors` turns it into hex just before `render`, so
  generators only ever see hex. A color marked `skin: true` never takes a
  reference. `characters/theme.ts` `watchCharacterTheme` (started in `App`)
  redraws every themed character and its states when the theme colors
  change, without an undo step of its own.
- **Open Peeps** (`openPeeps.ts`) is CC0 art with one fill and one ink
  shape per body, plus traced skin and shoe shapes (`openPeepsFills.json`).
- `stateSlots` (pose, expression) make every other option a custom state
  with its own picture (`StateStyle.src`), named by the option label.
  `applyCharacter` writes the picture, `ImageProps.character` (with
  `states`, the names it made) and the states; use it for every change so
  states stay in step. `choice.states === false` (stored as `states: []`)
  turns them off.
- `StateStyle.src` is read by `ImageRuntime` (player), `ImageCanvas` (start
  state), Save as Storyline (an asset per state picture) and Open
  Storyline (a `pic` state with its own `assetG`).
- The builder opens on the set in `localStorage['midline.characterSet']`.
  Suites that test Open Peeps set it to `openPeeps` first.

## Symbols (0.2.185-alpha)

Reusable objects, like Flash movie clips. Code: `src/engine/symbols.ts`,
`src/blocks/symbol/`, `src/editor/symbolNav.ts`, `SymbolBanner.tsx`.

- A **symbol** is a slide with `master: true, masterKind: 'symbol'`; it is
  edited on its own stage like a slide master. A **copy** is a block
  `type: 'symbol'` with `SymbolProps` (`symbolId`, `baseW`, `baseH`,
  `overrides[objectId].html|label|text` for its own words).
- `slideMasters` / `masterOf` skip any slide with a `masterKind`, so a
  symbol is never offered as a slide master. Code that lists masters must
  do the same.
- `resolveSymbols` runs first inside `resolveMasters`, so the player,
  checks, Test course and Save as Storyline only ever see a plain `group`.
  Child ids are `<copyId>__<objectId>`, trigger ids `<copyId>__<triggerId>`,
  remapped by exact id. Only the base layer is used; triggers touching the
  symbol's other layers are dropped. Nested copies expand to depth 6 with
  a cycle guard.
- Copies scale by `w / baseW`. `syncSymbolSizes` runs in `mutate` so copies
  keep their scale when the symbol's size changes.
- Deleting a symbol detaches every copy (`detachInstance`). `makeSymbol`
  moves the selection's own triggers into the symbol and points the host
  slide's other references at the copy.
- In the player, group children carry `data-child-id`, not `data-block-id`.
  A hidden state is opacity 0, which Playwright `isVisible` still counts as
  visible; compare computed opacity.
- Storyline has no symbols: each copy is saved as its objects. Confirmed
  in Storyline on 13 December ("Symbols - two copies.story" opens and works).

## Trigger engine

- **Events:** onClick, onDoubleClick, onHover, onMouseLeave, onSlideLoad,
  onTimelineStart, onTimelineEnd, onBlockEnters, onAnimationComplete,
  onCuePoint, onVariableChange, onStateAll, onKeyPress, onSubmit, onLayerShown
  (`Trigger.layerId`), onNext, onBack.
- **onNext / onBack replace the default navigation** when their conditions
  pass (`runtime.pressNav(dir)`, `hasNavTrigger(dir)`). That is how a custom
  Next works, the same as Storyline.
- **Actions:** show / hide / toggle layer and block, go to / next / previous /
  restart slide, set / adjust / reset variable, set state, set score, complete
  course, exit course, open / close lightbox, open URL, execute JavaScript,
  audio and timeline control, emphasis pulse, player button enable.
- Triggers can be disabled and carry conditions on variables, on a block's
  state, or on the quiz score (`Condition.score`, compared with a number). Graded
  questions can have a maximum number of attempts.
- **Leaving the slide ends the event (v6.52), as in Storyline.** `enterSlide`
  bumps `leaveEpoch` when the slide actually changes, and `exitCourse` bumps
  it too. `runTriggers` stops its action loop and skips its remaining
  triggers once the epoch moves. The new slide's onSlideLoad triggers still
  run (nested, with the new epoch). Restart slide re-enters the same slide,
  does not bump it, and later actions keep running. Next/Previous at the ends
  of the course move nowhere, so the event goes on. Go to slide aimed at the
  current slide does bump it (v6.56); Logic Guard (`staysPut`) skips Next on
  the last playable slide and Previous on the first only when no bank can move
  it (no bank, a one-slide bank, or a bank that draws all in order); Logic
  Guard skips Next on the last
  playable slide and Previous on the first.

## Storyline `.story` support

File menu: **Open Storyline (.story)** and **Save as Storyline (.story)**.
Both show a report listing anything that did not convert. The format rules
live in the `story-file-internals` and `story-file-writing` skills; read those
before touching `storyImport.ts` or `storyExport.ts`.

- **Import** reads slides, masters and layouts, theme colors and fonts, text,
  pictures, shapes, video and audio with captions, states, layers, timing and
  entrances, variables and triggers. Freeform pick questions keep their own
  shapes; form questions and the other freeform types become native quiz
  blocks (`nativeQuestion` in `storyImport.ts`); result slides keep their
  design and read `%Score%` and `%PassPercent%`. Unsupported triggers become
  an Execute JavaScript note plus a warning.
- **Export** starts from a blank project saved by Storyline
  (`storyShell.ts`) and writes slides, text, shapes, pictures, layers, notes,
  variables, triggers, backgrounds, and quiz blocks as freeform Pick One, Pick
  Many and Drag and Drop questions. Tabs become a button and a layer per
  panel.
- Audio, video (MP4, edits dropped with a note), fill-in and numeric entry,
  hotspot questions, result slides, sliders (with pictures, hover and
  disabled looks), dials (built-in, picture and shape), check boxes and
  radio buttons, tables, scrolling panels, groups (with alt text, button
  sets, states and their own motion paths), web objects and 3D models are
  written as Storyline's own objects. The save report names anything saved
  as an outlined box, a script or a note.
- Import also brings in characters (as their pose picture), web objects
  (packed folders kept), tables, starting states, cloud callouts, vector
  pictures and open freeform lines. Missing settings take Storyline's
  defaults, not 0.
- Outline widths: Storyline draws an outline `w` pixels wide; both
  directions use that number as is.
- Font sizes scale with slide width on both sides
  (`pt = px * 0.75 * 960 / slideWidth`).
- **Checked in real Storyline (Dec 2026)**, details in `story-file-internals`:
  - Motion paths: every Storyline kind imports (`storyPathShapes.ts`);
    export writes line, arc, circle, curve and freeform as native paths,
    loops as an OnAnimationComplete Move. `easingDir="none"` = even speed.
    Only lin, quad, cubic, quar, quin, bnce, sine and circ are valid easing
    codes; anything else makes the file corrupt.
  - Pick One answers, quiz choices and button sets carry `grpId="Pick One"`.
  - Object names go in `typeName` with `id="-1"`.
  - Score: Midline rounds, so it saves `roundUpScorePercent="true"`.
  - Actions Storyline lacks travel as Execute JavaScript (toggle visibility,
    text tests, set score); each was played in the published course.
  - 3D models save as a web object that talks to Storyline through
    variables (done variable, a command variable for views and spins).
  - Entrance and emphasis effects Storyline lacks play from an Execute
    JavaScript trigger (`storyAnimJs.ts`). Seeking re-runs it, so the rest
    pose is written into the script and a per-object token keeps one loop.
  - A round trip of 30 sample courses opens in Storyline; the notes left
    are real problems in the source files (deleted variables, missing
    slides, file actions with no file).
- Client `.story` files are real courses. Keep them out of the repo.
- A change to the export is not done until a person has opened the result in
  Storyline. Send a small ladder of test files and wait for the answer.

## Checking a Storyline change in real Storyline

Unit and browser tests only prove Midline agrees with itself. To prove
Storyline agrees:
1. Save a small test project as `.story` into the session scratch folder
   (a temporary `tests/e2e/zz-tmp-*.e2e.mjs` that sets the project and
   copies the download out works well; delete it before committing).
2. Run the real-open probe on a copy (`storyline-file-safety`): about 40 s,
   prints OPENED or CORRUPT, and closes only the Storyline it started. Do
   this for every new XML form; it catches values Storyline refuses.
3. To see it play, open the copy in Storyline (`Start-Process` on the
   file), Publish > Web: click the Web tab first (the dialog opens on
   Review 360, which uploads), set the folder to scratch every time, and
   close the copy by stopping the PIDs you started. Never save in
   Storyline and never open the user's own files except as scratch copies.
4. Read the published `html5/data/js/<slide>.js` (`globalProvideData('slide',
   '...')`, decode with unicode_escape) or serve the folder on 127.0.0.1 and
   drive the player in the built-in browser (`storyline-published-qa`).
   Compare numbers, not looks.
5. When a format is unknown and no local file has it, make the sample:
   a new, empty Storyline project saved only to scratch, with just the
   object in question. That is how scrolling panels and shape dials were
   learned.
Write findings to `_rt/storyline-findings-*.md` (git-ignored) and fold the
lasting ones into `story-file-internals`.

## Other import and publish

- **PPTX import** pulls real run colours and font families (including from
  paragraph-level `defRPr`) and embeds the deck's own fonts as `@font-face`
  data URLs.
- **Publish:** single HTML, SCORM 1.2, SCORM 2004 4th edition, xAPI, AICC
  (HACP, `src/tracking/aicc.ts`, course files from `aiccFiles` in
  `manifests.ts`; not yet run in a real LMS), a
  Storyline web object and a Rise code block, with compact resume data and a
  media compression check. Tracking adapters are in `src/tracking/`. SCORM was verified against an
  independent runtime and xAPI against a real LRS.
- **TTS:** Kokoro, with a voice preview and a calm model-download progress UI.

## Editor mechanics (verified, do not regress)

- Shift-click multi-select, marquee select, `Ctrl+G` / `Ctrl+Shift+G`,
  double-click into a shape inside a group.
- Groups are `type: 'group'` blocks; `groupId` is the old flag. Anything
  that asks "is this grouped?" must check both (Ungroup on the Arrange tab
  only checked `groupId` and stayed greyed out until 0.2.185).
- Timeline start-trim and end-trim handles; the left edge trims without moving
  the object.
- Real decoded audio waveforms on the canvas chip and the timeline bar.
- Layers panel: Alt+click the eye isolates a layer.
- Story view is a wrapping grid of real slide thumbnails.
- Text overflow defaults to hidden with an explicit "Scroll overflow" toggle.
- Colour pickers commit on close, not on every drag tick (Edge freezes
  otherwise).
- The course accent recolours the editor (`src/shared/accent.ts`).
- Preview has a Live values panel in debug mode.
- React's `e.stopPropagation()` on a pointer event also stops the native
  event, so a listener on `document` (three.js OrbitControls) never sees
  it. The 3D add-hotspot mode lets pointerup through for that reason.

## Editor themes (v6.46)

- `data-theme` on `<html>` is `dark` or `light`. The View tab sets System
  (default, follows the OS), Light or Dark; stored in `localStorage` as
  `midline.theme`. An editor setting only, never saved in a project.
- Light values live in `:root[data-theme="light"]`. **Chrome rules never use
  a literal color.** Need a new one? Add a token with a value in both themes
  (`--well`, `--text-soft`, `--border-hover`, `--stage-shadow` came from this).
- `shared/accent.ts` takes the theme. In light it darkens the course accent
  to 6.3:1 on white so it also passes on the tinted selection background.
- Preview and the Course settings player preview carry `dark-scope`, which
  repeats the dark tokens (and sets `color`) on that element. The player must
  look the way it publishes whatever the editor theme.
- Inter is bundled for the editor only (`src/editor/editor-font.css`, family
  `Midline UI`). Do not move it into `styles.css`: the player imports that
  file and published courses would carry the font.
- Labels are sentence case in the interface font. Mono is for code and
  readouts (timecodes, coordinates, counts) only.

## Authoring aids (v6.47 to v6.49)

- **Issues pill** (toolbar): `runChecks(project, 'web')` minus passes, shown
  while authoring. New checks go in `publish/checks.ts` so the pill and the
  Publish dialog stay one list. A fix button only when the fix is certain.
- **Trigger sentence**: `describeTrigger(trigger, slide, project)`. Names,
  never ids; no arrows or em dashes. A new event or action type needs a case
  there and a line in `tests/describe-trigger.test.ts`.
- **Save status** is `SaveState`: `saved`, `saving` or `error`. A failed
  autosave must show "Not saved", never "saved".
- **Command search** (Ctrl+K): commands are built in `CommandPalette.tsx`
  from the stores. A new ribbon command should get an entry there.
- **Find and replace** (Ctrl+H) and **Translate** (File menu, CSV and XLIFF
  1.2) work from `collectText`. A new block prop that holds learner text needs
  its key in `TEXT_KEYS`; code blocks, urls and ids stay out.
- `uiStore.tool` (`find`, `translate`, `palette`) opens those three dialogs.
- Preview sizes: Desktop, Tablet (820 by 1180), Phone.
- `ROADMAP.md` has the rest of the Xogogy and CourseForge review: inspector
  rework, Format tab, device toggles on the stage, cmi5, agent access, more
  question types.

## Why? panel and Logic Guard (v6.51)

Both ideas came from CourseCraft (github.com/ad1-kamath/coursecraft, Rust,
MIT/Apache-2.0); the code is Midline's own.

- **Why? log** lives in the runtime and is off unless `runtime.enableWhy()`
  is called (Preview's `debug` Player does). `runTriggers` records a
  `WhyStep` per trigger (`ran`, `off`, `conditions` with each failed
  condition's index and the value it saw, and `left` for triggers dropped
  because an earlier one left the slide; shown as Skipped). Entry points that start an event:
  `clickBlock`, `doubleClickBlock`, `keyPress`, `submit`, `pressNav`. Nested
  triggers land in the same event. A new learner entry point needs a
  `whyBegin` / `whyEnd` pair.
- The Player finds clicks that never reach a trigger (disabled block, or
  under a modal layer, whose layers are `inert` and skipped by hit testing)
  by rect, in `onPointerDownCapture` on the stage, and calls
  `runtime.noteBlockedClick`.
- `src/runtime/WhyPanel.tsx` renders it; `describeCondition` is exported
  from `describeTrigger.ts` for it. Open trigger uses the Player's
  `onOpenTrigger` prop, which `PreviewModal` in `App.tsx` wires to close
  Preview and focus the trigger.
- **Logic Guard** is `src/engine/logicGuard.ts`, fed into `runChecks` as
  warnings: any action after a jump in the same trigger (goToSlide,
  nextSlide, prevSlide, exitCourse; not restartSlide), layer never shown,
  modal layer with no way out, variable read but never set, two plain triggers on one key,
  Enter/Space key trigger on a slide with buttons. Author JavaScript that
  names the layer or variable suppresses a finding. Block-written variables
  (`<prefix>_<blockId>_<value|correct|done>`) count as set.
- **Still to take from CourseCraft** (ROADMAP.md lists them): an LMS panel
  in Preview, a course autopilot (self-QA that plays the course, passing,
  failing and resuming), resume data keyed by stable slide ids, safer saves
  with version history, web objects locked down by default, and a written
  runtime spec like their `docs/spec/triggers.md`.
- **Open Storyline gaps their notes exposed:** `zOrder` within groups is
  ignored (stacking can come in wrong), colour shade suffixes (`accent1,07`)
  and `#RRGGBB,AA` alpha are dropped, `Exactly` line spacing is not read, EMF
  pictures and freeform vector geometry are not converted. Details in
  story-file-internals.

## Test course, course report, Preview dock (v6.53 to v6.54)

- **Test course** (`src/engine/autopilot.ts`, Publish dialog section) plays the
  course on a fresh `Runtime` twice, every answer right and every answer wrong:
  `timelineStarted`, answers graded blocks with `reportInteraction` plus their
  block variable (`mcVariableName` etc.), clicks the trigger that marks a
  freeform slide right or wrong, `submit`, `timelineEnded`, autoAdvance, then
  Next (`pressNav` then `neighborSlideId`), then clicks objects whose onClick
  leads on (jumps first), each once per slide. Reports stuck, loop (a slide
  visited 7 times or 600 steps), completion problems, resume round trip
  (`exportResume` / `restoreState`: same slide, same score), SCORM 1.2 suspend
  size, and unreached slides (skipped when an unlocked course menu is shown;
  judged against each run's own bank draw). It is a model: no media, no author
  JS, so code-only navigation reads as stuck.
- **Course report** (`src/publish/courseReport.ts` pure builder,
  `src/editor/CourseReport.tsx`, `uiStore` tool `'report'`, Report button in
  `Toolbar.tsx`, Ctrl+K "Course report"): `runChecks` + Test course in buckets
  fix / check / ok, by issue or by slide, search, Markdown / JSON / copy.
  Checks with `items` become one finding per object. `unreachableSlides` is
  exported from `checks.ts` so Test course doesn't repeat it. Layout from
  Xogogy's report. It reruns Test course whenever the project changes while
  open; watch that on very large courses.
- **Preview dock**: Live values and Why? render in `<aside class="player-dock">`
  after `<main>` inside `.player-body`, so the stage's ResizeObserver rescales
  it; on `.phone` the dock floats. `debugPanel` state ('values' | 'why')
  keeps one open at a time.
- Test course only does what a learner can (v6.56): Submit only when shown
  and enabled (course setting, slide `nav.submit`, `isPlayerButtonEnabled`),
  and only blocks on layers at or above the topmost visible modal layer
  (same rule as `Player.tsx`'s inert layers).
- **Player live preview** (v6.55): Course settings > Player renders its
  buttons with the player's own `player-chrome-btn` and `btnfx-*` classes so
  hover and emphasis really play; "Try it in Preview" opens Preview.

## Inspector (v6.57)

- `src/editor/InspectPanel.tsx` is the Inspect tab: Object / Slide / Course
  switcher (`uiStore.inspectScope`), header (name, type, layer, lock),
  "Find a setting", body, and course counts at the foot (`courseStats` in
  `courseReport.ts`). `useInspectFollowsSelection` (called in `App`) moves
  to Object on select and back to Slide on clear; Course stays put.
- `Section` reads the `SettingFilter` context: a section whose title,
  summary or `keywords` miss the query hides; a match opens. **Any new
  inspector setting goes in a `Section` with keywords**, or the filter
  can't reach it. Effects and Animate are not in Sections yet.
- Slide settings (`SlideProperties`) are Sections now; the slide title row
  moved to the header. `BlockPanel` sub-tabs show counts from
  `blockTabCounts` (shadow, reflection, state styles, emphasis; animIn/Out,
  stacks, motion).
- Course cards open where each setting lives: Completion and reporting
  dispatches `midline:publish`; Player/Theme/Banks/Resources call
  `setCourseSettings`; Variables switches the right tab; Course report sets
  tool `'report'`.
- Accessible names must not clash with the ribbon: it already has a button
  named "Course", so the switcher buttons are labelled "Inspect course" etc.
  Existing suites use `getByRole('button', { name: 'Course', exact: true })`.
- Emphasis is set on the Animate tab, so `blockTabCounts` counts it there.

## Triggers tab scope (0.2.2-alpha)

- `uiStore.triggerScope` ('slide' | 'object') and `triggerGroup`. This
  object needs a selected block on the slide; it shows the block's own
  triggers and, in a second group, ones that act on it (`touches`: actions
  with its `blockId` or SELF, conditions on it, `watchBlockIds`, and
  show/hide of the layer it sits on). Add starts on that block.
- Group by object: blocks in slide order, deleted-object group, then
  "Slide and player". Grouped rows render as a tree (`tp-tree-when`,
  `tp-tree-act`). `renderCard(t)` takes the run-order index from
  `slide.triggers.indexOf(t)`; move up/down is off unless whole slide and
  ungrouped (`canReorder`).

## Tests and checks

- `npm test` runs the unit files in `tests/*.test.ts` through
  `scripts/run-tests.mjs`.
- `npm run test:e2e` builds, then runs the Playwright suites in
  `tests/e2e/*.e2e.mjs` through `scripts/run-e2e.mjs`. Pass a name to run one:
  `node scripts/run-e2e.mjs story-export`. The name is a substring match, so
  give a new suite a name no other suite contains (`inspector` also ran
  `preview-inspector`). Suites include axe accessibility checks. A pulsing
  or animated button needs `hover({ force: true })`.
- `tests/css-tokens.test.ts` fails on literal font sizes, border radii or
  overlay z-indexes in chrome rules. Use the design tokens.
- `scripts/capture-screens.mjs` regenerates the screenshots (dark into
  `docs/design/screens`; `SCREENS_THEME=light` into `docs/design/screens-light`).
- `editorPage(browser, viewport, theme)` in the e2e harness pins the theme
  (default `dark`). A new editor surface gets an axe check in
  `light-theme.e2e.mjs` as well.
- `npm ci` needs `--onnxruntime-node-install-cuda=skip` in a sandbox with no
  access to the CUDA download.
- The desktop device shell (Linux VM) can run `npm test` and the build but
  not Chromium (missing system libraries). Run `npm run test:e2e` in the
  cloud container, which has Chrome and can `npx playwright install chromium`.
- Run the suites before calling anything done.
- On Windows, the runners resolve paths with `fileURLToPath` (a `URL`
  pathname gave `C:\C:\...`). Playwright's Chromium installs with
  `npx playwright install chromium`.
- A temporary suite named `tests/e2e/zz-tmp-*.e2e.mjs` is handy for saving a
  test `.story` from a project (`__forgeStore.getState().setProject(p)`,
  File > Save as Storyline, read the download). Delete it before committing.
- Never commit `dist/three-engine.js` when its only change is line endings
  (`git checkout -- dist/three-engine.js` after a build).
- Prove a fix with its test: stash `src`, run the new test and see it fail,
  pop, see it pass.
- After the Preview dock (v6.53) resizes the stage, a position-based click
  in a suite can miss; click by `[data-block-id]` and wait a beat after
  opening a panel.
- e2e suites run against `dist/`, so `npm run build` after every source
  change before running one.
- A file input that clears itself (`e.target.value = ''`) must copy
  `e.target.files` with `Array.from` first: the FileList is live and
  empties. Taking `files[0]` first is fine.
- Reduce motion: `setReducedMotion` / `motionReduced` in
  `blocks/emphasis.ts` (set by the Player). Emphasis loops, Play motion
  path and `blockStateAt(..., reduced)` all honour it; new GSAP effects in
  the player must too.
- Playwright can feed a `webkitdirectory` input a folder path with
  `setInputFiles(dir)`. It does not see `sendBeacon` calls from a closing
  page; stub `navigator.sendBeacon` and dispatch `pagehide` instead.

## Conventions

- ASCII-only comments; no em dashes in any narration text the tool emits.
- Surgical changes; discuss ambiguous scope first; never touch a part marked
  done.
- Develop on a branch and fast-forward `main` once a batch is confirmed.
  GitHub Pages deploys from `main`.
- Every release gets a `CHANGELOG.md` entry and a `package.json` bump.
- **PR and release text**: GitHub's editor auto-continues markdown lists
  while typing, so typed bullets come out as "- - ". Set the textarea with
  Chrome `form_input` instead of typing. Mark releases as Pre-release.
- **Shipping from a cloud session** (no push credentials there): build and
  test in the cloud clone, `git format-patch -1`, copy the patch into the
  connected local clone's working folder (not `.git`, which remote tools refuse),
  move it out, `git am` with `-c user.name=Claude -c user.email=noreply@anthropic.com`
  (the device shell has no git identity; git also needs delete permission on
  the folder for its lock files). A branch made with `git checkout -b x
  origin/main` tracks `origin/main`, so GitHub Desktop offers "Push
  origin/main": run `git branch --unset-upstream` first, then Publish branch
  in GitHub Desktop and open the PR in Nathan's Chrome (signed in; the
  built-in browser is not). Stack dependent batches as PRs against the
  previous branch.
- **Merging a stack**: merge the bottom PR (default merge commit), then on
  the next PR use Edit title > base branch > main > Change base, and merge
  it; repeat. Deleting the merged branch to make GitHub retarget is refused
  by the permission check, so retarget by hand and leave branch cleanup to
  Nathan. The container clone can `git fetch origin` to start the next
  branch from the merged main.
- This skill is the shared source of truth between sessions; update it when
  the architecture changes.