# Launch readiness, 12 December 2026

A full pass over Midline at 0.2.131 to 0.2.133 (main plus the open branches)
before a milestone launch: every automated suite, a hand walk-through of the
editor and player, a cross-browser smoke test, a second design review, and a
comparison with other authoring tools ([comparison.md](comparison.md)).

## Verdict

Midline is ready for a public **alpha milestone** launch: the core flow
(build, trigger, quiz, preview, publish) works in every engine tested, all
suites pass, and the problems found in the walk-through are fixed in
0.2.137-alpha. It is **not yet Beta** by the ROADMAP checklist: three items
still need a person or a machine this pass did not have (below).

## What was run

| Check | Result |
| --- | --- |
| Unit tests (`npm test`) | 93 of 93 files pass |
| Type check and production build | Clean; editor 6.4 MB (2.0 MB gzipped), one file |
| Browser suites (`npm run test:e2e`), 107 suites | All pass on 0.2.137. The rerun found one real bug from 0.2.131 (below); one other failure was a Windows clipboard line-ending quirk in a test. The xAPI suite skips without a running LRS |
| Cross-browser smoke (`scripts/browser-smoke.mjs`) | Chromium, Edge and WebKit pass. Firefox could not start on this Windows build (a Playwright Firefox side-by-side error, not a Midline error); CI now runs it on Linux |
| Hand walk-through at 1440 x 900 | Welcome, demo, Preview of every slide, Publish, Course settings, Triggers, Format tab, phone preview |
| Design review | A second reviewer went through 120 fresh screenshots (dark and light, editor and player, desktop and phone) |

## Beta checklist (ROADMAP.md)

| Item | Status |
| --- | --- |
| No known bug that loses or corrupts a project or `.story` file | **Met as far as known.** No open issues on GitHub. |
| Saved projects open in later versions | **Met by design so far.** New project fields are optional with defaults, so older files load, and old resume data still loads. There is no versioned migration step yet, so the first breaking change to the file format will need one (and a test that loads an old file). |
| SCORM 1.2, SCORM 2004 and xAPI pass SCORM Cloud and one real LMS; resume works | **Met** (Moodle 4.5, SCORM Cloud, a real LRS; see AUDIT.md). cmi5 is rated conformant by ADL's CATAPULT test suite from 0.2.153 (see below). AICC is built but not yet run in a real LMS. |
| Editor and player pass axe in dark and light, plus the screen reader checklist | **Partly.** axe is clean in the suites. Orca was run earlier; NVDA was run in 0.2.153 by script (keyboard driven, speech logged), which found and fixed four naming problems. A person listening with NVDA, and VoiceOver on a Mac, are still to do. |
| Core flow with no console errors on Chrome, Edge, Firefox and Safari | **Mostly.** Chrome, Edge and WebKit pass the smoke test here, and Firefox and WebKit pass it in CI (first run with 0.2.137). Real Safari on a Mac is still untested. |
| Docs cover getting started and every ribbon tab | **Met in this release:** [docs/user-guide.md](../user-guide.md). |

## Fixed in this pass (0.2.137-alpha)

Found by the walk-through and the design review, each checked in the build:

1. **Blocker: wide slides on phones were cut off.** The "Turn your phone
   sideways" hint sat beside the slide in the flex row and pushed it about 80
   px left. It is now a banner over the stage. A new check in
   `phone-layout.e2e.mjs` failed on the old build and passes on the new one.
2. **Menu button and Resources / Glossary covered the slide** on desktop
   (about 90 px of the top right). The player keeps a strip for them now;
   checked in `player-controls.e2e.mjs`.
3. **Progress ring label invisible** on white slides, and the ring filled
   the phone screen.
4. **Drag-and-drop targets collapsed** to their header strip on phones.
5. **The Layers strip took half the left rail**, a CSS specificity bug.
6. **"JetBrains Mono (default)"** shown for text that uses the course font.
7. **Demo course promised a lock** ("answer to unlock the next slide") that
   was not there.
8. **Save as Storyline said a Results slide was added on every save with a
   button** (a bug from 0.2.131, found by the `motion-curves` suite).
9. **Resume size check had no unit**; save status made the toolbar jump.
10. **README was stale** (said 0.2.0, 26 block types, beta at 0.2.20); now
   current. **No user guide** existed; now it does.
11. **Smaller polish:** glossary terms start empty, the File menu matches the
    right-click menu, the timeline's "0s" is whole, and phone Preview's debug
    buttons no longer cover the title.
12. **Tablet and phone Preview cut the device off.** They now show the whole
    device at its real shape, scaled to fit, with a Rotate button.
13. **Welcome cards had equal weight.** The first step now leads.

Already fixed upstream while this ran (0.2.131): the Format ribbon showed a
near-white swatch for dark text.

## Still open, in order

1. **Screen readers: a person listening.** NVDA was driven by script on
   Windows (0.2.153): clickable objects were read by their object names
   instead of their words, tabs blocks had no tab roles, and the ribbon did
   not say which tab was open; all fixed. Still found and not fixed: focus
   lands on the page body when the welcome dialog closes on first run, and
   each multiple-choice answer is its own Tab stop. A script cannot judge how
   it sounds, so someone should still run
   [screen-reader-checklist.md](../screen-reader-checklist.md) with NVDA, and
   with VoiceOver on a Mac. Biggest gap for education and government buyers,
   together with a VPAT.
2. **Safari on a real Mac**, one pass of the core flow.
3. **cmi5 in a hosted LMS.** ADL's CATAPULT Content Test Suite (the official
   cmi5 conformance test, run locally with a real LRS) rated the demo course
   "conformant" in 0.2.153, after three fixes it found: reading learner
   preferences at start, a UUID on every statement, and no LRS call after
   Terminated. SCORM Cloud is still worth one pass, as SCORM was.
4. **Version numbers are crowded.** Open PRs claim 0.2.132 (#149), 0.2.133
   (#150), 0.2.134 (#151, already used on main), 0.2.135 (#152) and 0.2.136
   (#154); this batch is 0.2.137. Renumber on merge where they clash.
5. Design follow-ups the review raised. Nathan chose to fix the welcome
   cards for this release and leave these three until after it:
   - Player button styles vary between blocks (grey Submit pill, dark green
     Try again, outline Continue next to the player's Next). One primary and
     one secondary style for runtime blocks would look more finished.
   - The timeline still shows only three rows before scrolling.
   - Story view is mostly empty space for short courses.
6. **Positioning at launch.** Lead with: free, any browser, offline, opens
   and saves Storyline files, Storyline-class triggers and variables, AI
   only if you want it. Be upfront that it is an alpha, that projects live
   in the browser unless saved, and that there is no co-authoring or VPAT
   yet. See [comparison.md](comparison.md).
