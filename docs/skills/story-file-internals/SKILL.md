---
name: "story-file-internals"
description: "Use whenever reading, diagnosing, or programmatically modifying an Articulate Storyline 360 `.story` file at the XML level (the file is an OPC/ZIP package): slide titles, notes, variables, layers, timing, animation, text sizes, media lookup, quiz questions. For building new slides, shapes or questions, also read story-file-writing."
---

# `.story` File Internals — Format & Safe-Edit Reference

A `.story` file is an **OPC/ZIP package of XML** (same container family as OOXML). You can unzip it, edit the XML, and re-zip it — but only some edits are safe to do by hand. This skill is the map of what lives where and which edits are safe.

Verified against real client files (e.g. build `3.120.37241.0`, and an 83-slide clinical course).

To create new slides, shapes, pictures, triggers or questions, use the `story-file-writing` skill; it holds the rules Storyline enforces when a file is built from scratch.

---

## The one safety rule that matters

**Content edits (titles, notes, caption text) are safe to do programmatically. Player/behavior settings are NOT — change those in the Storyline UI and republish.**

- Renaming slides, writing notes, injecting caption text = edit the slide XML, re-zip. Fine.
- Anything in `playerProps.xml` (browser sizing, new-window, menu behavior) = do **not** hand-edit the binary/package for delivery. Make the change in the Storyline authoring UI and republish the SCORM/Web output. Hand-edited player settings are how you ship a subtly broken course.

---

## Internal layout

```
<story>.story  (ZIP)
├── story/
│   ├── story.xml              # main player + project config (~47 KB, mostly player config)
│   ├── slides/
│   │   ├── slide1.xml         # one file per slide
│   │   ├── slide2.xml
│   │   └── ...
│   └── ... (media, thumbnails, etc. stored separately)
└── (OPC housekeeping)
```

Slides are organized into **scenes** (scenes are often named — e.g. by researcher, module, or topic).

**Slide order** comes from `story/_rels/story.xml.rels` (the order of `Target="/story/slides/..."` entries, same as `<sldIdLst>` in story.xml). Slide filenames use **hex** suffixes: `slide.xml` is slide 1, then `slide2`..`slide9`, `slidea`..`slidef` (10-15), `slide10` (16), `slide11` (17). Never derive order from filenames.

Media files in `story/media/` are referenced per slide from `story/slides/_rels/slideN.xml.rels` (`Type="media"`).

---

## Slide XML: titles and notes

**Title** = the `name` attribute on the `<sld>` node in `story/slides/slideN.xml`. A blank `name` renders as "Untitled Slide" in the Storyline UI. To batch-rename: read `name`, skip slides that already carry a real title, derive a new short title, write it back.

**Notes** = a `<note>` element whose content is **HTML-escaped rich-text XML** with this hierarchy:

```
<note><Document><Content><Block><Span Text="..."/></Block></Content></Document></note>
```

To read notes, unescape and walk `Document > Content > Block > Span[@Text]`. To write notes (e.g. dumping caption cue text into the notes panel), build that same escaped structure.

**Title-generation strategy** when notes are sparse: notes first, on-screen slide text as fallback, skip only slides that are truly empty. In one real file, 67 of 83 slides were blank-titled but only 5 had any notes — so a notes-only pass barely moves the needle; the hybrid (notes → visible text → skip) is usually the right call. Confirm the approach with the user before writing back.

---

## `playerProps.xml`: the "launches in an external window" bug

Classic symptom: a SCORM course **pops out into a separate browser window instead of staying embedded in the LMS iframe**. Root cause is three player settings acting together:

```
browsersize="Optimal"     playersize="Locked"
newwindow="true"          allowresize="false"
```

Mechanism: Storyline tries to resize the browser to an "optimal" size on launch; browsers block scripts from resizing an existing LMS iframe/tab for security, so Storyline spawns a **new external window** to get the size it wants.

**Fix (in the UI, then republish):** Player → Other → Browser Settings → change *"Resize the browser to optimal size"* to *"Display at user's current browser size."* Also worth a slide scan for any "Jump to URL" triggers set to open in a new window.

---

## Variables in XML

Project variables carry explicit metadata you can trust:

- `type="builtIn"` vs `type="user"` — the authoritative user/system flag (unlike the runtime, where every model just says `kind="variable"`).
- Built-ins live in **dot-separated namespaces**: `Player.` `Project.` `Slide.` `Scene.` `Menu.` `MenuSection.` `Question.`.
- `dataType` is `bool` / `number` / `string`.

This XML is the **ground truth** for validating any runtime variable classifier (see the `seekbar-restorer` skill). One file had 52 variables: 15 user, 37 built-in.

---

## Layers, timelines, and SeekTimeline

- Each **layer has its own independent timeline and `duration`** — a 17.5 s layer can sit inside an 11.8 s base slide. Don't assume layer time tracks slide time.
- The **`SeekTimeline` trigger schema** in the authoring XML confirms the runtime supports **layer-targeted** seeking — relevant when building seek tooling on top of published output.

---

## Audio & captions (and a grep trap)

- **Most `<audio />` tags are trigger-action stubs, not media.** Every trigger's `<data>` block carries empty `<video />` and `<audio />` placeholders, so a slide with zero narration still shows 2-3 `<audio />` tags. Counting them tells you nothing about whether the slide has narration; check the slide's `.rels` for `.mp3`/`.m4a`/`.wav` targets instead.
- **Inserting new audio is not a verified safe edit.** An audio object is a full slide object (GUIDs, timeline context, slide `tmProps min` duration in ms), not a filled-in `<audio>` tag. Never hand-craft one. To inject audio, first get a .story that already contains narration and clone its structure, then have the user open the result to confirm before trusting it.
- **Video object reference:** a video has `<movie dur="22434" fps="30"><sz w="1280" h="720" /></movie>` plus a `<vidTmCtx ... start="0" dur="22434" untilEnd="true" />` timeline context; durations are milliseconds. Slide timeline length is `<tmProps ... min="5000" />`.
- `<audio>` nodes are **empty / self-closing when a slide has no audio or no captions**. If every `<audio>` is self-closed and `story.xml` shows `defaultGenerateCC="false"`, there are **no captions in the file** — stop and tell the user before building a caption-extraction script that will find nothing.
- **`subtitle` is a false positive.** It appears in slide XML as a PowerPoint-style placeholder *type* attribute, not a caption. Grepping for "subtitle"/"caption" will mislead you; captions, when present, live as caption-track data on `<audio>` nodes.

---

## Animation, groups, paragraphs, navigation (verified Nov 2026)

**Entrance effects** live in each object's last `<animEffect><entr>...</entr></animEffect>` (skip the `<stateLst>` copies). All take `dur="PT0.75S" lvl="none" easingDir="none" easingType="lin"`:
`fade dir="none"` | `growShrink` (Grow) | `fly dir="b" easingDir="out" easingType="cubic"` | `float dir="asc"` (Float In up) | `split sd="vertIn"` | `wipe wd="b|t|l|r"` (wipe FROM that side) | `shpMask maskDir="in" mask="circle"` | `wheel amt="one"` | `random rbDir="horz"` | `spin amt="full" sd="clock"` | `spinGrow` | `growTurn` | `zoom vp="shp"` (no dir) | `swivel` | `bounce` (no dir). No entrance = `<animEffect />`.

**Object timing**: `<tmCtx start dur untilEnd>` (ms) inside `<tmCtxLst version="2">`. Group children carry their own tmCtx and Storyline runs on the CHILDREN's times; always time children with the group.

**By Paragraph**: fade `lvl="txt1"` with child `<animationGenerationData>{"duration":"00:00:00.7500000","level":2,"easingDir":0,"easingType":4,"animationGenerationData":null,"direction":0}</animationGenerationData>`, plus the text box's `<parLst>` gets one `<p start end>` per paragraph (character offsets into the plain text, newline counted), listed last paragraph first, each with `<tmProps>`, `<tmCtxLst version="2"><paraTmCtx start dur untilEnd="true" tmStartCustom="false" .../></tmCtxLst>`, `<text>` and `<fmtText>` (the paragraph's Block at 2x margins/spacing/font size, single line spacing, plus an empty Block except on the last). Storyline auto-syncs paragraph starts to the VO when you switch to By Paragraph in the UI.

**Groups**: `<group ... name zOrder><tmProps/><tmCtxLst/><childLst><g>childG</g>...</childLst><trigLst /><stateLst /><bG>...</bG><sldSz/><loc/><animEffect/>...</group>`. Children stay in the slide list (before the group) with `parentG="<group g>"` after `acc`, zOrder 0..n inside the group, and `<animEffect />`. A group's `<loc>` is the union of its children's UNrotated locs; measure rotated children yourself.

**Slide object order**: the base `<shapeLst>` order is the timeline order (bottom to top). Top-level `zOrder` = rank in that list. Reordering is safe if overlapping objects keep their relative order.

**Navigation**: slide `<navData prev prevGesture next nextGesture seek ...>` turns player buttons on/off per slide. Next button trigger: `event="OnNextButtonClick" action="jumpToSlide" actSubType="next"` with `<slide showNav="false" />` (relative; stops at scene ends). Explicit jumps use `actSubType="spec"` and `<slide jumpG="<target sld g>" .../>`. Scenes: story.xml `<scene sceneType="scene"><sldIdLst><sldId>...` in order.

**Masters**: slideLayouts/slideMasters hold literal text from PowerPoint such as the slide-number field (shows as `<#>` in Storyline). Find a slide's layout by its `layoutG` (matches a layout file's content, not always the first g).

**Text box layout attrs**: `vertAlign="m"`, `autoFit="none"` (fixed size), last `<loc>` = position, `<bounds>` inside = text frame.

## Sizes, media and questions (verified Nov 2026, Storyline 3.129 / 3.130)

**Font sizes scale with slide width.** `FontSize` is in points defined on a 960-wide slide: `px = pt * 4/3 * slideWidth/960`. On a 1920 slide, 14pt renders at about 37px. Slide size is `story.xml` `<prop id="15"><sz w h/>`. Any font audit or resize that ignores this is wrong by the scale factor.

**Autofit**: `autoFit="resize"` is "Expand height" (shape snaps to its text plus margins when touched); `"none"` is fixed. `<textMargin>` values are always whole numbers, and `-1` means the default. Writing a decimal there makes the file "invalid or corrupt".

**Line spacing**: `LineSpacingRule="Multiple" LineSpacing="20"` is single (twentieths). `"AtLeast"` carries the full line height in points.

**Paragraphs**: each Block's last Span ends in a line feed, except in the final Block. It is the paragraph break, not an extra blank line.

**Part names**: a slide's rel id and a media file's name are derived from its GUID: `'R' + base62(Data1 | Data2<<32 | Data3<<48)`, alphabet `0-9A-Za-z`. To find a picture's file, either compute that from the asset `g` or match the checksum in `story.xml` `<mediaLst>` against a hash of each file in `story/media/`. **Older builds write `<md5Checksum><stream>` (MD5); newer builds write `<checksum><stream>` (SHA-256).** Index both. A few entries carry no hash; fall back to the one file whose size equals the entry's `bytes`. (Midline reads both since v6.52.)

**Text on states**: a shape's own `<text>` can be empty while its words sit on the copy of the shape inside each state (`<stateLst><state name="Normal"><shapeLst>...`). Styled buttons built by script often do this. Read the Normal state's inner shape when the outer one has no `Text=` runs.

**Video**: MP4 bytes are stored in a file named `<partId>.mpeg` (content type `video/mpeg`). story.xml and theme.xml list a `<video type="Mp4" ... as="as3" compressedOnInsert><userState w h/><md5Checksum>` asset. The slide object is `<video assetG srcG thumbG ccG showCtrls loop play>` with `<vidTmCtx start dur untilEnd="true">` and `<movie dur fps><sz w h/></movie>`; `thumbG` is a PNG media asset used as the poster. An edited video has two assets: `assetG` is the edited copy (with `<encPkg>` trim settings) and `srcG` the original. A `<video>` whose `vidG`, `thumbG` and `srcG` are all zeros and has no `assetG` is an empty placeholder, not a video.

**Web object**: the folder is zipped (index.html at the root) and stored as `<partId>.bin` (content type `application/unknown`), listed as `<media type="Unknown">` in story.xml and theme.xml. The slide object is `<web assetG loadMode scaleToFitSlide>` with `<url>` (the original local path, informational) and `<embedRefThumb>` holding the relationship id of a thumbnail JPG in the slide's rels. That JPG is named `R<the object's morphKey>.jpg` and has no asset entry.

**Text entry**: `<textEntry createVarG="text variable g">` carries its own `<textEntryTrig event="OnLostFocus" action="adjustVar">` that writes the typed text to that variable. A freeform fill-in question is `freeTextEntryIntr textEntryG="field g"`.

**Masters and layouts**: a slide's `layoutG` matches a layout's `internalG`. Locked artwork on the layout and its master shows on the slide. Theme colours are in the master's `clrLst`, theme fonts in `<fonts major minor>` (`+major` / `+minor` in a Span's `FontFamily`).

**Layers**: `sldLayer` for ordinary layers, `feedBackLayer` for a question's Correct / Incorrect / Try again layers. A layer set to Hidden at start and a base-layer object with `initState="Hidden"` are different things.

**Freeform questions** sit entirely on the slide: `layoutType="Quiz Questions"`, an invisible `freePickOneIntr` / `freePickManyIntr` / `dragDropIntr` object, `<choices><intrFreeChoice shpG matchShpG><scoringData correct>`, feedback through `corFbG` / `incFbG`, and a `submitInteraction` trigger. `shpG` is the choice (or drag item), `matchShpG` the drop target. Built-in form questions (the ones made in Form view) are stored differently and are not mapped here.

**Form questions** (built in Form view): the question object is `<xxxIntr>` (`multiChoiceIntr`, `trueFalseIntr`, `multiRespIntr`, `matchDragDropIntr`, `matchDropDownIntr`, `seqDragDropIntr`, `seqDropDownIntr`, `textEntryIntr`, `numericIntr`, `whichWordIntr`, `hotSpotIntr`; survey kinds `pickOneIntr`, `pickManyIntr`, `likertIntr`, `rankingDrapDropIntr`, `shortAnswerIntr`, `howManyIntr`). Its `<loc>` is the whole question area and `<intrProps>` holds `titleBoxG` (the question text box), `corFbG` / `incFbG` / `tryFbG` (feedback layers), `corPts`, `attempts`, `shuffle`. Choices are sibling shapes with `parentG` = the question's g: `radio` / `checkBox` / `wordBankItem` with `<scoreData correct>`. A radio's label is in the `<plain>` of its Normal state shape, not on the radio itself; True/False radios have no text at all (first is True). Matching rows are `matchDragDropItem` whose `<childLst>` names a `matchDropArea` (left) and a `matchDragItem` (right). Drop-down matching pairs `intrLabelDropDown` with the following `comboMatch`. Sequence items are in slide position order (top to bottom is the right order). Fill-in answers are `<choices><intrFreeChoice><text>bare words</text>`; numeric uses `compType="eq" numA`. The entry field is `textEntryG`.

**Result slides**: `rsltsIntr` with `quizG`. `story.xml` `<quizMgr><quizLst><quiz passScore scorePct scorePoints passPct passPoints resultSldG>` names the built-in variables (`Quiz1.ScorePercent` and so on, `type="prop"`). The Success and Failure layers are shown by `OnStart` triggers whose `<trigCond dataType="var" varG=score varG2=pass>` compares two variables.

**Audio**: story.xml `<audio type="Mp3" ClosedCaptionsAssetGuid hasClosedCaptions>` with `<props>` describing the mono 16-bit WAV it decodes to (`sampleCnt`, `bits` = sampleCnt x 2, `bytes` = bits + 78, `startPt="78"`); captions are a `<media type="Vtt">`. On the slide: `<sound assetG>` (or `<aisound>` for AI voice) with `<sndTmCtx start dur>` and `<sndProps ccG>`, placed off-stage at the bottom left. The slide's `tmProps min` covers the audio.

**Slide background**: `<bg>` on the slide normally holds only defaults; real backgrounds come from the master or from a full-slide shape or picture on the base layer.

## Checked in Storyline 360 (build 3.131, Dec 2026)

Each fact here came from opening a file in Storyline, publishing it to Web,
and reading the published `html5/data/js/<slide>.js` (see
`storyline-published-qa`). Coordinates in published motion paths are the
object's top-left (`xPos`, `yPos`).

**Object names**: the timeline and trigger panel show `typeName`, not
`name`. A shape with only `name` shows as "Rectangle"/"Text Box". A named
object with a positive `id` gets " <id>" added ("Go 7"), so a renamed object
uses `id="-1"`, as Storyline's own renamed objects do.

**Pick One answer groups**: every freeform Pick One answer carries
`grpId="Pick One"` (3,070 of 3,070 Pick One slides in the template set; Pick
Many never). Without it, a learner can pick two answers and a right answer
scores wrong. The same `grpId` makes any set of buttons a button set. Put it on
the object only, not on its state copies. A picked answer shows only through
its Selected state; a border-only Selected look is too faint to see.

**Motion paths** are their own elements in the slide's `shapeLst`, placed
right after their object and tied to it by `shapeG="<object g>"`. Each has `<loc l t r b>` in pixels relative to the object, `rot` (degrees,
-1 = none), `easingType`, `easingDir`, `reverse`, `autoReverse`,
`relativeStart`, `orientShape`. Played by a Move trigger whose `motionPathG`
and `animationG` are the path's `g`. Shapes:

| Element | How Storyline plays it |
|---|---|
| `linePath` | straight line to (r, b) |
| `arcPath dir="d"` | fixed 8-segment shape stretched to the box and turned `rot` about the start. u (along) = 0 .26806 .32430 .40417 .5 .59583 .67570 .73194 1; v (across, x h = b - t) = 0 .74234 .90966 1 1 1 .90966 .74234 0. Flat top, not a circle. The SIGN of h picks the side; any depth is valid |
| `shapePath shapeType="cir"` | ellipse the size of the box, long axis at `rot`, starting at the object at the ellipse's top and running clockwise (counterclockwise when `reverse="true"`). Centre = start + R(rot)(0, h/2). The box may be off-centre |
| `shapePath` sq / triangle / trapezoid | fixed outline in the box, turned `rot` about the box centre, starting at the object, clockwise. sq (0,0)(1,0)(1,1)(0,1); triangle (.5,0)(1,1)(0,1); trapezoid (1/6,0)(5/6,0)(1,1)(0,1) |
| `turnPath dir` = d, u, dr, ur | an L with a rounded corner to (l + r, t + b). "d"/"u" go across first, "dr"/"ur" go vertical first. Corner: (.5,0) (.5+.5K,0) (1,.5-.5K) (1,.5) with K = 0.55228 |
| `customPath pathType="free"` / `"scrib"` | straight lines through `<pts><pt x y/>` (fractions of the box). Ends `...<parLst /><plain></plain><localizedPlainText /><hLinkLst /><pts>...</pts></customPath>`, no `dir` |
| `customPath pathType="curve"` | Catmull-Rom curve through the points, clamped ends |

`pts[0]` of a customPath is often away from the object; Storyline jumps the
object there when the path starts. A path repeats with a trigger on the
object: `event="OnAnimationComplete" action="Move"` naming the same path.

**Easing**: `easingDir="none"` always plays at an even speed by arc length
(published as "linear"), whatever `easingType` says. With `easingDir="inOut"`
the type is kept.

**Execute JavaScript on a timeline cue runs again on every seek** that lands
before the cue and plays across it. A script that reads the object's pose at
start drifts on each re-run; write the rest pose into the script and let only
the newest run keep a loop. On a layer, the script runs on "transition in" of
the layer, again each time it reopens; the seekbar keeps showing the base
timeline and seeking does not re-run layer scripts.

## More checked in Storyline 360 (Dec 13 2026)

How each was checked: a file saved by Midline, or a scratch copy of a
Storyline-made file, opened in a real Storyline with the real-open probe
(`storyline-file-safety`: OPENED or CORRUPT), then published to Web and
played, unless the line says otherwise.

**Values that make Storyline call the whole file corrupt**
- Motion path `easingType`: lin, quad, cubic, quar, quin, bnce, sine and circ
  open. quart, back, elastic, elas and expo are corrupt (`back` shows up in
  real files, but only on non-path animations). The published player names
  them quadradic (sic), cubic, quartic, quintic, sine, circular, bounce.
  A cubic inOut line path fits GSAP power2.inOut within 0.2%.
- Exit fly direction `<float dir>` is `asc` or `des`. `desc` is corrupt.
  Storyline's own exit flies use `easingDir="in"`.
- A text "contains" condition: none of 18 guessed op names opened
  (contains, cont, has, ichas, containsText, contIgnore ...), and no local
  file has one. The published player does have `has`, `ichas` and a
  `containstext` statement, so the .story form exists; it needs one
  condition made in Storyline's editor. Midline saves text tests as an
  Execute JavaScript trigger that sets a bool first.

**Conditions** (5,279 local files): `op` is eq, noteq, gt, lt, gte, lte,
btw, eqIgnore (808 uses), noteqIgnore (240). State conditions use
`op="ass"`.

**Actions.** Articulate.Design.dll lists every trigger action: adjustVar,
changeShapeState, CloseWindow, CompleteCourse, Emphasize, executeJavaScript,
SetFocus, exitProject, hideSubSlide, jumpToFileUrl, jumpToScene,
jumpToSlide, LightboxSlide, Move, noAction, pauseMedia, PauseTimeline,
playMedia, restartProject, ResumeTimeline, SeekTimeline, sendEmail,
SendXApiStatement, showSubSlide, stopMedia, submitInteraction,
SubmitQuizSL, ReviewQuizSL, ResetQuizSL, PrintQuizResultsSL, FinishQuizSL.
Mind the mixed case (PauseTimeline, but pauseMedia); about 630 timeline
actions were missed by a lower-case match.
- `CloseWindow` is "Close lightbox". `SetFocus` names its target in
  `setFocusShapeGuid` (beside `setStateG`). There is no set-score action.
- Restart timeline = `SeekTimeline` to 0 s with `modifyPlaybackState="true"`
  (281 of 283 SeekTimelines have "false"). Restart slide = `jumpToSlide` to
  the same slide. Both checked in the published player.
- `jumpToScene` with `actSubType` next / prev and an empty `<scene />` is
  next / previous scene.
- A "submit interaction" that names no question does nothing in Storyline.

**Events**
- Object enters the slide: an object already on the slide fires at slide
  start (again on Replay); one moving in from off the slide fires when its
  box first overlaps the slide.
- Storyline leaves "variable changes" triggers behind when their variable is
  deleted; they point at nothing.

**Quizzes**
- Score rounding (read from `html5/lib/scripts/slides.min.js`): with
  `roundUpScorePercent="true"`, PercentScore = round(pct) and pass =
  PercentScore >= PassPercent. With "false", PercentScore =
  floor(100 * pct) / 100 and pass compares the raw score with
  floor(100 * pass% * maxPoints) / 100. 2 of 3 right against 67% passes with
  "true" and fails with "false".
- Numeric entry = `textEntry` / `intrTextEntryBox` with `numeric="true"`,
  typeName "Numeric Entry", and a number variable with `val=""` and
  `defaultEmptyIfZero="true"`. Published: starts blank, refuses letters.
- Hotspot question (`freeHotSpotIntr`): every area (`clkAreaRect` with
  `scoreData correct=`) is written twice with the same `g`, once in the
  slide's `shapeLst` and once inside the interaction's `<choices>`, differing
  only in zOrder. Areas only inside the interaction open but can't be
  clicked when published. All 4 samples use `subm="plyr"` (player Submit).
- Attempts are words: "one" to "ten" or "unlimited".
- Feedback None = `intrProps feedbk="none"`; Submit goes straight on.
- A rating question has `corPts="0"` (every choice right) and is not scored.
- A freeform choice can be a group: `intrFreeChoice shpG` = the group,
  `shpMainGrpG` = the button inside. The player makes it an AccRadio named
  by the group's alt text, which keyboard-shortcut scripts click.
- Set score has no action; Midline's script, run under Storyline's own
  `scormdriver.js` with a fake SCORM 1.2 API, set score.raw and
  lesson_status as expected. Not tried in a real LMS.

**Groups.** A `<group>` comes BEFORE its children in `shapeLst`. Its zOrder
is its place among top-level objects; its children's zOrder restarts at 0.
Child order: tmProps, tmCtxLst, childLst, trigLst, stateLst, bG, sldSz,
loc, animEffect, hLink, propBag, alt, dialData. A group can carry grpId,
alt, acc, initState, triggers and animations. A moving group's motion path
is a top-level path with `shapeG` = the group, and a Move trigger on the
group must name the group's own path; spreading it to the children drops
it. A Selected group shows its children's Selected states.

**Controls**
- Check box / radio: `<checkBox>` / `<radio>` whose `stateLst` holds
  `checkShapeState` / `radioShapeState` (not `<state>`): Normal, Hover,
  Down, Disabled, Selected, each repeating the control and its label.
  Radios in one group share `grpId`.
- Slider: outer `<slider>` (varG / defVarG, `track start end`, `ticks step`,
  loc, triggers) plus a Normal state holding an inner
  `<slider style="mini1">` at 0,0,w,h whose `bG` is the thumb and whose track
  `bg` is the track, and a Hover state. The state `layoutG`
  7f817a98-1fec-49af-97a0-9a010cd18ba4 is the same in every file. Disabled
  = the Hover state copied under name="Disabled" with the inner slider's
  `state="40967"`; `initState="Disabled"` starts it there (it won't drag
  until a Change State to Normal). Picture thumb or track = `<picFill
  tile="false" assetG>` in that `bG`.
- Dial (Insert > Dial): `<dial>` with `dialData dialType="BuiltInDial"`
  (varG, increment, `rotation` = sweep, `values start end`) and a `<face>`.
  The pointer as drawn sits at the variable's STARTING value; to centre the
  sweep on 12 o'clock set rot = -sweep/2 + (start-min)/(max-min)*sweep.
- Convert to Dial on a picture or shape: the `<pic>` or shape itself carries
  `dialData dialType="Dial"`. It turns to the same angle as a built-in dial.
- Scrolling panel: `<dragDropPnl state="106887" hScroll="false"
  allowDrop="true" canDel canCopy ansG>` with `<childLst>`, an empty `bG` by
  default, and a tail ending `<autoScrollMrgn w="0" h="10" /><autoScrollPos
  x="0" y="0" />`. Its objects follow it, each with `parentG="<panel g>"`
  right after `acc`, loc in slide coordinates. Published: clipped box,
  scroll bar, scrolls.

**Other**
- A web object shows as a grey "Web Object" box in Storyline's editor even
  when Storyline made it (no `embedRefThumb`); it plays when published.
- `<checkMark>` (cx = cy = 0.25) at 31x26: M27.75,0 L7.75,18.2 3.25,15.6
  0,18.85 7.75,26 31,3.25.
- Office vector EMFs hold GDI records plus EMF+ in comments; the soft shadow
  is EMF+ only. A bitmap EMF with a mask and a picture of equal size: the
  picture is the later (SRCAND) one.
- State opacity is saved as fill alpha; a separate opacity is dropped.
- "Hide objects on base layer" (`sldLayer tmProps hideAll`) is "false" in all
  ~19,450 Storyline-made layers on this machine; its "true" form is unconfirmed.
- No local samples yet: zoom regions, question banks with content, stacked
  text, drag-over and stop-overlapping triggers.

## From CourseCraft's format notes (Dec 2026, not yet checked by us)

CourseCraft (github.com/ad1-kamath/coursecraft, MIT/Apache) keeps detailed
`.story` notes in `docs/formats/story/` (29 own or openly shared samples,
builds 3.0 to 3.129, with a generated census of every element). Facts there
that these notes did not have. Treat them as strong leads, and confirm on a
real file before relying on one:

- **Drawing order:** group members are siblings in the same `shapeLst`
  with `parentG`, and `zOrder` counts within the parent, so stored order is
  not drawing order. Draw a walk of the group tree with each level sorted by
  `zOrder` (first = bottom).
- **Colours:** a rich-text `#RRGGBB,AA` suffix is an alpha byte (`00` =
  none). On a scheme name (`dk1,07`, `accent1,08`) the suffix picks a picker
  shade: 06 to 10 are the five shades top to bottom (white 08 = 25% darker,
  black 07 = 35% lighter; others follow the Office picker). 01 to 05 are not
  decoded.
- **Line spacing:** `LineSpacingRule="Exactly"` carries points. The
  published player skips the space-before of a text's first paragraph.
- **Text margins:** `textMargin -1` is the default, 10 px across and 5 px
  down (confirmed). `bounds` is not always updated after a resize; trust
  `textMargin`, unless a group resize left the whole object behind (then the
  Normal state copy's `textMargin` is the real one, see above).
- **Media bytes lie about type:** most `.jpg` parts are PNG, and video
  parts named `.mpeg` are MP4. Detect from magic bytes, never the extension.
  EMF pictures appear for imported clip art (CourseCraft converts them to SVG
  with vectors kept).
- **Vector geometry** (imported shapes): `points/point@x,y` plus base64
  `types` bytes (0 start, 1 line, 3 Bezier, 0x80 close), like a GDI+ path.
- **Package quirks:** relationship type `featureManfiest` and content type
  `applicaton/featureManifest+xml` are misspelt as saved; match verbatim.
  `featureManifest.xml` is optional on load. Relationship `Target`s are
  absolute.
- **Privacy:** a `.story` can hold the author's display name, OS account
  names (core properties, temp paths in audio `props@file`), the course
  title, publish targets (LMS URL, FTP server and user) and an encoded LRS
  password. Never log or copy these; strip them from any shell you ship.
- **Animation:** a wipe is always saved with `dir="none"` plus its `wd`
  side. Float In is a wipe from `wd` plus a short motion path both starting
  when the object appears.
- **Shadows** are cast in slide space: a rotated object's shadow keeps its
  direction.

They also confirm the Storyline runtime rule that **jumping to a slide
ends the event**: remaining actions and triggers for that click are
dropped.

## Checked against a published course (Dec 2026, 33 slides, Review 360)

Each of these was confirmed by comparing the .story with what the published player draws:

- **Group resize leaves members behind.** Resizing a group updates the group's `loc` and every member's state copies, but can leave a member's own `loc` and `textMargin` at the old size. The player draws the Normal state copy's size and margins. Safe rule: use the copy when the member spills past its group and the copy fits inside it.
- **Styled buttons** keep their words and look in the Normal state's first shape (`stateLst > state[name=Normal] > shapeLst`); the button's own `<plain>` can be empty. Extra shapes in that state (an accent bar) are drawn on the face.
- **Callout tail** `<v x y>` is measured from the body's **top-left corner** as a fraction of its width and height, not from the centre. A tip inside 0..1 on both axes means no tail.
- **Text styles:** a paragraph's `StyleKey` (`H1`..`H4`, default `P`) takes font, size, bold and spacing from the master's `<textStyle lev><baseSpStl fFam fSize bold spc>`. A span's `Spacing` is letter spacing in points.
- **Line spacing:** Storyline's single spacing is the font's own height (about 1.05 x size for Gotham, about 1.36 for Open Sans). `Exactly` is used as given, even when tight; `AtLeast` only when looser.
- **Paragraph spacing:** `SpacingBefore` / `SpacingAfter` in points; the first paragraph's space before is skipped.
- **System colours:** a span's `ForegroundColor` can be `window` (white) or `windowtext` (black).
- **Sideways text:** `textDir="rot270"` (or `vert`, `vert270`, `rot90`) turns the text, not the box.
- **Pictures** are stretched to their `loc`; Storyline never letterboxes them.
- **Lists:** text starts about 2/3 of `LeadingMargin` in from the bullet.
- **Shadows** (`bG > shdw`, mode not `noShdw`) are cast by the shape's outline, so a text box with no fill and no line casts none.
- **Arches:** `roundSameSideCorner` uses `prstGeom > roundSameSideCorner@r` for the top corners and `@l` for the bottom, as fractions of the shorter side (`r="0.5" l="0"` is an arch).
- **Player buttons:** the Submit button's frame GUID is `ded656e9-96d2-4bb0-825c-2290fa8c4a2b` (Next `0ec0db78-...`, Back `ae475cc5-...`). `changeShapeState` with `frame@frameStateG` and `setStateName="Hidden"` hides a player button.
- **Resources** are `playerProps.xml` `<item url title><AssetGuid>`, packed as `.bin` files matched by MD5. A "open file" trigger with a local path keeps the author's folders in the XML; never copy those out.
- **Review 360 reference shots:** gated slides pass once their activity is completed (type into the fields, then Submit); `DS.pubSub.trigger(DS.events.request.NEXT_SLIDE)` moves on from other slides. Keep the cursor off buttons when capturing (Hover state shows).

## Workflow & inspection tips

1. Copy the read-only upload to a writable dir, then `unzip`.
2. Inspect before editing. `grep -lio '<tagname'` across all slide XMLs at once is an efficient way to discover which tags/attributes actually exist without opening files one by one.
3. Edit the XML (Python is convenient for unescape/reescape of the note rich-text).
4. Re-zip preserving the package structure.
5. For player-behavior problems, stop and route the fix to the Storyline UI instead.