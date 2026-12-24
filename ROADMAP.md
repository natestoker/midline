# Roadmap

Items here are planned work, ordered by when we expect to pick them up. "Next" means the next thing we start, not a someday list.

## Versions: Alpha 0.2 to Beta

Midline is Alpha 0.2 (`0.2.132-alpha` at the time of writing). Each release
bumps the last number. Beta (`0.3.0-beta.1`) starts when this list passes,
not on a count. Where each item stands is in
[docs/launch/launch-readiness.md](docs/launch/launch-readiness.md):

- No known bug that loses or corrupts a saved project or a `.story` file.
- Saved projects open in later versions (old files migrate, nothing drops).
- Published SCORM 1.2, SCORM 2004 and xAPI packages pass SCORM Cloud and one
  real LMS; resume works.
- The editor and the published player pass the axe checks in dark and light,
  plus the screen reader checklist.
- The core flow (build slides, triggers, quiz, preview, publish) works with
  no console errors on Chrome, Edge, Firefox and Safari.
- Docs cover getting started and every ribbon tab.

During beta, breaking changes to the project file need a migration and a
changelog note. `1.0.0` comes when beta has gone a few releases with no
data-loss or publish bugs.

## Next: a perfect Storyline round trip, from a real finished course

Nathan has a finished Storyline course to use as the test file.

1. **Import until it's right.** Open it in Midline, compare every slide with
   Storyline's own published output (layout, text, fonts, layers, states,
   timing, triggers, variables, quiz), fix what doesn't match, and repeat
   until nothing does. Each fix gets a test built from the file's own
   structure, so it can't come back.
2. **Out and back in.** Build the same course in Midline, Save as Storyline,
   and open the result in Storyline 360: no repair prompt, nothing missing,
   it previews and publishes. Then open that file in Midline again and
   check it matches. Storyline is the judge on every step.

Needs: the `.story` file and its published output (or screenshots) from
Storyline, and a Storyline 360 to open the exports in (Nathan's, or driven
on his machine).

Status (0.2.10-alpha): step 1 is done for all 33 slides, compared with the
course's Review 360 build. Step 2 opens in Storyline 360: the saved course
loads, its Previous and Submit triggers are tied to the player buttons, and
the slide 1 button hovers as the original does. Still to do: check every
slide's triggers and animations in Storyline, styled buttons as real
Storyline button objects, freeform questions rebuilt so they score, and arc
and circle motion paths (needs a sample of how Storyline stores the curve).

## Next: the Storyline droplet (drop in, check, fix, get a fixed `.story`)

A small page that works without AI: drop a `.story` file on it and get back
a report and a fixed copy.

1. **Drop.** Open the file the way Open Storyline does, all in the browser.
2. **Check.** Run Test course and the Course report: stuck slides, loops,
   completion and resume problems, actions after a jump, layers nobody can
   close, missing alt text and the other checks.
3. **Fix.** Fixes that are safe to make without a person (alt text from the
   object name, moving an action above the jump it follows, a close button
   for a layer, a missing completion trigger) are listed with a tick box
   each, all on by default. Anything that needs judgement stays in the
   report.
4. **Write back.** Patch only those changes into the original file and leave
   everything else byte for byte, as in Phase 2 below. Download the fixed
   `.story` plus the report, open it in Storyline.

It reuses Midline's importer, Test course, Course report and `.story`
writer, so it is mostly a new front page. Built after the round trip above
proves the writer is safe.

## Next: open and save Storyline `.story` projects

**Goal.** Open a Storyline 360 `.story` file in Midline and edit it. Later, write changes back into a `.story` that Storyline opens without complaint.

**Why it matters.** Most of the people we want to reach already have years of courses in Storyline. Today the only way in is PowerPoint import, which drops triggers, layers, states and timelines. A `.story` importer brings the logic across, and write-back makes Midline usable as a second editor on the same file instead of a one-way exit.

**What we know about the format.** A `.story` is a ZIP of XML (same container family as OOXML). Slides are `story/slides/slideN.xml`, with the real order in `story/_rels/story.xml.rels`, not the filenames (they use hex suffixes). Project variables carry reliable `builtIn` / `user` flags. Each layer has its own timeline in milliseconds. Entrance effects, triggers, states, groups and notes are all plain XML we can read. This was verified against Storyline build 3.120 files, including an 83-slide course.

**What we know is risky.**
- It's an undocumented format and can shift between Storyline builds. We've only seen a small number of files.
- Hand-written audio objects are not safe. They're full slide objects with GUIDs and timeline context, so we must clone existing structure rather than invent it.
- A hand edit of `playerProps.xml` can ship a subtly broken course. Since 0.2.204 we write only the settings the author changed, only with values seen in real files or checked in Storyline, and leave the rest of the file as it was.
- Midline's model and Storyline's don't match one to one. Some things will be lossy in each direction.
- We can't verify that Storyline accepts a written file from inside this environment. Someone has to open it in Storyline 360.

### Phase 0: spike (a few days)
- Collect 4 or 5 real `.story` files from different builds and course styles (simple, heavy triggers, lots of layers, narration, drag-and-drop). We have none in the repo today, so this is the blocker.
- Catalog which XML tags and attributes actually occur, then write the mapping table: Storyline object, trigger, state or animation to Midline block, trigger, state or animation, with a "no equivalent" column.
- Decide fidelity targets with real examples side by side.

### Phase 1: open (read-only import)
Same approach as the PPTX importer, and it reuses JSZip, which we already ship.
- Slides in true order, scenes preserved as a grouping, slide names, notes, size.
- Text, shapes, images, video and audio, with media pulled from each slide's `.rels`.
- Groups, z-order, and per-object timing from `tmCtx`.
- Layers with their own timelines.
- User variables (skip built-ins) and the common triggers and actions that have equivalents here.
- Entrance and exit animations mapped to our presets.
- An import report listing everything that wasn't carried over, so nobody is surprised.
- Keep the original package bytes alongside the project, because Phase 2 needs them.

### Phase 2: save back to `.story` (built in 0.2.199)
Save as Storyline writes into the file the course was opened from; see `docs/storyline-import.md`. Slides that weren't edited keep their bytes, edited ones are changed object by object, and a slide that can't be edited in place is written new inside the file's own slide. Still to do:
- Open saved files in real Storyline (each kind of edit once).
- Words in buttons that carry more than a label, and links in a marker's words.
- Show and edit what is now only carried through: the player's logo and glossary.
- Save to the same file with the File System Access API, with a backup copy.

### Phase 3: wider write-back
New objects, triggers and layers are written by the exporter and placed into the file. Each new kind of object still needs one check in real Storyline.

### Needs from you
1. A handful of `.story` files to build against, ideally with client content removed.
2. A call on priority: open first (my recommendation), or push for write-back sooner.
3. How much loss on import is acceptable, for example drag-and-drop or complex trigger chains landing as "needs rebuilding" with a note.

### Done means
- Phase 1: the sample files open, the report is honest, and a Storyline engineer agrees the logic came across.
- Phase 2: a title, notes or text edit made here appears in Storyline after reopening the saved file, and nothing else in the course changed.

## Next: review site (comments from reviewers, stored in their own Drive or Dropbox)

**Goal.** Let someone review a course without an account on our side: they open a review page, see the course, and leave comments pinned to a slide (or a moment on its timeline). Comments live in the reviewer's own Google Drive or Dropbox, next to the course file, and the author sees them in the editor.

**Why it's feasible.** The output is already one HTML file, and both Drive and Dropbox offer browser sign-in (OAuth with PKCE) that needs no server of ours. Drive and Dropbox won't render a course as a web page themselves, so the review page has to be hosted separately (GitHub Pages works) and read the course through the provider's API.

**Order.**
1. Reviewer mode in the player: comment pins per slide, saved to a JSON file that reviewers export and send back. No accounts, no network. Lets us settle the comment format and how the editor shows comments.
2. Google Drive: sign in with the narrow "files this app opens or creates" scope, load the course from a Drive file, keep comments in a JSON file beside it.
3. Dropbox, the same way.
4. Hook into review services people already use, instead of (or as well as) our own page: publish a package straight to a service like ReviewMyElearning, or to SCORM Cloud for an LMS-like review, and pull the comments back into the editor so each one opens its slide. Start with whichever has a public upload API; the same comment format from step 1 is the import target.

**Open questions.** Which review services offer an API for uploading a package and reading comments back, and on what terms. Who owns the OAuth app (one we ship, or each team's own) and what the sign-in screen looks like for each; how to merge comments from several reviewers without a server.

## Later: Rust where it earns its keep
Not a rewrite. Two places it would help: compile hot paths to WebAssembly (a faster video encoder for Compress, the `.story` parser), which keeps everything online and in one file; and wrap the existing app in Tauri for a desktop build if `.story` write-back needs real file access. Revisit when we start on `.story` Phase 2.

## Later: combine and subtract shapes
The pen tool edits one path at a time. Union, subtract, intersect and exclude need a path-clipping library (small, but it flattens curves) and a design for compound paths with holes, which the shape block can't hold yet.

## 3D objects: what's next
The first part shipped in 0.2.15 (the 3D Model block: formats, lighting, views, hotspots, animation, triggers, keyboard access, and the engine only in courses that use it). Still to do:
- Triggers on the model's own events: a hotspot opened, a view reached, the animation finished.
- Keyboard placing in the hotspot editor (today hotspots are placed with a mouse or pen; learners can reach them by keyboard).
- Show, hide or recolour parts of the model by name (a pump with its casing hidden).
- Draco and KTX2 compressed files. They need decoder files that would have to travel with the course.
- glTF files that point at separate .bin and texture files. Today the .gltf must be self-contained; a .glb always is.
- A test with NVDA or JAWS on the 3D block, along with the rest of the player.

## Also queued
`AUDIT.md` has what the November 2026 review found. Everything in it is done. What's left is checking on things I couldn't get at from the build environment. These two were deferred on purpose, to be picked up later:
- Test the player with NVDA, JAWS or VoiceOver on a real machine. Orca, a real screen reader, was run against the published course and found and fixed real problems (see AUDIT.md, item 5), but the three commercial ones need Windows or a Mac.
- Other LMSes (Cornerstone, Docebo, Workday) can still behave differently. SCORM 1.2 and 2004 have been checked against scorm-again, a real LMS (Moodle 4.5) and SCORM Cloud (v6.38), and xAPI against a real LRS (lrsql).

Smaller follow-up:
- Video compression runs in real time (a 3-minute video takes about 3 minutes). A faster encoder would need a WebAssembly build of ffmpeg, which is large.

## From the November 2026 review against Xogogy and CourseForge

A side-by-side look at two other authoring tools, through four personas (a
Storyline veteran, a first-time author, a developer-designer and an
accessibility reviewer). Shipped from it in v6.46 to v6.49: the light theme,
Inter and sentence-case labels, the issues pill, plain-sentence triggers,
command search, find and replace, translation export and import, and a tablet
preview size. What is left, roughly in the order we would pick it up:

**Inspector rework.** An Object / Slide / Course switcher at the top, the
object's name with "type, layer" under it, sub-tabs with counts (Design,
Animation, States, Interactions), and collapsible sections. Needs a layout
decision before any code, because every block's Properties panel sits inside
it.

**A Format tab that appears with a selection**, the way PowerPoint and
Storyline do it, plus an optional compact ribbon density for people who want
more on screen.

**Device toggles on the stage.** Desktop, Tablet and Phone as a mode on the
canvas toolbar, so phone layout is something you switch into and edit, not one
dropdown in the slide inspector. The reflow engine is already there
(`src/runtime/phoneLayout.ts`); this is the authoring side of it.

**More one-click accessibility fixes.** "Mark as decorative" is in. Next:
a contrast check on slide text with a suggested color, and a missing slide
title fix. A checker entry should only get a fix button when the fix is
certain.

**High-contrast editor theme.** A third token set beside light and dark. The
token work in v6.46 makes this a values-only change, plus an axe pass.

**cmi5 in a real LMS.** cmi5 publishing is in (0.2.48): fetch token,
LMS.LaunchData, cmi5 statement rules and `cmi5.xml`, tested against a mocked
LMS. It still has to run in a real cmi5 LMS (SCORM Cloud or the ADL cmi5
test suite), the same bar SCORM and xAPI were held to. AICC is in too.

**Translation, third pass.** One course holds several languages since 0.2.207,
with a language menu in the player. Still to do: captions (VTT), glossary
entries and player labels in the exported file, and writing the other
languages into a .story file, which needs a sample from Storyline.

**Background audio and focus order in new .story files.** Background audio
opens from a .story file and saves back into it (0.2.208), but can't be added
to a file that had none, and its triggers aren't written. A slide's custom
focus order isn't written at all. Both need a small sample from Storyline.

**Sections in the Slides panel** (Storyline scenes, kept as a grouping on
import), with slide counts and durations on the thumbnails.

**Agent access over MCP.** Xogogy lets Claude Desktop or Claude Code edit a
course through a local MCP server, with every change undoable. Midline runs in
a browser tab, so the shape is different: a small local bridge, or a command
line that opens a project file, applies validated edits and saves it. The
store's `mutate` gate and `validate.ts` are the right foundation. Worth a
design note before any code.

**Question types.** Midline has six graded types; CourseForge lists twenty.
The useful gaps are true/false as its own type, hotspot question, word bank,
Likert and numeric entry. Each needs its three renderers, grading, resume
data and a Storyline mapping.

**From CourseCraft (December 2026).** CourseCraft
(github.com/ad1-kamath/coursecraft) is an open-source authoring tool in Rust.
Its Why? panel and Logic Guard checks came across in v6.51, and its course
autopilot as Test course in v6.53. Still worth
taking, as ideas (their code is Rust):
- an **LMS panel** in Preview that shows what the LMS would receive as you
  click through (status, score, location, how full the resume data is) with
  a "close and reopen" button to test resume;
- **resume that survives a course update**: stable slide ids in the resume
  data, so republishing doesn't send learners to the wrong slide;
- **safer saving**: write, check, then swap, plus a version history;
- **web objects locked down by default** unless the author marks them
  trusted.

**Not planned from the review:** 360 and 3D media, an equation editor and
charts. Large, and outside what Midline is for right now.

**Export side note.** Xogogy has said `.story` export is coming to their tool,
so writing `.story` files will not stay unique to Midline. Running in the
browser on any OS, being open source, and round-tripping `.story` are the
three together that set it apart.
