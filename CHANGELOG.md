# Changelog

Release notes for every version of Midline (formerly eLearnForge), newest at
the bottom. Up to v6.57 these were internal build numbers. From then on,
releases use semantic versioning: v6.57 is **Alpha 0.2** (`0.2.0-alpha`),
each release after it bumps the last number (`0.2.1-alpha` ...), and beta
starts at `0.3.0-beta.1` (see ROADMAP.md). The
short project overview is in [README.md](README.md); planned work is in
[ROADMAP.md](ROADMAP.md) and the November 2026 review is in [AUDIT.md](AUDIT.md).

# v1

Hybrid Rise/Storyline browser authoring tool. React + TypeScript + Vite + Zustand.

## Run
    npm install
    npm run dev        # editor at localhost:5173, player at /player.html
    npm run build      # production build to dist/ (both entries)

The build produces exactly two self-contained files in dist/:
index.html (editor) and player.html (runtime). All JS and CSS are inlined
via vite-plugin-singlefile, so there are no module fetches, no MIME-type
dependence on the server, and no assets folder. Drop them in any folder on
any host, or open them straight from disk via file://. The two builds run
back to back, switched by the FORGE_ENTRY env var (see package.json).

## Architecture decisions (resolved open questions)
1. **Undo/redo** - snapshot history behind a single `record()` gate in the store.
   Gestures (drag, resize, arrow nudge) record once at the start, then mutate
   silently, so a whole drag is one undo step. Cap 100 snapshots.
2. **Property panels** - hand-built per block, sharing field primitives from
   `src/editor/fields.tsx`. Schema-driven forms stay a v2 door: the
   `BlockDefinition` registry already isolates each block's three renderers.
3. **Persistence** - IndexedDB autosave (debounced 800ms, single `current`
   key) plus explicit JSON export/import for portability and versioning.

## Schema clarifications
- Triggers live on the **Slide**. Variables live on the **Project**.
- `layers[0]` is the base layer: always visible, cannot be deleted.
- MC blocks auto-create a boolean variable `mc_{blockId}_correct` on insert.

## Key paths
- `src/schema/`      types + factories + demo project
- `src/state/`       Zustand project store, IndexedDB persistence, UI store
- `src/engine/`      runtime trigger engine (framework-free, depth cap 25)
- `src/blocks/`      one folder per block: Canvas / Properties / Runtime
- `src/editor/`      canvas, panels, toolbar, app shell
- `src/runtime/`     standalone player (player.html entry)

## Layer hit-testing note
Layer wrappers are transparent full-stage divs stacked in order. They are
`pointer-events: none` with blocks re-enabling `pointer-events: auto`,
otherwise the topmost layer masks every block underneath it. This applies
to both the editor stage and the runtime player. Keep this invariant if
you add new layer chrome.


# v2

## Publish targets
The Publish button in the toolbar packages the current project client-side
(no server involved):
- Web: one self-contained HTML file. Resumes via localStorage.
- SCORM 1.2: zip with imsmanifest.xml. Reports lesson_location per slide,
  cmi.interactions for question answers, score, lesson_status, and resumes
  via suspend_data (kept under the 4096-char cap: position + non-default
  variables only). Verified against a scripted LMS harness and the
  natestoker.com scorm-viewer.
- SCORM 2004 4th Edition: same reporting with 2004 vocabulary
  (completion_status/success_status, scaled score, cmi.location).
- xAPI / Tin Can: zip with tincan.xml. Sends initialized / experienced /
  answered / scored / completed statements to the LRS given in the launch
  query string (endpoint, auth, actor, activity_id, registration).
- Storyline web object: zip with index.html, storyline-bridge.js (paste
  into an Execute JavaScript trigger; pushes results into Storyline
  variables via SetVar), and a README with setup steps.

## Tracking architecture
src/tracking/adapter.ts defines the semantic event interface
(slideViewed, interaction, scored, completed). The runtime engine emits
those and knows nothing about protocols; each target is one adapter file.
Events fired before the adapter subscribes (the first slide enters during
construction) are buffered and flushed, and the adapter initializes before
subscribing so a baseline 'incomplete' can never overwrite a buffered
'completed'.

## Completion model
project.completion.mode: 'allSlides' (default; complete when every slide
has been viewed) or 'explicit' (only the Complete course trigger action
completes). Set it in the Publish dialog.

## New in the trigger engine
Condition operators: =, not =, >, <, >=, <=, contains (offered per
variable type). New actions: Adjust variable by, Complete course,
Set score. Legacy v1 conditions ({ equals }) still evaluate.

## New blocks
Button, Hotspot (invisible click region, optional pulse hint), Shape,
Video, Audio, Text entry (writes txt_{blockId}_value as the learner
types). Media uploads embed as data URLs and travel inside the published
file; keep them small or host and paste a URL.

## Runtime hit-testing invariants
Two rules keep stacked content clickable; preserve both:
1. Layer wrappers are pointer-events none; blocks re-enable auto (editor
   and player).
2. Player block wrappers are pointer-events none unless the block is a
   click-trigger source; native controls (button/input/video/...) inside
   any block re-enable themselves.

## Build
Player builds first, then the editor bakes dist/player.html in as a
string (virtual:player-html) so publishing works entirely offline from
the single editor file. Publishing from npm run dev is disabled; publish
from the built dist/index.html.


# v3

## Timeline + GSAP animation
Add a timeline to a slide in the slide properties (select nothing on the
canvas). The slide gains a clock, play/pause/seek controls, and a
Storyline-style bar strip under the canvas (drag bars to move, drag the
right edge to trim; one undo step per gesture). Blocks get Timing in
Properties: start/end plus animate-in/out presets (fade, slide, zoom)
with GSAP eases. Rendering is stateless - every block's visual state is a
pure function of t (gsap.parseEase supplies the curves), so scrubbing in
either direction is always safe. New trigger event: When the timeline
ends. Optional auto-advance to the next slide.

## Narration audio
Set narration on the slide timeline. The audio IS the clock: t reads
audio.currentTime, seeking the bar seeks the audio, and the audio's real
length overrides the configured duration once metadata loads. Autoplay
rejection falls back to the rAF clock so visuals never stall.

## Code block (Rise-style, both directions)
The Code block takes HTML, CSS (auto-scoped to the block), and JS. JS
runs at runtime only (never on the authoring canvas), IIFE-wrapped, with
`root` (the block element), `gsap`, and `forge` in scope:
setVariable/getVariable/onVariableChange/complete/goToSlide. That makes
custom code a first-class trigger citizen: code sets a variable, triggers
react.

## Rise 360 publish target
Packages course.html plus rise-code-block.html: an iframe snippet for a
Rise Code Block with a postMessage completion bridge (course 'completed'
-> BLOCK_COMPLETED to the Rise page). Host the course file, replace
COURSE_URL, paste the snippet. The course file uses the same message
contract as the Storyline web object, so one hosted file serves both.

## Player navigation
Built-in prev/next slide buttons in the HUD whenever a course has more
than one slide.

## PPTX import
Import PPTX in the toolbar converts a PowerPoint into an editable
project: text boxes -> text blocks (size/position from EMU/9525, first
run's font size), pictures -> image blocks (embedded as data URLs),
speaker notes -> slide notes (shown in slide properties), slide size from
sldSz, one level of group offset flattening. Namespace-aware parsing;
slide files sorted numerically. Known gap, by design: shapes that inherit
geometry from layout/master placeholders land with defaults - this is an
editable starting point, not a fidelity renderer.


# v4

## Timeline shows the whole slide
The timeline strip now groups rows by layer and shows every block: timed
blocks as accent bars, untimed blocks as muted full-width bars. Dragging
or trimming an untimed bar promotes it onto the timeline in one undo step.

## Speaker notes narration (TTS)
Slide notes are editable in slide properties. With a timeline, enable
"Narrate speaker notes" and pick a browser voice and rate. Patterns from
the PPTX Narrator work apply: duration is estimated at 14.5 chars/sec x
rate, an epoch guard invalidates stale utterances, speak() is deferred
50ms after cancel() (Chrome drops it otherwise), and seeking restarts
speech from the proportional character offset snapped to a word start.
The rAF clock stays authoritative; the utterance ending snaps it forward.

## PPTX import, round two
- Placeholder inheritance: shapes without a local xfrm resolve their
  geometry from the slideLayout's matching placeholder (type|idx).
- Preset shapes import as shape blocks: prstGeom mapped to 16 kinds, fill
  and line color/width read from spPr. Text inside a filled shape becomes
  a centered text block stacked on it.
- mc:AlternateContent walks the Fallback branch; graphicFrame
  (tables/charts/SmartArt) is skipped with a warning.
- Text color and bold come through on first runs.

## Editor
- Insert is a grouped dropdown menu (Basics / Media / Interactive).
- Preview slide button previews from the currently selected slide.
- Color properties use a swatch picker + hex field (shape fill/border,
  text color). Text gains color and bold.
- 16 shape presets rendered as stretch-to-fit SVG (PowerPoint scaling
  model), non-scaling strokes.
- Reordering: layers move up/down (base stays pinned), blocks get To
  back / Back / Fwd / To front (DOM order is stacking order), slides
  already reorder in their panel.


# v4.1

## Colors
- Course theme accent (slide properties, Course theme): new shapes and
  buttons take this color instead of the built-in mint. Buttons gained
  fill and text color with automatic contrast when unset.
- PPTX import now resolves PowerPoint THEME colors: schemeClr references
  look up clrScheme in ppt/theme/theme1.xml (with tx/bg aliasing and
  lumMod/lumOff tints approximated in linear RGB), and shapes without an
  explicit fill fall back to their style fillRef/lnRef. This is why
  imports previously looked uniformly green - most real decks color by
  theme reference, not literal srgbClr.

## Editor
- Snap is a toggle in the canvas meta bar; holding Alt inverts whichever
  mode is active for one gesture.
- The stage clips: anything past the edges is hidden in the editor and
  the player alike, so authoring matches what learners see.
- File pickers are a click-anywhere browse area plus a URL field.
- Animate is its own right-panel tab (timing + entrance/exit animation
  moved out of Properties). The timeline strip continues to show every
  layer and block on the slide.


# v4.2

## Layout
The timeline strip sits below the stage (canvas over strip in a column),
where a timeline belongs.

## Voice
- PPTX import: slides with speaker notes arrive narrating - a timeline is
  created with TTS from the notes and auto-advance on, the Narrator
  behavior. Swap in recorded audio or disable per slide.
- Native recording: Record narration (mic) in slide timeline properties
  captures via MediaRecorder (webm/opus), embeds as a data URL, sets the
  slide duration to the take length, and replaces TTS. The audio block's
  properties have the same recorder for effects and clips.

## Audio on the timeline
Audio (and video) blocks with timing behave as tracks: TimedMedia
reconciles each element against the slide clock every tick - starts at
the bar's start, follows seeks within a 0.3s drift tolerance, pauses with
the transport, stops past the bar's end. Timed audio hides its own
controls at runtime; the slide transport is the transport.


# v5

## Trigger events
New events: When an object enters the frame (its timeline bar starts),
When an animation completes (its animate-in finishes), When the state of
all of... (every checked block reaches a chosen state), and When Submit
is pressed. Crossing detection runs in the player clock tick (forward
motion only; scrubbing back re-arms).

## Block states
Shape, button, image, text, and hotspot blocks support per-state visual
overrides (fill/border/text/opacity): Hover, Down, Selected, Visited,
Disabled. Defining a state switches its behavior on - Selected toggles on
click, Visited marks after the first click, hover/down follow the
pointer, Disabled and Hidden are set by the new Set block state trigger
action. Interactive blocks are keyboard accessible: tabbable, Enter/Space
clicks, visible focus outline.

## Player chrome
Project-level Player settings (slide properties > Player): Back / Next /
Submit with editable labels and show toggles, a Menu button opening a
slide-list drawer, and learner voice controls. Triggers can gate Next,
Back, and Submit per slide via the Enable/disable player button action
(state resets each slide visit). Submit fires the onSubmit event.

## Learner voice controls (the Narrator model)
On TTS-narrated slides the player shows a voice select and rate slider -
the exact treatment from the PPTX-to-SCORM app: English voices sorted
Neural > Google > Microsoft with cleaned display names, changes apply
mid-utterance by restarting from the current position, choices persist in
localStorage. Hide them with the Player setting.

## Resizable panels
Drag the dividers to resize the left sidebar, right sidebar, and the
timeline strip; sizes persist. (This flushed out a layout bug: the
workspace was a fixed 3-column grid that the splitter children broke -
it is flexbox now.)


# v5.1

## Layer renaming
Every layer now has a rename button (pencil) in its row, and double-click
on the name still works. The base layer can be renamed too - its behavior
stays fixed (always visible, not deletable) but the name is just a label.
Enter or blur commits; Escape cancels without saving.


# v5.2

## Bake TTS voices to audio files
Slide properties > Bake narration to a file: choose a system voice and
rate, pick WAV or MP3, Preview aloud, then Bake. The result can be
downloaded, set as the slide's narration (drives the clock), or dropped
onto the timeline as a placed audio block.

Why it works the way it does: browsers do not let Web Audio tap
speechSynthesis output, so the only pure-browser way to capture a system
voice is to record this tab's own audio (getDisplayMedia) while the voice
speaks - the picker asks you to choose "This Tab" and enable "Also share
tab audio." The captured audio is decoded, silence-trimmed at both ends,
and encoded to WAV (from-scratch PCM writer) or MP3 (pure-JS encoder).
Baking needs the editor served over https or localhost (a secure
context), not a file:// page. The baked file embeds in the course like
any other audio and never needs the learner's browser to have the voice.


# v5.3

## Baking uses real in-browser synthesis (fixed)
The tab-audio capture approach is gone - it could not reliably capture
system voices (silent on many setups, impossible on Mac). Baking now
SYNTHESIZES the waveform in the browser with Kokoro-82M (ONNX/WASM),
loaded from a CDN on first use (~86MB, then cached). Pick a voice and
WAV/MP3, Bake, then Download / Set as narration / Add to timeline. No
screen-share prompt, same result on every OS, baked file embeds in the
course.

## Player chrome no longer clipped
The player is a proper column now: the stage scales in its own area and
the transport, title, and Back/Next/Submit/hamburger live in a chrome bar
below it. Previously the chrome was absolutely positioned inside the
scaled stage and got cut off at the edges.

## Name objects
Every block has a Name field (top of its properties); the name shows on
its timeline bar and in trigger pickers/checklists.

## Timeline length + hamburger menu
The timeline strip header has an editable length field (disabled when a
narration file/voice drives the clock). The player Menu is a top-left
hamburger opening a full-height, high-contrast slide-list drawer.

## Save / Load
Export and Import are now labeled Save and Load.

## Align
Block properties gained Align: to the stage or (Shift-click 2+ blocks) to
each other - left/center/right, top/middle/bottom - plus Distribute
H/V for 3+ blocks.


# v5.4

## Player chrome rebuilt (no more clipping)
The player is a column: the stage scales in its own area with a proper
chrome bar beneath it holding transport, title, and Back/Next/Submit. The
old absolutely-positioned chrome that got cut off at the stage edges is
gone.

## Align to stage or to each other
Block properties gained Align: to the stage, or (Shift-click 2+ blocks on
the canvas) to each other - left/center/right, top/middle/bottom - plus
Distribute H/V for 3+ blocks. Shift-click builds a multi-selection shown
with a dashed ring.

## Timeline: animation ramps, z-order rows, snap toggle
- Each bar shows draggable animate-in and animate-out ramps at its ends
  (Storyline-style); drag the ramp handle to set the duration.
- Rows are ordered by stacking (top of the z-order first) and each has
  up/down buttons to move the block forward/backward - reordering z-index
  straight from the timeline.
- Snapping to a 0.1s grid is a toggle in the timeline header.

## Screen readers
Every block has a Screen readers setting: Auto (exposed only if it
carries text/alt - the default, so decorative shapes are hidden),
Always include, or Always exclude, plus an optional screen-reader label.
Applied as aria-hidden / aria-label in the player.

## Google Fonts + rich text
- Text blocks pick from a curated Google Fonts list; the font loads on
  demand and is embedded in published courses via a <link>.
- Double-clicking a text block shows a formatting toolbar (bold, italic,
  underline, lists, alignment, link, clear).

## GSAP animations in more places
- Text entrances: Fade in, Blur in, Typewriter, Words rise, Letters rise
  (per text block, plays when it enters the frame).
- Looping emphasis per block: Pulse, Bounce, Float, Shake.
- Slide transitions between slides: Fade, Slide, Zoom (course setting).


# v5.5

## Fixes for reported issues
- Text boxes that overflow now show a scrollbar instead of clipping.
- Timeline animation ramps moved to a thin strip of diamond handles along
  the bar's top edge, so the bar body (and its start) stays easy to grab
  and drag - the ramp handles no longer block the beginning.
- The timeline length control is clearly labeled "Length (s)" in the strip
  header; type a number to set how long the slide runs (disabled only when
  a narration file/voice drives the clock).
- Multi-select: Shift-click blocks on the canvas to select several (dashed
  ring), then Align > "To each other". The align panel spells this out.
- Cut / copy / paste blocks across layers and slides: Ctrl/Cmd+X / C / V,
  or the Clipboard buttons in a block's properties. Paste drops onto the
  currently selected layer, so moving a block from the base layer to
  another layer or slide is: copy, select the target, paste. Ctrl/Cmd+D
  duplicates in place.

## The two real animation bugs, fixed
- Emphasis (pulse/bounce/float/shake) now fires reliably, including on
  blocks that are also on the timeline. The cause was React rewriting the
  block's transform every frame and wiping GSAP's; emphasis now runs on a
  separate inner layer GSAP owns outright, so the two never conflict.
- The seekbar now reverses text animations (typewriter, words/letters
  rise, fade, blur) when you scrub. They were fire-once GSAP tweens;
  they're now a stateless function of timeline position, recomputed every
  frame like the rest of the timeline - scrub either direction and they
  track exactly.


# v5.6

## Reported fixes
- Timeline bar is easy to grab from the start now: the animate-in/out ramp
  handles sit on a strip ABOVE the bar (small diamonds), so the entire bar
  body - including its left edge - drags the block's start time. The ramp
  diamonds only adjust the animation lengths.
- Set-length indicator: when a slide's content runs longer than the length
  you set, a dashed red marker shows your set length and the region beyond
  it is shaded, so it's obvious the slide runs longer than the number.
- Paste is now paste-in-place (same coordinates). Ctrl/Cmd+D duplicates
  with a small offset when you want an offset copy.
- Selecting more than one block now defaults Align to "To each other"
  instead of the stage (either chip still overrides).
- Typewriter (and letters-rise) keep their spaces. Space characters stay
  real text nodes instead of collapsing inline-block spans, which is what
  was eating them.

## GSAP animations for every block, not just text
Entrance/exit animations and looping emphasis were already available to
every block type through the Animate tab and timeline - shapes, images,
buttons, all of them - but the shared set was thin and text had the only
"special" effects, which made it look text-only. This release:
- Expands the shared entrance/exit set with GSAP-driven Spin in, Flip
  (horizontal/vertical), Bounce in, Wipe up, Pop + rotate, and Zoom out,
  on top of the existing Fade/Slide/Zoom. All are stateless functions of
  timeline position, so the seekbar reverses them for any block.
- Surfaces Emphasis (Pulse/Bounce/Float/Shake) in the Animate tab for
  every block, next to entrance/exit, so all animation lives in one place.
The genuinely text-only effects are Typewriter and Words/Letters rise,
which don't have a meaningful equivalent for a shape or image.


# v5.7

## Audio is a first-class timeline object
Audio no longer has a confusing split personality. Previously "Set as
narration" hid the audio inside the slide's settings (invisible, not
manipulable) while "Add to timeline" made a real block - two ways to do
almost the same thing. Now:
- Audio always lives on the timeline as a normal block. It shows a clear
  chip on the canvas (speaker + label + waveform) and a labeled bar on the
  timeline you can move, trim, reorder, and attach triggers to.
- On the timeline it autoplays when its bar is reached, follows the
  seekbar, and pauses with the slide - exactly like any other timed
  object, via the same media-sync the player already used.
- The bake panel's buttons are now "Add to timeline" (a normal, visible,
  controllable audio block) and "Add as narration" (the same kind of
  block, just flagged hidden-in-player and set to drive the slide length).
  Narration is now just a role a block can have, not a separate hidden
  mechanism.
- Audio properties gained a Label field and a "Hidden in player
  (narration track)" toggle, so you can turn any clip into narration or
  back without re-baking, and the timed-audio hint explains the autoplay
  behavior.


# v5.8 (release candidate)

## Timeline: trim the start like the end
Each bar now has a start handle on its left edge that mirrors the end
handle: drag it to change when the object starts WITHOUT moving the whole
bar (it trims from the front, leaving the end anchored). The bar body
still drags to move the whole thing.

## Audio waveforms
Audio clips now show their REAL decoded waveform - on the canvas chip and
along the timeline bar - so you can line up visuals to the sound. Decoding
happens once per clip and is cached.

## Grab and move multiple objects
- Shift-click several blocks, then drag any one of them and they all move
  together.
- Drag on empty canvas to rubber-band (marquee) select everything the box
  touches; Shift starts an additive marquee that adds to the current
  selection.

## More animation
- New looping emphasis options: Heartbeat, Wobble, Tada, Glow (on top of
  Pulse, Bounce, Float, Shake) - available for every block in the Animate
  tab.
- Entrance/exit set already includes Spin, Flip (H/V), Bounce in, Wipe up,
  Pop + rotate, Zoom out for every block.

## More triggers
- New events: When block is hovered, When block is double-clicked.
- New actions: Play audio, Pause audio, Pulse / emphasize a block, Pause
  the timeline, Resume the timeline, and Jump the timeline to a time.
  These let you wire up things like "hover a hotspot to make a hint bounce"
  or "click to start narration," and give you an explicit way to fire
  emphasis on demand.

## Polish
Independent panel scrolling, clearer handles, and consistent selection
behavior across drag, marquee, and clipboard.


# v5.9

## PowerPoint import: its colors AND its fonts
- Imported text now keeps the deck's real run color (including theme colors
  and paragraph-level defaults, which some exporters use), not a default.
- The font family each text run uses is imported and applied.
- If the PowerPoint embeds its fonts, those font files travel with the
  project as @font-face and render in the editor, the player, and published
  courses - so the deck's own typeface shows even when it isn't a Google
  font.

## Vertical text align
Text blocks gained Top / Middle / Bottom vertical alignment.

## Object grouping
Select two or more blocks and Group them (Ctrl/Cmd+G); clicking any member
selects and moves the whole group. Ungroup with Ctrl/Cmd+Shift+G or the
button.

## Color picker no longer freezes (Edge fix)
The color control now commits once when the picker closes instead of on
every drag tick, which is what could lock the native picker open on Edge
and force a hard close. Live preview still updates as you drag.

## Voice preview + calmer model download
- A "Preview voice" button synthesizes a short sample so you can hear a
  voice before baking a whole slide.
- The one-time voice-model download now shows a clear progress bar and a
  "Download voice model" button so it never looks like a freeze, and a note
  that you can keep working while it loads.

## Scrollbar sensitivity
Text no longer shows a scrollbar the moment it's a pixel too tall. It hides
overflow by default; a "Scroll overflow" toggle turns on a scrollbar for
boxes that intentionally hold long, scrollable text.

## More interactivity: Matching
A new Matching (mix-and-match) interaction: author prompt/answer pairs,
learners connect them, and it scores on Check with feedback and retry.

## Menu revamp + player options
- The toolbar buttons now have icons; the redundant "Play in tab" is gone
  (Preview covers it).
- Player options: show/hide the menu, LOCK the menu to view-only (no
  jumping ahead to unvisited slides), a course progress bar, a player
  accent color, light/dark/minimal chrome, and button shape (rounded/pill/
  square) and style (solid/outline).

## Panels: collapse and resize
Each panel (slides+layers, properties, timeline) can be collapsed to a thin
rail and reopened, on top of the existing drag-to-resize splitters - so you
can reclaim space when you need the canvas.


# v6.0

## Image clipping to shapes + a pen tool for custom shapes
This is the big one, built on the same custom-geometry approach used in Layer
Lift and the PPTX Narrator renderer.

**Clip an image to a shape.** Select an image and pick a shape from "Clip to
shape" (star, hexagon, diamond, arrows, chevron, and the rest). The image is
masked to that shape via a real CSS clip-path, so it scales cleanly with the
block and renders identically in the editor, the player, and published
courses.

**Pen tool for a custom clip mask.** Click "Draw custom clip" on an image to
open the pen editor. The image shows underneath at reduced opacity so you can
trace it. Click to drop nodes, drag a node to move it, double-click a node to
remove it. Apply and the image is clipped to your custom polygon - odd
shapes, silhouettes, cut-outs, whatever you draw.

**Pen tool for custom shapes.** The same editor works on a shape block: draw
any polygon and it becomes the shape's geometry, replacing the preset. It
fills, takes a border, animates, and clips just like the built-in shapes.

Custom points live in the same 0..100 coordinate space as the preset
geometry, so a drawn shape or clip stretches with its block the way
PowerPoint geometry does.


# v6.1

## One color picker, crash fixed at the root
The color field is back to a single implementation: the browser's native
swatch popup (with its built-in eyedropper) plus a hex field. The crash
that motivated the extra custom eyedropper button was diagnosed and fixed:
React's synthetic onChange on <input type="color"> is an alias for the
'input' event, so every tick of an eyedropper drag was committing a
full-project undo snapshot (two deep clones of a document that embeds
data-URL media) - a render/clone storm that froze the tab. ColorInput now
previews locally during interaction and commits exactly once, from the
NATIVE 'change' event, when the popup closes or the eyedropper picks. The
custom eyedropper button and its debounce machinery are removed.

## One audio pipeline
Browser speechSynthesis is gone (engine, voice list, learner voice
controls, TtsSettings). Everything speaks through files: attach an
existing audio file, or bake speech with Kokoro - always to MP3 - and the
result plays through the one file-based player path (audio elements,
TimedMedia against the slide clock, playAudio/pauseAudio triggers).

Text blocks gained an Audio section with exactly two options: **Add
audio** (attach a file) and **Bake audio** (synthesize the element's text;
the MP3 becomes the element's permanent audio). Attached audio plays when
the element appears, or with its timeline bar on timed slides. Slide-level
narration baking remains and now shares the same AudioBaker component.

## Insert menu: categories + visual shape picker
Insert opens a two-pane menu: category rail (Shapes / Text / Media /
Interactive / Widgets) and a content pane. Shapes render as a grid of
real geometry thumbnails (the same ShapeSvg the canvas uses), so you
recognize the shape instead of reading its name; picking one inserts a
shape block already set to that kind. The same ShapePicker replaces the
long dropdown in shape properties. New insertables scale by adding one
entry to a category - the toolbar never grows.

## Run + File menus
The toolbar now holds only always-on editing controls (Insert, undo/redo).
Preview project / Preview this slide / Publish live in a Run menu; New /
Demo / Save / Load / Import PPTX live in a File menu. Future targets
(SCORM export, HTML export, share) slot into Run without new buttons.


# v6.2

## Color editing: live fill + gesture-scoped undo
Dragging in the native color popup (or its eyedropper) now previews the
fill on the canvas live. The first tick opens a store "gesture" - one undo
snapshot, then record() is suppressed - live ticks commit throttled and
history-free, and the native change event commits the final color and
closes the gesture. One drag = one undo step, no clone storms.

Fixed alongside it: picking a color could flip the shape to Rectangle.
The shape grid lived inside a <label>, and browsers forward clicks on a
label's non-interactive area to its first labelable descendant - the
rectangle tile. Button-holding fields render as ButtonField (a div) now.

## Shapes
- Flowchart database redrawn with closed subpaths (the old open arcs
  filled as lenses and looked broken).
- Callouts are parametric: drag the orange tail handle to point the tail
  anywhere, Storyline-style (ShapeProps.tail, 0..100 space, may extend
  past the block).
- Lines and arrows, PowerPoint-style: Insert > Shapes has Line and Arrow;
  each line end takes a type (triangle, stealth, open, oval, diamond) and
  size (S/M/L) that scales with line width. PPTX import maps headEnd /
  tailEnd type+len 1:1 - no more oversized fixed heads.
- Pen tool: right-click any shape to edit its geometry (presets seed
  their points), "Smooth curves" renders the nodes as a closed
  Catmull-Rom spline, and Apply trims the drawing to its content -
  points normalize to their bounding box and the block resizes to match.

## Groups
- Selecting a group child (timeline row, or double-click into the group
  on canvas) now shows its real property panel, so colors and text are
  editable in place.
- Timeline group children list top-most first like every other row, and
  the forward/back buttons disable on the correct ends.

## Player
- Initial state "Hidden" is honored: entering a slide seeds each block's
  authored initial state (groups included); triggers can then show or
  change it. Hidden group children can be revealed by triggers too.

## Editor timeline
Click or drag the ruler to place a playhead: the canvas previews that
moment - absent blocks ghost to 15% (still selectable), entering/exiting
blocks render mid-animation. A chip in the timeline header clears it.

## Editing
- Shift while resizing keeps the block's aspect ratio (corners scale by
  the dominant axis; edge handles derive the other dimension).
- File > Save overwrites the current file (prompting only the first
  time); Save as... always prompts and the new file becomes current.

## Baking
Synthesis yields to the event loop between sentences so the progress bar
actually repaints (Kokoro's WASM blocks the main thread per sentence -
the bar used to look frozen), and the fill has a shimmer while a long
sentence synthesizes.


# v6.3

## Callouts are one seamless path
A callout is now ONE closed path: the body boundary with the tail spliced
in (the convex boundary is walked around the tail's angular gap, then two
straight edges run to the tip). No more body + overlay triangle, so the
corners join seamlessly, the border runs unbroken around the whole
outline, and clip effects (wipe) treat callouts exactly like standard
shapes. Rounded-rect corners intersect the tail correctly via ray/circle
math.

## One animation per effect; direction is an option
Slide/Wipe/Flip (and Rise) are single library entries with a Direction
option (Up/Down/Left/Right) instead of per-direction entries. Legacy
values (slideUp, wipeUp, flipX...) migrate on read via normalizeAnimSpec.
Wipe clips from any side; the non-wiped sides get a negative clip inset so
overflowing geometry (callout tails, arrowheads) wipes with the shape
instead of being chopped at the block edge.

## Rise animation, actually rising
New Rise entrance: long decelerating travel (default 160px, configurable
Distance), fade completing early so the motion reads - PowerPoint's Rise
Up, not a 40px nudge. Slide also takes a Distance.

## True vector editing (shapes AND clips, one engine)
The pen editor is a Bezier editor now: anchors with real handles
(ShapeProps.nodes / ImageProps.clipNodes, 0..100 space).
- Click empty space to append an anchor; click the outline to insert one
  mid-segment (curves split exactly via de Casteljau).
- Select an anchor to edit its handles; smooth anchors keep them
  mirrored. Smooth / Corner / Straight convert the selected anchor;
  Smooth all curves the whole outline.
- Path presets (heart, cloud, terminator...) seed their real curves, so
  right-click > edit starts from what's on the canvas.
- Image clips use the same engine and editor; curved clips render through
  an SVG clipPath in objectBoundingBox units (CSS polygon() can't curve).
Legacy pen polygons still render and migrate to nodes on their next edit.

## Hidden initial state removed
The partially-working "Initial state: Hidden" block property is gone (UI,
schema, runtime seeding). Show/hide triggers (setState hidden) still work
- that path was always reliable.

## PowerPoint-style shadows
Block-level ShadowSpec: color, opacity, blur, distance, angle, inner or
outer, plus a preset gallery. Outer shadows render as a drop-shadow
filter on the block's content wrapper so they follow the real silhouette
(SVG geometry, callout tails, clipped images); inner shadows render
inside ShapeSvg as an SVG filter (inset box-shadow approximation on
non-shape blocks). PPTX import reads outerShdw/innerShdw fully (blurRad/
dist EMU, dir/60000, color alpha) instead of collapsing to a hardcoded
soft shadow.

## PPTX import: real font sizes and vertical anchors
Font sizes are points and now convert at 4/3 px/pt (30pt -> 40px; they
imported ~25% small before), and bodyPr anchor="ctr"/"b" maps to the text
block's vertical alignment - the two things that made re-imported slides
(the "slide 4" report) look smaller and mis-centered than the deck.

## Stale builds removed
editor.html / editor_updated.html at the repo root were year-old v5.x
builds; opening them resurrected the old toolbar/preview and its export
bugs ("only the last slide"). They're deleted - the editor is dist/
index.html (or npm run dev). The current single-file web export embeds
every slide and navigates them (verified end to end).


# v6.4

## Timeline & layer locking
Padlocks everywhere they're needed: per-row in the timeline, per-layer in
the Layers panel and timeline layer headers, and a lock-all toggle in the
timeline head. A locked block stays selectable (so the lock is
discoverable) but refuses moves, resizes, nudges, deletes, timeline bar
drags, and ramp (keyframe) drags. Locked rows/bars/blocks read clearly
(red dashed bar, lock badge); locked blocks are also skipped by marquee
selection and multi-drags.

## Pasteboard (off-stage editing)
The editor no longer clips at the slide edge: a scrollable pasteboard
surrounds the slide (Illustrator-style), so assets can be staged outside
the visible area, fully editable, with snapping intact. The slide edge is
a crisp outline; the player still clips to the slide, so off-stage
objects never appear in Preview or exports.

## Marquee selection from anywhere
Drag-select can start on the stage, the pasteboard, or the outer canvas -
anywhere that isn't a block - and selects everything the box touches,
off-stage objects included.

## Multi-selection, first-class
- A dashed bounding box wraps 2+ selected blocks; drag its corner to
  resize the whole selection together (Shift keeps proportions).
- Selecting several blocks opens a shared properties panel: fill, border,
  font size/color, rotation, lock, emphasis, shadow - each writes to every
  selected block - plus align/distribute/group and delete.
- Blocks gained rotation (degrees, around center), rendered in editor and
  player; the multi panel rotates the whole selection together.

## Timeline row reordering
Drag a row (its grip or name) up and down to restack - the z-order
updates live as you drag, and multi-selected sibling rows travel
together. Works for top-level rows and inside expanded groups.

Row drags now capture the pointer explicitly and mark the row
`touch-action: none`, so a fast trackpad drag can't get reinterpreted by
the browser as a scroll/pan partway through (which fired a silent
pointercancel and dropped the drag, making it look like only the
forward/backward arrow buttons worked).

## Audio scrubbing
Dragging the timeline playhead now plays synchronized snippets of
everything audible at that moment - narration, audio blocks, block-attached
audio - so animations can be synced to speech by ear, Premiere-style.

## Player: navigation in a collapsible left sidebar
The published player and Preview moved navigation out of the bottom bar:
a hamburger (top-left) toggles an animated left panel holding the course
menu and Back/Next/Submit. The panel remembers its state while the course
runs, and the bottom bar keeps only the transport and HUD - more vertical
space for content. Editor chrome is unchanged.

## Save remembers its file across sessions
The save-file handle now persists in IndexedDB: reopen the editor and
Save still overwrites the same project file (the browser re-confirms
write permission on the first save). Save As targets a new file, which
becomes current; cancelling it keeps the old target.

## Pen editor: true proportions
The pen canvas now matches the block's aspect ratio instead of being a
square, so drawn or traced artwork is WYSIWYG - Apply no longer stretches
or squashes the result. Image tracing also honors the image's fit
(contain letterboxes, cover crops), and Insert > Shapes gained a
"Custom shape" entry that drops a block and opens the pen directly.

## PowerPoint animations and triggers import
- p:timing parses into real timeline animations: Fade/Appear, Fly In
  (direction + long travel), Peek In, Wipe (direction from its filter),
  Zoom, Rise Up/Ascend, Bounce, Flip; exit effects set the block's end +
  animate-out. Click groups sequence onto the clock (each click's effects
  start when the previous group ends); "with previous" and delays are
  honored. Slides with animations get a timeline sized to fit.
- Interactive ("start on click of") sequences become real triggers: the
  targets hide on slide load and show when the source shape is clicked.
- Hyperlink jumps (hlinkClick to a slide, next/previous/first/last)
  become onClick goToSlide triggers.


# v6.5

## Fixes and follow-ups from v6.4 feedback
- **Pinned canvas overlays.** The zoom control and the size/snap chip now
  live OUTSIDE the scrolling pasteboard, pinned to the canvas corners -
  they no longer drift over the slide as you scroll.
- **Player nav back in the bottom bar.** Back/Next/Submit returned to the
  player's bottom bar; the hamburger sidebar holds only the course menu.
  New player option: nav buttons position (bottom bar left or right).
- **Full Kokoro voice set.** The bake picker now lists all 28 English
  Kokoro-82M voices with their real names plus accent/gender labels,
  ordered by the model card's quality grades (Heart, Bella, Nicole,
  Fenrir, Michael, Emma, ...).
- **Timeline Play button.** Play the timeline right on the canvas: the
  playhead advances, blocks animate mid-flight, and every audio source
  (narration, audio blocks, attached audio) plays in sync - no full
  Preview needed. Pause anywhere; scrubbing the ruler stops playback.
- **Save, desktop-style, for real.** New File > "Set project folder...":
  pick a folder once and Save writes <title>.elearnforge.json into it
  with no prompts (the folder persists across sessions). Save As always
  asks for the name. If the editor runs from a file:// URL the browser
  forbids in-place writes entirely - the fallback alert now says exactly
  that and points at running over http (npm run dev / dist on localhost),
  which is why Save was "creating a new file each time".


# v6.6

## PPTX import fidelity (the "Phishing Awareness Deck" issues)
- **No more clipped text.** Text blocks stopped hiding overflow - like
  PowerPoint, text taller than its box paints past it ("Scroll overflow"
  still opts into a scrollbox). Autofit is honored too: normAutofit
  fontScale multiplies every run size, so autofit decks import at the
  size PowerPoint actually rendered.
- **Line spacing imports.** a:lnSpc spcPct maps to a real line-height
  (single spacing = 1.2, tighter than the editor default); text blocks
  gained a lineHeight prop.
- **Fonts: embedded first, metric-compatible substitutes second.**
  Families the deck embeds keep their names (the @font-face wins).
  Non-embedded Microsoft fonts substitute to metric-compatible Google
  fonts - Calibri->Carlito, Cambria->Caladea, Arial->Arimo, Times->Tinos,
  Courier->Cousine, Georgia->Gelasio and friends - so widths, line breaks
  and box fits survive. Every substituted family is added to the
  project's font list so it actually loads.
- **Groups stay groups.** p:grpSp imports as a real group block: children
  transform through chOff/chExt (including group scaling) into
  group-relative coordinates, so imported groups move, scale, animate,
  and edit together. Nested groups flatten into their parent.

## More animations
Six new entrances: Grow (from nothing), Stretch (unfolds horizontally),
Unfold (vertically), Drop in (configurable fall distance - pair with a
bounce ease), Swivel (full Y-axis turn), Whip in (fast angled swing,
direction + distance). All scrub, reverse, and export like the rest.

## Storyline-style variable references
Text substitutes %Name% at runtime: project variables by name plus
built-ins - %SlideNumber%/%CurrentSlide%, %TotalSlides%, %SlideName%,
%ProjectName%/%CourseName%, %ProgressPercent%, %ViewedSlides%,
%ScorePercent%, %Date%, %Time%, %RandomNumber%. Live: values update as
variables change. The Variables panel documents the list.

## New trigger actions
Open URL (new tab), Toggle block visibility, Restart the timeline.

## Player button effects
Player options for the nav buttons: hover effect (Lift / Glow / Scale /
Brighten) and a looping emphasis on the enabled accent buttons
(Pulse / Glow) - the "make Next impossible to miss" knob.


# v6.7

## Text properties + editing
- Line height and letter spacing controls on text blocks.
- "Clear formatting (HTML)" button strips inline HTML to plain text
  (keeping paragraph breaks) so the panel's font/size/color take over.

## Multi-object animation
Selecting 2+ blocks and opening Animate applies one entrance or emphasis
to the whole selection at once. (Properties already applied fill, border,
text, shadow, rotation and lock to multi-selections.)

## Player: title placement
New player option - the course title can sit in the bottom bar (default),
in a title bar ABOVE the stage, or be hidden.

## Richer trigger logic
- Conditions combine with AND (all) or OR (any).
- New condition operators: between, doesn't contain, starts with,
  ends with, is empty, is not empty.
- New trigger event: on mouse leave.


# v6.8

## Timeline: cue marks + multi-select + sticky ruler
- **Cue marks**: add named markers on the ruler (◇ button at the playhead).
  They render on the ruler with guide lines, click to seek, right-click to
  delete, and a new trigger event "When the timeline reaches a cue" fires
  when the playhead crosses one.
- **Multi-select rows**: Shift/Cmd/Ctrl-click timeline rows to select
  several - the same multi-selection the canvas and property panels use
  (so multi-move, multi-property and reorder all apply).
- The ruler (and the "Blocks" header) is now **sticky** at the top of the
  timeline while you scroll long slides.

## Text animation regression fixed
Typewriter / Words rise / Letters rise no longer put every word on its own
line. The text box's vertical-align flex column was turning each animated
word span into a flex item; content now renders in an inner element so the
spans flow inline again.

## Animation preview + multi exit
- A "▶ Preview animation" button in the Animate panel plays the selected
  block's entrance on the canvas, so Direction / Distance / easing changes
  are visible without opening full Preview.
- Multi-select Animate gained an Exit dropdown (alongside Entrance and
  Emphasis), applied to the whole selection.

## Player
- The seekbar stretches across the chrome bar (no longer capped short).
- More slide transitions: fade, subtle slide, slide from left/right,
  slide up, zoom in/out, and flip.

## Triggers (from the prior batch)
AND/OR condition logic; operators between / doesn't-contain / starts-with
/ ends-with / is-empty / is-not-empty; onMouseLeave event.


# v6.9

## Three new blocks
- **Fill in the blank** (Insert > Interactive): a prompt with ___ for the
  blank and a typed answer, scored against a comma-separated list of
  accepted answers (case-insensitive by default) with correct/incorrect
  feedback. Sets a boolean `fb_{blockId}_correct` variable on Check, so
  slide triggers can react - same contract as multiple choice.
- **Progress bar** (Insert > Widgets): a bar or ring driven by course
  progress (viewed slides) or a 0-100 number variable, with an optional
  percentage label and custom color.
- **Timer** (Insert > Widgets): counts up, or down from a set number of
  seconds. A countdown sets `timer_{blockId}_done = true` at zero for
  triggers, and has a start/pause control.


# v6.10

## Drag-and-drop interaction
A new **Drag and drop** block (Insert > Interactive): author groups (drop
targets) and items, each item tagged with its correct group. Learners drag
items from the bank into groups; Check scores every placement, shows
per-item right/wrong outline plus feedback, and sets a boolean
`dd_{blockId}_correct` variable for triggers. Reset re-banks the items.


# v6.11

## Tabs / accordion
A new **Tabs / accordion** block (Insert > Interactive): author any number
of labeled panels of HTML content. A "Tabs" layout shows a tab strip with
one panel visible at a time; an "Accordion" layout stacks expandable
sections (multiple can be open). Accent color and font size are
configurable. Same rendering in the editor, Preview, and published courses.

## Movable + renamable cue points
Cue flags on the timeline ruler are now interactive: **drag** a flag along
the ruler to retime the cue, **double-click** to rename it, and
**right-click** to delete it. Cue "When the timeline reaches a cue" triggers
follow the new time automatically, and flags re-sort after a move.

## Font-weight slider
The text panel's Bold checkbox is now a **Weight** slider (100-900) with a
live named readout (Thin … Regular … Bold … Black). It writes an explicit
`fontWeight`, and keeps the legacy `bold` flag in sync (700+ still reads as
bold) so older projects and inline-HTML detection keep working.

## Semantic text tags
The in-place editor's toolbar gained a **style dropdown** (Paragraph,
Heading 1-6) that wraps the current block in the correct element, and
Bold/Italic now commit as semantic `<strong>`/`<em>` rather than `<b>`/`<i>`.
Headings are sized relative to the block's font size so the panel's Font
size still scales everything. Same markup renders in Preview and published
courses.

## Baked narration remembers the voice
The bake picker now **defaults to the voice you last used** (persisted
across sessions) instead of resetting to the top of the list, and baked
narration tracks are **named after the voice** — e.g. "Narration (Heart)" on
the timeline and in the layers list — so it's obvious which narrator a clip
belongs to.

## More mass-editable properties
The multi-selection panel now edits more at once: for text blocks —
**font family, alignment, and weight**; for shapes — **corner radius**; and
for any selection — **width and height** applied to every selected block.
These join the existing shared fill, border, font size/color, rotation,
lock, emphasis, and shadow controls.

## Video & narration captions
The video block takes a **poster frame** and a **WebVTT/SRT caption track**
(SRT is converted automatically). **Bake narration** now also generates a
time-aligned caption track from the spoken sentences and stores it on the
slide; the player shows a caption overlay synced to the slide clock with a
**CC** toggle. Captions can also be pasted/edited per slide.

## Conditional Next/Submit emphasis
The Next/Submit pulse/glow emphasis now has a **"Turn emphasis on"** setting
next to it in Player settings:
- **Always** (the old behavior) - on the whole time the button is enabled.
- **When the slide's timeline ends** - waits for the clock to finish (a slide
  with no timeline counts as already ended).
- **When a variable matches** - pick a course variable, an operator, and a
  value; the emphasis turns on live the moment the condition becomes true
  (e.g. after a quiz is answered correctly).

## Page flip transition
A new **Page flip** option joins the slide transitions - it pivots on the
left edge (like turning a page from its spine) rather than the existing
**Flip**'s symmetric center rotation, so it reads as a page turn instead of a
card flip. It's a four-keyframe curl (not a single rotation): the page lifts
off the spine narrow and dark (foreshortened, angled away from the light),
arcs through its most extreme narrow/dark point, then opens back up and
lays flat with a slight overshoot. A moving shadow rides along the curling
edge during the turn (removed once it settles) - the transform alone still
read as stiff plastic without that shading. The 3D perspective's vanishing
point is anchored to the spine itself (not the slide's center, GSAP's
default), which is what makes the curl actually bend instead of clipping
away mid-turn on a wide slide.

## Global vs. per-slide settings: transition
Slide transitions are now split into a **course-wide default** (Course theme
▸ Slide transition) and an optional **per-slide override** (Slide properties
▸ Transition, next to Width/Height) that takes precedence when set - "Use
course default" inherits the global one. This is the general pattern for
settings that can be global OR overridden per slide without needing to be
set everywhere; more slide-level overrides can follow the same shape later.

## CC button is a skin setting
Whether the closed-captions toggle appears in the player controls is now an
explicit **Player** setting ("Closed captions (CC) button", on by default),
alongside chrome/button-shape/progress-bar. It still only shows on slides
that actually have captions - the setting controls whether the button is
*allowed* to appear, not whether this particular slide has captions.

## Timeline: "Show until end" + a real end boundary
Right-click a timing bar for a **Show until end** action - it clears the
block's fixed end so it plays through to wherever the slide's timeline
actually ends (following it if the length ever changes), the same as typing
`-1` in the End field but without leaving the timeline. Paired with a fix to
a rough edge: dragging or trimming a regular block bar can no longer push
it past the timeline's current end - only **audio** blocks may still extend
(or effectively define) the slide's length, since narration naturally runs
long and that's the intended way it drives duration.

A bar that's already **pinned to the end** (its end already equals the
timeline's declared duration - the "Length (s)" field, the red set-line)
behaves specially when you drag its body: instead of sliding both edges and
getting capped in place, only the **start** moves - the end holds at the
boundary either way, so you can still lengthen or shorten it from the left
without it feeling stuck.

## Bake narration: two options, not three
After baking narration, the panel now only offers **Download .mp3** and
**Set as narration** - the middle "Add to timeline" option (a visible,
controllable audio clip that didn't write captions or set slide length) was
dropped. It existed from when narration and plain audio shared one bake
flow, but in practice it was just a second, less-useful way to place the
same clip and had been a source of confusion (its similar-looking button
sitting right next to "Set as narration" was the root cause of an earlier
"some slides are missing captions" bug). Plain background audio still goes
through the normal Insert menu.

Fixed a related bug: the cap and the pin above are anchored to that
**declared** duration, not the extended one the timeline grows to whenever
something already overflows it. If several blocks already share the same
overflow point (imported content, or state from before this cap existed),
checking against the extended value made every one of them look "at the
end" at that shared, accidental point - dragging any of them barely moved,
or moved only one direction. A block already past the declared duration is
now exempt from the cap entirely and moves completely freely, same as
audio; the cap only stops a fresh drag from introducing *new* overflow on a
block that doesn't have any yet.

## Canvas alignment guides
Right-click empty space on the stage to drop a **vertical or horizontal
guide line** at that spot; right-click a guide to remove it, or drag it to
reposition. Dragging a block snaps its edges/center to any guide within a
small radius (respects the same snap toggle/Alt-invert as the grid). Guides
are author-only - the player never renders them - and live per-slide, so
they travel with the project file.

## Align to key object
Multi-selection alignment gets a third target next to "To stage" and "To
each other": **"To key object"** - the last block you shift-clicked (shown
with the solid selection outline, vs. the others' dashed one) stays put, and
every other selected block aligns to it. Multi-block drags also now move in
lockstep off that same reference block's snap, instead of each member
rounding to the grid independently.

## Timeline: shift-drag snaps to cue points
Hold **Shift** while dragging a block's bar (move, or either trim handle) on
the timeline and it snaps to the nearest cue point within a small pixel
radius - Storyline/After Effects style. Multi-selected bars snap together as
a group. Plain drags (no Shift) are unaffected.

## Reflection: fixed hugging + mirror direction
Reflection previously floated a visible gap away from the block instead of
hugging it - `-webkit-box-reflect` mirrors the mask along with the element,
so the mask's gradient axis had to run opposite to the naive direction for
each side. Fixed for all four **Mirror side** options (below/above/left/right)
and verified visually: the reflection now sits flush against the block and
fades away from it.

## Effects tab, reflection, and blur animation
- The right panel gains an **Effects** tab that gathers a block's **Shadow**,
  the new **Reflection**, and **States** in one place (moved out of the long
  Properties panel).
- **Reflection** — a PowerPoint-style mirrored, fading copy hugging one edge of
  a block, with strength, size (fade distance), and gap controls plus presets,
  and a **Mirror side** option (below/above/left/right). Renders in
  Chromium/WebKit browsers.
- **Blur** is now an entrance/exit animation (with a Blur-radius control) — the
  block resolves from a blur, and it composites with the stacking system so
  you can do e.g. *blur + zoom in*.

## Stacked entrance / exit animations
Any block can now layer **multiple** entrance (and exit) effects that play
together — e.g. *fade + spin + zoom in*. In the Animate tab, use **+ Stack
another entrance / exit** to add effects under the base one; each keeps its
own duration, direction, distance, and ease. The timeline composites them
(opacity and scale multiply, translate and rotate add, wipes take the largest
reveal), and scrubbing stays exact because it's all recomputed per frame.

## Editable text margins
Headings and paragraphs no longer carry a default **top** margin, so text
always hugs the top of its box. Instead, each text block has explicit
**Margins** (Properties ▸ Margins) — top/right/bottom/left space inside the
box, in px — that you set yourself (PowerPoint's internal text margin). Saved
text styles capture the margins too.

## Reusable text styles
Capture a text block's look — font, size, color, weight, alignment, spacing,
margins, and its heading/paragraph tag — as a named **text style** (Properties
▸ Saved text styles ▸ *Save this look as a style*), then apply it to any other
text block with one click. Applying a style writes to every selected text
block, so you can restyle a batch at once. Styles travel inside the project
file.

## Slide templates
Save any slide as a reusable **template** (the ▢ action in the Slides panel),
then insert new slides from it. Inserting regenerates every id and remaps
trigger/action and interaction-variable references, so duplicated logic keeps
working. Templates travel inside the project file.

## Player Resources & Glossary
Course settings gain **Resources** (downloadable handouts — link or embedded
file) and a **Glossary** (term/definition). Both surface as panels in the
player via Resources / Glossary buttons.

## Timeline & text polish
- **Multi-select bar drag**: dragging one selected bar on the timeline slides
  every selected bar together.
- **Text style dropdown** in the Properties panel (Normal / Paragraph /
  Heading 1-6) so semantic tags are reachable without the in-place editor.
- **Sticky ruler**: the timeline's second marks stay pinned at the top while
  you scroll down through many rows (single scroll container).
- **Letter animations fixed**: *Letters rise* and *Typewriter* no longer split
  a word across a line break — each word's letters stay together while still
  animating individually.
- Reminder: drag a row's **⋮⋮ grip** (or its name) to restack z-order live —
  no need for the up/down arrows.


# v6.12

## Scoring and pass/fail
- **Pass mark.** Publish > Pass mark (%) replaces the SCORM 2004 hardcoded
  80. It drives `cmi.success_status` (2004), is declared in the manifest as
  `adlcp:masteryscore` (1.2) or `imsss:minNormalizedMeasure` (2004), and is
  sent as `success` in xAPI and as `passed` to the Storyline/Rise bridge.
  The manifest only declares a pass mark when you set one or pick a
  pass-gated completion rule, so existing score-reporting courses keep being
  graded by the course, not the LMS.
- **Completion rules.** Two new modes next to "every slide viewed" and
  "explicit trigger": **passed** and **viewedAndPassed**. In 1.2 a pass-gated
  course writes `passed` / `failed` to `lesson_status` (it has one status
  field); other courses still write `completed`.
- **Calculate from answers.** Opt-in score = percent of graded questions
  (multiple choice, fill-in, drag-drop, sequence, matching) whose latest
  answer is correct. Unanswered counts as wrong, a retry replaces the old
  answer, and scenario is not graded. Set score triggers still work and
  override it.
- **Resume** now carries the score and each question's latest result, and
  they outlast other variables when suspend_data is tight.
- Matching now reports its result like the other question blocks.
- Logic lives in `src/engine/scoring.ts` and the runtime's `applyScore` /
  `checkCompletion`.


# v6.13

## Interaction reporting (SCORM 1.2, SCORM 2004, xAPI)
Question blocks now report what the learner chose and what was correct, not
just right or wrong. Each block sends an `InteractionDetail` (kind, options,
learner answer, correct answer) and the adapter formats it for its protocol
(`src/tracking/interactions.ts`).
- **Real interaction types.** Multiple choice reports `choice`, fill-in
  `fill-in`, sequence `sequencing`, matching and drag-drop `matching`.
  Custom code that only reports right/wrong still works and lands as
  `performance` (1.2) or `other` (2004, xAPI).
- **Spec-shaped answers.** Options are identified by position, one base-36
  character each (0-9, a-z), which is what SCORM 1.2 requires. 1.2 uses `a,b`
  and `a.b`; 2004 and xAPI use `a[,]b` and `a[.]b`. A question with more than
  36 options falls back to plain text.
- **Correct responses, timing.** Correct response patterns, weighting, time
  and latency are written. SCORM 2004 also gets the question text as the
  interaction description and an ISO timestamp. Latency is time on the slide
  before the answer, which is an approximation when a slide holds several
  questions.
- **One entry per question.** A retry updates the same `cmi.interactions.n`
  entry (answer, result, time) instead of adding a duplicate. A resumed
  session continues after the LMS's own `_count`.
- **xAPI.** Each answer is an `answered` statement whose object is a
  `cmi.interaction` activity with choices or source/target lists and
  `correctResponsesPattern`, a `PT..S` duration, an attempt number extension,
  and the course as parent activity. xAPI is append-only, so every attempt is
  its own statement. Pass-gated courses also send a `passed` or `failed`
  statement carrying the score.
- Not verified against a live LMS or LRS yet; see AUDIT.md.


# v6.14

## More trigger actions and a key-press event
Closes most of the Storyline trigger gap found in the November audit.
- **When a key is pressed** (`onKeyPress`). Pick Enter, Space, the arrows,
  Escape, A-Z or 0-9. It ignores keys while the learner types in a field, with
  Ctrl/Cmd/Alt held, and on key repeat. When a trigger takes the key the
  browser's own action (page scroll on Space and arrows) is skipped.
- **Go to the next / previous slide.** Stops at either end instead of wrapping.
- **Restart this slide.** Re-enters the slide (layers, block states and player
  buttons reset) and rewinds its timeline. Variables are left alone. A restart
  inside a slide-load trigger stops at the engine's depth cap rather than looping.
- **Reset block to its initial state** and **Reset variable to its default**
  (the second fires On variable change triggers like any other change).
- **Execute JavaScript.** Runs author code with `forge` and `gsap` in scope:
  `forge.setVariable / getVariable / goToSlide / nextSlide / prevSlide /
  complete`. It runs in the published course and in Preview, not on the editor
  canvas. Errors are logged to the console and never stop the course. The
  Code block now shares the same `forge` object (`src/engine/forge.ts`).
- **Exit course.** Saves progress, ends the tracking session, tries to close
  the window, and shows an end screen for hosts where closing isn't allowed.
  The xAPI `terminated` statement is only sent once.


# v6.15

## Triggers panel and Publish dialog redesign
From the Claude Design pass. Colors are the new chrome tokens (all pairs
clear WCAG AA) and icons are Lucide (ISC), inlined in `src/editor/lucide.tsx`
so the editor stays offline.

**Triggers panel.** A trigger reads as a sentence: WHEN <source> <event>,
IF <conditions>, THEN <actions>. Collapsed it is one line ("Start button
clicked -> go to slide 2  +1"); expanded, every part is a chip and clicking a
chip opens a picker tray under the trigger, so long block names wrap instead
of truncating. Everything the old panel could do is still there (all events,
all 13 condition operators, block-state conditions, AND/OR, all actions).
- Empty state with three starter triggers.
- Header shows the trigger count and an issues badge. A target that was
  deleted (block, layer, slide, variable, cue) shows a red struck-through chip
  and an error line; a target never chosen shows a dashed "choose..." chip.
- Each trigger has an Enabled switch (a disabled trigger is skipped in the
  player but kept), move up/down (triggers run top to bottom), duplicate, delete.
- New actions get an empty target and open the picker straight away.

**Publish dialog.** Target cards, a completion-rule radio list, pass mark
slider, Max attempts stepper, and a **Calculate score from answers** card
(not in the mockup, but without it the pass-gated rules have no score source).
- **Publish checks** run against the real project: triggers pointing at deleted
  things (error, blocks publishing), a completion rule nothing can satisfy, a
  pass-gated rule with no score source or no scored questions (errors); images
  without alt text (skipping ones marked decorative), large embedded media,
  pass mark 0%, SCORM 1.2 resume-data size, slides a learner can't reach
  (warnings); plus passes. "Open trigger", "Add alt text" and "Go to slide"
  take you to the problem.
- **Package size** estimate by category from the embedded data.
- Publish stays locked while there are errors. Warnings don't block.
- The Storyline and Rise targets keep the completion controls: their bridge
  posts the same completion and pass/fail events.

**Max attempts.** New engine setting (0 = unlimited). Each graded question
may be answered that many times; after the last one it locks (no Try again,
no further dragging or typing) and says "No attempts left." The count survives
resume.

Not done from the design: the editor-wide contrast pass (Home ribbon, Layers,
Timeline) and swapping the emoji lock/eye icons in those rows for Lucide. The
new panels carry the tokens; the rest of the chrome still uses the old ones.
Large-media "Compress" is not built; the check only warns.


# v6.16

## Audit follow-through
- **Compact resume data.** Resume state stores slide and question positions
  instead of ids, so SCORM 1.2's 4,096-character suspend_data holds far more
  (a 250-slide, 125-question, 90-variable course: 2,269 characters, was 11,227).
  A count of slides and questions is saved with it; a state saved by a different
  version of the course is applied only where it still lines up. Old saved
  states still load.
- **Results block** (Insert > Widgets > Results): the course score against the
  pass mark with a pass or fail message, no wiring.
- **When the timeline starts** trigger event, and **modal layers** (Layers
  panel > modal): the slide behind is dimmed, can't be clicked, and is
  inert to the keyboard.
- **Accessibility in the player.** Question blocks are labelled groups with
  radio and checkbox roles and spoken feedback. Drag and drop has a keyboard
  path (Enter or Space picks an item up, then a Place button drops it).
  Sequence announces moves. Dialogs (editor modals, Publish, Welcome, the
  Resources and Glossary panel) trap focus, return it on close and close on
  Escape. Changing slide moves focus to a hidden heading naming the slide.
  Publish checks also flag videos with no captions.
- **Readable variable names.** Block helper variables keep their id-based name
  (the player looks them up by it) but show as "Knowledge check: correct" in
  pickers and the Variables panel, which also says which block owns them.
- **Chrome contrast.** The faint text color is 5.2:1 or better on every panel
  background, disabled buttons stay legible, and the locked-row label passes.
- **Icons.** Lucide replaces emoji and letter glyphs in the Layers panel,
  Timeline rows and header, undo/redo, and the lock buttons.
- **Layout.** Triggers and Variables ribbon tabs use a one-line shelf; layer
  rows give the name room; the timeline header no longer wraps (its hint is a
  tooltip); the player's bottom bar wraps into two rows on phones.
- **Tests and cleanup.** `npm test` runs 7 unit-test files (also run in CI
  before the build). One-off scratch files removed, sample decks moved to
  `fixtures/`, README split from the changelog.




# v6.17

## Question banks, lightbox slides, accessibility audit
- **Question banks** (Home > Banks). A bank is a pool of slides; each learner
  gets a random selection (0 = all) and optionally in random order. The draw is
  made when the course starts and saved with progress, so a resumed course shows
  the same questions. Next/Back, the menu, progress, "slide n of m", completion
  and the auto score all follow the slides that learner was given. The Publish
  checks warn about empty banks, draws larger than the pool, and a slide in two
  banks.
- **Lightbox slides** (Slide tab > Use as lightbox, then the Open lightbox
  action). The slide opens as a popup over the current one, has its own
  triggers, closes with the Close lightbox action, its close button or Escape,
  and traps keyboard focus. It is left out of Next/Back, the menu and
  completion. It shows as a still view; timeline animations inside it don't play.
- **Accessibility audit** with axe-core on the player (slides, menu, panels,
  lightbox) and the editor's Welcome, Triggers and Publish screens: zero
  violations at WCAG A and AA after four fixes. Question blocks with no plain
  text (drag and drop, matching, fill-in and others) were being hidden from
  screen readers while holding focusable controls; interactive blocks are now
  always exposed. The closed course menu is inert, the seek bar is labelled, and
  the player has a `main` landmark, a named menu and a named controls region.
- **Phone layout.** The course menu floats over the slide instead of pushing it
  off-screen and no longer sits under the Resources and Glossary buttons.
- **Home and Insert ribbons.** Home is regrouped (Course theme, Transition,
  Canvas, Course); Insert uses Lucide icons; the welcome copy is shorter.


# v6.18

## Compress, lightbox animation, screen-reader findings, browser suites
- **Compress** in the Publish checks. A "Large media file" warning now has a
  Compress button. Images are scaled to at most 1920px and saved as WebP;
  audio is decoded, mixed to mono and saved as 96 kbps MP3; video is
  re-encoded at about 1.5 Mbps with a progress readout and a Cancel button
  (it runs in real time). A result is only used if it is smaller. It is one
  undo step, and the dialog lists what was saved.
- **Lightbox slides run their timeline.** Entrances, exits, motion paths and
  looping emphasis play inside a lightbox as they do on a normal slide.
- **Screen-reader findings, fixed.** Recording Chrome's accessibility events
  while stepping through a course showed that after Submit, keyboard focus fell
  back to the page; it now moves to the feedback. In drag and drop, picking up
  an item now moves focus straight to the Place buttons and returns it to the
  item afterwards. Live announcements are kept only where focus does not move,
  so feedback isn't read twice. The Resources and Glossary buttons failed
  colour contrast over light slides and are now opaque.
- **Browser suites in the repo** (`tests/e2e`, `npm run test:e2e`, also in CI):
  8 Playwright suites in real Chromium.


# v6.19

## Screen-reader pass, SCORM and xAPI conformance
- **Real screen reader.** Orca read the published course in Epiphany with real
  keystrokes. Slide changes and quiz feedback were silent; focus now goes to a
  labelled region (the `main` landmark for a slide, a labelled region for
  feedback) and Orca speaks them. Drag and drop moves focus to the Place buttons
  on pick-up. The harness is in `tests/screen-reader/`.
- **Unnamed clickable objects.** Hotspots and other clickable blocks with no
  name fall back to the block's name for screen readers, and Publish checks
  warn about them.
- **SCORM conformance suite.** The published SCORM 1.2 and 2004 output runs
  against scorm-again, an independent runtime; it rejects no values.
- **xAPI against a real LRS.** `tests/e2e/xapi-lrs.e2e.mjs` sends statements to
  a running LRS and reads them back. It skips unless `XAPI_LRS_ENDPOINT`,
  `XAPI_LRS_KEY` and `XAPI_LRS_SECRET` are set.
- **xAPI resume on another device.** Resume was written to the LRS State API but
  only read from the browser's own storage, so a learner on a new device
  restarted. The player now reads the State API when there is no local copy and
  the learner hasn't moved yet.
- `scripts/run-e2e.mjs` takes `E2E_PORT` for a fixed port (an LRS has to allow the
  page's origin).
- **A real LMS.** The published packages were uploaded to Moodle 4.5 and played
  (`tests/lms-moodle/`). SCORM 1.2 and 2004 data was stored and graded.
- **Session time.** SCORM 1.2 and 2004 now report `session_time` on exit, so an
  LMS can show time spent.


# v6.20

## Custom shapes, SVG import, real thumbnails, accent everywhere
- **SVG import.** Insert > SVG turns a drawing into editable shapes: paths,
  rects (with rounded corners), circles, ellipses, lines, polylines and
  polygons, nested transforms, and fill / stroke from attributes or `style`.
  One outline becomes a shape; several become a group that keeps each fill.
  Gradients, text, images and `<use>` aren't carried across; the importer says
  what it skipped. Inside the pen tool, Import SVG replaces the path with the
  file's largest outline.
- **Pen tool.** Freehand drawing (the stroke is simplified and smoothed into
  Bezier anchors), Polygon and Star generators with a sides/points field,
  Undo and Redo (Ctrl+Z, Ctrl+Shift+Z), Delete and arrow-key nudging. These
  keys no longer reach the editor behind the dialog, where Ctrl+Z used to
  undo the block being edited.
- **Real slide thumbnails.** The Slides panel renders the actual slide (the
  same renderers as the canvas, scaled down) instead of a wireframe. They load
  as you scroll, refresh after you pause, and draw video and audio as plain
  placeholders.
- **The accent colors the editor.** The course accent (Home > Accent) now
  drives the editor's buttons, tabs, selection, timeline and focus rings as
  well as the course. The color is lightened if needed to stay at least 4.5:1
  on the dark panels, and the text on top of it is chosen for contrast. The
  player's own accent now reaches its chrome too (some player rules had stayed
  mint).
- **Margins.** Ribbon groups no longer shrink to fit (the Slide tab clipped
  "BACKGROUND" to "ACKGROUND"), every tab is the same height, and the empty
  Format, Animations, Triggers and Variables tabs share one layout. The Animate
  tab in the right panel had no inset and now matches Properties and Effects.
- **Tests.** 24 unit checks for the path tools (`tests/path-tools.test.ts`) and
  a browser suite for the shape tool, thumbnails, accent contrast and layout
  (`tests/e2e/custom-shapes.e2e.mjs`).

# v6.21

## Layout and drag fixes
- **Insert > Shapes.** Adding the SVG button pushed "All shapes" and the bottom
  of the group off the shelf. The five actions now sit in two columns.
- **Layers panel no longer dances.** Hovering a row used to grow it by a line,
  which slid the rows below under the cursor so they grew in turn (worst right
  after deleting a layer). Hover now floats the actions over the row without
  changing its height.
- **Deleting a slide** lands on the slide that took its place instead of
  jumping back to slide 1, and the slide list no longer re-anchors its scroll.
- **Dragging a block could get "captive".** If the browser cancelled the
  pointer (a native image drag, alt-tab mid-drag, a release outside the window)
  the drag never ended and the block followed the cursor. Cancel, blur and a
  move with no button held now all end the gesture, and the canvas blocks the
  browser's own drag-and-drop of its content.
- **Double-click into a group** selects the shape under the cursor with a real
  selection on the canvas: outline, resize handles, drag to move.
- **The canvas no longer shakes while you drag.** Dragging a block past the
  edge could toggle a scrollbar, which changed the fit scale, which toggled the
  scrollbar again. The fit now ignores scrollbars and anything past the
  pasteboard is clipped. A test drags past the edge at three window sizes and
  checks the slide doesn't move.
- **Double-click in a group** picks the nearest shape when you land in a gap
  between shapes, instead of doing nothing.
- **The pen dialog keeps its width** when you select a point; the point tools
  are always there, disabled until a point is selected.
- **Label text styles.** Slider labels (and the slider's value and scale), plus
  the title of a Checklist, the heading of Results, the caption of Score, the
  percentage on Progress and the buttons of Tabs, now take a font, size, weight,
  italic and color. Courses that don't set one look exactly as before.

# v6.22

## Design tokens (phase 1 of the redesign review)
- Claude Design's review is in `docs/design/review/` with a phased plan.
- `src/styles.css` gains a token set: six type sizes with an 11px minimum,
  three radii plus pill, a 4px spacing scale, named z layers, three shadows,
  fixed status colors (success, warning, error, info) and `--border-strong`.
- The editor chrome now uses them: 145 font sizes and 110 radii moved onto
  tokens, so nothing in the editor is under 11px. Course content (quiz, drag
  and drop, the player) keeps its own sizes.
- Publish and Triggers moved off their blue-grey neutrals onto the same green
  charcoal as the rest of the editor.
- Inputs and selects are outlined in `--border-strong` (3:1 on the panels).
- Not done yet: spacing and z-index literals, a lint rule to enforce the
  tokens, and the separate course-content color namespace.

# v6.23

## Course settings dialog (phase 2 of the redesign review)
- **One dialog** replaces the four old ones. A Course button in the top bar
  opens Course settings with five sections: Theme, Player, Resources, Glossary
  and Question banks. The Home ribbon's buttons open the same dialog at their
  section.
- **Player** settings are laid out as labelled rows in three groups
  (navigation buttons, controls, appearance) with a live preview of the player
  bar that follows every change.
- **Resources**: upload a file or add a link; embedded files show their size.
- **Glossary**: "Paste a list" turns lines like "Term: definition" into terms.
- **Question banks**: one click starts a bank from the course's quiz slides.
- **Empty states** say what the thing is for and show an example of what
  learners will see.
- Settings apply as you change them; Ctrl+Z undoes. Escape or Done closes.
- Not done yet from this phase: Pen tool, Welcome, Story view and Publish
  still use their own dialog shells; Accent and the default transition are
  still also on the Home tab until the ribbon is reorganised.

# v6.24

## The ribbon holds commands; forms moved to the inspector (phase 3)
- **Four ribbon tabs** instead of seven: Insert, Arrange, Animate, View. The
  shelf is 96px (was 128px) and every tab fits without scrolling at 1280px
  wide; a test checks both widths.
- **Slide settings moved to the inspector.** With nothing selected, the right
  panel shows the slide: name, size, transition, background, timeline, player
  buttons, narration. The old Slide tab is gone.
- **Triggers and Variables are right-panel tabs** (Inspect / Triggers /
  Variables) with count badges. Switching to them no longer changes the ribbon.
- **Arrange** (was Format): align, distribute, order, group, clipboard, lock.
  X/Y/W/H and rotation are edited only in the inspector. Delete is a small
  button, no longer the biggest thing on the tab.
- **Animate**: the preset gallery, exit, emphasis and motion path. Delay and
  duration are no longer duplicated in the ribbon; timing is edited in the
  inspector's Animate tab or by dragging the bar in the timeline.
- **View**: grid, snap, guides and Story view (from the old Home tab). Accent,
  brand colors and the default transition now live only in Course settings.
- The four unlabelled quick-insert icons in the top bar are gone; they
  duplicated the Insert tab.
- Not done from the review's ribbon section: a More menu for windows narrower
  than 1280px (the shelf scrolls there), clipboard and delete in a block
  context menu, and collapsible inspector sections.

# v6.25

## Phone player: slides reflow into one column (phase 4)
- **Reflow.** On a phone held upright (the player is under 600px wide and
  taller than wide), a slide's blocks become one scrolling column in reading
  order, at real sizes: 16px text, answers at least 52px tall, buttons at least
  44px. Headings sized for a 1280px slide are pulled in; decorative shapes are
  left out. Landscape and desktop are unchanged.
- **Fit view** for slides whose meaning depends on position (a hotspot, a
  labelled graphic, a motion path, grouped or overlapping blocks): the 16:9
  stage stays, with a one-time "turn your phone sideways" hint.
- **Per slide**: Slide inspector > Phone layout: Auto, One column, or Wide
  layout. Auto says which it picked and why.
- **Drag and drop by tapping.** Tap an item, then tap "Place in ...". The same
  path as the keyboard, so nobody has to drag.
- **Preview > Phone** shows the course in a 390px frame. The player's phone
  rules are now container queries, so the preview (and an LMS iframe) behaves
  like a real phone.
- **Publish checks** say how many slides keep the wide layout on phones, and why.
- **Fixed:** Statement blocks were hidden from screen readers (the code read a
  `text` field that statements don't have), so "Exactly right" after a correct
  answer was never announced.
- Not done from the review's phone section: the single top bar with an
  overflow sheet (Resources and Glossary still float), the landscape side
  rail, entrances that play as blocks scroll into view (timed blocks fade in
  on schedule instead), and merging a slide's own Continue button into Next.

# v6.26

## Smaller fixes from the redesign review (phase 5, first batch)
- **Quiz feedback says it in words.** Every question type shows an icon and
  "Correct" or "Not quite" above the feedback, so right and wrong are not told
  apart by color alone.
- **The course ends.** On the last slide Next becomes Finish, which saves and
  shows a completion screen (with the score when there is one).
- **Deletes can be undone from a toast.** Deleting a slide or a variable shows
  "... deleted · Undo" for six seconds.
- **Variables panel.** Your variables and the ones blocks create are listed
  separately. Block variables show a readable name ("Quiz · correct") with the
  technical name underneath, are read-only, and select their block when clicked.
- **One save indicator** in the top bar; the two in the status bar are gone.
- **Layers** is a single line when a slide has only the base layer.
- **Text blocks**: the raw HTML field is behind an "Edit HTML" link.
- Lucide icons replace typed glyphs on slide cards, layers, dialogs and the
  add-slide button. Slide card buttons have labels for screen readers.
- Not done yet: zoom in the status bar, one Menu component, a taller timeline
  with 24px rows, collapsible inspector sections, reserved seekbar slot, a
  reason line on a locked Next, shape tiles as outlines, and the remaining
  typed glyphs (zoom, align).

# v6.27

## Review fixes, second batch
- **Zoom is in the status bar** (−, %, +, Fit) with the slide size. Nothing
  floats over the slide's bottom-right corner any more.
- **Timeline rows are 26px** (were 34px), so more blocks show at once.
- **Player bar keeps its shape.** Slides with no timeline show an idle
  transport instead of dropping it, so the caption no longer jumps sides.
  Play and pause are icons.
- **A locked Next says why** ("Finish this slide to continue"), and disabled
  player buttons use a dashed outline, not a fade.
- **Align buttons are icons with names**, not block characters.
- **Shape tiles are outlines**, matching the line icons around them.
- **Menus share one look** (File, Preview, right-click).
- Still open from the review: collapsible sections in the inspector, a
  dedicated Menu component with shortcuts, the Publish dialog's column layout,
  moving Pen tool / Welcome / Story view onto the shared dialog shell, a More
  menu for the ribbon under 1280px, and the phone player's single top bar.

# v6.28

## Review fixes, third batch
- **Inspector sections fold.** A block's own options come first and open;
  Layout, Accessibility and Audio fold away and show a one-line summary when
  closed ("80, 150 · 720 × 130"). What you leave open is remembered.
- **Right-click a block** for Cut, Copy, Paste, Duplicate, Bring to front, Send
  to back, Lock, Edit shape and Delete, with their shortcuts. The Arrange tab
  no longer carries clipboard and delete buttons.
- **The States help text** is behind a "How states work" disclosure.
- **A test keeps the chrome on the tokens**: a literal font size or radius in
  an editor rule now fails `npm test` (`tests/css-tokens.test.ts`).

# v6.29

## Review fixes, fourth batch
- **Phone player top bar.** In portrait a single bar holds the menu button,
  the course title, "3 of 6 · Slide name", and Resources and Glossary. Nothing
  floats over the slide.
- **Landscape side rail.** On a phone on its side, Back and Next move to a rail
  at the right, so the slide gets the full height.
- **Continue merges into Next.** In the one-column view, a slide's own button
  that only goes to the next slide is left out; Next does that job.
- **Ribbon "More".** Narrower than about 1280px, the ribbon no longer scrolls
  sideways: a More button opens the whole shelf over the canvas.
- **Pen tool and Welcome use the shared dialog frame.** The pen tool has its
  canvas on the left and Draw / Points / History groups on the right, with
  Cancel and Apply in the footer. Welcome's steps are numbered.
- **Spacing tokens** now back 72 gap, padding and margin values in the chrome.
- Decided against: moving Tracking to Publish's right column. It would leave
  the left column nearly empty and the right one very tall.
- Not done: Story view as a wrapping grid, z-index values on the named layers,
  entrances that play as blocks scroll into view on phones.


# v6.30

## Review fixes, fifth batch
- **Story view is a grid.** Slides sit in order on a grid that wraps to the
  width of the dialog, so a long course scrolls down and never sideways. Cards
  show the real slide, not a wireframe. Dashed arrows follow the slide order
  (stepping down between rows); solid arrows are trigger branches, drawn from
  the top or bottom of a card so they stay clear of the order arrows.
- **Entrances play on scroll on phones.** In the one-column view a block with
  an entrance fades up when it scrolls into view, once the timeline has reached
  it. Blocks that appear together are staggered top to bottom. Reduced-motion
  settings turn the movement off.
- **Course colours have their own tokens.** `--c-correct`, `--c-incorrect`
  (each with `-surface` and `-border`) and `--c-accent-text` are used by quiz
  feedback and graded items. Feedback in fill-in, sequence, drag and drop and
  matching now sits on its own light surface, so it reads on dark slides too.
  `--c-accent-text` is the course accent darkened to 4.5:1 on white.
- **Overlay layers use the named tokens.** Menus, dialogs, the preview, Story
  view and Welcome take their z-index from `--z-dropdown`, `--z-dialog` and
  `--z-drag`. The token test now fails on a new literal overlay z-index.
- Slide thumbnails are `inert`, so nothing inside one can take focus.
- New tests: `tests/story-and-colours.test.ts`, `tests/e2e/story-view.e2e.mjs`,
  and a scroll-entrance case in `phone-layout.e2e.mjs`.

# v6.31

## Older branches merged
- **Live values in Preview.** A "Live values" button in Preview opens a panel
  that shows every variable and the current slide's block states as the course
  runs. It is not in published courses.
- **Isolate a layer.** Alt+click a layer's eye to show only that layer on the
  canvas; Alt+click again brings the rest back.
- **Layer narration script.** A layer with its own timeline keeps its own
  narration script, separate from the slide's speaker notes, and the timeline
  shows the narration waveform as a band behind the rows.
- **Narration and playback fixes.** "Set as narration" replaces the previous
  narration track instead of stacking a second one; dragging a timeline row
  stops playback; the page-flip transition cleans up if you leave mid-flip.
- A login screen mockup (`docs/design/login.html`) and two older mockups
  (`docs/design/mockups/`) are in the repo for reference.
- Not brought back: the Layer ribbon tab from the July branch. The ribbon holds
  commands only now, and its layer settings already live in the Layers panel.

# v6.32

## Open Storyline files
- **File > Open Storyline (.story).** Reads an Articulate Storyline 360
  project: slides in scene order, text, pictures, shapes, buttons, markers,
  layers, master and layout artwork, timing, entrance animations, states,
  variables, notes and triggers. A report after opening lists what could not
  be converted, by slide. See `docs/storyline-import.md` for the full mapping.
- Triggers with no equivalent are kept as Run JavaScript triggers that say
  what the original did.
- **Three new trigger events**, added because Storyline courses lean on them:
  "Next is pressed" and "Back is pressed" (they replace the button's default
  move when their conditions pass), and "a layer is shown".
- After a Storyline import, extra layers start hidden on the canvas so a slide
  with many layers is readable. The eye in the Layers panel shows one.
- The Live values panel in Preview no longer covers Back and Next.
- New tests: `tests/story-events.test.ts`, `tests/e2e/story-import.e2e.mjs`
  (builds a small Storyline-shaped package, so no real course is in the repo).

# v6.33

## Save as Storyline (experimental)
- **File > Save as Storyline (.story).** Writes slides, layers, text, pictures,
  basic shapes, lines, timing, simple entrances, notes, variables and the
  triggers that have a confirmed Storyline form, on top of a blank project
  saved from Storyline. A report lists what was left out. Not yet confirmed by
  opening the result in Storyline; see `docs/storyline-import.md`.
- Storyline import: a custom Previous-button trigger is now recognised (it is
  stored as a slide click with a "Previous" intent).
- New test: `tests/e2e/story-export.e2e.mjs` (package structure and a round
  trip back through the importer).

# v6.34

## Storyline: quizzes on import, and a working Save as Storyline
- **Imported Pick One, Pick Many and True/False questions work.** Choices
  select like radio buttons or checkboxes, feedback layers come in named for
  what they do, and Submit shows the right one. Scoring, attempt limits and the
  other question types are not converted yet.
- **Save as Storyline opens in Storyline 360.** Confirmed by opening test files
  in Storyline 3.130: slides, text, shapes, pictures, layers, notes, variables,
  hotspots, entrance animations, and click, hover, key-press, variable-change,
  Jump to URL and Execute JavaScript triggers. Actions with no Storyline form
  are saved as Execute JavaScript triggers.
- Import also reads audio objects, Storyline hotspots, hover and
  variable-change triggers, and named keys.

# v6.35

## Quiz block: new look, and it saves to Storyline as a real question
- **New look for the multiple-choice block.** Lettered choice cards, a clear
  selected state, larger targets, and after Submit a tick or cross on each
  marked choice. The right answer is only revealed when the learner got it or
  has no attempts left. The action buttons on the other quiz blocks share the
  same pill style.
- **Save as Storyline writes quiz blocks as freeform questions** (Pick One or
  Pick Many) with selectable choices, a Submit button and Correct / Incorrect
  feedback layers. Experimental until confirmed in Storyline.

# v6.36

## Save as Storyline: more blocks convert, sizes scale with the slide
- Drag and drop, matching and sequence blocks are saved as freeform
  drag-and-drop questions. Tabs and accordions become buttons with a layer per
  panel. A progress block becomes a text readout.
- Generated questions scale with the slide size: on a 1920-wide slide the
  text, choice rows, buttons and outlines are proportionally larger, and the
  question text box grows to fit.
- The demo course now saves with no "not converted" boxes.

# v6.37

## Save as Storyline: text size, backgrounds and the score
- Font sizes are corrected for the slide width. Storyline scales a point size
  with the slide (it is defined at 960 wide), which made exported text too big
  on 1280 and 1920 slides and clipped it. Opening a .story file applies the
  same rule in reverse.
- Autofit is chosen per shape: one whose text fits keeps a fixed size, so it
  does not collapse or shift when selected in Storyline; one whose text would
  not fit is set to "Expand height".
- Paragraphs keep their line breaks (a heading and its body no longer run
  together on one line).
- Slide backgrounds come across: a colour, gradient or picture background is
  saved as a full-slide picture at the back of the base layer.
- Value displays map to Storyline's built-in variables (slide number, total
  slides, slides viewed, progress). A score display uses a new `Score`
  variable that each question's Correct layer adds to.
- Text margins are written as whole numbers. A decimal there makes Storyline
  report the file as invalid or corrupt.
- Quiz choice rows, drag items, buttons and value displays always keep a
  fixed size. Only an author's text box or the question text can expand.
- A text block's line spacing is saved (as "at least" spacing) and read back,
  so text and the hotspots placed over it stay lined up.
- Demo course: the third hotspot on "Spot the red flags" now sits over the
  link line it is meant to flag.
- Quiz choice rows and drag items are sized to their own text, and the font
  steps down when the stack would not fit, so none of them shows a scrollbar
  in Storyline.

# v6.38

## SCORM: checked on SCORM Cloud, two fixes
- The published SCORM 1.2 and SCORM 2004 packages were run on SCORM Cloud:
  leave part-way, resume, finish, reopen. Bookmark, resume, completion,
  score, the quiz interaction and time all came back correct, with no
  errors in SCORM Cloud's log.
- Both versions now tell the LMS the session is suspended (`exit` =
  `suspend`). Without it an LMS may count each launch as a new attempt and
  is allowed to drop the saved progress.
- SCORM 2004: reopening a finished course no longer writes "incomplete"
  over its completed status.

# v6.39

## Storyline: audio
- Save as Storyline now writes audio: narration and block audio become
  Storyline sounds with their captions, and the slide timeline is lengthened
  to fit. Clips that are not MP3 are converted. Experimental until confirmed
  in Storyline.
- Open Storyline reads captions and AI voice clips, not only plain sounds.

# v6.40

## Open Storyline: the rest of the question types, and result slides
- Storyline's form questions and the remaining freeform types now arrive as
  working quiz blocks: true/false, multiple choice and response, word bank,
  matching (drag and drop or drop-down), sequence, fill-in-the-blank,
  numeric, freeform text entry and freeform drag and drop. Hotspot questions
  show their feedback layer on click. Survey questions keep their wording as
  a list.
- Result slides work: score and pass-mark text is live, and the Success and
  Failure layers follow the score.
- New trigger condition: **Quiz score**, compared with a number. `%PassPercent%`
  is a new built-in text reference.
- A shape that is invisible in its Normal state but drawn in another state
  (a marker that appears when selected) is no longer dropped on import.

# v6.41

## New name: Midline
- eLearnForge is now **Midline**. The name changes everywhere it is shown:
  the editor, the player, published packages, exported Storyline notes and
  the docs.
- Projects save as `<title>.midline.json`. Older `.elearnforge.json` files
  still open.
- Nothing saved is lost: browser storage, resume data and the Storyline and
  Rise bridges keep their existing internal names, so projects, settings and
  courses published before the rename carry on working.

- Marked as **alpha** in the editor, the welcome screen and the README.

# v6.42

## Save as Storyline: every block type now has a Storyline form
- **Fill in the blank** saves as a freeform Text Entry question.
- **Results** saves as a real Storyline result slide: a quiz with your pass
  mark, the question slides listed in it, live score text, and Success and
  Failure layers. Scores now report through Storyline's own quiz variables.
- **Flashcards**, **checklist**, **scenario**, **labelled graphic** and
  **text entry** each save as working Storyline objects built from states,
  layers and text-entry fields.
- **Video** saves as a Storyline video with a poster frame and captions
  (MP4 only).
- Open Storyline now reads video: Storyline keeps MP4 in files named
  `.mpeg`, which were being skipped. Controls, loop and captions come in too.
- **Slider, timer and code** blocks save as web objects. A slider writes its
  value to a Storyline number variable and a countdown sets its "done" flag,
  so Storyline triggers can use them. Every block type now has a Storyline
  form; nothing is left as an outlined box.
- Experimental until confirmed by opening the test files in Storyline.

# v6.43

## Open Storyline: quiz templates come in whole
Found by taking the Arcade quiz template through Midline slide by slide.
- **Text kept only on a shape's Normal state is read.** Styled answer
  buttons store their words there, so choices came in as empty rows.
- **Freeform questions count toward the score.** New trigger actions "mark
  this slide's question correct / incorrect" grade a question built from
  shapes and triggers, and a result slide counts it.
- **Points.** `%ScorePoints%`, `%PassPoints%` and `%MaxPoints%` are new
  built-in text references (10 points a question unless the file says
  otherwise), so a points readout shows points, not a percentage.
- **Reset Quiz** becomes a new "reset quiz answers and score" action, and
  **Review Quiz** jumps to the first question.
- **Numbered drop slots** ("Drop step 2 here") import as a sequence question.
- **Converted quiz blocks are sized for the slide.** A block can now carry a
  content scale, so its text is readable on a 1920-wide slide, and it is given
  room for its rows and Check button.

# v6.44

## Open Storyline: fewer things left for the report
Found by running two larger courses through the import; the notes on one
dropped from 65 to 9, on the other from 26 to 7.
- **Arrows and connectors** import as lines with their direction and line
  ends (triangle, oval, diamond and so on). They were outlined placeholders.
  Lines drawn right to left or bottom to top no longer collapse to a dot.
- **Next and Previous button states.** "Change state of Next to Disabled /
  Normal" becomes the enable or disable player button action. These were
  kept as JavaScript notes ("Normal is a custom state").
- **A question with no feedback layers** is still graded on Submit and then
  moves to the next slide. Before, Submit did nothing.
- **Corner shapes** under Storyline's short names (`roundDiagCorner`,
  `snipDiagCorner` and the rest) map to their nearest shape without a note.

# v6.45

## Save as Storyline: the quiz score reaches the LMS
Storyline reports a score only through a result slide, and only when the
course is tracked by it.
- **A course with questions and no results block gets a Results slide** at
  the end, with Success and Failure layers. The save report says so.
- **The course is tracked by the result slide** (`lmsResultSlideG` on the
  quiz manager), which is what makes Storyline send score and pass or fail.
  The pass mark is the course's own.
- **Score references in text are translated.** On the result slide
  `%Score%` reads the quiz; on earlier slides it reads a running Score number
  fed by each question's Correct layer, because Storyline fills in the quiz
  score only when the result slide submits it. `%PassPercent%`,
  `%ScorePoints%` and `%PassPoints%` read the quiz, and `%MaxPoints%` is
  written as a number.
- The running score now adds whole numbers that total 100 (34, 33, 33 for
  three questions) instead of 33.33.
- Experimental until the test files are opened and published from Storyline.

# v6.46

## Light theme, and a calmer editor
From a side-by-side review against two other authoring tools: Midline read as
a developer tool. The dark theme is unchanged and still there.
- **Editor theme: System, Light or Dark** (View tab). System is the default
  and follows the operating system, live. The choice is remembered. It is an
  editor setting only: nothing about it is saved in a project or published.
- **Preview keeps the published look.** The player in Preview, and the small
  player preview in Course settings, stay on the dark player colors when the
  editor is light.
- **The course accent stays readable in both themes.** In the light theme it
  is darkened until it clears 4.5:1 as text and on buttons; the mint is still
  what learners see.
- **Inter for the interface**, bundled in the editor build (no font request).
  Slide, layer and block names and text fields are no longer monospace. Mono
  stays for code and for readouts such as timecodes and coordinates.
- **Sentence-case labels.** Panel, field and ribbon group labels are no longer
  tracked capitals.
- **Slide width and height sit side by side** in the slide inspector.
- **Timeline ruler labels no longer collide.** The step widens when labels
  would touch, and a label under a cue flag is dropped.
- Chrome rules that used literal dark colors now use tokens (`--well`,
  `--text-soft`, `--border-hover`, `--stage-shadow`), so both themes share one
  set of rules.
- Tests: a `light-theme` browser suite (axe on the main surfaces, the switch,
  the reload, Preview's colors). The other suites now pin the dark theme, so
  results do not depend on the machine's color scheme.

## License
- Midline is now under the Mozilla Public License 2.0. See `LICENSE`,
  `CONTRIBUTING.md` and `THIRD_PARTY_NOTICES.md` (which lists five open
  questions about bundled third-party material).

# v6.47

## Problems show while you work, and triggers read as sentences
- **Issues pill.** Next to the save status, a pill counts what needs fixing:
  broken triggers and the accessibility checks (images with no alt text,
  videos with no captions, clickable objects with no name). It is the Publish
  dialog's own list, shown early. It hides at zero and turns red when
  something would block publishing. Each row jumps to the slide, object or
  trigger.
- **Mark as decorative.** An image with no alt text can be left out for
  screen readers in one click from the list, when it is only decoration.
- **Each trigger shows one plain sentence** when opened, and as the tooltip
  on its row: "Show layer Feedback when Submit is clicked, if Score is at
  least 80." It updates as the trigger is edited, uses names (never ids), and
  turns red with the reason under it when the trigger points at something
  that was deleted. `describeTrigger` in `src/engine/` is the one place that
  wording lives.
- **Save status in words.** "Saving", then "All changes saved", as quiet
  text. If the browser refuses the autosave (a private window, a full disk)
  it now says "Not saved" in red instead of claiming it saved.
- Tests: `describe-trigger` unit tests and an `issues-and-sentence` browser
  suite that runs in both themes.

# v6.48

## Command search, find and replace, translation
Three things the other authoring tools in the review had and Midline did not.
- **Search commands (Ctrl+K).** Type what you want to do: insert any block
  ("quiz" finds multiple choice), go to a slide by number or name, preview,
  publish, open a Course settings section, switch tabs, align, change the
  editor theme. Arrow keys and Enter, or click. There is a button for it in
  the top bar.
- **Find and replace (Ctrl+H, or File menu).** Searches slide text, buttons,
  questions, choices, feedback, alt text, slide names and notes across the
  whole course, with Match case and Whole words only. Each match jumps to its
  object. Replace one place or all of them; Replace all is one undo step.
  Rich text keeps its formatting, and code blocks, links and variable names
  are never touched.
- **Translate (File menu).** Export every piece of course text as CSV (for a
  spreadsheet) or XLIFF 1.2 (for translation tools), fill in the
  translations, and import the file to swap the text in place. Rows left
  blank are skipped, text whose slide or object has since been deleted is
  reported, and the import is one undo step. Not covered yet: player button
  labels (set them in Course settings), captions, and one package with a
  language picker.
- `src/publish/courseText.ts` is the single list of what counts as course
  text; find and replace and translation both use it.
- Tests: `course-text` unit tests and a `command-search-find-translate`
  browser suite.

# v6.49

## Tablet preview, and a report you can keep
- **Preview has Desktop, Tablet and Phone.** Tablet shows the course in an
  820 by 1180 portrait frame.
- **Save report** on the Storyline open and save report writes it as a
  Markdown file to keep with the course.
- ROADMAP: what is left from the review against two other authoring tools.

# v6.50

## The issues list shows which image
- **One row per image.** "41 images missing alt text" was one row with one
  pair of buttons, and nothing said which image they acted on. Each image now
  has its own row with its picture, its slide and its name.
- **Click the picture** to go to that image: its slide opens, the image is
  selected and it flashes on the stage. The list stays open so you can work
  down it.
- **Type the alt text in the row** and press Enter, or choose **Decorative**
  to leave that image out for screen readers. Either way the row disappears
  and the count drops.
- While it lists images, the list sits over the inspector on the right, so
  the stage and the flashing image stay in view.

# v6.51

## Why didn't that trigger run?
- **Why? panel in Preview.** Next to Live values. After each click, double
  click, key press, Submit, Next or Back it lists the triggers that were
  looked at, as plain sentences: **Ran**, **Off** (switched off in the
  editor), or **Didn't run** with the condition that was false and the value
  it saw ("Needed Points is at least 80, but it was 40"). Triggers fired along
  the way (a layer's "when shown", a variable's "when changed") show in the
  same entry, so the whole chain reads top to bottom.
- It also explains clicks that never reach a trigger: on a disabled object,
  on an object with no click trigger, or under a layer that covers the slide.
- **Open trigger** closes Preview and opens that trigger in the Triggers tab.
- The log only runs in Preview. Published courses don't record anything.

## Logic Guard in the issues list
Six trigger setups that are valid but won't do what was meant now show in
the Issues pill and the Publish dialog, each with a button to the trigger or
slide:
- actions that work on the slide (show a layer, change a state ...) placed
  after a jump in the same trigger, so they land on nothing;
- a hidden layer that no trigger ever shows;
- a layer that covers the slide but that nothing hides or leaves from;
- a variable a condition checks but nothing ever sets;
- two triggers on the same key with no conditions to choose between them;
- an Enter or Space key trigger on a slide with buttons (a keyboard learner
  presses that key to click the focused button, and it runs the key trigger
  too).
Slides with author JavaScript that names the layer or variable are left
alone.

Both ideas come from CourseCraft (github.com/ad1-kamath/coursecraft), an
open-source authoring tool. Only the ideas were borrowed; the code is new.

- New: `src/engine/logicGuard.ts`, `src/runtime/WhyPanel.tsx`, and
  `describeCondition` in `src/engine/describeTrigger.ts`.
- Tests: `logic-guard` and `why-log` unit tests, and a `why-panel` browser
  suite.

# v6.52

## Leaving the slide ends the trigger, the way Storyline does
- Once an action leaves the slide (Go to slide, Next slide, Previous slide,
  Exit course), the rest of that event is dropped: later actions in the same
  trigger and later triggers for the same click, key or button. Before, they
  kept running, on the new slide. The new slide's own "when the slide loads"
  triggers still run.
- **Restart slide is not a jump.** It re-enters the same slide, and actions
  after it still run, so a trigger can restart the slide and then show a
  layer.
- Next or Previous on the last or first slide goes nowhere, so the event
  goes on.
- The Why? panel lists dropped triggers as **Skipped**.
- Logic Guard's first check now flags any action after a jump ("Actions
  after a jump never run"), and no longer flags actions after Restart slide.
  Thanks to the Codex review on #9 for the Restart slide catch.

## Opening newer Storyline files: pictures found by SHA-256
- Newer Storyline builds record each picture's checksum as SHA-256
  (`checksum`) where older ones used MD5 (`md5Checksum`). Open Storyline now
  reads both, so pictures from newer files no longer go missing.
- An entry with no checksum at all falls back to the one media file of the
  same size.
- Both come from CourseCraft's `.story` format notes.
- Tests: new runtime cases in `why-log`, updated `logic-guard`, and two new
  pictures in the `story-import` browser suite.

# v6.53

## Test course: the course tests itself
- **Publish dialog > Test course > Run the autopilot.** Midline plays the
  course the way a learner would, twice: once answering every question right
  and once answering every question wrong. It presses Next, clicks the
  buttons that lead on, answers questions (including slides graded by their
  own triggers), submits and lets timelines end.
- It then reports, with a **Go to slide** button on each finding:
  - where a learner gets **stuck** (Next hidden or locked and nothing to
    click), or goes round in circles;
  - a course that **never completes**, a right-answer run that does not
    complete, or a wrong-answer run that completes when completion needs a
    pass;
  - **resume** that puts the learner on the wrong slide or changes the score;
  - resume data over the **SCORM 1.2** limit;
  - slides neither run reached (left out when an open course menu can reach
    them).
- It models the learner on the real runtime. No media plays and author
  JavaScript does not run, so a course that moves on from code alone can
  show as stuck.
- The idea is CourseCraft's Course Autopilot; the code is new
  (`src/engine/autopilot.ts`).

## Preview panels sit beside the slide
- Live values and Why? now dock to the right of the course in Preview, and
  the slide shrinks to fit, instead of the panel covering it. On a phone-size
  preview the panel floats over the slide as before.
- Tests: `autopilot` unit tests, a new `autopilot` browser suite, and the
  `why-panel` suite checks the panel and the slide don't overlap.

# v6.54

## Course report
- **Report**, beside the issues count in the top bar (or Ctrl+K, "Course
  report"), puts every publish check and the Test course results in one
  place, sorted into three buckets: **Fix before publishing**, **Check in
  Preview** and **Nothing to do**, each with a count.
- Read it **by issue** or **by slide**, search it by slide, object or issue,
  and show or hide the checks that passed. A check about several objects (each
  image missing alt text, say) lists each one.
- Every finding has a button to its slide, object or trigger.
- **Save report** (Markdown), **Save JSON** and **Copy report**, to keep with
  the course or send to a reviewer. "Check for" switches the target (SCORM
  1.2, SCORM 2004, xAPI, Web), since some checks depend on it.
- A slide the publish checks already call unreachable is not listed again by
  Test course.
- The layout comes from Xogogy's course report.
- ROADMAP: the review site now includes hooking into review services people
  already use (ReviewMyElearning, SCORM Cloud) and pulling comments back.
- Tests: `course-report` unit tests and browser suite.

# v6.55

## Try the player's button effects in Course settings
- The **Live preview** in Course settings > Player now uses the player's own
  button effects: point at its buttons to try the **hover effect**, and the
  **Next / Submit emphasis** plays there as you change it.
- **Try it in Preview** under the preview closes Course settings and opens
  the course in Preview from slide 1.
- The Course report gets an accessibility check in the light editor theme.
- Tests: `course-settings` checks the hover and emphasis in the preview and
  Try it in Preview; `light-theme` adds the Course report.

# v6.56

## Fixes from the Codex reviews on #10 and #11
- **Go to slide** aimed at the slide you're on now ends the event like any
  other jump. Restart slide still carries on.
- **Logic Guard** no longer flags actions after Next on the last slide or
  Previous on the first: those go nowhere, so the actions do run.
- **Test course** only presses Submit when a learner could (shown, not
  disabled by the slide or a trigger), and only clicks what's above an open
  modal layer.
- Tests: new cases in `why-log`, `logic-guard` and `autopilot`.

# 0.2.0-alpha: Alpha 0.2 (was v6.57)

## Versions
- Midline now has a proper version: **Alpha 0.2** (`0.2.0-alpha` in
  `package.json`), shown at the left of the status bar. Each release bumps
  the last number; beta is `0.3.0-beta.1` once the checklist in ROADMAP.md
  passes. `src/version.ts` turns the number into the label; `vite.config.ts`
  injects it from `package.json`.

## One inspector for the object, the slide and the course
- The **Inspect** tab has an **Object / Slide / Course** switcher at the top.
  It follows the canvas: pick something and it shows the object; clear the
  selection and it goes back to the slide. You can pick Slide or Course at
  any time.
- A header names what you're looking at ("Start button", "Button · Base
  layer"), with the lock button beside it.
- **Find a setting** filters the sections below it and opens the ones that
  match ("rotation" leaves Layout; "auto-advance" leaves Timeline).
- The slide's settings now fold into sections like an object's.
- **Effects** and **Animate** show how many effects and animations the
  object has. Emphasis counts under Animate, where it is set.
- **Course** is a list of cards with a status line each: Completion and
  reporting (flagged when it isn't set up), Player, Theme, Question banks,
  Resources and glossary, Variables and the Course report. Each opens where
  that setting lives.
- The foot of the panel counts slides, objects, interactions and media.
- Layout from Xogogy's inspector.
- Tests: new `inspect-panel` browser suite (switching, header, counts, find,
  cards, foot counts, axe).

# 0.2.1-alpha

## Logic Guard and question banks
- Next on the last slide is only treated as going nowhere when that slide
  is sure to stay last. If a question bank draws some of its slides or
  shuffles them, the slide can move earlier for some learners, and then
  actions after Next never run, so Logic Guard flags them again. The same
  goes for Previous on the first slide. From the Codex review on #14.
- Tests: three new bank cases in `logic-guard`.
- `story-import`: clicks the Info button by its id, so the docked Live
  values panel resizing the slide can't make the click miss.

## Roadmap
- Next: a perfect Storyline round trip from a real finished course, and the
  Storyline droplet (drop a `.story` in, check it, get a fixed `.story`
  back, no AI needed).

# 0.2.2-alpha

## Triggers: this object or the whole slide, grouped
- The **Triggers** tab has **Whole slide / This object** at the top. This
  object shows the selected object's own triggers and, in a second group,
  the triggers elsewhere that act on it (show, hide, state, conditions).
  The count reads "2 of 7". Add starts the new trigger on that object.
- **Group by object** lists triggers under each object in slide order, with
  slide and player triggers last. Grouped rows read as a small tree: "When
  clicked", then each action on its own line.
- Moving triggers up and down only works in the plain whole-slide list,
  since that is the order they run in; the buttons say so otherwise.
- Layout from Xogogy's interactions list.
- Tests: new `triggers-scope` browser suite (scope, grouping, tree rows,
  count, Add on the object, reorder on and off, axe).

# 0.2.3-alpha

## Fixes from the Codex reviews on #16 and #17
- **Triggers > This object** now includes triggers that show or hide the
  layer the object sits on, since they decide whether it's visible.
- **Logic Guard**: a shuffled question bank with only one slide can't move
  it, so Next on the last slide (or Previous on the first) in such a bank
  goes nowhere again and isn't flagged.
- `light-theme` checks the grouped Triggers view, This object and the
  inspector's Course cards in the light editor theme.
- Tests: a one-slide-bank case in `logic-guard`, a layer case in
  `triggers-scope`; both fail on the old code.

# 0.2.4-alpha

## Storyline import, tested against a finished client course
A 33-slide course went through Open Storyline again and again, compared
slide by slide with its Review 360 build. The course itself stays private;
the tests use small packages built from scratch.

**Looks**
- Text uses the master's text styles (Heading 1 and so on), character
  spacing, and each paragraph's space before and after. Line spacing
  follows the font, the way Storyline sets it (Gotham sits tighter than
  Open Sans). Imported paragraphs no longer pick up Midline's own gap.
- A missing font falls back to a near match (Gotham and Proxima to
  Montserrat, Calibri and Aptos to Open Sans, and so on) at the right
  weight, never to the monospace UI font.
- Styled buttons keep their words, corners, letter spacing, weight and any
  accent shapes drawn in their Normal state. Before, some came in as
  "Button".
- Shapes keep offset shadows. Arches and tabs (same-side rounded corners),
  stars, merged shapes and callouts keep their outlines.
- An object resized in Storyline is drawn at its Normal state's size, with
  that state's text margins, which is what the player shows.
- Sideways text (Rotate 270 or 90) comes in as a turned text box.
- Text entry fields keep their fill, font and prompt, and write into the
  variable they were bound to.
- A text box with its own margins no longer gets 8 px of extra padding.
- Windows system colours in text ("window", "windowtext") resolve to white
  and black; before, white titles on photos came in faded.
- Bulleted and numbered paragraphs keep their markers and indent. Lists in
  every text block show their markers again (Tailwind's reset hid them).
- Callout tails point where Storyline draws them.
- Pictures stretch to their box the way Storyline does. Images have a new
  **Stretch** fit next to Contain and Cover.

**Behaviour**
- Player buttons: Submit is recognised, and a trigger can hide a player
  button as well as disable it.
- Hover and Down states, and the author's own named states, come across
  and can be set by triggers.
- Motion paths and their Move triggers, timeline cue triggers, and "when
  the layer's timeline ends" all import and run.
- Files attached as resources come in. A trigger that opens a local file
  shows only the file name, never the author's folders.

**Save as Storyline** writes the player-button states, Hover and Down,
custom state names, layer timeline-end triggers and bound text entry
fields. Cues, motion paths, resources and the new looks are not written
back yet (next on the round-trip list in ROADMAP.md).

- Tests: new `story-import-look` browser suite.

# 0.2.5-alpha

## Fixes from the Codex review on #19
- **Save as Storyline** now writes each object's states (Hover, Selected,
  Visited, Disabled and the author's own named states) with their colours.
  Before, a trigger could name a state the saved object didn't have, so
  Storyline had nothing to switch to.
- A trigger on a timeline cue at 0 seconds now runs when the slide starts.
  The player only fired cues it passed, and nothing passes 0.
- Storyline's "Exactly" line spacing is used even when it is tighter than
  the font's own spacing ("At least" still only applies when it is looser).
- Tests: three new cases in `story-import-look` (exact spacing, a 0 s cue
  that sets a variable, and a custom state that survives Save as
  Storyline).

# 0.2.6-alpha

## Fix from the Codex review on #20
- **Save as Storyline** writes states for text boxes, pictures, lines and
  hotspots as well as shapes and buttons. Before, a trigger that set one of
  their states pointed at a state the saved object didn't have.
- Tests: `story-import-look` checks a text box's named state survives the
  save, with its colour.

# 0.2.7-alpha

## Save as Storyline: the rest of an imported course goes back out
A course opened from a `.story` now keeps what the import brought in when
it is saved as one again. Checked by saving a real 33-slide course and
opening the result in Midline: 1,398 objects matched, with the same sizes,
outlines, text styles, shadows and motion.

- **Cue points** are written as timeline markers, and "when the timeline
  reaches a cue" triggers name their marker.
- **Motion paths**: a straight path is saved as a Storyline line path next
  to its object, with its length, duration and easing, and "play motion"
  becomes a Move trigger. A path that runs on the clock gets a trigger at
  its start time. Arcs and circles are still left out, with a note.
- **"When these are all in a state"** triggers are saved as Storyline's
  state-change trigger, listing every watched object.
- **Emphasis** actions are saved as a Teeter emphasis on the object (the one
  form seen in a real file), where before they became a script note.
- **Shapes**: pen and node-edited shapes, arches and every preset Storyline
  has no direct match for are saved as their real outline. Stars, down
  arrows and rounded callouts are saved as those shapes. None of these
  become rectangles any more.
- **Looks**: drop shadows, see-through fills, letter spacing, space before
  and after paragraphs, list indents, line spacing as a multiple of the
  font's own, a text box's own margins (no extra 8 px), a button's corner
  radius, font, weight and letter spacing, and a text field's fill, line,
  font, colour and margins.
- **Resources** go back into the player's Resources tab: packed files as
  assets, web links as links.

Still different after a round trip: a styled button comes back as a shape
with its words (the extra shapes inside it are left out), triggers with an
object-state condition are left out, and "mark correct / incorrect" actions
have no Storyline form.

Not confirmed yet: the saved file has been checked by opening it in
Midline, not by a person in Storyline 360.

- Tests: new `story-roundtrip` browser suite (a made-up project saved,
  checked as XML and opened again).

# 0.2.8-alpha

## Fixes from the Codex review on #22
- **Save as Storyline**: a motion path that runs on the clock is triggered at
  its own start time. Before, the time the block appears was added on top, so
  a block entering at 4 s with motion at 1.5 s moved at 5.5 s.
- An ease with parameters, such as `back.out(1.7)`, keeps its direction
  (out) in the saved line path. It was saved as in-out.
- Tests: `story-roundtrip` has a late-appearing block with a `back.out` path.

# 0.2.9-alpha

## Save as Storyline: state conditions and button accents
- A trigger condition on an object's state ("Card one is selected", "Card
  two is not selected") is saved as a Storyline state condition. Before,
  the whole trigger was left out.
- A "mark the answer right or wrong" action is dropped on its own and the
  rest of its trigger is kept (Storyline scores through question objects,
  so the mark has nowhere to go). The save report says so.
- A styled button's extra shapes, such as an accent bar, are saved inside
  each of its states next to the face, so Storyline draws them. Opened in
  Midline again the button is still a shape with its words.
- A motion path that runs mostly up or down is marked as such.
- **Open Storyline** reads "is not in state" conditions written as `noteq`.
- Tests: `story-roundtrip` covers each of these.

Still left out on save: arc and circle motion paths. CourseCraft's notes
list Storyline's arc path but not how its curve is stored, so there is
nothing safe to copy yet.

# 0.2.10-alpha

## Save as Storyline opens in Storyline 360
First release checked by opening the saved files in Storyline 360. A ladder of
small test files (one feature each) and the full 33-slide course both open.
Confirmed in Storyline: text spacing and list indents, shadows and see-through
fills, stars, pen shapes, cue points, motion paths, state-change and emphasis
triggers, object-state conditions, button and field looks, button accent
shapes, and resources.

Fixed after Storyline refused or misread them:
- **Down arrows** need a text document, even an empty one, when their
  adjustments are set. Storyline rejected the file without it.
- **Callouts** are text shapes: Storyline rejects one without a set text
  alignment and `defTextShadow`.
- **Previous** triggers use the player Previous button's own id on every
  slide. With any other id Storyline showed "when the user clicks
  (unassigned)".
- **Submit-button triggers** (a slide-level click tied to the player Submit
  button) are read on import and written back on save. Before, every one was
  dropped when a course was opened, so Submit did nothing.
- A state border in the same colour as the fill is no longer drawn; it made a
  button look a pixel bigger on hover.
- A font that names its own weight (Gotham Black, Arial Black) is no longer
  saved as bold on top.

## Open Storyline
- **Button states with their own shapes**: a styled button's hover bar that
  wipes in from one side and out the other is kept, played in Midline's
  player, and saved back into that state. The hover's label colour is read
  from the face that carries it.
- **Bullets in symbol fonts** (Wingdings "w" is a small diamond) show as
  their character and are saved back as the same Storyline bullet.
- **Set Transparent Color** on a picture is applied (near matches count, as a
  JPEG never holds the exact colour).
- Text whose first run has a colour but no size keeps that colour.
- Tests: `story-roundtrip` covers each of these.

# 0.2.11-alpha

## Rise: a ZIP that Rise's Code block accepts
- Publishing for Rise made a ZIP with the course as `course.html`, and Rise
  refused it: "Your ZIP file must contain an index.html file." The course is
  now `index.html` at the top of the ZIP, so it can be uploaded to a Code
  block as it is.
- The older route (host the course yourself and paste a snippet) is still in
  the ZIP, under `hosted-option/`. The README leads with the upload.
- The Publish dialog says to upload the ZIP and to set completion in the
  block's own settings in Rise.
- Not confirmed yet: that Rise accepts this ZIP, and how an uploaded Code
  block reports completion to Rise. Both need a real upload.
- Tests: a `rise-zip` browser suite publishes the Rise target, checks the
  ZIP's contents and plays its `index.html`.

# 0.2.12-alpha

## Open Storyline: resources read with a byte order mark
- The Resources list was the one XML part read without first removing the
  byte order mark. On the test machine that builds the site, the browser
  then found no resources at all, the `story-roundtrip` suite failed, and the
  site had not been redeployed since 0.2.5. The mark is now removed, as it is
  for every other part.

# 0.2.13-alpha

## Save as Storyline: custom Previous triggers
- A custom "when the user clicks Previous" trigger (one that does something
  other than go back a slide) was saved with a random id, so Storyline showed
  it as "when the user clicks (unassigned)". It now takes the player's
  Previous button id, as Storyline writes it. A slide can hold only one
  trigger with that id, so a second custom Previous trigger on the same slide
  gets a warning on save.

# 0.2.14-alpha

## Open PowerPoint: text boxes keep their own margins
- A text box's margins (the PowerPoint "Internal margin" setting) were not
  read, so every imported box got Midline's default 8 px padding on each
  side. A box PowerPoint had sized tight to its words with no margins lost
  16 px of width, and a heading such as "Familiarity" wrapped mid-word. The
  margins now come across, with PowerPoint's defaults when the deck leaves
  them out.

## Roadmap
- Added "Later: 3D objects".

# 0.2.15-alpha

First batch from the Storyline gap map: the small trigger, variable and layer
features Storyline authors reach for that Midline didn't have.

## Triggers and variables
- **Change variable** is a new action with Storyline's other operations:
  multiply, divide, remainder, a random whole number between two values,
  toggle true / false, and copy from another variable. Dividing by zero leaves
  the value alone. A copy keeps the target's type (a number copied into text
  becomes text).
- **When media finishes playing**: a new event on audio and video blocks.
- **When an object loses focus**: a new event, for checking a typed answer
  when the learner leaves the field.
- **Set focus to**: moves keyboard focus (and the screen reader) to a block,
  or to the field or button inside it.
- **Play, pause and stop media** work on video blocks as well as audio. Stop
  also rewinds.

## Layers
Three of Storyline's layer properties, as switches on the selected layer:
- **Hide others**: showing this layer hides every other layer except the base.
- **Hide base**: the base layer's objects are hidden while this layer shows
  (its audio and timing carry on).
- **Block base**: layers under this one can't be clicked or tabbed to, like
  modal but without dimming them.

Logic Guard treats a block-base layer like a modal one (flagged when nothing
closes it), and counts showing a hide-others layer as a way to close a layer.

## Storyline files
- Opening a `.story`: a toggle on a true/false variable now becomes the new
  toggle action instead of a JavaScript line.
- Saving as Storyline: variable changes are written as Execute JavaScript that
  does the same thing, because the XML for Storyline's multiply, divide,
  random and copy hasn't been checked against a real file yet. A block-base
  layer is saved as a Storyline layer that prevents clicks on the base.
  Hide others and hide base aren't saved yet; the save report says so.
  Media end, lose focus and set focus triggers are reported as not saved.

# 0.2.16-alpha

Second batch from the Storyline gap map: the player.

## Learner controls
Course settings > Player > Controls has five new switches, all off by
default:
- **Volume**: a mute button and a volume slider. It reaches narration and
  every audio and video block, including ones that start later.
- **Playback speed**: 0.75x to 2x, for the slide timeline and all media.
- **Full screen** button.
- **Notes tab**: shows the slide's notes, beside Resources and Glossary.
- **Swipe for Next and Back** on touch screens. A swipe presses the player's
  own button, so a locked or hidden Next can't be swiped past.
- **Seekbar**: learners can drag it, it is read-only, or they can drag it
  once the slide has played to the end. Like Storyline, this is one setting
  for the whole course.

## Per-slide player features
The slide inspector's "Player buttons on this slide" section adds Storyline's
per-slide settings: **Seekbar** (shown or hidden), **Swipe** off,
**Menu tab** hidden and **Notes tab** hidden.

## Storyline files
- Opening a `.story` reads each slide's `navData`: a hidden seekbar, swipe
  turned off, and the menu and notes tabs turned off. This fixes the round
  trip losing the seekbar setting on every slide.
- Saving writes them back. Slides used to be saved with the seekbar hidden
  and swiping on everywhere; now the seekbar shows unless the slide hides it,
  and swipe follows the slide.
- The course-wide seekbar setting is not read from or written to `.story`
  files yet; its place in the file still has to be confirmed.

# 0.2.17-alpha

Third batch from the Storyline gap map: quiz options.

## New question settings
- **True/False** on the Insert tab (and in command search) adds a
  two-choice question with True marked correct.
- **Shuffle choices** on multiple choice questions puts the choices in a new
  order each time the learner comes to the slide.
- **Attempts** on every graded question type: Course setting (the default,
  which is Publish > Max attempts), Unlimited, or 1 to 10 for this question.
- **Numeric answers** for fill-in-the-blank: Answer type > Number, then
  equal to, not equal to, between (inclusive), greater or less than, or or
  equal to. Learners can type "1,234", "3,5" or "-2". The LMS gets a
  numeric interaction: SCORM 2004 and xAPI get the accepted range; SCORM 1.2
  only has room for an exact answer, so a range is reported without one.
- **Drop-down layouts**: matching can show a list of answers beside each
  item, and sequence can have the learner pick a position number for each
  step instead of moving rows. Sequence rows are listed shuffled.

## Not in the .story round trip yet
None of these settings are read from or written to Storyline files yet.

# 0.2.18-alpha

Fourth batch from the Storyline gap map: LMS reporting, captions and
narration speed.

## LMS reporting
- **Number of slides viewed** is a new completion rule in the Publish
  dialog: the course completes once the learner has seen that many different
  slides.
- **LMS status** for SCORM 1.2, the same pairs Storyline offers: Passed /
  Incomplete, Passed / Failed, Completed / Incomplete and Completed / Failed.
  The first word is reported when the learner finishes or passes. The second
  is reported when they fail. With Incomplete, a learner who fails stays
  incomplete and can try again. Automatic, the default, does what Midline did
  before.

## Captions
Course settings > Player > Captions sets where captions sit (bottom or top),
their size, the text color, the box color and how see-through the box is.
If the text and box colors are too close, the issues list and the Publish
checks flag it.

## Narration
The narration dialog has a Speed setting (0.8x to 1.5x) for Kokoro text to
speech. It is remembered, the same way the voice is.

## Fixes
- Color pickers can now carry an accessible name. The new caption colors
  use it.
- The narration dialog's "Record your own" heading is now an h3, which fixes
  the heading order.

# 0.2.19-alpha

Fifth batch from the Storyline gap map: tools for the whole course.

- **Import questions (CSV)** in the File menu. Each row of a spreadsheet
  becomes a question slide: multiple choice, multiple response, true/false,
  fill-in-the-blank or numeric. Rows that can't be read are listed by row
  number. The format is described in `docs/question-import.md`.
- **Replace fonts** in the File menu and command search. It lists every font
  the course uses and swaps one for another everywhere: text, buttons,
  labels and text styles. A Google font picked as the replacement is loaded
  in the published course.
- **Remove unused variables** in the Variables panel. It only offers
  variables the author made that nothing uses, checking triggers,
  conditions, widgets, %Name% references and code that names the variable.
- **Slide size presets** in the slide inspector: 16:9, 4:3, 9:16 portrait and
  1:1. "Use this size on every slide" applies the current slide's size to all
  slides. Objects keep their positions.

# 0.2.20-alpha

Sixth batch from the Storyline gap map: more trigger events, a send email
action and two layer settings.

- **New trigger events.** An object can be right-clicked (or long-pressed on
  touch). The slide has three more: the mouse leaves the slide, the learner
  swipes left, right, up or down, and the timeline reaches a set number of
  seconds. The browser's own right-click menu is only held back on objects
  that have a right-click trigger.
- **Swipe triggers replace swipe navigation** when their conditions pass,
  the same way a Next trigger replaces the Next button. They work even when
  swipe navigation is off. A slide with an up or down swipe trigger stops the
  page scrolling under the stage, except in the phone column.
- **Send email** action. It opens the learner's mail app with the address,
  subject and message filled in. Saving to Storyline writes it as a mailto
  link in an Execute JavaScript trigger.
- **Layer settings** for layers with their own timeline: "resume" picks the
  layer's timeline up where it stopped the last time it closed (for this
  visit to the slide), and clearing "allow seeking" locks the seekbar while
  the layer plays. Neither is written to Storyline yet; the save report
  says so.

# 0.2.21-alpha

Seventh batch from the Storyline gap map: player extras. All are in Course
settings > Player and off until switched on.

- **Transcript tab.** Lists the current slide's captions as plain text, on
  slides that have captions.
- **Search in the menu.** A search box above the slide list finds slides by
  title, on-slide text and notes. Every word typed has to match.
- **Custom tabs.** Tabs of the author's own beside Notes and Resources. Each
  opens a web page or shows a lightbox slide.
- **Logo** at the top of the course menu.
- **When a learner comes back**: pick up where they left off (the old
  behavior), ask them first, or start over. The question is a small dialog
  that pauses the slide behind it until they answer.
- **Player size**: fill the window (the old behavior), or never larger than
  the slide, so a small course doesn't blow up on a big screen.

None of these is written to Storyline when saving a .story file.

# 0.2.22-alpha

Eighth batch from the Storyline gap map: media, data entry and
transitions.

- **YouTube and Vimeo videos.** Paste a YouTube or Vimeo link into a video
  block's source and it plays in the platform's own player (YouTube's
  privacy-enhanced one). Show controls, autoplay (muted) and loop carry
  over, and a YouTube start time in the link is kept. The editor shows a
  labelled box instead of loading the player, so it stays offline. Saving to
  Storyline leaves an outlined box and says to add the video from the
  website.
- **Click the video to play or pause**, for videos with the controls hidden
  (Storyline 3.110).
- **Numeric entry.** "Numbers only" on a text entry field refuses letters,
  shows a number keypad on phones and keeps a number in its variable (0 while
  empty), so conditions can compare it. Saving to Storyline writes a text
  entry field and says so.
- **Oval hotspots.** A hotspot can be an oval; clicks outside the ellipse
  miss.
- **Six more slide transitions**: dissolve (blur), slide down, wipe from
  right, wipe from left, wipe up and circle. The three transition pickers
  now share one list.

# 0.2.23-alpha

Ninth batch from the Storyline gap map: editing tools and publish options.

- **Format painter.** Arrange tab > Format painter copies the selected
  object's look, and the next object you click takes it on: fill, border,
  corner radius, line ends, text settings, shadow, reflection and (between
  objects of the same type) state looks. Words, size and position stay put.
  Esc puts the painter down. Copy style and Paste style do the same in two
  steps (Ctrl+Shift+C and Ctrl+Shift+V) and paste onto several objects at
  once. Both are on the canvas right-click menu and in Ctrl+K.
- **Keyboard shortcuts window.** File > Keyboard shortcuts, or Shift+? when
  you are not typing, lists every editor shortcut.
- **SCORM 2004 3rd edition.** The Publish dialog has an edition choice for
  SCORM 2004; 4th stays the default.
- **Compress quality.** When the Publish checks offer to compress media, a
  quality choice sits above them: High (2560 px pictures, 128 kbps audio),
  Standard (1920 px, 96 kbps, as before) or Small (1280 px, 64 kbps). It is
  saved with the course.
- **Lock a slide in place in a question bank.** The padlock beside a bank
  slide makes every learner get it, at its own spot in the bank's order;
  the other places are drawn and shuffled around it. Locked slides count
  toward the draw. Question banks are still left out when saving to
  Storyline.
- The bank name field now has an accessible name, and canvas objects in the
  editor carry `data-block-id` so tests can click them.
- **Multiply and divide save to Storyline as real variable triggers.** The
  ladder Nathan opened on 2026-12-09 showed Storyline takes `op="mult"` and
  `op="div"` (not `mul`), so "multiply / divide a number variable by a
  number" is no longer saved as JavaScript, and Open Storyline reads both
  back. Modulus, random, toggle and copy still travel as JavaScript until
  their XML is confirmed.

# 0.2.24-alpha

Fixes from the Codex reviews of 0.2.16 to 0.2.22.

- Variable math keeps a variable's type: number operations only on number
  variables, toggle only on true/false. The trigger editor offers only the
  operations that fit, and the runtime ignores one that doesn't.
- Random whole numbers saved to Storyline round their bounds inward, the
  same as the player (1.5 to 3.5 draws 2 or 3).
- Mute reaches autoplay audio and video once the learner touches it.
- A slide that turns the course menu off hides it even if it was open.
- A question with no attempts left stays locked when the learner leaves the
  slide and comes back: no Submit or Check, and a late answer isn't counted.
- "Number of slides viewed" counts the slides a learner actually gets (no
  lightboxes, no undrawn bank slides), and a publish check warns when the
  number asked for is more than that.
- Question import skips a row whose answer list has any choice that isn't
  one of the row's choices, naming it, instead of keeping part of the key.
- Replace fonts also reaches saved slide templates.
- Disabled right-click and swipe triggers no longer block the browser menu
  or swipe navigation, and right-click triggers work on lightbox slides.
- With "ask before resuming" on, leaving the course before answering keeps
  the saved progress instead of overwriting it with the first slide.
- Unlisted Vimeo links keep privacy hashes that use any letters.
- A numeric field shows a typed 0 again after leaving the slide and coming
  back.

# 0.2.25-alpha

Fixes from the Codex reviews of 0.2.23 and 0.2.24.

- Format painter knows which looks each object type has. A shape's fill now
  reaches a new button (whose fill was still the theme's), and painting a
  plain button onto a recolored one puts the theme fill back.
- Copy style and the format painter leave objects on a locked layer alone.
- A random number whose bounds hold no whole number (1.2 to 1.8) now does
  nothing in the player too, matching the Storyline export.

# 0.2.26-alpha

More of the small Storyline gaps.

- **Open file** trigger action (Storyline's Jump to file). It opens a file
  packed under Resources: PDFs and pictures in a new tab, other files as a
  download. The action's tray can add the file straight away. A Storyline
  Jump to file on the author's computer comes in as Open file aimed at an
  empty Resources entry, and the trigger checks say the file still needs
  attaching.
- **Bank groups**: a question bank can split its slides into groups, each
  with its own draw count, mixed together (Storyline's slide that draws from
  several banks). Slides in no group are always given. Checks warn about an
  empty group or one that draws more slides than it has.
- **Screen reader toggle** on every timeline row, like Storyline's
  accessibility column. It shows what Auto works out and a click pins the
  other choice.
- **Player accessibility**: a focus outline colour, and an optional learner
  Accessibility menu (keyboard shortcuts on or off, reduce motion, larger
  captions) that the browser remembers. Slide transitions also respect the
  system's reduce-motion setting.
- **Console in Preview**: what Execute JavaScript triggers print and the
  errors they throw, with a box to run a line with `forge` in scope.
- **Template usage**: the Templates list says how many slides use each
  template and which ones.

# 0.2.27-alpha

The last of the small Storyline gaps.

- **Word translation files**: File > Translate can export a .docx with a
  table (ID, where, original text, translation) and read it back after a
  translator fills in the Translation column, as Storyline does. Tested
  with LibreOffice and python-docx; not yet opened in Microsoft Word.
- **Equations**: the text editor has an Insert equation button. Type LaTeX,
  see a preview, choose inline or on its own line. Equations are stored as
  MathML, so the player needs no math library. Double-click one to change
  it. Save as Storyline writes them as `\(...\)` text and the report says
  so.
- **AICC** publishing (HACP): GetParam, PutParam and ExitAU, with the
  course.crs, .au, .des and .cst files an LMS asks for. Not yet run in a
  real LMS.
- **Web object folders**: a code block can show a whole folder (an
  index.html plus its files), packed into the course, or a web page at an
  address. It runs in a sandboxed frame; a checkbox trusts it with the
  course page. Save as Storyline writes the folder as a web object.
- **Spelling** (F7, File > Spelling): every piece of learner text in one
  list with the browser's spell check, a language choice, and a list of
  repeated words ("the the").
- **Drag and drop** for screen reader and keyboard users: a short how-to,
  Escape puts a picked-up item back, and the bank and each target say how
  many items they hold.
- Fixed: choosing a web object folder did nothing, because the file list
  was cleared before it was read.
- Fixed (Codex review of 0.2.26): adding a group to a bank that already had
  a draw count no longer drops ungrouped slides before any slide is in the
  group. Group mode starts with the first group.
- Fixed (Codex review of 0.2.26): Reduce motion now also covers GSAP
  effects. Emphasis loops don't start (and stop when it is switched on),
  Play motion path jumps to the path's end, entrances and exits on the
  timeline just appear and disappear, timed motion paths sit at their end
  point, and the player chrome's own animations stop too.
- Fixed (Codex review of 0.2.27): pictures named in a `srcset` list inside
  a web object folder are packed too.

# 0.2.28-alpha

First of the medium Storyline gaps: what a slide does when the learner
comes back to it.

- **When revisiting** on every slide (Slide settings): Reset to initial
  state (the default, and how every slide worked until now), Resume saved
  state, or Automatically decide. A resumed slide comes back with its object
  states, shown and hidden objects and layers, the learner's answers
  (picked choices, placed drag items, typed blanks, slider values, checklist
  ticks, flashcards, scenario path, shuffled order) and its timeline where
  it was left. A finished timeline stays finished, so its end triggers
  don't run again. Restart slide always starts fresh. Automatically decide
  resumes slides with a question or other interactive block, or an object
  with a click or hover trigger, and resets the rest.
- **Storyline files**: When revisiting is read and written for slides and
  layers, along with Hide other slide layers and Allow seeking. Prevent
  clicking on the base layer now opens as Midline's block base (no dimming)
  instead of a modal layer, which dims. The attribute values come from
  CourseCraft's notes on real files and still need opening in Storyline.

# 0.2.29-alpha

Scenes, the second medium Storyline gap.

- **Scenes** group slides in the Slides panel. New scene (the books button
  beside Add slide) starts a scene at the selected slide; on a slide that
  already starts its scene it adds a blank slide in a new scene after it.
  Each scene has a header with its name, slide count, rename, collapse and
  remove (its slides join the scene before it). Dragging a slide into
  another scene moves it there, and deleting the first slide of a scene
  keeps the rest of that scene together.
- **Go to scene** trigger action: jumps to the scene's first slide the
  learner can reach. Trigger checks flag a deleted scene, Logic Guard treats
  it as a jump, and the unreachable-slide check follows it.
- The **player menu** shows a heading per scene when there are two or more.
  Scene names are listed for translation and find and replace.
- **Storyline files**: scenes and their names are read and written, along
  with the menu tree and file summary entries Storyline keeps for them. Not
  yet opened in Storyline.

# 0.2.30-alpha

Built-in variables in conditions, the third medium Storyline gap.

- **Storyline built-in variables** can be tested in any trigger condition
  (pick them under "What to test"): Project.Progress, SlidesViewed,
  TotalSlides, SlideNumber, SlideTitle, SceneNumber, ScenesViewed,
  TotalScenes and ElapsedTime; Scene.Progress, SlidesViewed, TotalSlides,
  SlideNumber and ElapsedTime; Slide.ElapsedTime; the Menu versions;
  Question.Correct; Player.DisplayCaptions. Progress counts viewed slides,
  as Storyline does. Elapsed times are in milliseconds and add up across
  visits.
- The same names work as **%references%** in text, for example
  "%Project.Progress%% done".
- **Storyline files**: conditions on these built-ins are read (they used to
  be dropped with a note) and written against the blank project's own
  built-in variables. Not yet opened in Storyline.
- Storyline's Jump to scene trigger now opens as Go to scene (it was
  reported as unsupported). The action name and its `scene jumpG` come from
  CourseCraft's notes on real files.
- The condition tray's fields now have accessible names (What to test,
  Comparison, Value).

# 0.2.31-alpha

Drag over and drop on triggers for any object, the fourth medium Storyline
gap.

- Two new trigger events: **is dragged over** and **is dropped on**, each
  with the object being dragged and a drop target. An object named as the
  dragged object in one of these triggers can be dragged in the player;
  others can't. Drag over runs each time the object comes over its target;
  drop on runs when it is let go there.
- **Drag and drop** options on the dragged object (Inspect, Object): return
  to start if not dropped on one of its targets, and snap to the centre of
  the target.
- **Keyboard**: Enter or Space picks the object up, the arrow keys step it
  between its targets (running drag over), Enter drops it and Escape puts it
  back. A live region says what happened.
- Where an object was dragged is kept when the slide resumes on revisit and
  cleared when it resets. Test course drops objects onto targets that lead
  on. The Why? panel lists drops.
- **Storyline files**: Storyline's OnDrop trigger (on the dragged object,
  targets in `shape > dropLst`, as CourseCraft's notes on real files
  describe) is read and written. Drag over is written as `OnDragOver` by
  analogy; no sample file has one yet, so it needs opening in Storyline.

# 0.2.32-alpha

Submit, review, reset and print results, the fifth medium Storyline gap.

- New trigger actions: **submit results** (scores the quiz now from the
  answers given, even when the course does not score as the learner goes),
  **review results**, **reset results** (the old reset quiz, which now also
  clears each question's picked answers and the slides kept for revisit) and
  **print results**.
- **Review**: the learner walks the question slides again. Each shows the
  answer that was given, read only, with the right answer marked, under a
  banner that says "Review 2 of 5" and whether it was correct, incorrect or
  not answered. Next after the last question returns to where review began.
- **Print** opens the browser's print dialog for a plain page with the
  score, the pass mark and each question's result.
- The **results block** can show Review, Retry and Print buttons (Inspect,
  with their labels, which find and replace and translation see). Retry
  resets the results and goes to the first question.
- Answers are now kept for every graded question whether or not the course
  scores as it goes, so submit and review have something to work from.
- **Storyline files**: `SubmitQuizSL`, `ReviewQuizSL` and `ResetQuizSL` are
  read and written with `<customData>` naming the results slide. Review used
  to import as a jump to the first question. Not yet opened in Storyline.

# 0.2.33-alpha

Button sets and real check box and radio button controls, the sixth medium
Storyline gap.

- **Button sets**: any object can join a set (Inspect, Object, Button set,
  or select several and choose Make a button set). Selecting one member,
  by a click or a Set state trigger, returns the others on the slide to
  Normal. Clicking the selected member again keeps it selected. A member
  with no Selected look gets an outline so the choice shows.
- **Check boxes and radio buttons**: a button can be drawn as a check box
  or a radio button (Draw as). The box or circle shows the Selected state
  without any state styling. A check box toggles; a radio button selects
  and, in a set, clears the others.
- Screen readers hear a check box as a checkbox and a radio button as a
  radio, each with its checked state; set members are toggle buttons with a
  pressed state. Enter and Space work on all of them.
- **Storyline files**: standalone check boxes and radio buttons (`checkBox`,
  `radio` outside a quiz question) now import as these controls. Which
  button set a radio belongs to is not read yet, so the radio buttons on a
  slide share one set. On export, sets and controls are written as Selected
  states plus click triggers that clear the other members (a form Storyline
  already opens), and the report says so.

# 0.2.34-alpha

Exit animations through the Storyline round trip, the seventh medium
Storyline gap.

- **Save as Storyline** now writes each object's exit effect (`<exit>`
  beside `<entr>` in `animEffect`), not just its entrance. Zoom, spin,
  bounce and swivel are now written for entrances too, instead of a fade.
- Float follows its direction (up or down) both ways.
- Effects Storyline has no match for (flip, blur and the like) are saved as
  a fade, and an object with several stacked entrance or exit effects keeps
  the first of each. The save report lists both.
- Opening the result in Midline gives back the same exits: type, side,
  length and when the object leaves.

# 0.2.35-alpha

Custom focus order per slide, the eighth medium Storyline gap.

- **Focus order** in the Slide inspector: turn on Custom focus order and
  move objects earlier or later. Tab and screen readers then go through
  each layer in that order. Objects added later come after the listed ones.
- The player puts the objects in the page in focus order and keeps their
  stacking with z-index, so nothing changes on screen.
- Duplicating a slide keeps its focus order.
- **Storyline files**: the focus order is not written yet (Storyline's
  Focus Order has no known XML form); Save as Storyline names each slide
  that had one so it can be set again there. The phone column keeps its own
  reading order.

# 0.2.36-alpha

Freeform questions on any slide, the ninth and last of the high-priority
medium Storyline gaps (Storyline's Convert to Freeform).

- **Question** in the Slide inspector turns any slide into a graded
  question whose answers are objects already on it:
  - **Pick one** and **Pick many**: tick the objects that are choices and
    mark the right ones.
  - **Drag and drop**: tick the drag items and say which object each one
    belongs on. An item with no target has to stay off every target.
  - **Text entry**: pick a text entry field and list the accepted answers.
  - **Shortcut key**: set the key. The right key is correct and any other
    key is wrong, graded on the key press.
- Attempts, and Correct, Incorrect and Try again feedback layers, are set
  in the same place. **Add feedback layers** makes a Correct and an
  Incorrect layer with a Continue or Close button.
- In the player, choices read as radio buttons or check boxes, drag items
  snap onto targets and go home when they miss, and Submit shows on the
  slide even when the course hides it. Submit with no answer asks for one.
  A finished question stops taking answers, and Review results shows what
  was answered with the right choices marked.
- New trigger action **submit this slide's question**, for your own Submit
  button (the player's Submit then stays out of the way).
- The question counts toward the score like a quiz block. Test course
  answers it right and wrong, and the publish checks say when a question
  has no right answer, a deleted object or layer, or no way to submit.
- Duplicating a slide keeps its question.
- **Storyline files**: pick one, pick many, drag and drop and text entry
  are saved as Storyline's own freeform question on the slide's own shapes,
  with your layers as its feedback layers and the player's Submit button
  turned on. Not opened in Storyline yet. A shortcut key question is not
  written (no known form), and the save report says so. A freeform question
  opened from a .story file still arrives as triggers, as before.

# 0.2.37-alpha

American spelling in the interface: "center", "colors", "canceled",
"grayed out", "labeled" and "gray" in the few labels and messages that used
British spellings. Nothing else changes.

# 0.2.38-alpha

- **Save as Storyline** no longer writes "drag over" triggers. Storyline
  opened a file with one but showed an error, whichever way the target was
  stored, so the trigger is left out and the save report says so. Drop on
  triggers are confirmed and still written. Drag over still works in Midline.

# 0.2.39-alpha

- **New trigger events: an object starts to overlap another, and stops
  overlapping it.** Storyline calls these "object intersects" and "object
  intersection ends". They fire however the object moves: dragged by the
  learner, carried by a motion path, or appearing on top of the other one.
  Objects that already overlap when the slide starts count as starting
  then. Hidden objects, and objects on hidden layers, overlap nothing, and
  edges that only touch don't count. Pick the other object on the trigger's
  chip, the same way as a drop target.
- **Storyline files**: "starts to overlap" is written as `OnIntersect` on
  the moving object with the other one in `intersectLst` (the form real
  files use, not yet opened by us in Storyline). "Stops overlapping" has no
  known form, so it is left out and the save report says so. Both are read
  from .story files.

# 0.2.40-alpha

- **Contrast check.** The issues list (and the Publish checks and course
  report) now flag learner text that is hard to read against what is behind
  it: under 4.5:1, or 3:1 for large text (24 px, or 18.66 px bold), as WCAG
  1.4.3 asks. Each text gets its own row with the ratio and a Show button.
  It judges text blocks (inline colors included) and buttons with their own
  text color, against the solid shape directly under the text or the
  slide's color or gradient (the worse end). Text over a picture or video,
  or on a see-through color, is skipped rather than guessed.

# 0.2.41-alpha

- **Word storyboard** (File menu and command search), like Storyline's
  Publish > Word. One .docx with a section per slide, under its scene: the
  text on screen as plain text, the right answers of its questions (quiz
  blocks and freeform questions), its notes and its triggers as plain
  sentences. Made for SME review, so it has no ids. Slide pictures are not
  in it yet.

# 0.2.42-alpha

- **Hotspot questions.** Question (Slide inspector) has a new type,
  Hotspot: tick the objects that are the areas (hotspots work well) and
  mark the right ones. The learner clicks anywhere on the slide and a mark
  shows the spot; Submit grades it, right when the click is inside a
  correct area. A click outside every area is wrong. Keyboard users tab to
  the areas and pick one with Enter or Space (it is marked in its middle).
  Test course answers it right and wrong, the Word storyboard lists the
  right areas, and Save as Storyline reports it as not saved (no known
  form for Storyline's freeform hotspot yet).
- **Feedback layers hide each other.** Grading a freeform question again
  hides its other feedback layer (Try again before Correct, say), the way
  Storyline's feedback layers hide the other layers.

# 0.2.43-alpha

Theme fonts for the whole course.

- Course settings > Theme has a new Fonts section with a heading font and a
  body font. Every text box that has no font of its own uses them: headings
  (h1 to h6) take the heading font and everything else the body font, in the
  editor, Preview and published courses. A text box with its own font keeps
  it.
- Google fonts picked here are added to the course's font list, so published
  courses load them.
- Changing the accent color no longer drops the brand colors or fonts.
- Save as Storyline writes plain text in the body font. Headings go out in
  the body font too, since Midline has no per-paragraph font in the export yet.

# 0.2.44-alpha

Player text labels in other languages.

- Course settings > Player has a new Text labels section. Pick the player's
  language (English, Spanish, French, German, Portuguese, Italian or Dutch)
  and every word the player shows or reads out changes: the menu, search,
  playback controls, side panels, accessibility menu, resume prompt, end
  screen, phone hint, question prompts, screen reader descriptions and the
  printed results page.
- Next, Back and Submit follow the language unless the author typed their
  own label.
- "Change the wording" lists every label so the author can replace any of
  them. An empty box uses the language's own word.
- The player marks its language with a `lang` attribute, so screen readers
  pronounce it right.

# 0.2.45-alpha

Scoring by choice and feedback by choice.

- Multiple choice blocks and freeform Pick one, Pick many and Hotspot
  questions can be scored by choice. Each choice has its own points, and a
  negative number takes points away. A question is worth the most a learner
  can earn on it (the best choice for pick one, every positive choice for
  pick many). Partial points count toward the score, and the question
  counts as right once the learner earns all of it.
- The quiz score is now points earned over points possible. In a course
  with no questions scored by choice, every question is worth the same, so
  scores don't change.
- `%ScorePoints%` and `%MaxPoints%` count the real points. Points survive
  resume (SCORM suspend data too) and are cleared by Reset quiz. The printed
  results show "x of y points" for these questions, and the Word storyboard
  lists each choice's points.
- Feedback by choice: a multiple choice block can show a line of feedback
  for each choice the learner picked. In a freeform question, each choice
  can show its own layer.
- Test course answers questions scored by choice both ways.
- Save as Storyline warns that scoring and feedback by choice were not
  saved, because their Storyline XML is not known yet.

# 0.2.46-alpha

Word bank questions.

- Fill in the blank has a Word bank option, like Storyline's Word Bank
  question. Learners drag a word into the blank, or press a word (mouse or
  keyboard) to place it. Pressing the blank empties it. The bank holds the
  first accepted answer plus the author's other words, shuffled for each
  visit.
- It reports to the LMS as a choice interaction.
- Opening a .story with a Word Bank form question (`whichWordIntr`) now
  gives a word bank blank instead of a multiple choice block.

# 0.2.47-alpha

Survey questions.

- Multiple choice, Sequence and Fill in the blank have a "Survey question
  (not scored)" option. Together these cover Storyline's survey Pick One,
  Pick Many, Ranking, Short Answer and How Many. A survey has no right
  answer and shows no right or wrong marks. After Submit it shows a
  message, and learners can change their answer.
- New Likert scale block (Insert > Likert): statements rated on one shared
  scale, as radio groups in a table. Each statement is sent to the LMS as
  its own likert interaction.
- Insert > Survey adds a ready-made pick one survey question.
- Survey answers go to the LMS as neutral interactions (SCORM result
  `neutral`, no correct pattern, no xAPI success). They are never part of
  the score or the question count.
- Save as Storyline warns that survey questions were saved as ordinary
  questions. Likert blocks are not written yet.

# 0.2.48-alpha

cmi5 publishing.

- Publish > cmi5 makes a ZIP with `cmi5.xml` (one course, one AU that
  launches index.html). moveOn is Completed, or CompletedAndPassed when
  completion depends on passing; the pass mark goes in as masteryScore
  when one is set.
- The published course follows the cmi5 launch rules: it trades the
  one-time fetch URL for an auth token (kept for the tab, so a refresh
  still reports), reads LMS.LaunchData, and builds every statement from
  the LMS's context template with the registration.
- initialized goes first and terminated last. completed, passed and
  failed carry the cmi5 and moveon categories and a duration; passed and
  failed carry the mastery score extension. The LMS's mastery score wins
  over the course pass mark. Passed is sent once; a failing score is sent
  once, at completion or exit, never mid-quiz.
- Browse and Review launches send only initialized and terminated.
  Slide views and answers go as allowed statements (experienced,
  answered) with the AU as parent.
- Resume uses the State API under its own id; LMS.LaunchData is never
  written. Exit course returns to the LMS's return URL after terminated
  is sent.
- Not run in a real cmi5 LMS yet. Tests use a mocked LMS and LRS.

# 0.2.49-alpha

Markers.

- New Marker block (Insert > Marker), like Storyline's: a round icon that
  opens a label with a title and text. Icon (plus, info, question mark,
  pin, star, dot or a picture), marker and icon colors, open on click or
  hover, label position (automatic picks the side with more room, or one
  of four corners), label width, height, text size and colors, and an
  optional pulse until first opened. Resize the block to resize the icon.
- In the player the icon is a button with aria-expanded; the label closes
  with Escape, its close button, a click outside or a second click, and
  sits in front of every other object while open. Opening it sets
  mk_{blockId}_done when the course has that variable.
- Open Storyline: marker objects now come in as Marker blocks, keeping
  their text, label position and size, and colors. They used to become a
  dot plus a layer.
- Save as Storyline: a marker on the base layer is saved as a round
  button that shows a layer holding the label (click the label to close
  it), and the report says so. Storyline's own marker object is not
  written: its XML is not confirmed.

# 0.2.50-alpha

Motion paths: curve, freeform and Storyline's path options.

- Two new paths on the Animate tab: Curve (a smooth line through points
  you drag on the canvas) and Freeform (straight segments through them).
  Add point and Remove last point change how many there are.
- New options for every path: Orient to path (the object turns with the
  path), Reverse path direction, Auto reverse (go and come back), and for
  paths played by a trigger, Relative start point (each play starts where
  the last one ended).
- Reduce motion still puts the object where the path ends, now including
  reversed and auto-reversing paths.
- Save as Storyline writes reverse, autoReverse, relativeStart and
  orientShape on line paths, and Open Storyline reads them. Curve,
  freeform, arc and circle paths are still left out of the .story and
  reported: their XML is not confirmed.
- Fix: since 0.2.47 the Insert tab no longer fit at 1280 px. Survey
  question and Likert scale now share a Survey menu, and Marker sits
  under Text Entry.

# 0.2.51-alpha

Scrolling panels.

- Insert > Panels > Scrolling panel adds a box whose content runs past its
  bottom edge. Learners scroll it with the mouse wheel, by dragging on a
  touch screen, or with the arrow keys, Page Up/Down, Home and End once it
  has focus. It is announced as a region named for the panel.
- Any group can become one: tick Scrolling panel in its properties, then
  make the box shorter than what it holds. The items inside keep their own
  size. Panel fill and Panel border set the background and outline.
- In the editor the panel is clipped to its box, with a scroll bar hint.
  While it is selected, what sits past the bottom edge shows faintly.
- Fix: click triggers on an object inside a group never fired in the
  player, and a group hid everything inside it from screen readers. A
  grouped object with a click trigger now takes clicks, Enter and Space,
  and each item in a group is exposed or hidden on its own.
- Save as Storyline writes a scrolling panel's items at full length and
  says so in the report: Storyline's scrolling panel XML is not known yet.
  Open Storyline still marks a Storyline scrolling panel with an outline.
- Tabs moved into the new Panels menu on the Insert tab.

# 0.2.52-alpha

Dials, and Storyline sliders and dials open as real controls.

- Insert > Slider > Dial adds a knob the learner turns, as in Storyline.
  Drag it round, click a spot on it, or use the arrow keys, Page Up/Down,
  Home and End. Screen readers hear it as a slider with its value.
- A dial is the slider block's second style, so it has the same min, max,
  step and start value, plus Turn (how many degrees from min to max, 30
  to 360) and Dial color. Style switches between Slider bar and Dial.
- Sliders and dials can now write a course variable you pick instead of
  their own slider_..._value, and start from its value, the way
  Storyline binds them.
- Open Storyline: a Storyline slider or dial now comes in as a slider
  block (a dial as a dial) with its range, step, turn and variable,
  instead of an outline. Field names come from CourseCraft's census and
  have not been checked against a real dial yet. Custom dial artwork is
  not kept, and the report says so.
- Save as Storyline still writes sliders as a web object; a dial is
  written as a slider bar there, and a bound one sets its course
  variable.
- Logic Guard no longer says a variable "never changes" when a text
  entry field, slider or dial is bound to it.

# 0.2.53-alpha

Storyline's JavaScript API.

- Execute JavaScript triggers, code blocks and Preview's console now run
  Storyline 360's Advanced JavaScript API: `object()` with x, y, rotation,
  scale, opacity, depth, state, style and pointer handlers; `getVar` and
  `setVar`; `triggerObject`; `pointerX`/`pointerY`; `showLayer`,
  `hideLayer`; `jumpToSlide`, `jumpToScene`, next and previous;
  `pauseTimeline`, `resumeTimeline`, `replayTimeline`, `seekTimeline`;
  `update()`, `keydown()`, `keyup()` and `getKeyDown()`. The older
  `GetPlayer().GetVar / SetVar` works too. See docs/javascript-api.md.
- `object()` takes the object's name. `update()` loops and key handlers
  stop when the learner leaves the slide.
- An object given a click handler by script becomes a focusable button.
- Open Storyline no longer marks every imported script as needing a
  rewrite; it only flags scripts that use `object()`, since Storyline's
  object ids are not in the .story file. Save as Storyline only flags
  scripts that use Midline's `forge`.
- Fix: a shape or picture with a click trigger but no text was hidden
  from screen readers while still taking keyboard focus. It is now a
  named button.
- Not done yet: `addToTimeline()` plays the animation but it does not
  follow the seekbar.

# 0.2.54-alpha

Drag and drop options.

- A drag and drop question (Slide inspector, Question) has Storyline's
  Drag & Drop Options: how a dropped item sits (a small fan, a loose pile,
  side by side in the target, on the center, or where it was let go),
  whether a target holds one item (a second one sends the first back),
  when an item goes back to its start (unless it lands on any target, only
  on its right target, or never), and showing the items one at a time.
- Drag items change to their Drop Correct and Drop Incorrect states by
  themselves, after Submit (the default, as in Storyline) or as soon as
  they are dropped. An item and the target under it show their Drag Over
  state while it is dragged across. States a .story brings in under those
  names work with no setup, and "Add correct and incorrect looks" gives
  the items a green and a red look.
- Test course answers these questions with every option on, and the
  question check flags two items that belong on a target that holds one.
- Not done yet: the options are not written to or read from a .story
  (their XML is not known); the export says so.

# 0.2.55-alpha

Several quizzes and a quiz timer.

- Course settings has a Quizzes page. A quiz is a set of question slides
  scored together, with its own pass mark, so a course can hold a pretest
  and a final exam and keep them apart. With no quizzes a course works as
  before: one score over every question.
- A results card can show one quiz, and its Review, Retry and Print
  buttons then work on that quiz alone. The submit, review, reset and
  print results actions and the score condition can each name a quiz, and
  text can read one with `%Quiz1.ScorePercent%`, `PassPercent`,
  `ScorePoints`, `PassPoints` and `MaxPoints` (the Quizzes page shows the
  name to use).
- "The score sent to the LMS" picks the quiz that decides the reported
  score and pass or fail. Answers in the other quizzes leave it alone.
- A quiz can be timed. The clock starts on the first of its slides and
  shows in the player (time left, time used, time used out of the limit,
  or hidden: Course settings, Player). When it runs out the quiz's
  questions lock, anything unanswered counts as wrong, the learner goes to
  the slide you chose, and "time is up" is shown and spoken. One minute
  left is spoken once. The clock is saved with the learner's progress.
- The clock's wording is in all seven player languages.
- Storyline: a file with several quizzes or a timed quiz opens with a quiz
  for each, with its slides, pass mark, time limit and result slide.
  Saving writes the reported quiz, timed when it is; other quizzes are
  listed in the report.
- Publish checks flag a quiz with no questions, a timed quiz with nowhere
  to go, and a results card or LMS setting that names a deleted quiz.
- Not done yet: more than one quiz in a saved .story, the timer's start
  setting, and Storyline's player timer format. A time limit has no way
  for a learner to ask for more time.


# 0.2.56-alpha

Slide masters.

- The slide list has a Masters group. A master is edited like a slide:
  put a logo, a footer, a background or a Help button on it once.
- A slide picks its master in the Slide inspector (Master). The master's
  objects then show under the slide's own, on the stage, in thumbnails and
  in the player, and the slide takes the master's background unless it has
  its own. "Use on all slides" gives every slide the same master.
- Triggers on a master work on every slide that uses it, each slide with
  its own copy (hiding the logo on one slide leaves it on the next).
- Master objects can't be selected or moved from a slide, so they can't be
  knocked out of place. Change them on the master and every slide follows.
- A master is never a slide of the course: it has no number, Next never
  reaches it, and it is left out of the menu, scenes, banks, quizzes, slide
  counts, completion and Test course. Deleting a master takes it off its
  slides; undo brings it back.
- A published course stores a master's pictures once.
- The publish checks read each slide with its master (text contrast is
  judged over the master's artwork) and a finding about a master's object
  or trigger opens the master. A question on a master is flagged, since it
  is not scored.
- Storyline: saving writes each slide with its own copy of its master's
  objects and says so in the report.
- Not done yet: opening a .story or a PowerPoint still copies master and
  layout artwork onto each slide instead of making masters, and saving
  does not write Storyline masters. A master has no layouts under it, and
  a master's extra layers can only be shown by the master's own triggers.

# 0.2.57-alpha

Captions from speech.

- The Slide inspector has a Captions section. Generate captions listens to
  the slide's narration and any audio on its timeline and writes timed
  captions for it. A video has the same button for its own sound.
- It runs in the browser: the sound is not sent anywhere. The first use
  downloads a speech model (Whisper, roughly 80 MB), which the browser then
  keeps. Pick the language spoken first: English, Spanish, French, German,
  Portuguese, Italian, Dutch, Japanese or Chinese.
- Captions come out in readable pieces: at most two lines' worth of text
  each, cut at sentence ends and commas, with sounds such as [MUSIC] left
  out. Long recordings are cut in the pauses, not in the middle of a word.
- The same section is a caption editor, which slides did not have: change
  the words and the times of each caption, add or remove one, or open a
  .vtt or .srt file. Generated captions need a read-through; names and
  special terms are often wrong.
- The publish checks flag a narrated slide with no captions.
- Not tested with the real speech model: the build machine can't download
  it, so the tests use a stand-in for the listening step. Everything around
  it (reading the sound, timing, splitting, saving, the editor, the player)
  is tested. Try it on a real recording before relying on it.
- Not done yet: captions for audio on a layer other than the base layer,
  and word-by-word timing.

# 0.2.58-alpha

- A slide master lists the slides that use it, in the Slide inspector
  (click one to go to it) and in the slide list's tooltip, like
  Storyline's "find where a layout is used".

# 0.2.59-alpha

- **Blended results.** A quiz can now add up other quizzes, like Storyline's
  result slide that tracks other result slides. In Course settings, Quizzes,
  set a quiz's "Scores" to "Other quizzes added together" and tick the ones
  it counts. Its score is the points earned over the points possible across
  all of them (not the average of their percents), with its own pass mark.
- A results card, a trigger condition, text such as %Overall.ScorePercent%
  and the LMS can all use a blended quiz. Review and print walk every
  question in it. Submit and Retry on it submit or start over every quiz it
  counts. A blended quiz can count another blended quiz; a loop is ignored.
- A blended quiz is never timed (the quizzes in it can be). A quiz can't
  count one that already counts it.
- The publish checks flag a blended quiz that counts a deleted quiz.
- Storyline files: a result slide whose list names other result slides (or
  their quizzes) opens as a blended quiz. That XML is a guess from how the
  list works and hasn't been checked on a file Storyline saved. Saving
  writes a blended quiz as one quiz over all its questions (the same score)
  and says so in the report.

# 0.2.60-alpha

Essay and how many survey questions.

- Insert > Survey has Essay and How many. An essay is a fill-in survey
  question with a large box (up to 4,000 characters, with a count); Enter
  starts a new line. Any fill-in survey can be turned into an essay with
  the new "Essay" box in its properties. How many is a number survey
  question that accepts any number.
- SCORM 2004, xAPI and cmi5 get an essay as a neutral `long-fill-in`
  interaction with the whole answer. SCORM 1.2 has no such type, so it gets
  `fill-in`, cut to 255 characters.
- Opening a .story: Short Answer and How Many survey questions now become
  survey fill-in questions (before, they became a plain text field), and
  an Essay survey question (`essayIntr`, the expected tag) becomes an essay.
  Not yet checked against a file Storyline saved.

# 0.2.61-alpha

Text-to-speech pronunciation.

- New Course settings > Pronunciation: list words the voice says wrong and
  spell each the way it sounds ("SCORM" as "skorm", "LMS" as "L M S").
  Every narration generated after that reads the respelling. Captions and
  slide text keep the real word. "Hear it" plays one respelling in the
  voice you last used.
- Whole words and phrases only, any case; the longest match wins, so
  "SQL Server" and "SQL" can each have their own. Words that start or end
  with a symbol (C#, .NET) work too.
- The narration and audio panels say how many pronunciations apply, with a
  link to the list. Also in Ctrl+K.
- Kokoro has no phoneme or SSML input in the browser build, so this is a
  respelling list rather than Storyline's IPA pronunciation editor.
- Not tested with the real voice model (it can't be downloaded where the
  tests run); a stand-in voice checks what text it is given.

# 0.2.62-alpha

Learner text size and spacing in the player.

- The Accessibility menu in the player (Course settings > Player >
  Accessibility) has two new choices: Text size (100%, 125%, 150%, 200%)
  and "More space in text".
- Text size makes the words bigger inside their box, and the box scrolls,
  so the slide layout never moves. It applies to text boxes and to the
  quiz, survey, tabs, flashcard, checklist, scenario, results and labeled
  graphic blocks. Drag and drop, matching and sequence items keep their
  size, since zoom would throw off where they drop.
- More space in text sets line height 1.5, letter spacing 0.12em, word
  spacing 0.16em and space after paragraphs of 2em, which is the WCAG
  1.4.12 text spacing test.
- Both are remembered with the other choices in the menu, and both labels
  come in all seven player languages.

# 0.2.63-alpha

Text box options from Storyline: autofit, columns, text direction and
right-to-left.

- Autofit: "Shrink text on overflow" makes the words smaller until they fit
  the box, in the editor and the player. "Resize box to fit text" makes the
  box taller in the editor as you type. The default is still a fixed box.
- Columns: 1 to 4, with the spacing between them.
- Text direction: Horizontal, Rotate all text 90 or 270 degrees, or
  Stacked. The box stays where it is; only the text turns.
- Right-to-left text for Arabic and Hebrew.
- All are under the text box's options in the inspector.
- Save as Storyline writes right-to-left (rtl), Rotate 90 and 270 (textDir)
  and Resize box (autoFit="resize"). Storyline's attributes for shrink,
  stacked text and columns aren't known yet, so those are listed in the
  report and saved as a fixed box, horizontal text and one column.
- Open Storyline reads right-to-left text. Sideways text still comes in as
  a turned box, as before.
- A learner who picks a bigger text size in the player gets a scrolling box
  instead of shrunk text.

# 0.2.64-alpha

Nine more player languages and a right-to-left player.

- The player now comes in 16 languages. New: Arabic, Hebrew, Japanese,
  Chinese (Simplified), Korean, Polish, Russian, Swedish and Turkish. Every
  label in Course settings > Player > Text labels has a translation, and
  the author can still change any of them.
- Arabic and Hebrew lay the player out right to left: the menu moves to the
  right, Next sits to the left of Back, and the seekbar runs right to left.
  Slides keep the layout they were built with; set right-to-left on a text
  box for the words themselves (0.2.63).
- "Player direction" in Text labels can follow the language (the default)
  or be set to left to right or right to left for any language.
- Printed results use the same direction.
- The new translations were written without a native speaker's review.
  Have one check the wording before a course goes out.

# 0.2.65-alpha

Review comments, like Review 360, with no server.

- A Comments button in the top bar (and "Review comments" in Ctrl+K) opens
  the comments list, grouped by slide, with Open, Resolved and All.
- "Save a review copy" saves one HTML file. Reviewers open it in any
  browser and get a comments panel beside the slide. They can read the
  open comments, reply, add a comment for the whole slide, or pin one to a
  spot by clicking the slide. "Download my comments" gives them a small
  file to send back. Their comments stay in that browser until then, so a
  reload loses nothing.
- "Bring in reviewer comments" reads one or more of those files. Comments
  and replies join by id, so bringing in the same file twice adds nothing,
  and a file made for another course is skipped.
- Each comment shows who wrote it, when, and the object under its pin.
  You can reply, resolve or reopen, delete, or go to the slide and select
  that object. "Copy as text" copies every comment, slide by slide.
- The review copy doesn't report to an LMS or save the learner's progress.
- Not done yet: reviewers can't see each other's comments until the author
  brings them in and saves a new review copy, since there is no shared
  server. Comments are not written to .story files.

# 0.2.66-alpha

Import questions from Excel.

- File > Import questions now takes an Excel workbook (.xlsx) as well as
  CSV. It reads the first sheet, with the same columns as the CSV import.
- "Answer 1", "Answer 2"... columns work like "Choice 1"... columns. With
  no Answer column, choices that start with * are the right answers, the
  way Storyline's question template marks them. Several starred answers
  make a pick-many question.
- A file that isn't a workbook says so and adds nothing.
- Quizmaker, Engage, Replay and Peek files still can't be opened. A sample
  Quizmaker .quiz file would show whether it can use the .story importer.

# 0.2.67-alpha

An AI Assistant that edits the course, on the AI service each author chooses.

- The right panel has a new AI tab (also under Ctrl+K, "AI Assistant").
  Say what you want in your own words, such as "add a welcome slide with a
  Start button" or "make this button open a layer with more detail", and
  the assistant makes the change while you watch.
- It can read the course and add, change and delete slides, layers,
  objects (text, buttons, shapes, quiz questions and the rest), variables
  and triggers, and set when an object appears and how it animates in.
  It can write Execute JavaScript triggers and code blocks when asked.
- Each step it takes is listed in the chat. Everything it does for one
  request is a single undo step, with an "Undo these changes" button
  under the reply. A step that can't be done (a trigger that names an
  object that isn't on the slide, say) changes nothing and is sent back
  to the AI to correct.
- Midline supplies no AI and has no key of its own. Each author picks a
  service and uses their own account there: Claude (Anthropic), OpenAI,
  Google Gemini, OpenRouter, or any service that speaks the OpenAI chat
  format, including a model running on their own computer (Ollama,
  LM Studio), which needs no key at all. Requests go straight from the
  browser to that service.
- The key stays in that browser, for the tab only unless "Remember the
  key on this computer" is ticked. It is never saved in the project file,
  a published course or a review copy. Pictures and other embedded files
  are not sent; the AI sees a placeholder.
- Not done: the assistant can't make pictures, audio or video, and it
  doesn't edit question banks, scenes, masters or course settings yet.
  Replies arrive whole, not word by word.
- Not tested: a real request to any service, since that needs a real
  account. The tests answer for the AI. A made-up key was sent to Gemini's
  real address from the editor, and to Claude's with curl, to check that
  the refusal comes back and is explained. docs/ai-assistant.md has the
  details.

# 0.2.68-alpha

- **SCORM 2004 2nd edition.** Publish > SCORM 2004 edition now offers 2nd
  as well as 3rd and 4th, for an older LMS that asks for it. The manifest
  calls itself "CAM 1.3", which is how 2nd edition was published. The
  course makes the same calls to the LMS in all three.
- 2nd edition keeps 4,000 characters of resume data where the later ones
  keep 64,000, so the publish checks say how much this course would use
  when 2nd is picked. Midline already trims resume data to 4,000.
- Not tested: a 2nd edition package in a real LMS.

# 0.2.69-alpha

- **Player font.** Course settings > Player > Appearance has a Player font
  choice. It sets the typeface for the player's own words: the Back, Next
  and Submit buttons, the menu, the title and the Notes, Resources and
  Transcript panels. The small preview beside the settings shows it.
- Slides are left alone. Text with no font of its own keeps the standard
  font, and the theme's heading and body fonts still apply.
- A web font picked here is added to the course's font list, so a
  published course loads it the same way it loads slide fonts (from Google
  Fonts, which needs a connection). System fonts need nothing.

# 0.2.70-alpha

- **Presenter card.** Course settings > Player has Presenter name, job
  title, bio, email and photo. Once there is a name, the course menu shows
  a card under the logo with the photo, name and title.
- With a bio or an email address the card opens on a click, or on Enter or
  Space from the keyboard, to show them. The email is a mail link.
- The name, job title and bio are in Find and replace and in the
  translation files. Emptying every field removes the card.
- The card sits in the course menu, so it shows only when the menu does.
- Fixed on the light player: the course title in the bottom bar, the menu
  heading and the current slide's name in the menu used the accent color
  as it was, which a pale accent made hard to read. They are darkened now.

# 0.2.71-alpha

- **Publish quality for the whole course.** Publish has a Media quality
  choice: As authored (the default), High, Standard or Small. With a level
  picked, every picture and audio file is compressed in the published copy
  as it is built. The project keeps its originals, so the level can be
  changed and the course published again.
- The levels are the ones the Compress button already uses: pictures at up
  to 2560, 1920 or 1280 pixels as WebP, audio as 128, 96 or 64 kbps mono
  MP3. A file used in several places is compressed once, and one that would
  come out bigger is left as it was.
- The status line counts the files while it works and then says what was
  saved. Video is not changed, because a browser can only re-encode video
  in real time; the Compress button on a large video is still there.
- Animated GIFs and SVGs are left alone. A file the browser can't read is
  published as it is.

# 0.2.72-alpha

- **Nine more slide transitions**, 25 choices in all: Wipe down, Split
  from the middle (sideways, and up and down), Blinds, Clock, Box, Diamond,
  Cover and Newsflash. They are in the course default (Course settings >
  Theme) and in each slide's own setting.
- Like the others they animate the new slide in and are skipped when the
  learner asks for reduced motion.
- Storyline's Push, Uncover, Checker, Random bars and Glitter are not
  here: they need the old slide on screen at the same time, which the
  player does not keep.

# 0.2.73-alpha

- **Freeform hotspots.** A hotspot's Shape now has Freeform next to
  Rectangle and Oval. "Draw the click area (pen)" opens the pen tool with
  the slide shown behind the drawing, so the outline can be traced over a
  picture. Straight sides, curves, the polygon and star makers and
  freehand all work, as they do for a custom shape.
- In the player only the inside of the outline takes a click or a tap.
  Keyboard use is unchanged: the hotspot is still one stop, and Enter or
  Space runs its trigger. A hint, when switched on, pulses the outline.
- A hotspot question on a slide now tests the click against the shape of
  an oval or freeform hotspot. It used to accept anywhere in the box.
- Save as Storyline writes a freeform hotspot as a rectangle round its
  outline and says so in the report. Storyline's XML for a freeform
  hotspot isn't known yet.

# 0.2.74-alpha

- **Tables.** Insert > Table adds a table block. "Edit cells" opens a grid
  to type in, add and delete rows and columns, set column widths, and make
  one cell bold, aligned or its own color. Cells copied from Excel or
  Google Sheets paste straight in, and the table grows to hold them (up to
  40 rows and 12 columns).
- Header row, header column, banded rows, text size, padding, border and
  colors are in the table's properties, with a caption that can be shown
  above the table or kept for screen readers only.
- The player draws a real table: header cells are marked as column or row
  headers and the caption names the table, so a screen reader reads it as
  one. A table taller than its box scrolls and can be reached and scrolled
  from the keyboard.
- Cell text and the caption are in find and replace and in translation.
- Save as Storyline writes one text box per cell, in the table's layout
  and colors, and says so in the report. It is not a Storyline table
  object.
- Insert tab: Table sits under Text. To keep the tab inside 1280 px, Text
  Entry moved into a Fill Blank menu (Fill in the blank, Text entry
  field).

# 0.2.75-alpha

- **Mouse pointer.** Insert > Marker > Mouse pointer adds a pointer that
  travels across the slide and clicks, for showing where to click in
  software. The object sits where the pointer ends; a round handle on the
  slide (drag it, or use the arrow keys) sets where it starts, and a
  dashed line shows the trip.
- Four pointers (arrow, pointing hand, text cursor, touch dot) in any
  color, with travel time, a curve, and a click or double click at the end
  shown as a colored ring, with an optional click sound.
- The trip follows the slide timeline, so the seekbar moves the pointer
  both ways and the sound only plays when the course is playing, at the
  player's volume. On a slide with no timeline it runs once on its own.
- With reduced motion the pointer is simply shown where it ends. Screen
  readers skip it unless the object is given an accessible name.
- Save as Storyline writes a picture of the pointer on a straight motion
  path and says so in the report. Storyline's own mouse cursor object is
  not written (its XML isn't known).
- Insert tab: Marker is now a small menu (Marker, Mouse pointer).

# 0.2.76-alpha

- **Zoom regions.** Insert > Marker > Zoom region draws a dashed frame on
  the slide. While the frame is on the timeline the player zooms in to it,
  then back out when it ends. Its bar on the timeline sets when, and Zoom
  speed sets how long the move takes.
- A region that starts as another ends pans straight across without
  zooming out. The view keeps the slide's shape and stays on the slide,
  up to 8 times.
- The zoom follows the timeline, so the seekbar moves it both ways, and
  buttons and other objects still work while zoomed. Learners never see
  the frame.
- With reduced motion the view cuts to the region instead of moving.
- The issues list warns about a zoom region on a slide with no timeline,
  or on a layer, where it can't play.
- Save as Storyline leaves zoom regions out and says so. Storyline's XML
  for them isn't known.
- The mouse pointer now follows the player's own Reduce motion switch as
  well as the system setting.

# 0.2.77-alpha

- Feedback masters. A feedback master holds the shared look of feedback layers: a panel, a Close button and a marker text box named "Feedback text" that shows where each layer's own words go. Make one with the new button beside New master in the slides panel, or "Add a feedback master" in command search.
- Any layer other than the base layer can use one: pick it under "feedback master" in the Layers panel. The master's objects are drawn under the layer's own, on the stage, in thumbnails and in the player. Change the master and every layer that uses it changes.
- A Close button on the master that hides the master's base layer closes whichever feedback layer is showing it.
- Add feedback layers on a question uses the first feedback master when the course has one. The Correct and Incorrect layers then hold only their text, placed where the marker sits.
- A slide can't take a feedback master as its slide master. Deleting a feedback master takes it off the layers that used it. The master's settings list the slides that use it.
- Storyline: feedback masters are not written as Storyline feedback masters. Each layer is saved with its own copy, and the report says so.

# 0.2.78-alpha

- AI alt text. "Alt text" on the AI Assistant tab (or "Write alt text with AI" in command search) lists every picture that has none, sends each one to the AI service you set up with the words on its slide, and shows the descriptions for you to check and change. Apply writes them to the course as one undo step. A picture the AI calls decoration is left empty and hidden from screen readers. A single picture has a Write with AI button under its Alt text field.
- AI quiz questions. "Quiz questions" on the AI Assistant tab writes multiple choice, multiple response, true or false and fill in the blank questions from the whole course, the open slide, or text you paste in. You see every question with its answer key and pick the ones to add; each becomes a question slide at the end of the course. A question whose answer key does not match its choices is left out, and the dialog says so.
- AI translation. File > Translate has a new part, "Or translate it with AI": type a language and the course text is translated in place, as one undo step. A translation that comes back with its formatting tags or a %variable% changed is not used; the result says how many were left for you to do by hand.
- All three use the AI service and key you chose for the assistant. Midline still supplies none. Each dialog says what is sent and where.
- Published courses do not carry any of the AI code.

# 0.2.79-alpha

- Sync to narration. The Sync button on the timeline (or "Sync to narration" in command search) starts each object on the slide just before the narration first says its words. It works from the slide's captions, so it needs no AI service: text is matched by its own words, pictures by their alt text, groups by the text inside them.
- You see the plan before anything moves: each object, where it starts now, where it will start, and the caption line it matched. Untick any to leave alone. Objects the narration never names, objects with no words and locked objects are listed apart and not touched.
- Words said in the first second and a half keep the object at the start. An object with no entrance animation gets a short fade (a switch turns that off). The move is one undo step.
- A slide with no captions says so and points to Captions in the Slide inspector.

# 0.2.80-alpha

Audio editor: volume and cleanup.

- New Edit audio dialog for an audio block (Properties > Edit audio) and for a slide's narration (Slide inspector, beside "Narration set", or Ctrl+K "Edit this slide's narration audio").
- Volume from 0 to 400 percent, with "Loudest without distortion", which raises the clip until its peak sits just under full level.
- Cleanup: trim silence at the start and end (narration trims the end only, so timing does not shift), cut low rumble, and quiet the background between words.
- Fade in and fade out, a waveform that shows the result, and Listen before saving.
- Save writes a new MP3 into the project as one undo step. Trimming the start of an audio block moves its start on the timeline by the same amount, so it still plays in sync.
- The sound work is in `src/editor/audioEdit.ts`; the dialog is `src/editor/AudioEditDialog.tsx`. Editor only: the player bundle does not grow.
- Not tested: real voice recordings judged by ear, stereo music (the editor mixes to mono), and long files.

# 0.2.81-alpha

Free media library.

- Insert > Image > Free media library (also in a picture's properties and Ctrl+K) opens a dialog with three tabs.
- Search pictures: searches Openverse for openly licensed pictures. "No credit needed" shows CC0 and public domain only; "Also ones that need a credit" adds CC BY and CC BY-SA. Non-commercial and no-changes licenses are never shown.
- Picking a result copies the picture into the project, fitted to the slide, with its credit filled in. Pictures over 1920 px are scaled down. If the picture's site won't let a page read it, Openverse's smaller copy comes in and the dialog says so.
- Only the search words go to Openverse, from the author's browser. No key or account is needed.
- Other free sites: Unsplash, Pexels, Pixabay, Wikimedia Commons, unDraw, Open Peeps, Open Doodles, Lucide, Tabler Icons, Material Symbols, Mixkit and Freesound, each with what it has and a short note on its terms.
- Credits: every credit written on a picture in the course, with Copy credits and "Add them to this slide as text".
- Pictures have a new Credit field (`ImageProps.credit`). It is for the author and is not shown to the learner.
- The Image button on the Insert tab is now a menu (Image, Free media library).
- Code: `src/editor/mediaLibrary.ts` and `src/editor/MediaLibraryDialog.tsx`. Editor only.
- Not tested: the live Openverse service (the build sandbox cannot reach it, so the suite answers in its place), and how many picture sites allow the full-size copy.

# 0.2.82-alpha

Timeline in its own window, and Merge shapes.

**Timeline in its own window**
- The timeline header has a new button, "Open the timeline in its own window" (also Ctrl+K: "second monitor"). The timeline moves to a separate browser window you can put on another screen.
- It is the same timeline, not a copy: dragging bars, trimming, cues, the playhead, locking and row order all edit the course in the main window as you go.
- Shortcuts pressed in that window (Delete, undo, redo, nudge) are passed to the editor. The theme and accent follow the editor.
- "Bring back" in the window, "Bring it back" in the editor, or closing the window docks it again. Reloading the editor closes it. If the browser blocks the window, a message says so.
- Code: `src/editor/PopOut.tsx` (any panel can use it later). Only the timeline pops out for now.
- The timeline's zoom slider now has a name for screen readers, and the course title box in the toolbar has one too.

**Merge shapes**
- Arrange > Merge shapes, with two or more shapes selected: Union, Combine, Fragment, Intersect and Subtract, as in PowerPoint and Storyline. Also in Ctrl+K.
- The shape at the back is the base: the result keeps its id, name, color, border, states and triggers, and Subtract cuts the others out of it.
- Works on every preset shape, rounded rectangles, callouts, pen shapes and rotated shapes. Lines, locked shapes, grouped shapes and other objects are refused with a reason.
- A result can have holes and separate pieces (`ShapeProps.rings`, drawn with the even-odd rule in the editor and the player). One undo step.
- Curves are turned into short straight segments (kept within 0.05 px), so a merged outline is no longer editable as curves in the pen tool. The pen tool edits the main outline only.
- .story: a merged shape with holes is saved as one Storyline merged shape with a figure per outline, and Storyline merged shapes now open with all their outlines, not just the largest. Not yet opened in Storyline.
- Uses the polygon-clipping library (MIT), in the editor only.

# 0.2.83-alpha

Video editing. A video on a slide can now be trimmed, cropped and adjusted without leaving Midline.

- **Edit video** in a video's properties (and in command search) opens an editor with a preview, a position bar, and Play that runs only the part you keep.
- **Trim**: type a start and end, or move the position bar and choose Start here or End here. The player, the canvas and the slide's timeline all start the video at the trim start and stop it at the trim end. "When media finishes" triggers fire at the trim end, a looping video loops inside its trim, and the learner can't drag the bar back before the start.
- **Crop**: percent cut from each side, outlined on the preview. Saving fits the height of the video on the slide to the cropped picture, so there are no black bars.
- **Volume, brightness and contrast** sliders. The video's volume scales the learner's own volume setting.
- The file itself is never changed. The edits are kept beside it, so Reset or Ctrl+Z brings the whole video back, and captions stay in step after a trim. The whole file still travels with the course.
- YouTube and Vimeo videos can't be edited (they play in the platform's player), and the editor says so.
- Save as Storyline writes the whole video and reports that the edits need to be set again with Edit Video in Storyline.

Not tested: real camera footage (the suite uses a 4 second generated clip), MP4 files in Chrome or Safari, and how exact the trim end is on long files (browsers report the time a few times a second, so it can run up to about a quarter second over).

# 0.2.84-alpha

Morph transition. A new slide transition, Morph, in the course default and per-slide transition lists.

- Objects that are on both the slide being left and the slide being shown glide from their old place, size and rotation to the new ones. Objects only on the new slide fade in. Objects that did not change stay put.
- Two objects are the same object when they are the same kind and have the same name, or are unnamed, unchanged copies (what you get when you duplicate a slide and move things). To morph an object whose content changes too, give both the same name.
- It compares with whichever slide the learner came from, so it also plays going back and after a jump.
- Objects that arrive later on the timeline, or have their own entrance animation, are left to the timeline. Groups move without stretching. On the phone column layout everything fades instead.
- The slide panel says what Morph will do for the selected slide: how many objects move, stay or fade in.
- Reduce motion turns it off like every other transition.

Not in this version: colors, text size and the slide background do not blend, and objects that are only on the old slide disappear at once instead of fading out. Slide transitions are not written to .story files (none of them are yet).

# 0.2.85-alpha

Screen recording. Insert > Video is now a menu with Video and Record the screen (also in command search).

- The browser asks which screen, window or tab to share. Options: record your voice with the microphone, and record the sound of the tab or screen where the browser offers it. Both sounds are mixed into the one recording.
- While recording, the dialog shows the time and the size so far. Stop from the dialog or with the browser's own Stop sharing button. A take stops by itself after 10 minutes.
- The take is previewed before anything is added. Add to this slide puts it on the slide as an ordinary video, sized to its shape. Add and trim goes straight into Edit video. Record again throws the take away.
- A recording made by the browser has no length in its file, so players can't show a total time or jump around in it. Midline writes the length in (WebM), so the take can be scrubbed and trimmed right away.
- Browsers that can't record the screen (phones, tablets) get a plain message instead of a button that fails.

Not in this version: Storyline's step-by-step slides (view, try and test modes built from the clicks in a recording). The recording is one video. Recordings are WebM in Chrome, Edge and Firefox, and Save as Storyline only carries MP4 video, so it leaves a recording as an outlined box and says so.

Not tested: a real shared screen (the suite uses a moving canvas in place of the browser's share picker; the microphone was Chromium's fake device), tab or system sound, Firefox and Safari, and takes longer than a few seconds.

# 0.2.86-alpha

Publish to video. The course can be saved as a video file that plays from the first slide to the last (command search, or Publish to video in the Publish dialog).

- The course fills the tab with no player frame and plays by itself: every slide runs its timeline (or a number of seconds you choose, 5 by default, when it has none) and moves on. Animations, transitions, narration and videos play. The browser records the tab, so it takes as long as the course does.
- The dialog says how many slides and about how long before you start, and afterward shows the video with its length, size and kind, and a Download video button. The file is named for the course.
- Esc stops early and keeps what was recorded. The browser's own Stop sharing button does the same.
- MP4 where the browser can write one (current Chrome and Edge), WebM otherwise, with the length written in so it can be scrubbed.
- Where the browser supports cropping a tab recording, the video is cropped to the course so there are no black bars. If the system can't hand over the tab's sound, the picture is recorded and the dialog says the video is silent.
- Nothing is clicked, so layers, quizzes and branches that wait for a learner stay as they first appear. Lightbox slides are left out.
- The course itself is not changed.

Not tested: recording a real tab. The test browser can't capture one, so the suite puts a moving canvas in place of the tab's picture. The self-playing course, the recorder, the file and the download are tested for real; the pixels in the file, tab sound and the crop are not. This needs a first run in Chrome on a real course.

# 0.2.87-alpha

Stacked and Midline-only animations now survive Save as Storyline. Before, a stack of entrance or exit effects kept only its first effect, and effects Storyline has no match for (blur, drop, flip and others) became a plain fade.

- Those objects now get an Execute JavaScript trigger that runs when the object enters. It plays the whole entrance, and the exit at the object's end time, with Storyline's JavaScript object API (opacity, position, size, turn and blur), using the same easing Midline uses. No extra library is needed.
- Objects whose effects Storyline has natively keep their native entrance and exit, as before. A native wipe stays native beside a stack.
- Learners who ask for reduced motion see the object at rest right away.
- Opening the file again in Midline reads the script back into the original effects and removes the trigger, so a round trip doesn't pile up triggers.
- The report says which objects were saved this way.

Not tested: the scripts inside Storyline. They only run in published output (Storyline 360 build 3.98 or later), not in Storyline's preview, and the id the script uses to find the object is a guess (the object's part id without its leading R). A test file is in the project files for a publish check. A wipe inside a stack plays as a fade, because the API can't clip an object.

# 0.2.88-alpha

Characters. Insert > Image > Character (also in command search) builds an illustrated person from Open Peeps parts: 65 bodies (standing, sitting, head and shoulders, including a wheelchair), 33 faces, 51 hair styles, 17 kinds of facial hair and 10 glasses, with line and fill colors.

- Each part has a grid of thumbnails and Previous / Next buttons, so you can flick through faces while watching the preview. Random makes someone new. Mirror flips the character to face the other way.
- Add to this slide places the character as an ordinary picture (SVG), sized for the slide and framed to the person, so states, animations and triggers work as they do on any picture.
- The picture remembers its parts. Select it and click Edit character in the inspector to change the face, body or colors later. The height is kept, and undo brings the old version back in one step.
- Open Peeps is by Pablo Stanley and is CC0, so no credit is needed. The picture's Credit line names it anyway.
- Characters come from a generator that's plugged in, so other sets (your own character generators, for example) can sit beside Open Peeps in the same dialog later.
- Save as Storyline writes a character as a PNG picture, like any other picture.

Not in this version: photographic characters, and a single character with several expressions as states (make a second character with a different face for now). The parts add about 1.4 MB to the editor file. Published courses don't change size, because a character is saved as one picture.

# 0.2.89-alpha

Ribbon and phone fixes.

- The Animate tab's effect gallery no longer gets cut off. The tiles are now in three short rows with the icon beside the name.
- The More button only shows up when a tab really runs out of room. Before, the Animate tab always showed it, even on a wide screen.
- Phone view (Reflow): text now wraps to the phone's width. Text boxes used to keep their desktop width inside the column, so the words ran off the side of the screen.
- Phone view (Reflow): a picture that covers the whole slide is now drawn behind the column instead of sitting in it as the first item. Before, the column started with the picture and white text ended up on a white page.

Not changed: the Console overlap and the too-big text in the phone and tablet previews from the Phishing deck. They didn't happen when the same slides were brought in from the saved .story, so they need the project file to track down.

# 0.2.90-alpha

Save as Storyline: fewer things left out.

- **Curved motion paths** (curve, freeform, arc and circle) are no longer dropped. Storyline's file form for them isn't known yet, so each one is saved as a JavaScript trigger on its object that moves it along the same path, with the same timing, easing, looping and turning. Opening the file in Midline again brings the path back. A curved path that a trigger starts is still left out and reported.
- **Rectangle callouts** are saved as Storyline's own rectangle callout, with the tail where you put it.
- **The smiley face, oval callouts and the other shapes drawn with arcs** (hearts, clouds and so on) are saved as freeform shapes with their real outline. The smiley keeps its eyes and mouth as cut-outs. Before, these came out as plain rectangles.
- The save report lists animations and motion paths that were kept as JavaScript triggers in a section of their own, saying that nothing was lost and that they play in the published course (Storyline 360 build 3.98 or later), not in Storyline's preview. Before, they were mixed in with the things that needed a look.
- AI assistant: when a local model can't be reached, the message now names Ollama's OLLAMA_ORIGINS setting and the browser's local network access prompt.

Not tested in Storyline yet: the rectangle callout, the freeform shapes with cut-outs, and the motion scripts. Test files are in the project files under storyline-ladder/round6.

# 0.2.91-alpha

AI assistant: tried for the first time with a real model (Qwen3 8B in Ollama). Asked to add a border around a slide, it said the tools couldn't do it.

- The assistant's instructions now explain shape blocks (fill, outline only, border color and width, corners) and say that a border or frame around a slide is a no-fill rectangle the size of the slide. The add block tool carries that border as a worked example.
- It is also told to check whether a block can make a visual change before saying the change is impossible.

Small local models follow examples much better than general descriptions, so more worked examples may follow as other requests trip them up.

# 0.2.92-alpha

AI assistant: built to work with a small model running on your own computer, such as Qwen3 8B in Ollama.

- **One-step tools for the common asks**: add a border, add a title or paragraph, restyle text (size, color, font, bold, alignment) on one slide or all, add a button that goes somewhere, add a button with a pop-up and a Close button, add a multiple choice question slide, and set the background. Each one does in a single call what took four or five, and copies the course's own fonts, sizes and colors. A small model manages one call far more reliably than a chain.
- **Worked examples** in the assistant's instructions, one per common request, and in each tool's description.
- **Slides by number or name** ("slide 1", "Summary") in every tool, not only by id.
- **Forgiving of near misses**: tool names in another case or with dashes, common other names for a field (slide_id for slide, border_color for color, answers for choices ...), numbers sent as text, a single answer where a list is wanted, and arguments sent as a JSON string all work now.
- **Errors that show the fix**: when a call is refused, the message lists the tool's fields and a correct example, and a wrong tool name gets the nearest names back.
- docs/ai-assistant.md explains that Ollama gives a model only 4,000 tokens of context on most graphics cards, half of what the assistant's instructions and tools take, and how to raise it.

Not tested with a real model here (the sandbox has none). A list of 25 everyday requests to try is in the project files under ai-assistant/small-model-tests.md.

# 0.2.93-alpha

AI assistant: a guard against unasked deletes.

- The assistant can only delete a slide, layer, object, variable or trigger when your message asks for something to be deleted or removed. Testing with Qwen3 8B, "add a variable called Score" added the variable and then deleted it straight away. Now a delete like that is refused, and the model is told to finish the request and stop.
- When something is deleted, the model is told exactly what (for example "Deleted the variable Score."), not just "Deleted.". The vague word was being mistaken for a request.

# 0.2.94-alpha

AI assistant: it can look things up now.

- A new **find** tool answers "where is the hotspot3 variable used?", "what uses this button?" and "which slide talks about passwords?". For a variable, object, layer or slide it lists every trigger that sets, checks or points at it (each as a plain sentence with its slide number) and every bit of text that shows the variable. For words, it lists the slides and objects they appear on, and the notes. It only reads; nothing changes.
- The assistant's instructions carry a worked example for it.

Found when Qwen3 8B said it had no way to answer "where is hotspot3 used?".

# 0.2.95-alpha

A **Format tab** appears when you select one object, like PowerPoint's and Storyline's contextual tabs.

- Click text and the ribbon opens on Format with font, size, bold, alignment, color, line height and vertical alignment. A shape gets fill (with No fill), outline color and weight, and corner rounding. A picture gets fit and alt text. A button gets its label, size, fill, text color and font. Anything else gets a name field.
- Every object also gets size and position (X, Y, width, height, turn) in the same tab. Everything stays in the inspector too; this puts the common ones where you reach first.
- The tab opens by itself when you click an object that was already on the slide, so the options for it are in front of you. It doesn't jump when you add an object from Insert (so you can keep inserting), or when you're on Animate. With two or more objects selected the tab goes away and Arrange has the align and group commands.
- The format painter and copy and paste style are on the Format tab too.
- New icons for bold and text alignment.

# 0.2.96-alpha

AI assistant: stops ending its replies with questions nobody asked for.

- Testing with Qwen3 8B, a successful title was followed by "Would you like to adjust the color, size or position?", and answering "yes" got the same question again. The instructions now say to report what changed and stop, to act on a "yes" to something it offered, and to ask only when it truly can't go on.

# 0.2.97-alpha

## 3D models
- New block: **3D Model** (Insert > Image menu > 3D model, or search "3D" with Ctrl+K). It takes a .glb, .gltf
  (self-contained), .obj, .stl or .fbx file and draws it with three.js on the
  learner's GPU. Learners drag to turn it and scroll or pinch to zoom.
- **Look**: four lighting presets (Studio, Soft, Dramatic, Flat), exposure, a
  background colour or none, and a colour for OBJ and STL files, which carry
  no materials of their own.
- **Views**: turn the model in the Format panel's live preview, then "Use as
  start view" or "Save view". Saved views have names and a trigger can move
  the camera to one.
- **Hotspots**: press + Hotspot and click the model where it goes. Hotspots
  are numbered buttons that stay stuck to that spot as the model turns, dim
  when the spot is round the back, and open a card with a title and text.
  Opening every one sets `m3d_<block id>_done`, which is registered when the
  block is inserted.
- **Motion**: an optional slow turn, and the file's own animation, played on
  load and looped or not. The animation list comes from the file.
- **Triggers**: one new action, "3D model", that moves the camera to a view,
  turns the model by some degrees, plays or pauses its animation, starts or
  stops the slow turn, or resets it. Each reads as a plain sentence in the
  trigger summary. A slide-load trigger waits for the model to finish loading.
- **Access**: the model is a focusable element named by its description, with
  the keys in its label. Arrow keys turn it (Shift for 45 degrees), plus and
  minus zoom, Home resets. Learners who ask their system for reduced motion
  get a still model, and a pause button is there whenever something moves.
  Publish checks warn about a model with no description.
- **Size**: three.js is built separately (`dist/three-engine.js`, about 750 KB,
  195 KB gzipped) and only goes into a published course that has a 3D model.
  Courses without one are the same size as before. The size breakdown in the
  Publish dialog shows models and the engine on their own line.
- The editor canvas shows a still image of each model, drawn by one shared
  renderer, so a course full of models does not run out of WebGL contexts.
- Save as Storyline leaves an outlined box where a model was, with a warning,
  for now.

# 0.2.98-alpha

Adding a text box is quicker to use.

- Insert > Text now moves the ribbon to the Format tab, so the font, size, bold, alignment and color are in front of you, and the new box opens ready to type in with its text selected. Before, you stayed on Insert and the box just sat there with a sentence about double-clicking in it.
- A new text box starts with "Type your text here" instead of an instruction about double-clicking.

# 0.2.99-alpha

AI assistant: jobs that cover every slide now finish in one go.

- Asked to put something on every slide, Qwen3 8B did a few and then asked "Shall I continue?", and sometimes didn't carry on when told to. Add text, add a button and add a pop-up now take "every slide" (slide "all"), like add border, restyle text and set background already did, so one call does the whole course and reports which slides it skipped and why (a Next button isn't added to the last slide, for example).
- When a model still stops partway and asks whether to continue, Midline answers "Yes, continue" for you, up to three times, instead of waiting for you to type it.
- The assistant's instructions say to use "all" and never to stop partway to ask.

# 0.2.100-alpha

The assistant setup now has a Free options panel.

- Three buttons fill in the form for a route that costs nothing: Ollama on this computer (a local model such as qwen3:8b, with the steps and the context length and origins settings it needs), Google's Gemini free tier, and OpenRouter's free models. Each says plainly what to expect: local models need memory, Gemini's free tier has daily limits and may use requests to improve Google's products, and not every free OpenRouter model can use tools. Still bring-your-own: Midline pays for nothing and holds no key.

# 0.2.101-alpha

The assistant's background color now shows on slides with a full-slide shape on top.

- "Make the background of every slide dark navy" changed the slide background, but slides with a locked full-slide shape (often a white or colored backdrop) still looked the same. Set background now recolors a covering shape too, locked or not, and tells the assistant when a full-slide picture covers the background, which it can't recolor, so it can say which slides stayed as they were.

# 0.2.102-alpha

The Slide inspector has a Speaker notes box.

- Speaker notes used to be reachable only inside the Narration dialog. The Slide inspector now has its own Speaker notes section, above Audio, that edits the same text. Learners see it on the Notes tab when that is on, the Word storyboard exports it, and Bake narration reads it aloud.

# 0.2.103-alpha

AI assistant: highlights go behind the text, sized to it.

- "Add a yellow highlight box behind the title" put a box on top of the title that did not fit it. A new add_highlight tool takes the title (or any object by name), sizes a box to it with room around, and slips it in behind it in drawing order. full_width: true makes a bar across the slide. The prompt has worked examples for both.

# 0.2.104-alpha

Save as Storyline: arc animation is now a real Storyline arc path, and assistant buttons stay on the slide.

- An arc motion path used to go out as a JavaScript trigger. A sample from Storyline (an arcPath with a box as long as the chord, a fifth as deep, and a turn) shows its real form, so Midline now writes a native arc path, and a Move trigger plays it like a straight line. Opening a Storyline file reads an arc path back as an arc. An arc of another depth or bowing the other way comes in as a curve through three points, with a note in the report. The depth ratio and bow side are from one sample, so a second sample or a look in Storyline would confirm them.
- The assistant's add button tool keeps a button inside the slide even when the model gives a position past the edge ("Add a Next button to every slide" left them hanging off).
- A pulse trigger the assistant made with no effect named read "Emphasize ... (undefined)" and did nothing. It now defaults to a pulse, and an unknown effect is refused with the list to pick from.
- A picture with no alt text and a shape with no words are decorative: Storyline files now mark them as hidden from screen readers (the player already did), and the Issues list no longer flags pictures with no alt text. It says how many it treated as decorative.
- Adding a text box from the credits dialog no longer takes Escape away from it (the media library dialog could not be closed).

# 0.2.105-alpha

Save as Storyline: every trigger has a name, motion plays from the object, the seekbar is on.

- Every trigger written to a .story file now has a readable name, such as "Go to the next slide when Next button is clicked." Scripted animations are named "Animate" plus the object, and motion is named "Move" plus the object.
- A "play this motion path" trigger is now kept on the object that moves, as Storyline does it (your own trigger in a re-saved file showed this). Before, it sat on the slide, and the object showed and vanished without moving.
- The player's seekbar is on in saved Storyline files (it was off in the shell even though each slide allowed it). A read-only or after-complete course setting is written too.

# 0.2.106-alpha

Save as Storyline: animations follow the seekbar, spin and swivel open, scripts are named by effect.

- Scripted animations and motion paths now read the seekbar, so dragging it, going back and replaying all land every object on the right frame. Before, they ran once from the moment the trigger fired and a seek broke them. On a layer (which has its own timeline) they still run from when the layer appears.
- Spin and swivel entrances and exits are written with dir="none", like Grow. Storyline called a slide with either one invalid without it.
- Script triggers are named for what they do and when, such as "Animate Picture: blur + spin in (starts 7.5s)" and "Move Start along its curve path (starts 1.5s)".

# 0.2.107-alpha

Save as Storyline: scrubbing no longer drifts, arcs are drawn the way Storyline draws them, and circle paths come in.

- Checked in Storyline 360 on a published course: when you seek, Storyline runs a script trigger again while the first run is still going. Each new run took the object's current, already moved and faded spot as its resting place, so the same seekbar time showed a different picture depending on how you got there (on one slide the start crept 300 px lower each time). Scripts now carry the object's authored position, and only the newest run of each script keeps going. Forward, backward and random seeks in the real player now land on the same frame.
- Arc paths use Storyline's own shape: 8 straight pieces with a flat top, stretched to the arc's box. All 26 arcs in three published courses matched it to within 0.0001. Midline's player draws arcs the same way now.
- An arc of any depth, bowing either way, stays an arc (it used to come in as a curve through three points). Arcs keep their depth and side when saved, from the sign of the box height. The extra flip for dir="u" is gone: no Storyline file uses it.
- Circle motion paths from Storyline come in: a round one as Midline's circle, an oval one as a closed curve, with a note. They start at the top and go round clockwise, as Storyline's player does (from one published sample).
- The test runners work on Windows paths.

# 0.2.108-alpha

3D models: add, move and wire hotspots right on the slide.

- Select a 3D model and it shows **+ Add hotspot** on the slide. Click the model and a numbered pin appears where you clicked. Keep clicking to add more; press Done or Esc to stop. A click beside the model adds nothing and says why. Before, the tool was a small preview further down the inspector, one click per button press, and the new pin didn't show where you clicked.
- Drag a pin to move it over the model. Click a pin to open it in the inspector. Delete removes the picked hotspot (not the model), from the keyboard or the button on the slide.
- Hotspots are now the first section of the model's settings, one card each: name, a "show a popup" switch with its text, and **When the learner clicks it** actions. The quick list covers show a layer, go to a slide, move the camera to a saved view and show an object. "Something else" opens the Triggers tab on that hotspot. The model's preview, now under "Camera", still takes clicks in add mode, so you can reach the back of the model.
- A hotspot's actions are ordinary triggers (`Trigger.hotspotId`, an On click on the model for that one hotspot). The Triggers tab lists each hotspot as a source and names it in the sentence, for example: Show layer Valve detail when hotspot "Inlet valve" on Pump is clicked. The Why? panel and Test course follow them too.
- With a 3D model selected, the ribbon's Hotspot button starts adding pins to the model instead of dropping a flat click area on top of it. The note that pops up offers the flat hotspot if that's what you wanted.
- A hotspot with its popup switched off only runs its actions in the player. A popup with no text shows just the name.
- Save as Storyline leaves hotspot triggers out, with a note, since 3D models still go out as a placeholder there.
- Engine: `pickPoster` finds the point on the model under a spot of the editor's still, and the still's pins know when the model hides them.

# 0.2.109-alpha

Storyline files: circle paths and looping paths go both ways, paths with no easing direction keep their even speed, and Pick one answers and button sets work in Storyline's player.

- A Storyline motion path whose easing direction is "none" plays at an even speed, whatever easing type it shows. Storyline publishes it as linear (checked on 36 arc and circle paths in two published courses). Midline used to read it as an ease-in-out of that type, so the object slowed down at both ends. It now comes in with no easing.
- Checked in Storyline's published player: an object on an oval path moves at a steady speed along the oval (9.6 to 10 px/s against 9.79 for an even speed, over two 30-second laps). Midline plays an imported oval with no easing the same way.
- Save as Storyline writes a Midline circle path as Storyline's own circle motion path, not a script, so authors can see and edit it in Storyline. Checked in Storyline: the saved file opens, and the published player moves each circle exactly as Midline does (clockwise from the object, counterclockwise when reversed, the right size and centre, turned to the circle's far side).
- A looping motion path is saved as Storyline's own loop: a "move along the path when its animation completes" trigger on the object. Storyline shows it as "When the animation Circle Motion Path 1 on Oval completes" and plays the path again each time it ends. Opening a Storyline file turns that trigger back into a looping path. Before, the loop was dropped with a warning on save, and on open it became a trigger that fired when the object first appeared.
- Pick one answers saved for Storyline form Storyline's own "Pick One" button set (the grpId Storyline gives them in every one of 3,070 Pick One slides checked). Before, they had none: in Storyline's player a learner who changed their answer had both answers picked, and a right answer was marked wrong. The same goes for a quiz block's single-answer choices. Checked in Storyline's published player: picking Brick and then Apple leaves only Apple picked and marks it right; Venus then Mars on a quiz block is Correct; the results slide shows 100%.
- Button sets are saved as Storyline's own button sets (grpId), not as click triggers that clear the other members, and the report no longer warns about them. Opening a Storyline file reads a grpId back as a button set, and a radio button keeps its own set. Checked in Storyline's player: one member of a set is Selected at a time.
- A freeform Pick one or Pick many answer with no Selected look gets one filled with the accent colour. Storyline shows a picked answer only through its Selected state, so before, nothing showed which answer was picked.

# 0.2.110-alpha

Pictures work like placeholders: double-click or drop to put in your own.

- Double-click an image on the canvas to pick a picture. It takes the block's place: same size, same spot, same clip shape, so a circle stays a circle. An empty image now says "Double-click or drop an image".
- Dropping a picture file on an image does the same (it already swapped the picture; it now follows the same rules).
- A clipped image still on the default "Contain" fit switches to "Cover" when a new picture goes in, so the photo fills the shape with no gaps. "Cover" and "Stretch" are left as they are.
- The swap is one undo step.
- New "Picture placeholder" box in the image panel, for template authors. A marked image shows "Double-click or drop to replace" when selected, and reads "Picture placeholder" while empty. The learner sees nothing different.
- The panel's file picker, canvas drops and placeholders all store the picture the same way (embedded in the course).

# 0.2.111-alpha

3D models: Save as Storyline keeps the model, as a web object.

- Save as Storyline writes each 3D model as a web object instead of an outlined box. Inside the web object are the model file, the 3D engine and a page with the pins, popups, Reset and Play buttons, and the same keyboard keys as Midline's player. The thumbnail in Storyline is a picture of the model.
- The web object talks to Storyline. Opening every hotspot sets m3d_<id>_done to true. A text variable, m3d_<id>_cmd, takes commands: view:<saved view name>, rotate:<degrees>, play, pause, spin:on, spin:off and reset. Midline's own 3D model trigger actions are saved as "set m3d_<id>_cmd" triggers, so they work in Storyline as well. Any trigger in Storyline can set it too.

Not tested: the web object in Storyline itself, or published from Storyline to an LMS. It was tested in a frame with a stand-in Storyline player. Like every web object, it runs in the published course and not in Storyline's slide preview.

# 0.2.112-alpha

Save as Storyline: objects keep their names, and the 3D web object checked in Storyline.

- Storyline's timeline and trigger lists show an object's typeName, not its name (tested in Storyline 360: with only name set, every button showed as "Rectangle" and every text as "Text Box"). Saved objects now carry their Midline name in typeName, so "Show top" is "Show top" in Storyline. Named web objects, videos and text-entry fields no longer get a number added ("Cube", not "Cube 1").
- Opening a Storyline file takes the name Storyline shows (typeName) when there is one.
- Checked in Storyline 360: a Midline 3D model saved as a web object opens, publishes, and works in the published player. The model and pins draw, each pin opens its card, opening both sets m3d_<id>_done (a "%m3d_<id>_done%" text on the slide changed to true), "Show top" moves the camera to the saved view, "Spin" turns the model 90 degrees each time it is pressed, and Reset brings back the start view.
- Not fixed: Storyline's editor shows a grey "Web Object" box on the slide instead of the picture of the model.

# 0.2.113-alpha

- Adding 3D hotspots works from any side of the model. With "+ Add hotspot" on, the model on the slide turns when you drag it, so you can bring the side you want to the front. A click without dragging puts a pin on the model, right under the pointer, on the side you are looking at. A ring shows where the pin will land as you move over the model.
- Turning the model to place a pin doesn't change the view learners start with. Done puts the slide back to the saved start view.

# 0.2.114-alpha

AI assistant: Google Gemini works with a fresh key again.

- Google no longer offers gemini-2.5-flash-lite to new accounts, and from 1 December 2026 it sends gemini-2.5-flash requests to gemini-3.5-flash-lite. A new key that asked for either got "Gemini does not know that model or address". Gemini now has a default model, gemini-3.5-flash-lite, used when the model field is empty. "Gemini free tier" fills it in.
- A saved choice of a retired Gemini model (2.5 Flash, 2.5 Flash-Lite, 2.0 and 1.5) moves to gemini-3.5-flash-lite when the editor opens, and the move is saved. Typing one in Settings shows which model will be used instead.
- List the models leaves out the retired Gemini models, and the "does not know that model" message points to List the models.
- Requests still go through Gemini's OpenAI-compatible chat endpoint. Google's newer Interactions API is not used.

# 0.2.115-alpha

3D models: move the camera with the timeline, or with a button, without opening Triggers.

- Camera moves on the timeline. In the model's settings, "+ Add camera move" adds a move such as "At 3 s, move to Side view over 1.5 s". It goes at the playhead if one is set. Otherwise it goes after the last move, to the next saved view, so a few clicks make a tour.
- Each move shows as a mark on the model's row in the slide timeline. Drag the mark to retime the move.
- The slide's picture of the model follows the playhead, so scrubbing or playing the timeline in the editor shows the camera moving. Hotspot pins move with it.
- In the player the camera follows the slide clock, including pause, seeking, replay and resume. Between moves the learner can still turn the model, and the next move starts from wherever they left it. With reduced motion on, the camera cuts to each view instead of flying.
- "Make a button" beside each saved view adds a button named after the view, just below the model. Clicking it moves the camera to that view. The trigger is an ordinary one, so it can be changed in Triggers.
- Camera moves run on the slide timeline only, not on a layer's own timeline.
- Save as Storyline leaves camera moves out and says so in its report. Buttons made for views are saved, since their triggers already convert.

# 0.2.116-alpha

- Opening a Storyline file brings in every kind of motion path. Before, only line, arc and circle paths came in, and an object on any other path came in with no movement. Now these come in too, each checked against the points Storyline's own published player uses:
  - Turn paths, in all four directions.
  - Square, triangle and trapezoid paths.
  - Freeform and scribble paths, as straight lines through their points.
  - Curve paths, as Midline's curve. Storyline draws the same curve.
- In Storyline, a freeform, scribble or curve path can start away from the object, which jumps to the start when the path plays. Here the path starts at the object, and the import report says how far away Storyline's start was.
- Save as Storyline writes curve and freeform paths as Storyline's own curve and freeform paths. Before, they played from a script. You can now see and edit them in Storyline, and a trigger can start them. Checked in a course published from Storyline: every point and curve handle lands where Midline puts it, and Turn to follow the path carries over.

Not checked: a turn path that is itself turned at an angle (none of the sample files have one).

# 0.2.117-alpha

3D hotspots: choose how the pins look; the AI assistant places hotspots on the model and wires them properly.

- A "Hotspot look" section under the hotspots sets the pins for the whole model: colour, size (small, medium, large), shape (circle, square, diamond), and what each pin shows. It can show its number, its name, its number and name, a plus sign, or just a dot. A pin showing its name is a small dot with the name on a label beside it.
- Learners see the same pins, and so does a 3D model saved to Storyline as a web object. The text on a pin is picked to read against the chosen colour. An opened pin turns white with the colour darkened until it reads.
- Hotspots the AI assistant adds or moves no longer float in the air. The assistant can't see the model, so its positions are guesses. The editor now moves each one onto the model's surface, along the line from the model's centre, the first time it shows the model. Hotspots you place yourself are never moved.
- The AI assistant can make a trigger for one hotspot. Before, its "move the camera when this hotspot is clicked" triggers fired when any part of the model was clicked, all at once. A trigger now takes the hotspot's id, and a wrong id is refused with the model's list of hotspots. To fix triggers it made before, ask it to give them their hotspots.
- The assistant can make a view that looks straight at a hotspot by naming the hotspot instead of guessing angles. The prompt also explains where hotspots and views sit on a 3D model.
- A hotspot's popup opens beside its pin and follows it as the model turns, instead of in the bottom corner. It opens to the left when there's no room on the right. "Popup opens" in Hotspot look can put it back in the bottom corner. The Storyline web object does the same.

# 0.2.118-alpha

3D models: turn them right on the slide, a view cube with zoom buttons, and audio for each hotspot.

- **Turn**: a new button on a selected 3D model makes it live on the slide. Drag to turn it, scroll to zoom, then "Use as start view" or "Save view" keeps what you see. Escape or Done goes back to the still. "+ Add hotspot" works from there too.
- **View cube**: while you turn a model on the slide, and in the inspector preview, a small cube in the corner turns with the camera. Click a face to look at the model from that side. Zoom buttons sit under it. Faces seen edge-on are too thin to click, but each face is a button, so the keyboard reaches all six.
- **For learners**: "Show a view cube and zoom buttons" under Interaction and motion puts the same cube in the course. It shows the cube only when learners can turn the model, and the zoom buttons only when they can zoom. Reduced motion jumps straight to the view.
- **Hotspot audio**: each hotspot card has "Audio when clicked". The audio plays when a learner clicks the hotspot and stops when its popup closes or another hotspot opens. A hotspot with no popup plays its audio to the end. The card's summary says "audio".
- The Storyline web object has the view cube, the zoom buttons and the hotspot audio too.

# 0.2.119-alpha

- AI assistant: a saved Gemini model of gemini-2.5-pro moves to gemini-3.5-flash-lite. Google stopped offering 2.5-pro to new users, so asking for it failed with "no longer available to new users". Every other Gemini 1.x and 2.x model, including dated and preview names, is treated the same way and left out of List the models, so the next model Google drops does not break the assistant. Gemma and 3.x models are not affected.

# 0.2.120-alpha

3D models: a large view, for authors and learners.

- **Authors:** a selected 3D model's edit bar has a "Large view" button. It opens the model in a big window where you can turn and zoom it (with the view cube), jump to a saved view, use what you see as the start view or save it as a new view, add hotspots by clicking the model, and click a pin to edit that hotspot in the inspector. Delete removes the picked hotspot; Escape leaves add mode, then closes the window. Keys pressed there never move or delete the model on the slide.
- **Learners:** a new setting, "Learner can open a large view", adds an "Open large view" button to the model. The large window starts where the learner was looking, has the same hotspots, popups, audio and view cube, and runs the same hotspot triggers; a camera move from a trigger happens in the large window while it is open. Closing it (Escape, the close button or a click outside) leaves the small view looking the same way and puts focus back on the button.
- Save as Storyline leaves the large view button out and says so in its report.
- The camera timeline browser test no longer fails on slow machines (it blocked the GitHub Pages deploy).

# 0.2.121-alpha

Quiz scores match Storyline's to the decimal.

- Storyline works out a score percent one of two ways, depending on its "round score up" setting (read from its published player). With it on, the percent is rounded to a whole number, so two of three right is 67%. With it off, the percent is cut to two decimals, so two of three is 66.66%, and a 67% pass mark fails it.
- Midline always rounded, but Save as Storyline wrote the setting off. A learner with two of three right passed a 67% quiz in Midline and failed the same quiz in Storyline. Save as Storyline now writes it on, so both agree.
- Opening a Storyline file with the setting off keeps it off, and Midline then scores that course the way Storyline does, to two decimals.
- Publish has a new checkbox under the pass mark, "Round the score to a whole percent", for the same setting. It's on unless a Storyline file turned it off.
- Three browser tests (SCORM conformance, media compression, xAPI) now find their files on Windows.


# 0.2.122-alpha

3D models saved to Storyline: hotspots with their popup off work as they do in Midline.

- In the web object, a hotspot with its popup turned off still opened a card. Now it opens nothing, plays its audio to the end, and counts toward "every hotspot opened", as in Midline's player.
- Clicking the pin of an open card closes the card, as in Midline. Before, it opened the card again and restarted its audio.
- Checked by opening the web object from a saved .story in a browser: the view cube turns the camera, the zoom buttons zoom, and hotspot audio plays when a card opens and stops when it closes.


# 0.2.123-alpha

Save as Storyline keeps triggers on 3D model hotspots.

- A trigger on a click of one of a 3D model's hotspots (show a layer, jump to a slide, set a variable) was left out with a warning that 3D models are not converted, which stopped being true when 3D models became web objects.
- The web object now writes the id of each hotspot clicked to a text variable, m3d_<model>_hotspot (blank first, so a second click on the same hotspot counts too). Each hotspot trigger is saved as a slide trigger that runs when that variable changes and holds that hotspot's id, with the trigger's own conditions added.
- A hotspot trigger with "or" conditions is still left out, with a warning, since Storyline can't combine it with the hotspot test.


# 0.2.124-alpha

Save as Storyline keeps camera moves on a 3D model's timeline.

- Camera moves were left out with a warning to rebuild them by hand. Each one is now a "when the timeline reaches" trigger at the move's time, which sends view:<name> to the model's web object through its command variable, the same way a button's camera trigger already did.
- The web object turns at its own speed, so a move's length isn't kept.
- Camera moves on a model on a layer are still left out, with a warning.


# 0.2.125-alpha

Numeric entry fields save to Storyline as numeric entry fields.

- A text entry field set to numbers only was saved as a plain text field on a new text variable, with a warning to replace it by hand.
- A numeric entry question in one of your own Storyline files shows Storyline's form: the same field with numeric="true", on a number variable that starts blank (val="", defaultEmptyIfZero="true"). Save as Storyline now writes that, on the field's own number variable, so Storyline triggers can compare the number.
- Opening a Storyline file reads numeric="true" back, so the field stays numbers only.

# 0.2.127-alpha

AI assistant and 3D models: close-ups that really close in, hotspots that sit on the model, and pictures in the chat.

- **Zoom in saved views now works.** A view always looked at the model's center, and the camera could not come closer than 0.45, so asking the assistant to zoom in on a small part changed numbers but not the picture. A view can now look at a point on the model and turn round it, and then it can come in as close as 0.08. When the assistant makes a view facing a hotspot, it looks at that hotspot from an angle the model doesn't block, at 0.3 unless asked otherwise. Clicking the hotspot in the player flies the camera in to it, with the hotspot in the middle of the view. Camera moves on the timeline slide over to the new spot too.
- The assistant is told plainly what zoom means: the camera's distance, where 1 frames the whole model, smaller is closer and bigger is farther (0.45 to 3 at the center, down to 0.08 for a close-up). A zoom the camera would ignore is refused with how to get a close-up instead, so it can't "zoom in" four times with nothing happening.
- **Hotspots the assistant adds land on the model.** Each new or moved one goes to the nearest point of the model's surface in the same step, and the assistant is told which ones moved and how far. Before, they were moved along a line from the model's center, which missed on shapes like an ear and left some floating.
- Reading a slide tells the assistant which hotspots float off the model and by how much. A new tool puts them back on, so "put the hotspots back on the model" fixes old ones in one request. Views that looked at a hotspot follow it.
- **Pictures in the AI chat.** Attach screenshots or photos with the paperclip, paste them, or drop them on the chat, up to 5 per message, to show what you mean. They go to Claude, OpenAI, Gemini, OpenRouter and Ollama models that can see pictures. Big pictures are scaled down first. When the chosen model can't take pictures (Qwen3 8B in Ollama, for example), the chat says so, names models that can, and doesn't send. For OpenRouter and Ollama, Midline asks the service whether the model takes images.
- Pictures stay in the chat only: they are never saved in the project, the browser's storage, or a published course. Pictures that are part of the course still go to the AI only as placeholders.

# 0.2.128-alpha

AI assistant on a 3D model with a small model on your own computer: hotspots by part name, room to work, and plain stops.

- **Hotspots by part.** Many models name their parts (the test ear names cochlea, earDrum, malleus, outerEar and more). The assistant is now told each named part's place and size with every request and when it reads the slide. A hotspot can give part: "cochlea" instead of a guessed position and goes on that part's own surface, facing out. A position given as well picks the side of the part nearest it. A part name the model doesn't have is said plainly, with the names it does have. A view can face such a hotspot in the same step, and can name it by its title or part.
- **Room to work.** A model running on your computer (Ollama, LM Studio) was sent its own earlier reasoning back every step. Qwen3 8B thinks about 1,500 tokens a step, so a request for three hotspots filled its 16,384-token context by the third step and Ollama failed. Earlier reasoning is now left out for services on your computer, and each step grows by about 300 tokens instead. Services elsewhere still get it back, since some need it.
- When a model on your computer stops partway, the chat says it most likely ran out of context length and what to do (ask for less, start a new chat, or raise Context length in Ollama's settings), instead of saying the service is busy.
- **Plain stops.** A step that fails the same way three times is reported to the model as not going to work, and a fourth try ends the request ("Stopped: the AI kept trying a step that did not work"). Before, Qwen3 8B repeated a failing step for 19 rounds.
- When every step the AI tried failed, the chat says nothing in the course changed, even if the AI's last words claim it made changes.
- Errors about missing hotspots now show how to add one, with an example.
- A flat slide hotspot block given a 3D position or a part, on a slide with a 3D model, is refused with how to add a hotspot on the model instead. Qwen3 8B mixed the two up.
- Part names come from inside the model file, so only letters, digits, spaces, dots, dashes and underscores reach the AI, at most 48 characters.
- A worked recipe for "hotspots with close-ups that the camera moves to when clicked" is in the assistant's instructions: one update_block with the hotspots and their views, then one trigger per hotspot.
- An empty reply (no words, no steps) is asked again once. A second empty reply ends the request with a plain message instead of a blank answer. Qwen3 8B sometimes thinks through the whole request and sends nothing.
- After a step works, the AI hears which steps failed earlier in the same request, so steps sent before what they needed existed get sent again. Qwen3 8B sent triggers before their hotspots and then stopped.
- After views go on a model or a hotspot trigger is added, the AI hears which of the model's hotspots still have no click trigger.
- With these, the real Qwen3 8B did the whole three-hotspot request (hotspots on their parts, close-ups, triggers) in 2 of its last 4 runs. Before, it never did.

# 0.2.129-alpha

Turned turn motion paths are checked against Storyline.

- A Storyline turn path that is itself turned (rot 30 and 135 in the test file) comes into Midline on the same points Storyline's published player uses, to within 0.01 px. The import report no longer says such a path "was placed by rule but not checked against Storyline".

# 0.2.130-alpha

3D models: the edit bar no longer sits under the view cube.

- With a 3D model selected on the slide, its edit bar (Turn, + Add hotspot, Large view, Use as start view, Save view) now floats just below the model instead of along its top edge, where the view cube covered its right end while turning or adding hotspots.
- On a small model the bar wraps to the model's width (240 px at least) instead of being cut off on the left.

# 0.2.131-alpha

Buttons have Hover, Down and Disabled states, in Midline's player and in Storyline. Text color fields show the real color.

- A button with no Hover, Down or Disabled look of its own now gets one: a little darker on hover (lighter for a dark button), darker again while pressed, and faded toward grey when disabled. An outline button changes its border and words. A look you set yourself always wins; check boxes and radio buttons keep theirs.
- Save as Storyline writes those as the button's own Hover, Down and Disabled states, the states Storyline's own buttons come with. Before, a saved button had only Normal, so it never changed under the mouse and a trigger could not switch it to Disabled. Checked in Storyline: the file opens, publishes, and the button turns to its hover color in the published player.
- The Format ribbon showed #e8eef7 as the color of text that had no color of its own, while that text is drawn in the default dark #1c211d. The ribbon and the text panel now show the real color, so picking a light color on a dark slide takes effect.
- New text added to a dark slide starts light (#f2f5f9), so it can be read right away.

# 0.2.132-alpha

Characters: a color per part, a credit link, and an easy way back into the builder.

- **A color per part.** An Open Peeps character now has its own Skin, Hair, Facial hair and Glasses colors as well as Lines and Clothes and hands. Doctors also get Scrubs, Scrubs top and Coat and mask. A color only shows up when it would change something: no beard, no Facial hair color. Pick them in the Character builder, or change them any time in the new Character section of the inspector, which opens when you select a character. The picture is redrawn with the new colors, so the canvas, Preview, the published course and Save as Storyline all show them.
- **What cannot be split.** Open Peeps draws each body as one fill shape and one ink shape, so the shirt, pants, shoes and hands share the Clothes and hands color, and dark clothes (the B half of the A and B outfits) follow Lines. The inspector says so.
- **Older characters look the same.** Skin follows Clothes and hands, Hair follows Lines, Facial hair follows Hair and Glasses follow Lines until you pick something else. Reset colors goes back to the defaults.
- **Back into the builder.** Double-click a character on the slide, or use Edit character in its Character section, to change its body, face, hair or colors. Double-clicking any other picture still replaces it with a file.
- **Credit link.** The Character builder and the Character section credit Open Peeps by Pablo Stanley with a link to openpeeps.com, for anyone who wants to support the artist. Open Peeps is CC0, so nothing is added to the published course; the picture's Credit line is filled in as before.
- The 3D model and pin color labels and the States hint now say "color".

# 0.2.134-alpha

A course theme that works like Storyline's: twelve named theme colors and two theme fonts, used by reference and carried to and from .story files.

- **Theme colors.** Course settings > Theme now lists Storyline's twelve theme colors: Text/Background Dark 1, Light 1, Dark 2 and Light 2, Accent 1 to 6, Hyperlink and Followed hyperlink. Five presets (Storyline default, Midline green, Corporate blue, Warm sunset, Grayscale) set all twelve and both theme fonts at once.
- **Every color field has a Theme colors menu**, laid out like Storyline's: one column per theme color, with its five tints and shades below it (for example Accent 1, Lighter 40%). Picking one links the object to the theme instead of copying the color, and the field says so ("Theme: Accent 1, Lighter 40%"). Change Accent 1 in the theme and everything that uses it changes, in the editor, the slide thumbnails, Preview and the published course. Typing a color or using the eyedropper unlinks it.
- The tints and shades follow Office's rule, the same one Storyline uses: a mid color gets three lighter and two darker, black only lighter, white only darker.
- **Theme fonts.** The font lists start with "Heading font (name)" and "Body font (name)", as Storyline's do. Text set to one of them follows the theme when its fonts change.
- **Storyline files, both ways.** Opening a .story loads its theme colors and fonts into the project. Objects and text that use a theme color stay linked to it, with Storyline's tint or shade kept (`accent1,07` on text, `<grad val="8"/>` on shapes); before, they were turned into fixed colors and the tint or shade was dropped. `+major` and `+minor` text becomes Heading font and Body font. A master with a theme of its own has its colors written out, as before.
- Saving as Storyline writes the project's theme into the masters and writes linked colors and fonts the way Storyline does (`schemeClr` with its variant, `accent1,08`, `+major`, `+minor`). Plain text with no font of its own is saved in the body font by reference. Confirmed in Storyline 360: both test files open, and changing the theme colors there recolors the linked objects.
- Older projects that have only an accent and brand colors work as before. Their brand swatches are still offered, and their theme starts from Storyline's colors with Accent 1 set to the course accent.
- Button hover, down and disabled looks are worked out from a linked fill's real color.

# 0.2.137-alpha

Launch check: fixes from a full walk-through of the editor and player, a second design review, a user guide and a comparison with other authoring tools.

- **Phone: wide slides sit in the middle again.** On a phone, a slide that keeps the wide layout (one with a hotspot, say) was pushed about 80 px to the left and cut off, because the "Turn your phone sideways" hint sat beside it instead of above it. The hint now floats over the top of the stage and the slide is centered and whole.
- **The menu button and Resources / Glossary tabs no longer cover the slide.** On desktop they floated over the slide's top corners (the tabs covered about 90 px of the top right). The player now keeps a strip above the slide for them, and the slide is sized to the space that is left. Phones, the landscape rail and Publish to video are unchanged.
- **The progress ring's percentage shows.** On a white slide it was drawn in the player's near-white text color. It is dark now, like the progress bar's label, and in the phone layout the ring is capped at 160 px instead of filling the screen.
- **Drag and drop on phones.** In the phone layout, each drop target is at least 96 px tall, so there is somewhere to drop.
- **The Layers strip no longer takes half the left rail.** With one layer it is one row again, so the Slides list shows twice as many thumbnails. A CSS rule for every panel in the rail was beating the compact strip's own rule.
- **"Course font (default)"** replaces "JetBrains Mono (default)" in the text Font lists. Text with no font of its own uses the course's body font, not a code font.
- **Save as Storyline no longer says a Results slide was added when none was.** Since 0.2.131 every save with a button reported "a Results slide was added at the end", because the new button-state pass copies the project and the check compared against the original. Found by the motion-curves suite.
- **Publish checks:** the SCORM resume size now says what it counts ("about 196 of 4,096 characters").
- **Save status** keeps its width while it changes between "Saving" and "All changes saved", so the toolbar buttons beside it no longer jump.
- **Demo course:** the knowledge check said "answer to unlock the next slide" while Next worked without an answer. It now says "answer it to see a trigger at work", which is what the slide shows.
- **Tablet and phone Preview show the whole device.** Tablet used to squeeze an 820 by 1180 frame into the window's height and cut the rest off. Now the device keeps its real size and shape and is scaled down as a whole to fit, with its size and zoom shown underneath. The player inside lays out exactly as it would on that device. A new **Rotate** button turns the device on its side: a phone on its side gets the side rail, as it would for a learner. The phone is now 390 by 844. Preview's debug buttons no longer cover the slide on a phone, upright or on its side.
- **Welcome:** the first step, Insert blocks, now leads with the accent and a "Start here" tag instead of four cards of equal weight.
- **Glossary:** a new term starts empty, with "For example, Phishing" as a hint, instead of the word "Term". A term with no name yet stays out of the learner's glossary.
- **Menus:** the File and Preview menus use the same row spacing as the right-click menus.
- **Timeline:** the ruler's "0s" is whole again; it was centered on the left edge and half cut off.
- **Phone Preview:** the Console, Why? and Live values buttons sit under the top bar instead of on top of the course title (Preview only).
- **User guide** (`docs/user-guide.md`): getting started, the screen, every ribbon tab, the right panel, Course settings, Preview, Publish, importing, and keyboard shortcuts. The README is up to date and links to it.
- **Comparison** (`docs/launch/comparison.md`) with Storyline 360, Rise 360, Lectora, Xogogy, iSpring Suite, Mindsmith and CourseCraft, including where Midline is behind. **Launch readiness** (`docs/launch/launch-readiness.md`) has where each beta checklist item stands.
- **Cross-browser smoke test** (`scripts/browser-smoke.mjs`): opens the editor from disk, plays the demo in Preview, publishes a web file and opens it, with no page or console errors. Passes in Chromium, Edge and WebKit (Safari's engine). CI now runs it in Firefox and WebKit before deploying.
- `scripts/capture-screens.mjs` works on Windows and takes `SCREENS_OUT` to write somewhere other than the committed screenshots.
- The media library's "Copy credits" test accepts Windows line endings from the clipboard.

# 0.2.138-alpha

Storyline files: key triggers, "not equal to" and comparisons with another variable, checked against a client course.

- **"Not equal to" kept its meaning.** Opening a Storyline file read every "not equal to" condition as "equal to", which turned the trigger's logic around without a word in the report. Storyline writes it as noteq, used about 10,900 times across Nathan's files. It now comes in as "is not". "Between" came in as "equal to" too and is now "between", with both numbers.
- **Comparing with another variable.** A condition can now compare a variable with another variable's current value instead of a fixed one, like Storyline's "Score is greater than or equal to PassMark". In the trigger panel, pick the other variable under Compare with. Storyline files bring these in (before, they compared with 0), and Save as Storyline writes them back.
- **Save as Storyline writes every comparison.** Triggers with "is not", "at most" or "between" conditions were left out of the saved file. They are now written with Storyline's own names (noteq, lte, btw).
- **Every key a trigger can use.** Key press triggers on keys like `, 1, period, slash, Enter, Tab, Escape, Page Down or F5 were left out of the saved file, and the same keys from a Storyline file came in under names Midline's player did not know. Keys now go both ways under the names Storyline uses (D1, Oemtilde, Return), including the numbered codes Storyline writes for some arrows (524325 is Left). The 1 key used to be saved as plain "1", which Storyline does not read as the 1 key.
- **Subtract.** Storyline writes Subtract as "minus"; it now comes in as a subtraction instead of a JavaScript stand-in.
- **Hide this layer.** A Continue button on a quiz feedback layer that hides "this layer" came in as a JavaScript stand-in when the layer was copied from a slide master. It now hides the layer the button is on. The client course's question slides import with nothing left to look at.
- **Freeform shapes.** A shape drawn with Storyline's freeform tool came in as a labelled placeholder box. A closed freeform (2,049 of the 2,098 in Nathan's files) now comes in as a custom shape with the same outline, so a rocket's nose cone, fins and flame look like themselves. An open freeform line still comes in as a placeholder, since a Midline custom shape is always closed.
- **More shapes.** Storyline's smiley face, right triangle, moon, striped arrow, notched arrow and pentagon arrow came in as rectangles. They now come in as the matching shape.
- **Outline widths match Storyline.** Storyline draws an outline `w` times `scale` slide pixels wide, but Save as Storyline wrote it in points at scale 0.75, so a 4 px border came out 2.25 px wide in Storyline. Opening a Storyline file made the opposite mistake: a 5 px line came in at 7 px. Both sides now use Storyline's pixels. In real Storyline, 3, 4 and 6 px outlines saved from Midline published at exactly 3, 4 and 6 px.
- **Open freeform lines.** Storyline's open freeform lines (49 in Nathan's files) came in as placeholder boxes. They now come in as open lines through the same points, with no fill. Save as Storyline writes them back as open figures, and Storyline published one as an open path with no fill.
- **"Submit interaction" with no question.** Storyline templates often keep a submit action that names no question, or one that was deleted. These did nothing in Storyline but came in as script notes; they are now left out with one line in the report.
- **More shapes come in right.** Storyline's old-style oval callouts (10 in one client course) came in as rectangles; they now come in as oval callouts with their tail. Oval and freeform hotspot areas came in as visible rectangles; they now come in as hotspots like rectangular ones. Tiny pieces of imported art drawn as two curves were dropped to rectangles; they now keep their outline.
- **"When a variable changes" on a deleted variable.** Storyline leaves triggers behind that point at variables you have deleted. Midline brought these in watching every variable, so in one client course they opened layers whenever any variable changed. They now come in switched off with a note. The import report also stops calling these "built-in Storyline variables": it names the built-in variable when there is one and says "no longer in the file" when the variable was deleted.
- **New trigger: when the learner clicks outside an object.** Storyline's "user clicks outside" (73 in the files on this machine, mostly closing a popup layer) came in switched off. Midline now has the same trigger: it fires when a click lands anywhere on the slide except that object, only while the object is showing, and not for the click that opened its layer. It saves as Storyline's own trigger on the object's layer. In real Storyline, clicking the popup did nothing and clicking off it closed the layer and set a variable.
- **Add, subtract, multiply or divide by another variable.** The Change variable action gains Add and Subtract, and "By what" can now be another number variable as well as a number. Storyline's "add Bonus to Score" kind of action (in client game courses) came in as a note that did nothing; it now comes in as this, and saves as Storyline's own form. In real Storyline, 10 plus 3, times 3, minus 3, divided by 3 gave 12.
- **Double-click and right-click triggers are saved.** Midline's "is double-clicked" and "is right-clicked" triggers were left out of Storyline files. No Storyline file on this machine has either, so the form was tested directly: Storyline opened and published both, and both fired in its player.
- **Send email, dials and smaller actions.** Storyline's "Send email to" (85 in the files on this machine) came in as a note that did nothing; it now comes in as Midline's send email, with the subject and body when the address is a full mailto link. Midline's send email was saved as a script; it is now Storyline's own action, and in real Storyline both a plain address and one with a subject and body published as Storyline's email action. "When the dial turns" triggers now work like "when the slider moves". "Close window" comes in as exit course, "print quiz results" as print results, and Storyline's do-nothing "no action" placeholders are left out quietly instead of each adding a note.
- **Pause, resume and jump on the timeline.** Storyline writes these actions as PauseTimeline, ResumeTimeline and SeekTimeline, with a capital letter, and Midline only read them in lower case, so about 630 of them across the Storyline files on this machine came in as notes that did nothing. They now come in as Midline's pause, resume and jump-to-time actions (a jump to a cue point keeps the cue's time). On save, Midline's three actions were left as script notes that did nothing in Storyline; they are now Storyline's own actions on the slide's timeline. In real Storyline, pause held the timeline for 7 seconds, resume carried it on, and a jump to 4.5 s showed a 4 s object at once.
- **"When media completes".** These triggers (85 across the files on this machine, on sounds and videos) came in switched off. They now come in as Midline's "media ends" trigger on that audio or video, and Midline's are saved on the sound or video object, which could not hold triggers before. In real Storyline, a sound saved from Midline set a variable when it finished.
- **Sliders and their triggers.** Storyline sliders came in as plain rectangles, because a slider also carries a shape outline and the shape reader caught it first. They now come in as Midline sliders on their variable, with the range from the file. Their "when the slider moves" triggers, which were switched off, now come in as "when the variable changes" triggers on the slider's variable. In a client course, three sliders and 21 such triggers now work.
- **Text fields and "loses focus".** A Storyline text field names the variable it writes in its built-in "loses focus" trigger, which was not read, so fields could come in on the wrong variable. That trigger is now read and the field bound to it. Other "loses focus" triggers, which were switched off, now come in as Midline's lose-focus trigger. On save, a text field now keeps its own triggers (they were left out), after the built-in one.
- **"Set a variable to another variable".** Storyline's assignment from another variable came in as "set to empty", which wiped the variable instead (14 times in one client course). It now comes in as a copy of the other variable, and Midline's copy is saved as Storyline's own form instead of JavaScript. In real Storyline, a field saved from Midline copied its text into a second variable and set a true/false variable when it lost focus.
- **Pictures imported as vectors.** A picture placed in Storyline as vectors (an SVG or EMF logo, icons) is kept as pieces Storyline calls importedVector, and each came in as a placeholder box. Each piece now comes in as a custom shape with its outline. On a client course's title slide, all 20 pieces of a dotted logo matched the outlines in Storyline's published output.
- **Multiply, equal, half frame, hexagon and pentagon arrow** come in with Storyline's exact outlines, checked against a test file published from Storyline (every corner within 0.01 px). The old rounded callout comes in as a rounded callout, and the cloud callout as a cloud.
- **Missing settings use their defaults.** When a Storyline setting was missing from an element that was there, the importer read it as 0 instead of the default it was given (a callout's tail, a shape's proportions, text margins).
- **Play, pause and stop media.** Storyline's Play media, Pause media and Stop media triggers came in as JavaScript stand-ins. They now come in as Midline's play, pause and stop actions on the audio or video. A Stop media with nothing named stops every audio and video on the slide. Save as Storyline writes them back the same way; before, those triggers were left out.
- **Exit course.** Storyline's Exit course (exitProject) comes in as Exit course and is saved the same way.
- **Checked in real Storyline.** A file with 22 key triggers opened and published, and each key published with the right key code. A file with "Score is at least PassMark", "is not 9", "between 2 and 8" and "at most 8" conditions opened, published and played the same as in Midline. A file with Play, Pause and Stop media and Exit course triggers on a sound opened and published as media_play, media_pause, stop and close_player on that sound. A client course opened in Midline and saved again now keeps all 37 of its key triggers.
- **Open lines stay open in the pen tool.** Opening an open freeform line in the pen tool drew it closed and filled, though the slide showed it open. The pen tool now draws it open, lets you add points only along the line, accepts two points, and Apply keeps it an open line.


# 0.2.139-alpha

Save as Storyline: characters and other SVG pictures come out sharp.

- An SVG with only a viewBox, which is how characters are stored, loads tiny in the browser: an 850 x 1200 character reads as 106 x 150 pixels. Save as Storyline turned it into a PNG that size, so in Storyline a character shown at 300 x 424 was a small picture stretched up and looked blurry. SVG pictures are now drawn at twice the size they are shown, keeping their shape (up to 4096 pixels on the long side). Photos keep their own pixels.


# 0.2.140-alpha

Slides panel: a hidden layers panel is easy to bring back, and Masters stay out of the way.

- Hiding the layers panel left only an unlabelled icon next to "Slides" to bring it back, so there was no obvious way back. A "Layers · show" bar now stays at the bottom of the sidebar; click it to open the panel again. The icon in the Slides header is gone.
- The Masters section sat open under the slides with no explanation, so it looked like it appeared out of nowhere. It now starts folded as one "Masters" line with an arrow, and remembers whether you opened it. Opened with no masters yet, it says what a master is for and how to use one. It stays open while you are editing a master.


# 0.2.141-alpha

Save as Storyline: 3D camera moves on the timeline keep their length, and Replay starts the camera over.

- A camera move set to 1.5 s turned in about 0.9 s in Storyline, because the web object always turned in 0.8 s. The timeline trigger now sends move:<ms>:<view>, and the web object turns over that time. The plain view:<name> command still works.
- Storyline keeps a web object loaded through Replay, so after a replay the camera stayed where the last move left it. A "timeline starts" trigger now puts it back to the start view first. It's left out when a move starts at 0 s, since that move sets the view itself.
- Checked in Storyline 360: the file opens and publishes. In the published player, Replay brings the camera back to the start view, and the Top move set to 1.5 s runs from 2.1 s to about 3.5 s.


# 0.2.142-alpha

Save as Storyline: camera moves on a 3D model on a layer are kept.

- Before, a camera move on a 3D model placed on a layer was dropped, and the report said so. Each move now becomes a trigger on the layer, set to its time on the layer's own timeline. That's a plain time with no cue point, so it runs counted from when the layer shows. A move at 0 s runs when the layer starts. The layer's timeline is stretched to cover the last move, and a "timeline starts" trigger on the layer puts the camera back first, so reopening the layer starts over.
- Checked in Storyline 360: the file opens and publishes. In the published data, the layer runs move:2000:Top at 6000 ms and its timeline is 8.5 s long. In the player, a button that opens the layer starts it: the model holds still, then turns to Top from about 6 s to 8 s.


# 0.2.143-alpha

AI assistant and 3D models: a hotspot with no place no longer stops the model from showing.

- Nathan asked the assistant to "readd hotspots and definitions". It wrote 15 hotspots with no position, and the model said "Could not read this model: a position is not iterable".
- The assistant now has to give every hotspot it writes a place: part: "<part name>" or position [x, y, z]. A hotspot it rewrites without a position keeps the place it had, and a position written as {x, y, z} is taken too. A new hotspot with neither is refused with what to give, and nothing changes.
- A project saved with such hotspots opens and shows its model in the editor, the player and a Storyline web object. Those hotspots are left out until they have a place, and don't hold back the "every hotspot opened" variable.
- The Issues list warns about hotspots with no place, the inspector marks them "not on the model", and get_slide tells the assistant which ones need a part or a position. put_hotspots_on_model says so too instead of failing on them.

3D models: learners can see which hotspots they've opened.

- An opened pin gets a small check, and a screen reader hears "viewed" in its name. A count on the model reads "2 of 5 viewed", then "All 5 viewed".
- Pin look has a new setting, Opened hotspots: check and count (the default), only the check, only the count, or only the pin color as before.
- The same marks show in a Storyline web object.

3D models: learners can move the model side to side.

- Right-drag or Shift-drag slides the model side to side and up and down. So do two fingers on a touch screen, and Ctrl and the arrow keys. It doesn't turn or zoom. Home puts it back.
- "Learner can move it side to side" is on for new models and off for models you already have. Authors can always slide the model in the editor, and a view saved after sliding keeps where it was looking.

# 0.2.144-alpha

Characters: hands, bare skin and shoes take their own colors.

- In the Open Peeps art, hands, feet, shoes and bare arms or legs were outlines with nothing inside. They couldn't be colored, and on a dark slide they showed the slide through them. Midline now adds filled shapes for them under the lines on 48 of the 65 bodies. Skin colors the hands and bare skin along with the face, and a new Shoes color colors the shoes.
- Shoes appears only on bodies that have shoes. Unset, shoes are white and hands follow Skin, which follows Clothes as before. The "Clothes and hands" color is now just "Clothes".
- What's left out, and why: the doctor bodies keep their shoe covers on "Coat and mask". Boots and shoes drawn solid black only get their soles colored. Some head-and-shoulders bodies (Killer, Pocket shirt, Selena and others) draw arms with an open outline, so those arms still follow Clothes.
- The shapes were found by a script that fills each closed outline. The hands and shoes among them were picked by eye, and every body was checked on a dark background. The script and the picks are in `scripts/build-open-peeps-fills.mjs` and `scripts/open-peeps-fill-labels.json`.

# 0.2.145-alpha

Storyline files, continued.

- **When an object's timeline ends.** A new trigger event, "leaves the frame (its timeline ends)". It fires when the object's timeline bar ends, or when the slide's timeline ends for an object that stays to the end. Storyline's "timeline ends" trigger on an object used to come in switched off. It now comes in as this event and saves back as Storyline's own. Checked in Storyline's published player: an object ending at 2 s fired at 2 s, and one staying to the end fired when the 5 s slide ended.
- **The changelog reads as UTF-8 again.** One character in the 0.2.140 entry had been saved in the wrong encoding.
- **"Any" and "none" in state triggers.** Storyline's "when the state of these objects changes" can watch for all of them, any of them, or none of them being in a state. Midline only had "all", so the 40 "any" and "none" triggers in the test files came in as "all" and fired at the wrong time. The trigger editor now has an "all / any / none of them" choice, the player follows it, and it saves to and opens from Storyline. As in Storyline's published player, every state change of a watched object checks the trigger again, so "any" also fires when one object leaves the state while another is still in it. A change on an object the trigger does not watch no longer checks it. Checked in real Storyline: a Midline-saved file opened and published, and its all, any and none triggers fired at the same points.
- **Storyline tables come in as tables.** A Storyline table used to come in as an empty rectangle. It now comes in as Midline's table block, with its columns, header row, banded rows, each cell's words, bold, alignment, fill and text color, and the border color. Merged cells come in as separate cells, and the import report says so. Saving a table back to Storyline still writes one text box per cell.
- **Starting states.** About 600 objects in the test files start in a state other than Normal: 207 Disabled (often a gauge the learner can't drag), 63 Selected, and about 300 in their own states such as "Fill 35" or "STAND BY". They all came in starting Normal. A block can now have a starting state, set under States > Starts in. The player puts it in that state each time its slide starts, Storyline's initial state comes in as it, and Save as Storyline writes it back. Checked in real Storyline: a Disabled gauge and a light starting in "Fill 35" started grey and red in the published player.
- **Storyline sliders keep their look.** Every Storyline slider came in as Midline's plain slider with a label row and a 0 to 100 scale under it, and a note that its artwork was dropped (about 250 notes in the test files). A slider block can now have its own thumb and track colors and a bare form with just the track and thumb. A Storyline slider comes in that way: its own fill and outline paint the thumb and its track's fill and line paint the track, read from the slider or from its Normal state. Checked against Storyline's published player, which drew a styled gauge as a 22 px green circle with a 12 px dark outline on an invisible 12 px track; Midline now draws the same. Save as Storyline carries the look into the slider's web object. Still not kept: picture fills, and separate hover and disabled looks (the report says when).
- **Cloud callouts look like Storyline's.** A Storyline cloud callout came in as Midline's simple four-bump cloud, with a note that its tail was dropped. Storyline's published player draws a cloud callout as the cloud alone, with no thought bubbles toward its tip, and with nine bumps. It now comes in as the outline the player drew (from a client portfolio published from Storyline 360), scaled to its box, and the note is gone.
- **Tables save as Storyline tables.** Save as Storyline wrote a table as one text box per cell. It now writes Storyline's own table object, in the form a table made in Storyline 360 has: columns, rows and cells with their words, fills, borders and margins, so it stays a table in Storyline and to a screen reader, and opens back in Midline as a table. Storyline calls a table corrupt when its columns, rows or cells lack their own ids; found by testing variants in real Storyline. Checked in real Storyline: the saved file opened, and published as Storyline's own table, drawn in its player with the header row, banding, a cell's own fill, colored text and right-aligned numbers. A multi-line cell no longer comes back with an extra blank line.
- **Characters and web objects come in.** These were the last two Storyline objects that came in as orange placeholder boxes in the test files. A Storyline character is a picture of its pose, stored in the file as an ordinary picture, so it now comes in as that picture (10 in a demo course). A web object comes in as a Midline web object: an address as a web page, and a folder Storyline packed into the file as the same folder with all its files. A folder web object saved from Midline now opens back as the same web object.
- **Sliders keep their hover and disabled looks, and a disabled slider stays put.** A Storyline slider's Hover and Disabled states come in as the slider's hover and disabled colors, and the hover color carries into Save as Storyline. A slider that is disabled, by a trigger or as its starting state, could still be dragged in Midline's player; it now can't be moved, as in Storyline (about 130 sliders in the test files start Disabled).

# 0.2.146-alpha

Characters: save a character to your library and use it again on any slide, in any course.

- Nathan asked for a way to build characters once and reuse them. The Character builder has a "Save to your library" box under Random and Mirror: give the character a name and choose Save to library. It keeps the body, face, hair, facial hair, glasses, mirror and every part color.
- A new Saved tab in the builder shows your saved characters. Click one to load it, change it if you like, then Add to this slide. Each one has Rename and Delete (deleting asks first, and pictures already on slides stay).
- A character already on a slide can be saved from its Character section in the inspector, colors and all. "Save", "library" and "reuse" in Find a setting open that section.
- Insert > Image > Saved characters opens the Saved tab. In command search, "Saved characters" does the same, and each saved character is listed as "Saved character: name", which adds it to the current slide in one step.
- Where it lives: the library is an editor setting kept in this browser, like the theme, so it is there in every course you open here. It is not saved in the project file. Export writes `midline-characters.json`, and Import adds the characters from one, for another computer or a team. Up to 200 are kept.
- A saved file is treated as untrusted. Loading keeps only plain #rrggbb colors and simple part names, and the builder then keeps only parts and colors Open Peeps really has. A part that no longer exists takes its default.

# 0.2.147-alpha

- **Slider pictures come in.** A Storyline slider whose thumb is filled with a picture now comes in with that picture on its thumb, drawn in Midline's player and carried into the slider's page when you save as Storyline (10 sliders in an escape room course).
- **EMF pictures come in.** Pictures pasted from Office are often Windows EMF files, which browsers can't draw, so they came in missing. An EMF that wraps a bitmap (most of them) now comes in as a PNG, with its transparency when it has a mask; checked on a portfolio course, where a robot and a screenshot came in looking right. An EMF that is a real vector drawing comes in as a labelled placeholder box, so triggers that click or watch it still work (two "when state changes" triggers on map pins were dropped before).
- The changelog's 0.2.140 entry had one character saved in the wrong encoding again; fixed.

# 0.2.148-alpha

- **Videos from websites, both ways.** A Storyline "video from website" (an embed code) came in missing. It now comes in as a Midline video when it is YouTube or Vimeo, and as a web object showing the site's player for any other site (checked on a template with YouTube and Vidcast videos). Save as Storyline used to leave a YouTube or Vimeo video as an outlined box; it now writes Storyline's own web video. Checked in real Storyline: the saved file opened, published, and the YouTube video showed in Storyline's player. Storyline calls the file corrupt when such a video is set to play "when clicked", so it is always written as automatic; whether it starts on its own travels in the video's address (autoplay), both ways.

# 0.2.149-alpha

- **Print slide.** A new trigger action, "print slide", prints the page as it is, like Storyline's Print slide. Storyline's own Print slide action now comes in as it (it used to be kept as a JavaScript trigger), and Save as Storyline writes Storyline's own action. Checked with the real-open test: a saved file with a Print slide button opened in Storyline.

# 0.2.150-alpha

- **"Enters the slide" trigger.** A new trigger event fires when an object moves onto the slide's visible area, for example on a motion path from off the slide, like Storyline's "object enters the slide". Storyline's own trigger now comes in as it (it used to be switched off), and Save as Storyline writes Storyline's own event; a saved file with it opened in Storyline. An object already on the slide when it starts doesn't count as entering it. That follows the trigger's name; it isn't yet checked in Storyline's player.

# 0.2.151-alpha

- **Vector EMF pictures now draw.** Office icons and shapes pasted into Storyline are stored as Windows EMF drawings, which browsers can't show, so opening a Storyline file put an orange placeholder box in their place. Midline now draws them itself: brushes, pens, lines, curves, polygons, paths and transforms, plus the small bitmaps among them. Office's dithered stand-in for a soft shadow is blurred back into a shade. All 9 map pins in a sample client course came in as pictures, and checked against Windows' own drawing of the same file they match apart from a slightly lighter shadow. A drawing that still can't be drawn keeps the placeholder.
- **EMF bitmap with a mask the same size as its picture.** The mask was taken for the picture, so a shaded button came in as a black box with a white oval. The picture now wins.
- **Check mark shape.** Storyline's check mark (used on results slides) comes in as a check of the same thickness instead of a rectangle. Its exact outline isn't known, and the import report says so.

# 0.2.152-alpha

- **"Enters the slide" now matches Storyline's player.** Checked in a course published from Storyline: an object already on the slide counts as entering it when the slide starts, and one moving in from off the slide counts when it crosses the edge. Midline had skipped the first case, so a trigger on an object that starts on the slide never fired.

# 0.2.153-alpha

- **Saving motion-path easing no longer breaks the Storyline file.** Save as Storyline wrote easing names Storyline doesn't use (quart, quint, bounce, back, elastic, expo). Storyline calls the whole file corrupt for quart, back, elastic and expo, so a course with a path set to back or elastic easing, both in the easing menu, couldn't be opened. Midline now writes Storyline's own codes (quar, quin, bnce, sine, circ). Each was opened in a real Storyline and plays as the right curve in its published player. Back and elastic, which Storyline paths don't have, are saved as cubic, expo as quintic, and the save report names each one.
- **Opening Storyline files keeps quartic, quintic and bounce easing.** Storyline's short codes (quar, quin, bnce) weren't recognised, so those paths came in as cubic.
- Checked: a cubic ease-in-out path in Storyline's published player follows Midline's curve to within 0.2% of its length.

# 0.2.154-alpha

- **A downward Float exit or entrance no longer breaks the Storyline file.** Save as Storyline wrote the direction as "desc", but Storyline's own word is "des", and Storyline called the whole file corrupt. Midline now writes "des", and opening a Storyline file reads it (a downward float used to come in floating up).
- **Fly exits ease in, as Storyline's own do.** Midline had written its fly exits with the entrance's ease-out.
- Found by opening, in a real Storyline, the Storyline file from every Midline test that saves one (36 files from 35 test suites): all 36 open now.

# 0.2.155-alpha

- **Text conditions that ignore case.** A trigger condition can now test whether a text variable equals, or does not equal, a value with upper and lower case treated the same ("= (ignore case)" and "not = (ignore case)" in the conditions list). Storyline has these as its own comparisons, and about 1,000 of them are in local Storyline files: opening a Storyline file used to read them as an exact "equal to" (so "paris" no longer matched "Paris") and say so in the import report. They now come in as ignore-case tests and save back as Storyline's own.
- Checked by opening, in a real Storyline, a course with every animation type in all 8 directions (entrance and exit), all 40 shape kinds, all 30 block types, and one with every trigger event, every action and every comparison: both open.

# 0.2.156-alpha

- **"Jump to next scene" and "previous scene" open from Storyline.** Storyline writes these with no target, so opening the file kept them as JavaScript notes saying the scene was not found. They now come in as Go to scene, naming the scene after (or before) the one the slide is in. From the last scene, "next scene" is still noted, since there is nowhere to go.
- Found by importing 30 sample courses again: their reports now list only things deleted in the original files (variables, slides and scenes the triggers still name), plus one slider state look and one check mark outline.

# 0.2.157-alpha

- **Text tests now work in Storyline.** Conditions such as "contains", "doesn't contain", "starts with", "ends with", "is empty" and "is not empty" have no saved form in Storyline that we could find (18 likely names all made Storyline call the file corrupt), so Save as Storyline used to leave those triggers out. Now each test gets a true/false MidlineTest variable, set by an Execute JavaScript trigger placed just before on the same event, and the trigger checks that variable. Case is ignored, as in Midline's player. The save report says so; like any script trigger, it runs in the published course, not in Storyline's preview.
- Checked in Storyline's published player: all six tests gave the right result, including "ends with" with different case and "is empty" on a blank variable.

# 0.2.158-alpha

Two checks from the launch list, run for real: a screen reader (NVDA) and ADL's cmi5 conformance suite. Both found real problems, fixed here.

- **cmi5: conformant in ADL's test suite.** A Midline cmi5 package of the demo course was imported, launched, played and finished in ADL's CATAPULT Content Test Suite, with a real LRS behind it. It was rated "conformant". On the way, the suite found three places where Midline broke the cmi5 spec:
  - **Learner preferences** (requirement 11.0.0.0-3). The course must read the learner's `cmi5LearnerPreferences` document when it starts, and Midline never did, so the suite rejected every statement. It now reads it before its first statement, keeps the language and audio preferences, and carries on if there is none.
  - **Statement ids** (9.1.0.0-1). Every statement now gets its own UUID, as cmi5 requires.
  - **Nothing after Terminated** (8.1.2.0-2). Closing the window after Exit course saved resume data to the LRS with a token that had already ended. That copy now stays in the browser.
- **Screen readers: clickable objects say what they show.** A button reading "Start the course" was announced by its object name, "Start button button". Buttons and clickable text are now named by their visible words (WCAG 2.5.3, label in name). Hotspots and pictures keep their object names.
- **Tabs blocks** are announced as tabs, with the selected one marked. The **ribbon tabs** say which one is open. The toolbar logo no longer reads as "M Midline".
- **Pick-one questions are one Tab stop.** The answers are a radio group: Tab reaches the selected answer (or the first), the arrow keys move and select, and the next Tab goes to Submit. Pick-many questions keep one Tab stop per checkbox, as they should.
- **Closing the welcome dialog** on first run now puts focus on the open ribbon tab. Before, nothing had focus, and a screen reader was left on the page body.

# 0.2.159-alpha

- Save as Storyline: "restart the timeline" now saves as Storyline's own jump to 0 s that also starts playing (`modifyPlaybackState="true"`, the form found in a client course), instead of a JavaScript note that did nothing.
- Save as Storyline: "restart this slide" now saves as a jump to the same slide. Storyline slides reset when revisited by default, as Midline's restart does; a slide set to resume gets a note in the report.
- Opening Storyline files: a jump to 0 s that starts playing comes in as "restart the timeline", and a jump to the slide the trigger is on comes in as "restart this slide".
- Checked: the saved test file opens in real Storyline. Not yet checked in Storyline's published player.

# 0.2.160-alpha

- Save as Storyline: a show/hide toggle now saves as working Storyline triggers instead of a JavaScript note. Storyline has no toggle action (none in 5,248 Storyline files on this computer), so the toggle becomes five triggers in a row on the same event, using a number variable MidlineToggle: set it to 1 when the trigger's own conditions pass, to 2 if the object is hidden, hide on 1, show on 2, then back to 0. The save report says so.
- Checked: the saved test file opens in real Storyline. Not yet checked in Storyline's published player. Opening the file again in Midline brings back the five triggers, not one toggle.

# 0.2.161-alpha

- Opening Storyline files: Storyline's check mark shape (the result-slide icon) now comes in with the outline Storyline's published player draws, read from a published copy of a client course, instead of an approximate check and an import note. Matched to one sample (cx = cy = 0.25).
- Checked in Storyline's published player (scratch copies): 0.2.159's restart the timeline and restart this slide, and 0.2.160's show/hide toggle, all work as in Midline.

# 0.2.162-alpha

- Sliders: a slider's look can hold a track picture (trackImage), stretched over the track, as Storyline draws a picture fill on a slider's track (tile="false" in Nathan's files). Midline's player draws it, and Save as Storyline carries it into the slider's web object page.
- Opening Storyline files: a slider's track picture now comes in instead of being dropped. When the picture's bytes are missing from the package (as in one client template, saved with an empty image), the report says so and the track keeps its colors.
- A hover color on a slider's track now changes only the color, so a track picture stays under the pointer.

# 0.2.163-alpha

- Opening Storyline files: a show/hide toggle that Midline saved as five triggers (with the MidlineToggle variable, 0.2.160) folds back into one toggle trigger, and the helper variable is dropped when nothing else uses it. A toggle now survives a full trip to Storyline and back.

# 0.2.164-alpha

- Opening Storyline files: text tests Midline saved to Storyline (contains, does not contain, starts with, ends with, is empty, is not empty, 0.2.157) fold back into the original conditions. The Execute JavaScript trigger and the MidlineTest variables are dropped. The compared text comes back in lower case, which means the same thing, since Midline's text tests ignore case.

# 0.2.165-alpha

- Save as Storyline: set focus, close lightbox and reset object are now Storyline's own actions instead of notes. Set focus is Storyline's SetFocus action and close lightbox its CloseWindow action (the names and their English labels, "Set focus" and "Close lightbox", come from Storyline's own program files; none of the 5,248 Storyline files on this computer used either). Reset object changes the object back to its starting state (Normal, Disabled, Selected, Visited or a state of its own). A file using all three opened in real Storyline; the published player was not checked.
- Opening Storyline files: CloseWindow came in as "exit course". It is Storyline's "Close lightbox" and now comes in as close lightbox. SetFocus now comes in as set focus on its object.
- Set score still has no Storyline action: Storyline's list of trigger actions has none.

# 0.2.166-alpha

- Save as Storyline: set score now reports the score to the LMS instead of saving as a note. Storyline has no set-score action, so it is an Execute JavaScript trigger that calls SetScore(score, 100, 0), the function Storyline's own published LMS files define (lms/API.js, scormdriver.js) and its lms.js calls. When finishing the course needs a pass, it also calls SetPassed or SetFailed against the passing score, as Midline's own SCORM tracking does. In a course published for the Web (no LMS) the script does nothing. Opening the file brings it back as set score. The file opened in real Storyline; it has not been run against a real LMS.

# 0.2.167-alpha

- Save as Storyline: a state look that fades the object (opacity, for example a faded Disabled look) used to be dropped, so the state looked the same as Normal in Storyline. Storyline has no fade for a whole object, so the opacity now fades the state's fill (a 50% fade saves as a half see-through fill). Text and outline stay solid.
- Checked in Storyline's published player (scratch course with a lightbox): set focus moved keyboard focus to its object, close lightbox closed the lightbox, and reset put a Disabled button back to Disabled after it had been made Normal.

# 0.2.168-alpha

The three design follow-ups from the launch review, left until after the alpha milestone.

- **One style for the buttons inside quiz blocks.** Submit and Check are now the same accent pill in every question type (multiple choice, fill in the blank, sequence, drag and drop, matching). Try again, Restart and the result slide's buttons are the same outline pill. Before, there were five looks: a grey pill, a dark green pill, square accent buttons, an outline button and the editor's own button style in Matching. On a phone they all get the 44px tap target.
- **The timeline shows more rows.** Its default height now follows the window: about five rows on a 900px-tall window, up to 320px on a tall one, never less than the old 180. A height you set by dragging is kept.
- **Story view fills the space.** A short course gets fewer, bigger cards (up to 340px wide) laid out to fill the dialog and centered, instead of a row of small cards in the top corner. A long course keeps the small cards in as many columns as fit, and scrolls.

# 0.2.169-alpha

- Opening Storyline files: a freeform Pick One or Pick Many question with a right answer and feedback layers now comes in as the slide's own question (its choices, which are right, its Correct, Incorrect and Try Again layers, and its number of attempts), and its Submit trigger as "submit this slide's question". It used to come in as two triggers that showed the feedback and marked the answer right or wrong. Those played the same in Midline, but Save as Storyline had no form for "mark right or wrong", so a course opened from Storyline and saved back lost its scoring there (267 such actions left out across 30 sample courses). Saved back now, each question is a Storyline question object again: 5 in each quiz template, 63 in Q1.
- Still triggers: questions with no feedback layers at all (Storyline moves on by itself; one in the samples) and hotspot questions (no confirmed Storyline form yet).
- Save as Storyline: "when the state of these objects is ..." triggers set to any or none were saved as all. When the action next to them was a change of state, its own stateInclude="all" won. So a Submit button meant to turn on when any answer is picked never turned on in Storyline. Midline's own player was right, which is why it went unnoticed since 0.2.144. Now the trigger's all / any / none is what is saved, and a test checks it.
- Checked: 30 sample courses opened in Midline and saved back as Storyline files, and real Storyline opened all 30, plus the 8 quiz courses again with the new question import. The Arcade quiz template saved back from Midline and published from Storyline: picking an answer turns Lock in on, submitting the right answer shows CORRECT!, and Storyline's own score (Quiz1.ScorePoints) goes to 10.

# 0.2.170-alpha

- Hotspot questions now go both ways with Storyline. Opening a Storyline hotspot question that is submitted with a Submit button (all 4 in the sample files) brings it in as the slide's own hotspot question, with its areas, right answer, Correct / Incorrect / Try Again layers and attempts. Before, each area graded itself the moment it was clicked, and the Submit button's trigger was dropped. A question graded on click still comes in that way.
- Save as Storyline writes a hotspot question as Storyline's own (freeHotSpotIntr, copied from the Arcade quiz template). Storyline keeps each area twice with the same id: in the slide's list, where it is drawn and clicked, and inside the question, both with its right / wrong mark. Midline does the same. Every answer must be a hotspot on the base layer; otherwise the save report says why the question was not saved.
- Attempts: Storyline writes them as words ("one" ... "ten", "unlimited"; its own help text says one through ten). Opening a file read only "one", so a question with two tries came in with Midline's default; it now reads every word. Saving wrote 4 or more tries as unlimited; it now writes "four" ... "ten".
- Checked in real Storyline: the hotspot test course and the Arcade quiz template opened in Midline and saved back both open. The Arcade template published from Storyline: clicking the Joystick turns FIRE! on, submitting it shows TRY AGAIN, then START shows CORRECT! and the score goes to 10.

# 0.2.171-alpha

- Slide questions can have no feedback, like Storyline's Feedback: None. Tick "No feedback: Submit goes to the next slide" in the question's Feedback section: Submit grades the answer, counts it, and goes to the next slide without a layer.
- Opening Storyline files: a pick question set to Feedback: None, or one whose feedback layers are gone from the file, now comes in as the slide's own question with no feedback. Before, it came in as "mark right or wrong" triggers, which Save as Storyline cannot write, so the question stopped scoring after a round trip (one in the sample files, in the UNM course).
- Save as Storyline writes such a question with feedbk="none" and no longer makes up Correct and Incorrect layers for it.
- Checked in real Storyline: the test course and the UNM course saved back from Midline both open. The test course published from Storyline: picking the answer and pressing Submit goes straight to the next slide, the same as in Midline.

# 0.2.172-alpha

- Opening Storyline files: slides no longer skip themselves in Midline's player. Storyline keeps a hidden placeholder trigger on some slides ("fakeTrigger", type internal: a jump to the next slide as the slide starts), which never fires in Storyline. Midline took it as a real trigger, so those slides went straight on to the next one. It was on 11 slides in the sample files, including every quiz template's Results slide and 10 slides in the UNM course. Now it is left out. Storyline's other built-in triggers (a text entry setting its variable, a question's submit) are real and are kept.
- Opening a Storyline file closes any report still on screen (from a save or an earlier open), so the report you see is always the new file's.
- Tests: many browser tests save a course as Storyline and open it again. Because the save report was still open, they could check the course before the opened file had replaced it, so some of those checks did not test anything. With the report closed on open, every one now checks the opened file. One check was wrong as a result: a reset saved to Storyline comes back as a change of state to the object's starting state (Storyline has no reset action), not as a reset.

# 0.2.173-alpha

- Storyline Results slides survive a round trip. A Storyline result slide draws its own score text and shows its own Success and Failure layers; its result object is invisible. Midline used to drop that object on open, so Save as Storyline added a second Results slide at the end, which became the quiz's result slide and did the reporting. Now the result object comes in as a quiet results block (it draws nothing in the editor's slide or the player) that names the slide's pass and fail layers, and Save as Storyline writes Storyline's result object back on that same slide, pointing at those layers. 6 of the 30 sample courses had one.
- Save as Storyline: a "course score is at least / below N" condition is written as Storyline's quiz score (Quiz1.ScorePercent). Against the pass mark it compares with the quiz's PassPercent, as Storyline's own result slides do. Before, these conditions were not written.
- Checked in real Storyline: the Arcade quiz template opened in Midline and saved again opens in Storyline and publishes with 12 slides, not 13. In the published course, its Results slide showed "Your score: 22.22%", the pass mark, the points, and its own "GAME OVER" Failure layer for a failing score, with no Midline results card.

# 0.2.174-alpha

- Storyline groups survive a round trip. Opening a Storyline file used to take every group apart into loose objects, so a trigger, a button set or alt text on the group was lost, and Save as Storyline never wrote a group at all. Now a Storyline group of text, pictures, shapes, buttons and hotspots comes in as a Midline group with its name, button set, alt text, starting visibility, timing and triggers, and Save as Storyline writes a Midline group of those objects as Storyline's own group (the group first, its objects after it). A grouped answer is the question's choice itself, as Storyline has it, so the "grouped answer saved as its first object" note no longer comes up. A Selected group shows its objects' Selected looks in the player. Groups that move along a path, scroll, or hold other kinds of objects still save as loose objects.
- The Arcade template's Shortcut Key question works after a round trip. Its key triggers click the answer named "Answer L:", which is the group's alt text; with the groups taken apart there was nothing by that name.
- A slide question can have its own points (question panel, Points; 0 = not scored), read from and written to Storyline's points for a right answer. A rating question in Storyline is worth 0 points; Midline used to score it at 10, which changed the course score (the Arcade template showed 20% where Storyline shows 22.22%). Save as Storyline also writes the course's points per question as Storyline's default, not a fixed 10.
- Checked in real Storyline: the Arcade template opened in Midline and saved again opens and publishes, with its answers as radio buttons named by the groups' alt text; picking Mars and locking in, and pressing L on the Shortcut Key question, both show CORRECT. A Midline group with a button set, alt text and a click trigger opens and publishes; in the published course the trigger ran, the group showed its Selected look, and Submit graded the answer.

# 0.2.175-alpha

- Save as Storyline keeps a group that moves along a motion path as a Storyline group, with one path that names the group, as Storyline's own files do. Before, the group was taken apart and each of its objects got a copy of the path. A group inside a group still comes apart if it has its own path.
- Checked in real Storyline: a Midline group (a card and its label) on a line path opens and publishes; in the published course the card and the label moved together and ended 500 px along, 13 px apart the whole way. The Bonita sample course now saves all 30 of its groups (26 before) and still opens in Storyline.

# 0.2.176-alpha

- Save as Storyline writes a slider bar as Storyline's own slider instead of a web object, built from a slider Storyline made. It writes its number variable as the learner drags (the bound course variable, or its own), keeps its range and step, and keeps its thumb and track colors and line widths; a transparent track or thumb has no fill. Storyline sliders opened in Midline and saved again stay Storyline sliders: before, every one became a web object (171 in the Radar Control course). Dials are still saved as web objects. A slider's pictures and hover or disabled looks, and a Midline slider's label and value readout, are listed in the report as not saved.
- Checked in real Storyline: a Midline slider on a Level variable (0 to 100, step 5, orange thumb, light blue track) opens and publishes; in the published course it started at 20 with "Level: 20" and dragging it showed "Level: 75". Radar Control (171 sliders), the Mission Patch simulator and the escape room course saved again open in Storyline with no web objects.

# 0.2.177-alpha

## Save as Storyline: check boxes and radio buttons are Storyline's own

- A button drawn as a check box or radio button now saves as Storyline's own check box or radio button, copied from ones Storyline made, with its five states (Normal, Hover, Down, Disabled, Selected) and the label in the block's words, font, size, weight and color. Radio buttons with the same button set share Storyline's group, so picking one clears the others. Before, they saved as plain buttons with a Selected state added, and the report said so.
- Checked in Storyline: a saved course opened and published; in the published player the check box ticked and cleared, its click trigger set a variable, and the Yes and No radio buttons took turns. A course with 113 Storyline check boxes and radio buttons (team-slides) opened in Midline, saved again and opened in Storyline with all of them as Storyline controls.
- Opening a Storyline file reads check box and radio labels from their own state elements (checkShapeState and radioShapeState), which it missed before, so labels came in as the object's name.

# 0.2.178-alpha

## Save as Storyline: dials are Storyline's own

- A dial now saves as Storyline's own dial (Insert > Dial, copied from one Storyline made) instead of a slider bar inside a web object. It writes its variable, with the block's range, step, turn and color. Storyline takes the pointer as drawn to sit at the variable's starting value, so the dial is turned to where that value falls on Midline's sweep, which stays centered on 12 o'clock.
- Checked in Storyline's published player: a 0 to 100 dial over 270 degrees, starting at 20, read 50 at 12 o'clock and 85 at 3 o'clock; a 0 to 10 dial over 180 degrees read 10 at 3 o'clock, the same as Midline. Screen readers hear the dial's name and range (they heard "Dial 2, range from 0 to 12" in the first try).
- Opening a Storyline file reads a dial's own settings, not the blank copy inside its states, and keeps the dial upright. Storyline's built-in dial no longer gets a "custom artwork was not kept" note. A picture or shape turned into a dial in Storyline still comes in as a still picture, and the report now says so.
- Checked: a client course with a Storyline dial (Safe-Guard Dent and Ding) opened in Midline, saved again and opened in Storyline.

# 0.2.179-alpha

## Save as Storyline: slider pictures and hover colors

- A picture on a slider's thumb or track now saves as Storyline's picture fill, pointing at the picture in the story's media, instead of being dropped with a note. Opening the file brings both pictures back.
- A slider's hover colors (thumb, thumb outline, track, track outline) now save on the slider's Hover state, where Storyline keeps them and where opening a file already read them. Only disabled looks are still left out, since Storyline's slider here has no Disabled state; the report says so.
- Checked in Storyline's published player: a slider with a checkered thumb picture and a striped track picture drew both and dragged from 2 to 6; its green hover outline is in the published drawing.

# 0.2.180-alpha

## Save as Storyline: "play the path" on a moving group

- A trigger that plays a group's motion path now moves the group along its own path. Since 0.2.175 a moving group is saved as one Storyline group with one path, but the trigger was still split into one per child, and the children have no path of their own, so the trigger was left out with "a move along a path that was not saved". Bonita's learning portfolio lost 10 of these and one whole trigger.
- Checked: Bonita now saves with no such notes and opens in Storyline. In Storyline's published player, a group set to move on a trigger waited, then moved with its label when its button was clicked.
- Re-ran the 30 sample courses through Midline and back: no errors, and besides Bonita the only changes are notes that went away (sliders, check boxes and radio buttons no longer saved as web objects or plain buttons).

# 0.2.181-alpha

## Save as Storyline: sliders that start disabled, and disabled looks

- A slider that starts disabled now starts disabled in Storyline. Before, it was saved starting in its normal state unless it also had a Disabled look under its states, so it could be dragged from the start. About 130 sliders in the sample files start disabled.
- A slider's disabled colors now save on a Disabled state, written the way Storyline writes one (a copy of the Hover state under that name, as in dp_t1.story). Opening the file brings them back. The "disabled looks were not saved" note is gone.
- Checked in Storyline's published player: a slider set to start disabled showed its grey look and could not be dragged; after a button set it back to normal it showed its own colors and dragged from 3 to 8.

# 0.2.182-alpha

## Picture dials

- A dial can use a picture as its knob: Properties > Knob picture. The whole picture turns as the learner drags it, and "Picture turn" sets which way it faces at 12 o'clock.
- Open Storyline: a picture turned into a dial (Convert to Dial) now comes in as a picture dial that turns, bound to its variable, instead of a still picture. A Safe-Guard HPP course brought in all 6 of its picture dials this way.
- Save as Storyline: a picture dial saves as Storyline's own picture dial. Checked in Storyline's published player: the knob started turned to its variable's value, the same as in Midline, and dragging it to 12 o'clock set the variable to the middle of its range. The HPP course saved back with its 6 picture dials and opens in Storyline.

# 0.2.183-alpha

## Save as Storyline: no false note for web objects

- A web page or web folder that came from Storyline is saved back as the same Storyline web object, so the save report no longer lists it under "code, slider and timer blocks were saved as web objects". EVP and Q1 showed that note for their own web objects. The note now names only Midline's code and timer blocks, since sliders save as Storyline's own sliders and dials.
- Re-ran the 30 sample courses: apart from this, the notes left on opening and saving report real gaps in the source files (deleted variables, missing slides, files with no path) or Midline effects Storyline has no form for.

# 0.2.184-alpha

## Storyline scrolling panels and shape dials, both ways

- Save as Storyline: a scrolling panel is now Storyline's own scrolling panel (Insert > Scrolling Panel), with its fill, border and objects inside, instead of its objects at full length with a note. Checked in Storyline's published player: the panel drew clipped with a scroll bar, and scrolling it brought the object below the fold into view.
- Open Storyline: a scrolling panel comes in as a Midline scrolling panel at its own size, with its objects inside. Before, it was not read at all.
- Open Storyline: a shape turned into a dial (Convert to Dial) comes in as a dial that turns a picture of the shape, in its colors, bound to its variable. It saves back as a picture dial.
- Learned from a sample made in a scratch Storyline project: a scrolling panel is a `dragDropPnl` naming its objects in `childLst`, and each object names the panel as `parentG`, in slide coordinates. A shape dial is the shape with `dialData dialType="Dial"`. The sample and its Midline round trip both open in Storyline.

# 0.2.185-alpha

Symbols: build something once and reuse it across the course.

- **Save as symbol.** Select a button, a picture, a group or several objects, and pick Save as symbol on the Arrange tab (or in Ctrl+K). They become a symbol, and a linked copy takes their place. Their click triggers, and state triggers that watch only them, go into the symbol with them. A trigger on the slide that named one of them now names the copy.
- **Place copies anywhere.** Insert > Symbol (in Widgets) lists the course's symbols. Each copy can sit anywhere on any slide, layer or master, at its own size. The Slides panel has a Symbols list that says how many copies each symbol has.
- **Edit once, every copy changes.** Double-click a copy, or click the symbol in the Symbols list, to open it on its own stage with the full editor: states, triggers and timing. A banner says how many copies will change, and Back returns to the slide. When the symbol grows or shrinks, every copy keeps its scale.
- **Each copy is its own.** A copy has its own state, visibility and answers. A trigger in the symbol acts on the objects of the copy it's in. A copy can also have its own words: the inspector lists each text and button label in the symbol, and new words keep the symbol's text style. "Use the symbol's words" puts them back.
- **Detach** turns a copy into plain objects that later changes don't reach, with its triggers moved onto the slide. Deleting a symbol detaches all its copies, so nothing on the slides is lost.
- Only a symbol's base layer is part of it; triggers that show its other layers are left out. A symbol can hold copies of other symbols, and one that contains itself stops instead of looping.
- Preview, the published course, the checks, Test course and Save as Storyline see each copy as a plain group of objects, the same way slide masters are folded into slides. Storyline has no symbols, so a saved file has the objects of each copy, with its own words. Checked in Storyline: "Symbols - two copies.story" opens and works.
- To make room on the Insert tab at 1280 px, Score moved into the Results menu (Results, Score or value).
- Ungroup on the Arrange tab works for groups again. It only looked at the old grouping flag, so it stayed greyed out for every group made since groups became their own objects.

# 0.2.186-alpha

A second sample course, made to show what Midline does and how much of it carries over to Storyline.

- **Galactic Pizza Delivery Academy.** 15 slides and a lightbox about the solar system (the facts are real), in three scenes: Flight school, Delivery exam, Graduation. Load it from File > Load Galactic Pizza demo, the Welcome screen (Try Galactic Pizza) or Ctrl+K (Load demo). It uses a typed call sign shown back with %CallSign%, hover, visited and disabled states, "when all are visited", motion paths (a looping arc, a triggered blast-off, a looping line), emphasis loops, a cue point, a key press (L to launch), tabs, a lightbox, flashcards, a slider driving three layers, a timer race, a branching scenario, five graded question types, a checklist that unlocks a disabled Launch button, a result slide and a certificate that only finishes the course on a pass. Its pictures are 31 flat icons from Microsoft's Fluent Emoji (MIT), embedded in the course so it still works offline; the rocket parts, planets, alien customer, timer, trophy and medal are icons, and clicking a rocket part fades it once seen.
- It passes the checks and Test course (right answers finish at 100%, wrong answers do not finish). Save as Storyline converts every object; each icon is saved as a PNG picture, and the report lists only the effects played by JavaScript (8 objects) and the timer saved as a web object. The saved file opened in real Storyline 360; the published Storyline player was not checked.
- **Text too tall for its shape in Storyline.** Text in a shape that keeps its size (a flashcard's back, a choice row, a button, feedback text) was saved at its full size even when it did not fit, so it spilled out of the shape in Storyline; the flashcard backs on the demo's planet slide ran about four lines in a card with room for three. Such text is now made smaller until it fits, never below 60% of its size or 10px, and flashcards are saved at 18px (front) and 16px (back) with Midline's 10px padding instead of 20px and 16px. Checked in Storyline's own preview: the long backs sit inside their cards.
- **Lightbox in a small window.** A lightbox slide ignored the player's scale, so when the window was smaller than the slide it showed at full size and ran off the stage. It now scales with the stage and sits centered, at most 92% of the slide, as before.

# 0.2.187-alpha

- **Midline people: Midline's own characters.** Insert > Image > Character now opens on a character set of Midline's own, next to Open Peeps. They are flat color shapes with no outlines, so every part takes its own color cleanly and reads on dark slides: skin, hair, top, the shirt under a blazer, bottom, shoes and glasses. One figure comes in 7 poses (standing, pointing, waving, thinking, arms crossed, presenting, hands on hips) and 6 faces (neutral, happy, surprised, concerned, confused, angry), with 7 hair styles, 3 tops (T-shirt, long sleeves, blazer), 3 bottoms (pants, skirt, shorts), facial hair and glasses. The art is drawn in code in `src/editor/characters/midline.ts` and is Midline's own (MPL-2.0), so no outside credit is needed.
- **Poses and faces are states.** Like Storyline's characters, a Midline character is placed with every other pose and face as a state ("Waving", "Surprised" ...), so a Change state trigger makes it wave or look surprised in the player, and Starts in can start it in one (the slide shows that picture too). Every pose shares one frame, so a state never changes the picture's size. "Add every pose and face as a state" in the builder turns this off, and Random or a saved character keeps it off. Changing a color in the inspector redraws every state; editing the character replaces the states the builder made and keeps the author's own.
- **A picture per state.** A state can now hold a picture of its own (`StateStyle.src`). The player shows it while the state is on. Save as Storyline writes each state's picture into that state, the way Storyline keeps its character states, and Open Storyline reads a picture state's own picture back. Not yet checked with a character file made in Storyline, or by opening the saved file in Storyline.
- **The builder remembers the set.** It opens on the set picked last (Midline people the first time). The Saved tab lists saved characters from every set, each named with its set, and using one from another set switches the builder to it.

# 0.2.188-alpha

- **Pictures saved to Storyline are easy to click again.** Save as Storyline wrote a flag value on every picture that Storyline itself never uses. In Storyline's editor such a picture took several clicks to select, and a picture with states (a Midline people character) could only be selected by dragging a box round it. Pictures now carry the flags Storyline writes: one for a plain picture, one for a picture with states and one for each state's copy, and each state is marked the way Storyline marks it. A Storyline file opened with these flags made the character clickable. Dial knobs keep the flags their form was confirmed with.

# 0.2.189-alpha

- **Midline people are redrawn in Nathan's own illustration style.** The characters follow his persona portraits: flat color with no outlines, the side of the body turned away one tone darker, the face turned slightly to the side with dot eyes, a nose drawn as one thin line and a shaped mouth (an open smile shows teeth), and a thin white line along the jaw and inside the ear. The color swatches are his palette, measured from his illustrations: seven skin tones, teal, blue, slate, purple, chartreuse, mustard and oxblood tops, denim and charcoal bottoms. There is a new Coily hair style. Characters already on slides keep their picture until they are edited or recolored, then redraw in the new style; saved characters keep their parts and colors.
- **The neck shadow sits on the neck.** The shadow under the jaw was drawn on the head, which is a little larger than the body, so its edges missed the neck and left a thin band across it. It is now drawn on the neck, the neck's full width.
- **Shoes face the viewer.** Shoes are drawn in three-quarter view, in front of the legs with the toes turned the way the body faces, instead of small shapes behind the legs.
- **Character colors can come from the course theme.** In the Character builder every color except skin has a row of theme colors below its swatches (Text/Background and Accent 1 to 6), and the inspector's color pickers for a character offer the theme too. A character in theme colors follows the theme: change the theme in Course settings and its picture and every pose and face state are drawn again in the new colors. Skin tones are always the character's own and never offer theme colors. Saved characters keep their theme colors and take the theme of the course they are used in. Open Peeps characters work the same way.

# 0.2.190-alpha

- **Midline people: a dark ear line and no light jaw line.** The thin light line along the jaw and neck is gone. The line inside the ear is now the same darker skin tone as the nose line, and sits where it shows under every hair style. Characters already on slides keep their picture until they are edited or recolored.

# 0.2.191-alpha

- **Midline people: the far arm is behind the body.** The arm on the side turned away (the darker one) is now drawn behind the shirt, as it would be, except in Arms crossed and Thinking, where it reaches across the front.
- **Necklines.** A new Neckline part for t-shirts and long sleeves: Crew, V-neck, Scoop and Collar. Each opening is edged with a band one tone darker than the top; a collar adds two lighter points. Random picks one. Characters made before this keep a crew neck (now with the band).

# 0.2.192-alpha

- **Midline people: no light line down the shirt.** The thin light seam on the front of t-shirts and long sleeves is gone, so the style has no light lines left. Characters already on slides keep their picture until they are edited or recolored.

# 0.2.193-alpha

- **Midline people: brows, noses and mouths of their own.** Three new tabs in the Character builder mix with any expression: Brows (Natural, Thin, Thick, Straight), Nose (Long, Button, Straight, Broad) and Mouth (Medium, Small, Wide, Full lips; full lips also show as a lip rim round an open mouth). Random picks them too. Characters made before keep the faces they had.
- **Five more expressions:** Laughing, Excited, Wink, Smirk and Sad, for eleven in all.
- **Five more hair styles:** Pixie, Bob, Ponytail, Locs (pulled back, with grooves from the crown running into the strands) and Receding (hair at the sides that follows the head's edge), for thirteen in all. Curly and Coily hair now carry most of their volume at the back of the head, the side turned away.
- **Eleven more poses:** Thumbs up, Shrug, Raised hand, Hands clasped, Celebrating, Holding a clipboard, On the phone (with a phone held to the ear), and pointing in more directions: left, up left, up and down. Eighteen in all.
- Every pose and face is still added as a state, so a character now gets 27 states (turn this off in the builder to keep pictures small).

# 0.2.194-alpha

- **A new Midline logo.** The green tile with an M in it is replaced by a line that rises into an M and flattens out again, a play on the name. In the editor it has no tile and draws in the theme's accent green (bright on dark, deep on light), in the top bar, the welcome screen and the small-screen notice. The browser tab icon, in the editor and in published courses, is the same line in white on a flat green tile. The Alpha badge stays.

# 0.2.195-alpha

- **The "Characters from" menu in the Character builder has the editor's usual input style.** It was left to the browser's own look, which on Linux gave its text too little contrast and failed the accessibility check that gates the live site. It held back every live update since Midline people arrived.
- A 3D camera test no longer fails now and then on a slow machine: it checks the opening view only when the page itself loaded in time.

# 0.2.196-alpha

- **Midline people: hand gestures and ten more poses.** New hands: an open palm held up, a peace sign, an OK sign, one finger up and a thumbs down. New poses use them: Stop, Peace sign, OK sign, Thumbs down, Fist pump, One finger up, Pointing at self, Hand on heart, Facepalm and Shh. Twenty-eight poses in all.
- Every pose and face is still added as a state, so a character now gets 37 states. The builder's checkbox turns them off to keep pictures small.

# 0.2.197-alpha

- **Midline people: arms keep one length.** The elbow used to sit in a different place from pose to pose, with upper arms and forearms stretching or shrinking. Now every arm has the same upper arm and forearm: the hand goes where the pose puts it and the elbow is worked out from the shoulder. An arm reaching toward the viewer (a hand to the chin, a phone, a mug) is drawn shorter, never longer.
- **Hands in front of the face have an outline** in the skin's shadow tone, so a hand over the face still reads as a hand. Facepalm is redrawn as a hand spread over the eyes and forehead, with the elbow down in front of the chest.
- **Nine more poses** (37 in all): Hands up, Arms open, Two thumbs up, Pointing right, Hand on hip and pointing, Listening, Scratching head, Salute and Holding a mug. Gestures on the far arm now face the right way.
- Every pose and face is still added as a state, so a character now gets 46 states. The builder's checkbox turns them off to keep pictures small.

# 0.2.198-alpha

- **Midline people: the Thinking pose is removed.** It never looked right. A character saved in it now draws Standing, and the next time it is edited in the builder its Thinking state goes away. Thirty-six poses, 45 states per character.

# 0.2.199-alpha

- **Save as Storyline writes into the file you opened.** Until now a course opened from a `.story` file was saved by starting from a blank Storyline project, so anything Midline has no equivalent for (player settings, slide transitions, question banks, picture effects, menu titles, translations, publish settings) was gone after one round trip, even with no edits. Midline now keeps the original file and saves over it. A slide you didn't edit goes back exactly as Storyline wrote it. On a slide you did edit, only the objects, words, timings and triggers you changed are written.
- **The save report says what happened to each slide**: how many went back untouched, how many were edited in place, and which had to be written new, with the reason.
- The original is kept in this browser (the last four files). If it isn't there, for example when the project was opened on another computer, the report asks for the original and saves again with it.
- **A shape with words goes back as one object.** It opens in Midline as a shape with a text block on top, and used to be saved as two objects that each carried the click.
- A question's choices no longer gain extra click triggers each time a course goes to Storyline and back.
- Text entry fields and web objects keep their start and end times when saved. A rounded rectangle with square corners keeps them.
- Checked in Storyline itself: seven files saved this way from a one-slide course (no edits, an object moved, added and deleted, a variable and trigger added, a slide added after and before) all opened. A large course has not been tried yet.

# 0.2.200-alpha

- **Shapes hold their own words.** Double-click a shape on the slide and type, or use Add words in the inspector. The words move, resize, turn and hide with the shape, and one click trigger covers both. They have every setting a text box has: font, size, color, alignment, margins, columns, direction, autofit and saved text styles. The Format tab shows the common ones beside the shape's own.
- **A Storyline shape with words opens as one object.** It used to open as a shape with a text block on top. Words you type into a plain shape are written into that shape in the `.story` file, and the rest of the object stays as Storyline saved it. Projects opened with an earlier version keep their separate text blocks and still save correctly.
- Find and replace, translation, the contrast check, screen readers, the format painter, symbols and the AI assistant all work with words in shapes.
- **On a phone** a box, oval or callout is as tall as its words, a star or arrow keeps its proportions, and sideways words lie flat.
- A state whose words are the same color as the shape's own follows that color when you change it.
- Words in the middle or at the bottom of a box stay there while you type. They used to jump to the top.
- In the Format tab, each color fits on one row, so nothing is cut off.
- Resizing an object that a trigger pulses no longer breaks that trigger in the saved `.story`.
- Not checked in Storyline yet: words typed into shapes, and shapes with words that were edited here.

# 0.2.201-alpha

- **Storyline's two explosion shapes open as explosions.** They used to open as rectangles. The outlines are Office's; they have not been compared with Storyline's own drawing yet.
- **The import report says why a trigger was kept as JavaScript.** It tells apart a trigger that names nothing, one whose clip, layer, object or motion path is no longer on the slide, and one whose target is there but did not come in.
- **Scripts written for a published Storyline course work on opened slides.** Each object from a .story file now carries the id Storyline publishes, so a script that looks objects up by `data-model-id` finds them, and so does `object('id')`. Before, every lookup failed and the slide did nothing.
- For those scripts the player also takes clicks and hovers on any object a script listens to, lets a short text be read and changed through `text tspan`, offers the seekbar as `progressBar` and `progressBarFill`, and measures objects in slide pixels, so a script that moves one object onto another lands at any player size. A slide with a script that uses the pointer's screen position keeps screen pixels; a script that is turned off doesn't count.
- On a slide whose script looks objects up by id, objects are drawn the way Storyline publishes them: placed by their transform, with plain shapes as an SVG path, so a script that reads a card's color or position gets the real one. Scripts that draw over the slide through `.slide-content` have it, and a layer always covers base objects a script lifted.
- **Fill-in and drag and drop questions keep their design.** A freeform one from a .story file used to be replaced by a Midline quiz block. Now it stays on the slide's own objects, with its feedback layers, attempts, points and Drag & Drop Options, and the slide's triggers and scripts still work with it. The player shows its Submit button for them.
- Feedback layers nobody has edited show their words ("That's right! You selected the correct response."). They used to open empty.
- **Feedback layers come in with their panel.** The panel, the icon and the dimming that Storyline takes from the feedback master show behind the words, scaled to the slide. The words and the Continue button sit where the layout puts them, in its alignment and color, unless they were moved. None of it is copied onto the slide when the course is saved.
- Moving a title or feedback text that Storyline still kept on its layout now marks it as moved in the saved file. Without that mark, Storyline would draw it back in the layout's place.
- **Shapes with states open in the color Storyline shows.** Storyline draws the Normal state's copy, and the shape's own color can be left over from an older theme. Midline used the old one.
- **An author's own text styles are read.** Words in a style the author added in Storyline get its font, size and alignment. A slide title nobody moved sits where its layout has it.
- A project opened with an earlier version still saves over its original the same way.

# 0.2.202-alpha

- **Pictures from a .story file look the way Storyline shows them.** Recolor, brightness, contrast, a color laid over the picture, crop, crop to an oval or rounded corners, and flips now come in. They used to open as the plain, whole picture. States with a look of their own (a brighter hover, a gray visited) keep it, and so do shapes filled with a picture.
- **The same settings can be changed in Midline.** Select a picture: the Properties tab has Recolor, Brightness, Contrast, Crop, Flip, and rounded corners under Clip to shape. The picture file itself is never changed.
- Saving over the original writes only the picture settings that changed. Everything else about the picture stays as Storyline saved it. Three small test files, two of them with changed pictures, opened in Storyline.
- Brightness, contrast and the dark and light theme recolors are drawn as close matches, not with Storyline's own code.
- A project opened with an earlier version still saves over its original the same way. To see the picture settings in it, open the .story file again.

# 0.2.203-alpha

- **Slide and layer transitions come in from a .story file and go back.** Fade and Morph keep their length. Any other kind is named in the report and stays in the file until you pick another one.
- **Layers can have a transition in Midline.** Select a layer in the Layers panel and pick Fade or Morph from the base layer, with its length in seconds. Slides have a length too, next to Transition.
- **Links inside text come in and go back.** A link on a few words, to a web page or an email address, works in the course and is saved as a Storyline hyperlink. This covers words in shapes too. A link that does something else, such as jumping to a slide, shows underlined and stays in the file unless those words are edited. Small test files with web links, email links and transitions opened in Storyline.
- A link in a course now opens beside it instead of replacing it, and a click on a link no longer sets off the triggers of the object it sits in.
- The Link button shows the address a link already has, adds the missing https:// or mailto:, and removes the link when left empty. Clicking a link on the canvas no longer leaves the editor.
- Links inside questions, tables and panels are saved to Storyline as underlined words, and the report says so. A link in a marker's words shows as plain text.
- A project opened with an earlier version still saves over its original the same way. To see its transitions and links, open the .story file again.

# 0.2.204-alpha

- **Storyline's player settings come in from a .story file and go back.** The menu, title, volume, speed, full screen, accessibility menu, captions, play and pause, replay, seekbar, light or dark player, accent, focus outline, caption look and the Next, Previous and Submit labels. Saving writes only what you changed.
- **The course menu keeps its own titles.** An entry renamed in Storyline shows that name, and a slide left out of the menu stays out. Select a slide and open Course menu in the inspector to change either one.
- Replay comes and goes with the seekbar in a course from Storyline, as it does in Storyline's own player. The save report says so when you set it differently.
- New in Midline's player: a Replay button, the menu open at the start, a menu without numbers, a color behind the slide, and hiding the seekbar or the play button for the whole course.
- A course from Storyline takes the title set in its player, and saves under the name of the file it came from.
- A dark accent color stays readable as the course title on the dark player.
- Turning the menu off in Course settings now removes the menu button too. It used to stay.
- **Very large Storyline courses open.** A 344 MB course used to stop with an error.
- The player's logo and glossary do not come in yet. They stay in the file.
- Settings Midline cannot write to Storyline, and settings only Midline has, are named in the save report.
- A project opened with an earlier version still saves over its original the same way, and leaves the file's player settings and menu alone. To change them, open the .story file again.

# 0.2.205-alpha

- **Question banks come in from a .story file and go back.** The questions of a bank stand in the course where Storyline draws them, and each learner gets the number the draw asks for. Questions set to always show do. Change the count, the name or the questions, take the bank apart or add a new one, and saving writes it to the Storyline file.
- **Shuffled answers work on slides that use their own objects as answers.** Turn on "Shuffle the answers" in a pick one, pick many or drag and drop question. The answers trade places once for each learner. The setting comes in from Storyline and is saved there, for multiple choice too.
- **Drag and drop options are saved to Storyline:** where a dropped item lands, one item per target, one at a time, when it goes back and when the correct and incorrect looks show. Storyline's "Stack offset" is saved as "Stack random", and the report says so.
- Changing only a question's shuffle, points, attempts or drag options changes just those settings in the Storyline file.
- A jump to a question bank starts with the first question that learner was given.
- What Midline leaves in the file (questions set to never show, banks no slide uses, a second draw from the same bank) is named in the report.
- A project opened with an earlier version still saves over its original the same way. To see its banks and shuffled answers, open the .story file again.

# 0.2.206-alpha

- **Change the settings of many questions at once.** File > Question settings lists every question in the course. Pick them one by one, or by scene, question bank or quiz, and set attempts, points, shuffled answers and feedback together. One undo puts everything back.
- A question that gets more than one attempt can get a Try again layer at the same time.
- Saving to Storyline writes only the settings you changed, and leaves the rest of each question slide as it was in the file.
- **Attempts on quiz blocks reach Storyline.** They were always saved as one attempt. More than one adds a Try Again layer, as Storyline does.
- Questions made in Storyline's Form view bring their attempts with them.
- Attempts on a slide's own question go up to 10 in the inspector.
- A project opened with an earlier version still saves over its original the same way. To see the attempts of its Form view questions, open the .story file again.

# 0.2.207-alpha

- **One course can hold several languages.** File > Languages and translation adds a language beside the original. Text can be exported, translated and imported into it, or translated with your own AI service, and the original stays as it is.
- **Each language can have its own timing, media and resources.** Pick a language in the status bar and work on the canvas as usual. Text, pictures, video, sound, captions, timing, cue points, size, position, font size and the Resources and Glossary lists you change there belong to that language. Everything else is shared.
- Buttons above the canvas set a slide's timing, media or layout back to the original.
- **Learners choose their language in the player.** Changing it restarts the slide and keeps their place, answers and score, and an LMS brings them back in the same language. The course can also open in the browser's language, or in the one its address asks for (`?lang=es`).
- The language list shows how much is translated and what changed afterwards. Exports can leave out what is already done, and the issues list warns about unfinished languages.
- Arabic and Hebrew text is set right to left when it is translated into its own language.
- Word bank words and rating scale points are now part of the exported text.
- A course saved as a Storyline file is in the original language only, and the save report says which languages stay in the Midline project.
- Objects inside a pasted group get ids of their own, so a copy no longer shares triggers and translations with the group it came from.

# 0.2.208-alpha

- **Background audio plays across slides.** Course settings > Background audio takes one or more tracks and sets the volume, looping and fades. It can get quieter under slide audio and pause for videos that have sound. Triggers can play, pause or stop it.
- Learners can switch background audio off in the player's accessibility menu, or with Ctrl+Alt+A. The issues list warns when a course has background audio and shows learners no switch for it.
- **Videos can start automatically, when clicked, or by a trigger,** and "Muted" is a setting of its own. A video that plays by itself can now be heard. If the browser holds the sound back, it comes on with the learner's first click.
- A video that starts when clicked also works from the keyboard.
- **A number variable can start at a random number** each time the course opens. A learner who comes back keeps their number.
- **Storyline files bring these settings with them:** random numbers in variables and triggers, and each video's start, volume and mute. Changing them in Midline changes only those settings in the file. Videos started by a trigger used to play by themselves, and random triggers used to set a fixed number.
- Background audio in a Storyline file opens and saves back. Midline can't add it to a file that had none, and the save report says so. A slide's custom focus order still stays in the Midline project.
- A project opened with an earlier version still saves over its original the same way. To see its random numbers and video settings, open the .story file again.

# 0.2.209-alpha

- **The Format tab works with several objects selected.** Shift+click two text boxes, or drag a box around them, and change the color, font, size, bold, alignment or spacing of all of them together. Shapes, buttons and pictures work the same way. One undo puts everything back.
- A setting that differs between the selected objects shows "Mixed".
- Typing a number into a size box gives that number. Typing 48 over a font size used to give 68, because the first digit was raised to the smallest size allowed.
- **The Theme colors menu shows all of its colors.** In the ribbon it was cut off after the first row. It now opens over the rest of the window beside its button, and above the button when there is no room below.

# 0.2.210-alpha

- **Text can come in one paragraph at a time.** Give a text box, or a shape with words, an entrance and tick "One paragraph at a time" in the Animate tab. Each paragraph has its own start time, marked on the timeline, and moving the seekbar shows the right ones.
- **Storyline's By Paragraph animations open with their times and save back.** They used to come in all at once. Changing a time changes only that time in the file.
- **A slider can have its own colors in each state:** Hover, Down, Selected, Visited, Disabled, and states you named in Storyline. These open from a Storyline file and save back. A picture used in only one state isn't kept, and the report says so.
- **A shape or a picture can become a dial** with "Convert to dial" in its properties. The words on a shape turn with it. "Turn back into a shape" undoes it later.
- A shape converted to a dial in Storyline opens as that shape, gradient included, with its words turning too. It saves back as the shape and not as a picture of it.
- A project opened with an earlier version still saves over its original the same way. To see its paragraph times, slider looks and dials, open the .story file again.

# 0.2.211-alpha

- **A trigger can wait for a key with Ctrl, Alt or Shift held.** Tick them under the key in the Triggers tab. Midline warns about combinations that browsers keep for themselves, such as Ctrl+W. These triggers open from Storyline and save back; they used to come in but never run.
- A trigger on a plain key no longer runs while Ctrl or Alt is held, unless it asks for them.
- **Table cells can be merged.** "Merge right", "Merge down" and "Split cell" are in the cell editor, and merging keeps the words of both cells. Merged cells in a Storyline table open merged and save back merged.
- **The player speaks 20 more languages, 36 in all.** New: Bulgarian, Catalan, Chinese (Traditional), Croatian, Czech, Danish, Filipino, Finnish, Greek, Hindi, Hungarian, Indonesian, Malay, Norwegian, Persian, Romanian, Slovak, Thai, Ukrainian and Vietnamese. AI wrote the wording and no native speaker has checked it, so have someone read it before a course goes out. Any label can be changed in Course settings > Player.
- **Objects hidden from screen readers in Storyline stay hidden.** Midline used to read that switch on groups only. Changing it from the timeline in an opened course now changes only that value in the file.
- A control that a learner can reach with the keyboard is always read by screen readers, even when it, or its group, is hidden from them.
- A project opened with an earlier version still saves over its original the same way. To see its merged cells, key combinations and hidden objects, open the .story file again.

# 0.2.212-alpha

- **Background audio saves into any Storyline file.** Midline could only change background audio that a file already had. Now a new Storyline file gets the tracks with their volume, looping and fades, and so does a course you opened that never had any. Triggers that play, pause or stop the audio still stay in the Midline project, and the save report lists them.
- The Triggers tab points out that Storyline opens its AI Assistant on Alt+C, even while it previews a course, so a trigger on that key does not run there.

# 0.2.213-alpha

- **Words can link to a slide.** Next to the Link button there is now a list with the next slide, the previous slide and every slide in the course. These links work in the player and from the keyboard, count when Midline checks that every slide can be reached, and are followed by Test course. They save as Storyline's own jump links and open from there too.
- A link that leads to a slide you later delete is listed under the course checks.
- **Glow and soft edges** are in the Effects tab for any object. Both open from Storyline and save back, and so do reflections, which Midline had but left out of Storyline files.
- A Storyline file keeps one of three soft edge sizes and one kind of reflection ("Tight") as far as Midline knows. Anything else is saved as the nearest one and listed in the save report.
- **A picture's shadow is saved to a new Storyline file.** It used to be dropped without a word.
- Changing only a shadow, glow, soft edge or reflection in an opened course now changes that setting in the file, on the object and on the states that looked like it. It used to rebuild the whole slide.
- Not covered: bevels stay in the file but aren't drawn, and neither is a glow that only one state has, such as the one Storyline puts on a Selected answer.
- A project opened with an earlier version still saves over its original the same way. To see its glows, soft edges, reflections and slide links, open the .story file again.

# 0.2.214-alpha

- **A state can have its own glow.** Storyline puts a glow on the Selected state it makes, so picked answers in many courses light up. Midline now shows that, on its own states and on ones the author named. Turn it on, off or change it under States in the Effects tab.
- **Text can glow.** A text box with no fill and no line now glows around its letters, as it does in Storyline. It used to come in without its glow, and a glow set in Midline was left out of the Storyline file.
- Changing only a state's glow in an opened course changes that one setting in the file. Any other change to a state still rebuilds the object.
- A glow on a state the author named can't be changed in Midline yet, only seen and saved.
- A project opened with an earlier version still saves over its original the same way. To see these glows, open the .story file again.

# 0.2.215-alpha

- **Linked words have a name in Storyline's trigger panel.** A link from words to a slide worked in a saved Storyline file, but the panel called it "unassigned" until you opened the trigger. It now shows the linked words. Save the file again to get this.
- **The player's logo opens from a Storyline file and saves back,** in new files and in ones you opened. A logo now has a description for screen readers, in Course settings > Player.
- **So does the glossary.** Terms and definitions come in, can be changed, added or removed, and go back to the file. A term you don't touch keeps its place in the file.
- **The Glossary button can be hidden from learners** while the terms stay in the course, the same as Storyline's own switch. Look for "Show the Glossary button to learners" in Course settings > Glossary.
- The selected entry in the Course settings menu is readable again in the dark theme when a course has a dark accent color.
- A project opened with an earlier version still saves over its original the same way, with the file's own logo and glossary. To see and change them, open the .story file again.

# 0.2.216-alpha

- **A slide's focus order opens from Storyline and saves back.** Midline had its own focus order but couldn't put it in a Storyline file. Changing it in a course you opened changes only the order in the file. An order set inside a layer still isn't saved, and the save report names the slide.
- **Triggers that play, pause or stop the background audio** open from Storyline and save back.
- **A video that starts when clicked** is now saved with Storyline's own setting, not with an extra trigger.
- **Stack offset** in the drag and drop options is saved as itself. It used to turn into Stack random.
- **All six of Storyline's soft edge sizes** open and save. Midline knew three.
- **Reflections keep their size and their gap.** Tight, half and full ones open as they are. Eight of Storyline's nine kinds save as themselves. The ninth, a tight one with the largest gap, is saved with a smaller gap and listed in the save report.
- A project opened with an earlier version still saves over its original the same way. To see its focus order, audio triggers and other reflections, open the .story file again.

# 0.2.217-alpha

- **A course can draw from the same question bank more than once.** In Course settings > Question banks, "Draw from this bank again" adds a slide that gives each learner another selection. Drag it to where the questions should come up. Each draw picks from the whole bank, so a question can come up twice, and it starts fresh the second time.
- **Second draws open from a Storyline file and save back.** Midline used to show only the first. A question that only one of the draws can give keeps that setting.
- **Links in a marker's words.** Pick words in a marker's title or text and link them to a web page, an email address or a slide. They open from Storyline and save back.
- A project opened with an earlier version still saves over its original the same way. To see its second draws and marker links, open the .story file again.

# 0.2.218-alpha

- **Midline's markers save as Storyline's own markers.** They used to become a round button with a layer behind it. The icon, colors, label, links and hover setting go with them. Storyline's names for the question, pin and star icons aren't known yet, so those save as the plus and the report says so.
- **The focus order inside a layer** opens from Storyline and saves back.
- **Slides in a question bank can stay together.** The chain beside a slide in Course settings > Question banks keeps it right after the one above it, wherever the shuffle puts them. Locks set in Storyline open this way and are kept. A new lock can't be written to a Storyline file yet, and the report says so.
- **A slider can have a different picture in each state,** such as a thumb that changes on hover. They open from Storyline, play and save back.
- **A state you named yourself can have its own glow,** in Effects > States.
- Markers now open with the icon, colors and hover setting they have in Storyline.
- A project opened with an earlier version still saves over its original the same way. To see these settings from its file, open the .story file again.

# 0.2.219-alpha

- **360-degree pictures.** Insert > Image > 360-degree picture takes a photo from a 360 camera or a phone app. Learners look around by dragging, with the arrow keys or with the buttons, and can zoom. Set where it starts and click in the picture to add pins, which open a popup or go to a slide. Opening every pin sets a variable for your triggers. In a Storyline file it becomes a web object with the same viewer.
- **Move the panels.** Inspect, Triggers, Variables and AI can sit below the tabs, so two show at once, or open in a window of their own for a second monitor. Use the button with three dots above the tabs. View > Swap sides puts the slides on the right.
- **Twelve more player languages,** 48 in all: Afrikaans, Bengali, Estonian, Galician, Icelandic, Latvian, Lithuanian, Serbian, Slovenian, Swahili, Tamil and Urdu. The words were written with AI and no native speaker has checked them. You can change any of them in Course settings > Player > Text labels.

# 0.2.220-alpha

- **Ready-made slides.** A new button above the slide list opens fourteen slides you can add with one click: titles, columns, cards, steps, a big number, a quote, key points, click to learn more, a pop-up and two questions. They take the colors and fonts of your theme. Your own saved templates are in the same window.
- **Screen simulations.** Insert > Video > Screen simulation teaches a task in some software. Share a window and do the task, and Midline keeps a picture each time the screen changes and settles, or add your own screenshots. Mark where to click, what to type or which key to press, then make slides that show the task, let learners try it with help, or test them and score each step. They are ordinary slides, so you can change anything on them. In a Storyline file the test slides play but aren't scored, because Storyline only scores its own question objects.
- **Pictures and sound effects with AI.** Insert > Image > Make a picture with AI uses your own OpenAI, Gemini or OpenRouter account, and Insert > Audio > Make a sound effect with AI uses your own ElevenLabs account. You see or hear the result before it goes on the slide. Only your description is sent, and your key is never saved in the course.

# 0.2.221-alpha

- **The script behind an AI voice** opens with a Storyline course. Select the audio to read it, change it and make the audio again with one of Midline's voices. The script is never part of a published course. Saving over the original keeps Storyline's own script for every clip you left alone; a clip you made again saves as ordinary audio.
- **Drawing guides** open from Storyline and save back. Storyline has one set for the whole course, so a guide is saved once every slide has it. View > Use on every slide copies this slide's guides to the rest.

# 0.2.222-alpha

- **More question edits keep Storyline's own slide.** Deleting an answer, choosing a different right answer, and moving or resizing a question or a results block now change only that part of the Storyline file. Before, the first two and any resize made Midline write the whole slide new. Moving a question built in Storyline's Form view now moves its title and answers too; only its outline moved before.

# 0.2.223-alpha

- **360-degree pictures and 3D models in Storyline files now show when the course is opened from a folder.** A browser won't let a page opened that way read the files next to it or use the course's variables, so the picture was missing and its pins didn't work. The picture or model is now inside its page. Each slide that has one also gets a small trigger, "Connect web objects to variables", which passes values on. It covers timers, code blocks and other web objects that Midline makes too, and Midline leaves it out when it opens the file again.
- **If a 360-degree picture can't load,** its pins stay where they belong and still open.
- **Screen simulations have an ending.** When nothing comes after the simulation, a last slide says it is finished. Before, the last click tried to go to a next slide that wasn't there.
- **Question draws that leave some questions out** save the number of questions they give. Before, the Storyline file said "all", which may have counted the left-out questions in the score.

# 0.2.224-alpha

- **More question edits keep Storyline's own slide.** Adding an answer, taking one off the question while its object stays, changing where a drag item belongs, and adding, removing or moving the areas of a hotspot question now change only that part of the Storyline file. Before, Midline wrote the whole slide new. Resizing an ordinary object whose words Storyline marks as horizontal no longer writes that object new either.
- **An object you take off a Pick One question** no longer clears the other answers when it is clicked, and a new answer joins the set the others form. Radio buttons used as answers work the same way.
- **The order of drag items** in a Storyline file now follows the question after you add or remove one.
- **Moving a hotspot area** now moves both copies Storyline keeps of it. Before, only the one on the slide moved.
- **Changes to a layout's artwork are reported.** Artwork a slide takes from its Storyline layout has no object on the slide, so moving, changing or deleting it, or making it an answer, isn't saved. The save report now says so. Before, the change was dropped without a word.

# 0.2.225-alpha

- **Changes to a layout's artwork are saved in a Storyline file.** Move, change, delete or restack a logo or footer that comes from a slide's layout, or give it a trigger, and that slide gets its own copy of the layout's artwork. The layout and your other slides stay as they were, and the save report names the slide. The color a feedback layer's layout puts over the slide still can't be changed from Midline, and the report says so.
- **Artwork from a slide master shows on the right slides.** Midline read Storyline's "Hide background graphics" the wrong way round on ordinary slides: it left out master artwork that Storyline shows and showed artwork that Storyline hides. Open the .story file again to see it. Courses you already opened keep what they have.
- **Layout artwork drawn for another slide size** now fits the slide. Before, it could land off the edge.
- **A new group added to a slide from a Storyline file** is saved with the objects in it. Before, the group was saved empty.

# 0.2.226-alpha

- **Quizmaker files open.** File > Open takes a .quiz now. Its questions, feedback, locked questions, random draws and result slide come in, and each slide is named after its question. Midline can't save a .quiz, so Save as Storyline makes a new .story file from it.
- **Storyline's own 360-degree pictures open** as a 360-degree picture with their markers as pins. A hotspot drawn on one becomes a pin at its center. Moving or resizing the picture keeps Storyline's object as it is. Changing the picture or its pins saves it as a web object.
- **Marker icons are saved.** The question mark, pin and star now keep their icon in Storyline, and a label that opens up and to the right stays there. Markers can also show a number from 1 to 10, or no icon at all. The icon keeps its color, which Storyline showed as black before, and an automatic label opens toward the middle of the slide and no longer runs off its edge.
- **Locked questions are saved.** Questions locked together in a bank draw, and ones held first or last, are written with Storyline's own words. Before, a new lock was only reported.
- **Alt text on pictures, shapes and buttons is saved** in a new Storyline file or on a new object. Before, only changes to alt text already in the file were saved.
- **Next goes on to the next scene** in a new Storyline file. Storyline's own "next slide" stops at the end of a scene, so a course with several scenes got stuck there. The last slide of a scene now jumps to the first slide of the next one.
- **Survey questions from Storyline can be answered.** Pick one, pick many, which word and ranking surveys used to come in as a list of words. Save as Storyline writes a survey as a question worth no points that thanks the learner for any answer.
- **Likert surveys and essay questions** from Storyline come in as a Likert scale and an open answer. Before, a Likert survey was lost. Save as Storyline writes a Likert scale as a table that shows its words but can't be answered.
- **Text on 4:3 slides is its real size.** Storyline sizes type by the slide's height, and Midline went by the width. Type on a 720 by 540 slide came in a quarter too small, and a new 4:3 course was saved with type a third too big. 16:9 slides were right all along. Open the .story file again to see it. Courses you already opened keep the sizes they have.
- **The tight reflection with the biggest gap** is saved as Storyline's own.

# 0.2.227-alpha

- **Likert scales can be answered in Storyline.** Save as Storyline writes a Likert scale as Storyline's own Likert question, worth no points, with a Submit button. Before, it was a table nobody could click. Storyline heads the columns with numbers, so a line under the question says what each number means. After Submit, Storyline goes on to the next slide, so the message Midline shows there is left out and the save report says so. A Likert scale on the same slide as a scored question, or with more than 10 points, is still saved as a table.
- **The words of a Storyline Likert scale come in.** Midline read the numbers above the columns and lost what they stood for. Open the file again to see it. Courses you already opened keep what they have.

# 0.2.228-alpha

- **A Likert scale thanks the learner in Storyline.** The message you set on a Likert scale is saved as a panel that shows after Submit, with a Continue button. Before, it was left out. With no message, Storyline goes straight on to the next slide.

# 0.2.229-alpha

- **Learners keep their place when you change a course and publish it again.** Add, move or delete slides, and someone who was partway through comes back to the same slide with the slides they've seen, their answers and their score. Before, adding a slide sent them back to the start, and moving slides put them on the wrong one. If the slide they were on is gone, they get the one before it.
- **Question banks keep a learner's questions** after you republish. If you deleted one they had, they get another in its place.
- **Progress saved by older versions is kept too.** The first time you open a saved project in this version, Midline notes its slide order and uses that to read older progress. This works when the project still has the slide order you last published, so open it before you move slides around.
- **Very long courses may not have room for all of this**, because an LMS can limit how much progress is saved. Those learners still come back to the right slide with their score, and the check in Publish tells you when a course is that long.

# 0.2.230-alpha

- **Change design.** See the slide you're on, with its own words, pictures and buttons, in 16 layouts: 8 for title slides and 8 for slides with points, such as cards, steps and a checklist. Click one to use it. Everything keeps its words, triggers and animations, the colors and fonts come from your theme, and one undo puts the old layout back. Open it from the slide in the Slides panel, from the Slide inspector or with Ctrl+K.
- **A bulleted list becomes separate points** when you pick a design made for points. In a course with translations the list stays in one piece, so its translations stay with it.
- **What it changes and leaves alone:** plain shapes with no words are replaced by the design's own, and colors, fonts and sizes typed into the words give way to the design's. Slides with questions, tabs, hotspots or other interactions can't be changed this way yet, and the window says why.
- **Phones: light words on a colored panel stay readable.** The phone view leaves plain shapes out, which could leave white words on a white slide. Those words now bring the panel's color with them.

# 0.2.231-alpha

**Change design: pictures, interactions, looks and motion**

- With pictures: eight layouts led by photos (full slide, half, round, strip, collage, cards, instant photos, side to side). The slide's own pictures go in first. A spot with no picture is a placeholder that takes a dropped file, and goes away with the next design if nobody fills it.
- Interactive: the same points as Click to reveal, Topics and a panel, One at a time, Flip cards, Accordion, Points on a picture, Match them up or Put in order. The first three are ordinary buttons, layers and triggers. A picture for each point goes behind the click with it.
- And the other way: tabs, flip cards, pins, matching, ordering, statements and words on layers that open with a click are read as points, so a slide can go back to plain words or to another interaction. Layers that do more than show words stay as they are.
- Ideas: poster, notebook, sticky notes, winding road, stairs, hub and spokes, chat messages, comic page, iceberg and face-off.
- Eight looks (Comic, Chalkboard, Blueprint, Neon night, Bold shapes, Soft pastel, Newspaper, Swiss poster) set colors, fonts and artwork on one slide or the whole course. Your layout keeps every object in place, so a quiz can wear a look too.
- Motion sets how things come in, and plays in the previews. Surprise me picks a design, a look and a motion.
- In a course with translations, designs that move words into cards are not offered.
- Save as Storyline: headings are saved at the size they are drawn (they came out smaller), a background in a theme color keeps its color, and an empty picture spot is left out.

# 0.2.232-alpha

From running Midline and ScormCraft side by side on the same ten tasks, judged through the five personas in ROADMAP.md and AUDIT.md. These are the places where the other layout was quicker.

- **A Design tab on the ribbon.** The five ready-made themes are there as color swatches, so you can click one and see the slide change. Change design, Ready-made slide and the full theme settings are on the same tab.
- **Start a blank course from the Welcome window.** *Start building* used to leave the sample course open. The new button opens a blank course in one click, and asks first if it would replace work of yours.
- **Story View and Phone are always in the status bar.** Both used to be inside a tab or a menu.
- **Labeled buttons for new slides.** Blank and Ready-made sit under the last slide in the Slides panel. The small icons at the top are still there.
- **A bigger slide when a course has no timeline.** The empty Timeline panel is now one row. It goes back to full size when any slide has a timeline.
- **Small windows:** the AI tab is no longer cut off on the right, and Publish stays in view when the issue count shows.

# 0.2.233-alpha

- **One-click accessibility fixes.** The issues list, the checks in Publish and the Report now have a Fix button where Midline can be sure of the answer, and Fix all when there are several. One undo puts it back. It fixes faint text, triggers that need a mouse, reading order, very small text, and a player with no transcript, pause or reduce motion button.
- **New warnings for things only you can judge:** directions that rest on a color, links that only say "click here", text fields with no label, audio clips with no transcript, and quizzes with a time limit. Each takes you to the spot. Where a warning doesn't apply, This is fine takes it off the list until you change the words.
- **Transcripts for audio clips.** Type one in the clip's settings and learners read it from the player's Transcript tab. When an AI voice in Midline made the clip, one click fills it in from the script. The Transcript tab also shows the time of each caption line now.
- **Large pictures with no alt text are warnings again.** Since 0.2.104 Midline took every picture without alt text to be decoration. It still does for small pictures and full backgrounds, but asks about the ones that fill 8% of the slide or more.

# 0.2.234-alpha

Two things Nathan saw when the new designs were opened in real Storyline.

- **Save as Storyline: outlined buttons keep their outline.** They were saved filled with their own color, so Back in One at a time came out with black words on black. The inside is now see-through, the hover, pressed and disabled looks change the outline, and one in a button set fills up when it is selected. A dark button with no text color of its own gets light words, as it does in Midline.
- **Save as Storyline: no scrollbar on short text boxes.** Some fonts are taller in Storyline than the line height set in Midline (Space Mono, Poppins), and their words no longer fit a box drawn close around them. Those boxes are now written tall enough, with the words in the same place. Line spacing uses the real height of the fonts the looks use.
- Change design: an outlined button no longer takes a look's shadow, which showed through it.

# 0.2.235-alpha

Nathan asked for tutorials on the start-up screen, with a place to come back to them.

- **Six short tutorials.** Build your first slide, Show something on a click, Add a quiz question, Check it and publish, Open a Storyline file, and Coming from Storyline?, which shows where everything went. You follow each one in the real editor. A bar above the slide says what to do, a green outline shows where, and most steps move on by themselves once you've done them.
- **They wait for you.** Skip a step, stop halfway, and pick it up later at the same step. Show me goes to the right control, and brings back a side panel you had closed.
- **Where to find them:** the Welcome window, the new Help menu at the top right (it replaces the question mark), F1, and Ctrl+K. Help also has the keyboard shortcuts and the Welcome window.
- **Keyboard and screen reader.** F1 jumps between the tutorial and what you were doing, also while you are typing in a text box, and each step is read out.
- Save as Storyline: the report counted each link that leads nowhere twice. It counts them once again.

# 0.2.236-alpha

- **The phishing demo lost the circle and the hexagon on its title slide.** They were decoration that meant nothing. An email on a fishhook is there now, and the dashes and arrows are gone from its text.
- **Four new sample courses.** Fire Extinguisher Basics has a 3D model with pins and camera views. The Overbooked Hotel is a branching story with three endings. Allergies on the Menu draws three quiz questions out of six. Your First Expense Report is software training you watch, try and then do alone. Each uses a different look from Change design.
- **Picture cards for all six samples on the Welcome window.** File > Sample courses opens the same window, and Ctrl+K finds each course by name.
- Screen simulation: the box learners type in now has a name for screen readers.
- The issues list no longer says a 3D model's "all pins opened" variable never changes.

# 0.2.237-alpha

Six rounds of building whole courses in Midline and fixing what got in the way.

**Work that could be lost**
- **Opening a file no longer throws away the open course.** Opening a Storyline, PowerPoint or project file replaced your course with no way back. Now *File > Go back to* brings it back.
- **Save goes to the right file.** After opening a Storyline or PowerPoint file, Save still wrote over the previous course's project file. It now asks where to save.
- **A file dropped on Midline stays in Midline.** The browser used to leave the editor and open the file. Storyline, PowerPoint and project files dropped on the slide now open.

**Building slides**
- New slides go in after the one you're on, not at the end.
- Sample words are selected, so typing replaces them. Esc, Tab and Enter work on the slide, and Ctrl+A, Ctrl+Y, Ctrl+M, Ctrl+Enter and Page Up/Down do what you'd expect.
- New objects land in a clear spot instead of on top of each other.
- Double-click an empty picture, video or sound to choose its file.
- Long slide lists scroll while you drag a slide. Right-click a slide for its menu, or reach it with the keyboard.
- Deleting several objects is one undo.
- Layer options have one switch per line, in plain words.
- Search takes everyday words, such as "make the text bigger".
- The top row of the Insert and Animate ribbons is no longer cut off, and the toolbar fits small windows.

**What you see is what learners get**
- Questions, results, timers and check boxes looked different to learners than in the editor. They now match in both editor themes.
- **Matching questions:** the question and the right-hand column could not be read on a white slide. The right-hand column also looked marked as correct. Both are fixed for learners, so publish again if you use one.
- **Easier to read for learners:** the open tab's name, slider values, step numbers and scenario speakers were pale green or the course color on white. They are dark now.
- Tabs and progress bars show the course color in the editor, as they do for learners.
- A timer with no color of its own now shows on a white slide too. If yours sits on a dark panel over a light slide, give it a color.

**Checks and messages**
- New warnings: a picture, video or sound with no file, a question with its sample words, a button that does nothing, and a trigger that does nothing.
- Failures say what went wrong and what to do, in Midline's own window instead of a browser alert.
- *Run the autopilot* is now *Test the course*.

# 0.2.238-alpha

**My courses**
- **Midline now keeps every course you work on**, not only the last one. *File > My courses* shows them with a picture of the first slide. Open, rename, copy or delete them there.
- A deleted course stays under *Recently deleted* for 30 days.
- Starting a new course or opening a sample no longer stops to ask, because the course you had open stays in My courses. *Go back* is in the message that follows.
- Save remembers the file of each course, so it still writes to the right one after you change courses.

**Version history**
- **Go back to an earlier version.** Midline keeps one when you open a course and change it, about every ten minutes while you work, and before anything replaces the course. *File > Version history*, or a click on *All changes saved*, lists them.
- See every slide of a version before you go back to it, with the slides that are different now marked.
- Name a version, such as "Sent to the client", and it is kept until you delete the course. Others thin out with age.
- Open a version as a copy to get one slide back without changing the course.

Courses and versions are stored in this browser on this computer. Keep saving a project file of anything you care about.

**Also fixed**
- The first change made right after opening a course could not be undone.

# 0.2.239-alpha

**Several slides at once**
- **Pick slides together** with Ctrl+click or Shift+click, in the Slides panel or Story View. Shift with the arrow keys and Ctrl+A work in the Slides panel.
- Drag the group, move it with Alt and the arrow keys, copy it, delete it or make it a scene. Each is one step to undo.
- Slides copied together link to each other's copies, not back to the originals.
- **Change them all in Inspect:** look, entrances, background, master, transition, revisiting, size, scene, phone layout and player buttons. A setting they don't share reads *Different on each*.

# 0.2.240-alpha

**Words that could not be read on a dark slide**
- Tabs, accordions, sliders, surveys, checklists, progress labels, and the question on drag and drop, sequence and fill in the blank were dark on every slide. They now turn light on a dark slide, and go by the panel under them when there is one. **Republish a course that has any of these on a dark slide.**
- A step marked right or wrong in a sequence, and a ticked checklist row, keep their white card on a dark slide.
- *Continue* on a statement has more contrast.

# 0.2.241-alpha

**See the phone while you build**
- **Phone** in the status bar now opens a view of the slide on a phone, beside the slide. It changes as you edit. Click something in it to select it on the slide.
- **Change the order for phones** with the arrows above it, or leave an object out. The slide itself stays the way it is.
- Choose one column or the wide layout there too, and see why Midline picked the one it did.
- *Try it* plays the slide at phone size.
- The publish checks warn when a question or something with a click trigger is left out on phones.

**Also fixed**
- 3D models and 360 pictures had no height in the one-column phone layout, so learners on a phone could not see them. **Republish a course that has either.**
- Buttons were drawn thinner than the area that answers a tap on a phone. They now fill it.

# 0.2.242-alpha

**Preview in one click**
- **Preview** now plays from the slide you are on. The arrow beside it has *Preview from the start* and *Phone: this slide*.

**Does the quiz count?**
- When you add the first scored question to a course, Midline asks whether learners have to pass to complete it. Until you answer, Publish asks again for a course that reports to an LMS. Before, a course with a quiz completed for anyone who saw every slide, and nothing said so.

**Also changed**
- Phone in the status bar shows when it is on.

# 0.2.243-alpha

**A shorter File menu**
- File is in four labeled parts: *Courses*, *Save*, *Open or import* and *Take it elsewhere*.
- Find and replace, Spelling, Replace fonts, Question settings, and Languages and translation moved to the arrow beside **Course**, because they change the whole course. Their shortcuts and command search work as before.

**No more browser boxes**
- Names for symbols, templates and text styles are asked for in Midline's own window.
- A link's address is typed in a field under the text toolbar, so you can see the words you are linking. A bad address is explained there.
- Cue points are named right on the timeline, also when it is in its own window.
- Removing a layer's timeline or a cue point no longer asks first. It happens, and the message has an *Undo* button.
- The timeline no longer jumps down when you click its ruler. That jump also kept a double-click on a cue point from working.
- The equation field keeps its size when the slide is zoomed out, and no longer hides behind other objects.

# 0.2.244-alpha

- A slide with no timeline shows its speaker notes in the space under it, so you can write what to say while you look at the slide. They are the same notes as in the Slide settings.
- F6 and Shift+F6 move between the parts of the editor: top bar, ribbon, slides, slide, timeline, phone view, settings and status bar.
- Each of those parts has a name, so a screen reader can list them and jump to one.
