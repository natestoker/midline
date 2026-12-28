# Opening Storyline files

File > Open Storyline (.story) reads an Articulate Storyline 360 project and
turns it into an Midline project. It is an editable approximation, like
the PowerPoint import: the slides, text, pictures, layers and logic come
across; pixel-perfect rendering does not.

After a file opens, a report lists anything that had no equivalent, by slide.

## Saving back over the original

File > Save as Storyline writes into the file the course was opened from
(`src/publish/storyMerge.ts`), so what Midline can't show is still there:

- **Not edited:** the slide's part of the file is copied byte for byte.
- **Edited:** `storySlidePatch.ts` compares each block with what was read and
  changes the narrowest thing that covers the edit: position, words, fill,
  timing, one trigger. An object with no narrower form is written new, and the
  others on the slide stay as they were.
- **Questions:** adding an answer, taking one off, marking another one right
  or giving a drag item another target changes only that entry in the
  question's own list. A new answer also gets a Selected state if it has none
  and, in a Pick One question, the button set its answers share. A hotspot
  question keeps a second copy of each area, which is made the same as the one
  on the slide again. A Form view question's title and answers move and
  stretch with it.
- **Artwork from the slide's layout** has no object on the slide. Moving,
  changing, deleting or restacking it, making it an answer or giving it a
  trigger writes that slide (or feedback layer) its own copy of all the
  layout's and master's artwork and turns on `showMasterSp="true"` there. The
  slide keeps its layout, and the layout and the other slides stay as they
  were. The save report names the slide. The color a feedback layer's layout
  puts over the slide can't be changed this way, and the report says so.
- **Past that** (another type of question, objects regrouped): the
  slide's objects, layers and triggers are written new, inside the slide and
  layout the file already has. The save report names these slides and why.
- **Added, deleted and reordered slides** change the scene list, the menu, the
  package lists and nothing else. Titles and nesting set in Storyline's menu stay.

The original is kept in the browser, by its SHA-256, in a database of its own
(`src/state/storyOriginals.ts`, the last four files). The project holds its
name, hash, and a fingerprint per slide (`Project.storySource`); published
courses don't carry these. To know which block was which object, the file is
read again at save time with the ids it had the first time (`withSeededIds`).
When the original isn't in the browser the report asks for it.

**Words in shapes.** Since 0.2.200 a shape holds its own words
(`ShapeProps.text`, helpers in `src/shared/shapeText.ts`) and
`storySource.words` is `'inside'`. A project opened by an earlier version has
a text block over the shape instead. Its file is read the old way at save
(`splitWords`), so its edits still go to the right object. Two kinds of shape
still open with a text block on top: open paths and ones filled with a picture.

## What comes across

| Storyline | Midline |
| --- | --- |
| Scenes and slide order | Slides in the same order; two or more scenes become Midline scenes with their names (one scene is just Storyline's default and is dropped) |
| Slide size | Slide size |
| Text boxes | Text blocks: bold, italic, underline, size, colour, font, alignment, bullets, superscript |
| Pictures and SVGs | Image blocks, with alt text and rotation, and with their crop, crop to an oval or rounded corners, flip, recolor, brightness, contrast and overlaid color, also when a state has its own |
| Links in text | Links on the same words, in text and in shapes, when they lead to a web page, an email address or a slide (a chosen one, the next or the previous). A link that does something else shows underlined and is reported |
| Glow, soft edges, reflection | The same effects in Midline, as the Normal state shows them. A text box with no fill and no line glows around its letters, and has no soft edges or reflection. A state can have a glow of its own, or none (Storyline puts one on the Selected state it makes). Bevels stay in the file and are not drawn |
| Slide and layer transitions | Fade and Morph, with their length. Any other kind is reported and stays in the file |
| Rectangles, rounded rectangles, ovals, triangles and other preset shapes | Shape blocks with fill and outline; the words typed into a shape stay in the shape, with their own font, size, color, alignment, margins and direction |
| Lines | Line shapes |
| Buttons | Button blocks |
| Markers | The marker icon and its label, its colors, and whether it opens on click or hover. Links in the label's title or text open a page, an email or a slide |
| Groups | The objects inside, ungrouped. A trigger aimed at the group acts on all of them |
| Layers | Layers, hidden to start, with Hide other slide layers, Prevent clicking on the base layer (Midline's block base), When revisiting and Allow seeking |
| Slide "When revisiting" | The slide's revisit setting: reset, resume or automatically decide |
| Master and layout artwork, backgrounds | Locked blocks under the slide's own objects, stretched to the slide when drawn for another size (`sldSz`); slide background. `showMasterSp="true"` is Storyline's Hide background graphics: on a layout it leaves out the master's artwork, on a slide the layout's too |
| Object start time and duration | Timeline bars |
| Entrance and exit animations | The nearest animation (fade, fly, float, wipe, grow, zoom, spin, bounce, swivel) |
| Text animated By Paragraph | Each paragraph comes in at its own time (`timing.paragraphs`, in seconds after the object starts) |
| Slider states | The slider's colors and pictures in each state, its own named states too (`look.states`) |
| A shape or picture converted to a dial | A dial that turns that shape, words and all, or that picture (`knobShape`, `knobImage`) |
| States: Hover, Down, Visited, Selected, Disabled | State styles (fill, outline, text colour) |
| Theme colors and theme fonts (the master's `clrLst` and `fonts major minor`) | The project theme. Scheme colors (`<schemeClr val="accent1" />`, `accent1,07` on text) stay theme references (`theme:accent1`, `theme:dk1/2`), with the picker variant (`grad` 6 to 10, or the `,06` to `,10` suffix) as the tint or shade row. `+major` / `+minor` become Heading font / Body font. A master whose theme differs from the course theme has its colors and fonts written out as fixed values |
| Initial state Hidden | A "slide loads: hide block" trigger |
| Variables you made | Variables. Built-in ones (Player., Project., Slide.) are not copied as variables; conditions that test Project., Scene., Slide., Menu., Question.Correct or Player.DisplayCaptions keep testing them |
| Notes | Speaker notes |
| Hidden Next / Previous | Per-slide navigation override |
| Player controls | The course's player settings: menu (shown, open at the start, locked, search, numbers), title, volume, speed, full screen, accessibility menu, captions, play and pause, replay (Storyline shows it whenever the seekbar shows), seekbar and how it may be dragged, right to left |
| Player colors, captions and button labels | Light or dark player, accent, focus outline, the color behind the slide; the caption position and colors; the words on Next, Previous and Submit |
| Course menu | A title an entry was given, and slides left out of the menu. Entries under other entries show as one flat list in Midline and keep their nesting in the file |

### Triggers

| Storyline | Midline |
| --- | --- |
| When the user clicks / hovers / double-clicks | onClick / onHover / onDoubleClick |
| When the user drops an object on / drags it over | onDropOn / onDragOver, one trigger per target |
| When an object intersects / stops intersecting | onIntersect / onIntersectEnd, one trigger per other object (`OnIntersect` with `intersectLst`; stopIntersectLst for the stop) |
| When the timeline starts on a slide | Slide loads |
| When the timeline starts on a layer | A layer is shown |
| When the timeline starts on an object | Block enters the frame |
| When the timeline ends | Timeline ends |
| When an animation completes | Block finishes animating in |
| When the state of objects is... | Blocks all reach a state |
| When a key is pressed, with Ctrl, Alt or Shift held or not | A key is pressed, with the same ones held |
| When Next / Previous is clicked (custom) | Next is pressed / Back is pressed |
| Jump to slide (next, previous, a named slide) | Next slide / previous slide / go to slide |
| Show layer, hide layer | Show layer / hide layer |
| Adjust variable (set, add, subtract, multiply, divide by a number) | Set variable / adjust variable / variable math |
| Change state of | Set state |
| Lightbox slide, close lightbox | Open lightbox / close lightbox |
| Play emphasis animation | Pulse block |
| Jump to URL | Open URL |
| Jump to file (a file on the author's computer) | Open file, aimed at an empty Resources entry named after the file; attach the file under Course settings, Resources. A packed resource with the same name is used instead. Saving to Storyline writes Open file on a web resource as Jump to URL/file; a packed file is left out with a note. |
| Complete course, exit course | Complete course / exit course |
| Execute JavaScript | Run JavaScript, unchanged. `GetPlayer()`, `object('id')`, `data-model-id` lookups, `text tspan` and the seekbar's `data-ref` elements work in the player (`src/runtime/storyDom.ts`) |
| Conditions on variables and object states | Conditions (and / or) |

Anything else is kept as a **Run JavaScript** trigger whose code is a comment
saying what the original did, so the logic is not silently lost and you can
see where to rebuild it.

### Quiz questions

Freeform **Pick One**, **Pick Many** and **True/False** questions work after
import. The choices select like radio buttons or checkboxes, the question's
feedback layers come in named Correct, Incorrect and Try again, and Submit
shows the right one. A question with no correct answer (a survey or rating)
shows its Thank you layer.

A feedback layer also shows what its layout and the feedback master draw behind
it: the dimming, the panel and the icon, locked and scaled to the slide (Storyline
stores them at the size the master was drawn for, `sldSz`). A title, text or
button whose `state` lacks the bit 0x2000 is drawn in the layout's place, not at
its own `<loc>`. This was read off the thumbnails Storyline keeps in the file.

A freeform **Text Entry** or **Drag and Drop** question that is the only
question on its slide stays on its own objects too: it becomes the slide's
question, with its feedback layers, attempts, points and Drag & Drop Options.

Storyline's **form questions** (the ones built in Form view) carry their
answers as data, so they arrive as Midline quiz blocks. The block replaces the Storyline shapes that drew the question and
shows the feedback text from its Correct and Incorrect layers.

| Storyline question | Arrives as |
| --- | --- |
| True/False, Multiple Choice, Word Bank | Multiple choice |
| Multiple Response | Multiple choice, several answers |
| Matching Drag and Drop, Matching Drop-down | Matching |
| Sequence Drag and Drop, Sequence Drop-down | Sequence |
| Fill-in-the-Blank, Numeric ("equal to") | Fill in the blank |
| Freeform Text Entry | The slide's own question, on its own field |
| Freeform Drag and Drop | The slide's own question, on its own objects |
| Hotspot, freeform Hotspot | The hotspots, each showing the Correct or Incorrect layer when clicked |
| Short Answer, Essay, How Many | A plain text field (no right answer) |
| Pick One, Pick Many, Which Word (survey) | A multiple choice survey question (not scored) |
| Ranking (survey) | A sequence question set to survey (not scored) |
| Likert (survey) | A Likert scale block |
| Essay | An open answer that isn't scored |
| 360-degree image | A 360-degree picture. Its markers become pins, and a drawn hotspot a pin at its center. Moving or resizing it keeps Storyline's own object; changing the picture or its pins saves it as a web object |

Where drop slots all carry the same prompt ("Drop here") and are named by a
label beside them, the label names the slot. A Submit button that belonged to
a converted question is removed, since the block checks itself.

**Result slides** keep their design. Text that read the quiz variables
(`%Quiz1.ScorePercent%`, `%Quiz1.PassPercent%`) reads `%Score%` and
`%PassPercent%`; points are shown as percent. The Success and Failure layers
follow a "Quiz score" trigger condition against the quiz's pass mark, and the
pass mark becomes the course's pass mark with automatic scoring on.

Freeform questions that keep their Storyline shapes are graded by two trigger
actions, "mark this slide's question correct" and "incorrect", so they count
toward the score like a quiz block. Points text (`%Quiz1.ScorePoints%`,
`%Quiz1.PassPoints%`) reads `%ScorePoints%` and `%PassPoints%`. Submit Results,
Review Results and Reset Results (`SubmitQuizSL`, `ReviewQuizSL`,
`ResetQuizSL`) become Midline's submit, review and reset results actions.

Converted quiz blocks are scaled to the slide (twice the size on a 1920-wide
slide), because their text is a fixed size.

A question made in Form view brings its attempts and its shuffle. Its own points
are not carried yet: it counts the course's points per question.

A result slide that tracks other result slides (blended results) opens as a
blended quiz when its question list names those result slides or their
quizzes. This is inferred, not yet checked on a file Storyline saved. Saving
writes a blended quiz as one quiz over all its questions.

## Question banks and shuffled answers

A Storyline bank is a scene of its own under `quizMgr > bankLst`, and a draw
slide (`<bankSld bankG incCnt rnd>`, with one `questionLst` entry per question)
stands where learners meet it. Midline puts the bank's questions in the course
at that place, with a question bank that says how many each learner gets.
Questions set to always show (`inc`) stay outside a group that holds the rest.
Questions no draw ever shows and banks no slide draws from do not come in; they
stay in the file and the report names them. A jump to the draw starts the
questions the learner was given.

A second draw from the same bank comes in as a slide that stands for its
questions (`Slide.drawAgain`). The questions themselves sit where the first draw
is. One that only some draws show (`exc`) is marked so in the others. Each draw
picks from the whole bank, and a question that comes up twice starts fresh the
second time. That last part is Midline's choice: it is **not checked in
Storyline**.

Saving writes the bank, the draw slide and the count back. Storyline has no
groups inside a bank, so several groups are saved as one count, and the report
says so. The quiz lists the draw slide instead of each question. The form of
banks comes from public notes on the format. Files with one draw have been
opened in Storyline; files with two draws from one bank have **not yet**.

Shuffled answers are `shuffle` on the question's `intrProps`, read and written
for multiple choice, pick one, pick many and drag and drop.

## Not converted yet

- Numeric questions that use a range.
- Scrolling panels and web objects: a labelled outline marks where each
  one was. Sliders and dials come in as Midline's slider block, bound to
  their variable. (Saving goes the other way only in part: a Midline
  scrolling panel is written as its items at full length, with a warning.)
- Custom states (anything other than the built-in six) and motion paths.
- Gradients beyond two stops and bevels.

## Quizmaker files

File > Open also reads Quizmaker's `.quiz`, the same kind of package
(`src/publish/quizFile.ts`). A quiz that asks every question in order comes in
as plain slides. A random or partial draw comes in as a question bank with its
locks. The result slide is the one the quiz uses, graded or survey. Midline
can't save a `.quiz`: Save as Storyline makes a new `.story` from it.

## Saving back to .story

**Merged table cells.** The cell that covers others has `rowSpan` and
`columnSpan`. The covered cells stay in the grid, empty, as 1 by 1 cells with
`horizontalMerge="true"` when the cell over them starts to their left and
`verticalMerge="true"` when it starts above. In a merge over both rows and
columns, the cells both to the right and below get both flags. That is a
guess, since no real file with one has turned up. Key names with something
held are written `J, Shift, Control`. An object's accessibility switch is
`acc` on the object itself.

**Player settings.** Only a setting that was changed in Midline is written, in
every place the file keeps it (`src/publish/storyPlayer.ts`). A setting whose
other values have never been seen in a Storyline file (what happens when a
learner comes back, the player language, some quiz clock formats) is
not written; the report names it. A course opened before 0.2.204 keeps the
file's own player settings and menu: open the .story file again to change them.

**Logo and glossary** (`src/publish/storyPlayerParts.ts`). The picture sits in
`playerProps.xml` as base64 and in the media lists; its size is on `logo_url`
and `html5_logo_url`, and its description on `logoAltTextOptions`. A term in
the glossary is a `<term>` with a name, a definition and an id that Midline
keeps when the words change. The Glossary tab has a switch of its own, so a
course can hold terms and not show them. Both open and save, in new files and
in opened ones. A course opened before 0.2.215 keeps the file's own logo and
glossary: open the .story file again to change them.

File > Save as Storyline (.story) writes the project as a Storyline 360 file.
It starts from a blank project saved by Storyline (masters, theme and player
settings come from there) and replaces its slide with yours. A report after
saving lists what was left out.

Midline's own slide masters are not written as Storyline masters yet: each
slide is saved with its own copy of its master's objects, and the report
says so. Opening a .story likewise copies master and layout artwork onto
each slide.
Feedback masters are handled the same way: each feedback layer is saved
with its own copy of the master's panel and button.

**Status.** Checked by opening test files in Storyline 360 (3.130): slides,
text, shapes, notes, variables, layers, and click, hover, key-press and
variable-condition triggers open correctly. Pictures and Execute JavaScript
are written in the confirmed form but were still being checked when this was
written.

Written:

- Slides, slide size, notes, layers.
- A slide's custom focus order, both ways, in the form Storyline itself saves:
  the slide's `propBag` (after `trans`) holds one `prop` for each object, with
  the key `TabOrderShape_<slide id><object id>` (part ids without their `R`)
  and its place, from 0, in `val int`. A slide copied from a template can carry
  the template's entries; they name another slide and are left alone. An
  object on a layer has the layer's id first, `TabOrderShape_<layer id><slide
  id><object id>`, in the same count. That form comes from entries left over
  in real courses and hasn't been opened in Storyline yet.
- Markers, as Storyline's own `marker` with its icon, colors, label size and
  place, hover setting, title and text. The icon is `picto`: `Plus`,
  `Information1`, `QuestionMark1`, `Pin1`, `Star2`, `Number1` to `Number10`,
  or `Default` for a plain circle. Midline's dot is saved as the plain circle.
- Questions locked together in a bank draw (`bankSld link`): `blw` is tied to
  the question below, `abv` to the one above, `above, below` to both, `none`
  to neither. `abv` on the first question keeps it at the top of the draw and
  `blw` on the last keeps it at the bottom.
- Next at the end of a scene, in a new file: Storyline's `next` stops there, so it
  is written as a jump (`spec`) to the first slide of the next scene.
- Alt text on pictures, shapes and buttons (`alt`, right after `propBag`).
- A Likert scale, as Storyline's own `likertIntr` with its `likertScale`,
  ten `likertScaleLabel`s (the spare ones blank) and a `likertStatement` for
  each row, worth no points. Its message is a feedback layer named by
  `thankFbG`, `corFbG` and `incFbG`. On a slide with a scored question or a result
  slide, or with more than 10 points, it is a table that can't be answered.
- Random numbers, both ways: a number variable that starts at random
  (`var isRandom randomMin randomMax`) and a trigger that sets one
  (`other useRandom`). Whole numbers, both ends included.
- Video playback, both ways: `play` (`auto`, `trig` or `clk`), `vol`, `mute`, `loop`,
  `showCtrls` and `pauseOnClick`. `clk` starts it when clicked
  (`play="click"` makes the file corrupt).
- Alt+C: Storyline opens its own AI Assistant on it, also while previewing, so
  a trigger on it doesn't run there. The Triggers tab points this out. Whether
  it runs in a published course has not been tried.
- Background audio (`story.xml > backgroundAudio > bgPlaylist`): read, and
  written back. A file without the element gets one as the last child of
  `story`, after `curCtx`. No real course we have uses it, so the form comes
  from CourseCraft's catalog; test files with it opened and played in
  Storyline. Audio that is switched off is not added to a file that has
  none, and the report says so. Triggers
  that play, pause or stop it are read and written as `playMedia`,
  `pauseMedia` or `stopMedia` with `actSubType="audio"` and an `audio` element
  whose `playG`, `pauseG` or `stopG` is the playlist's `g`. Only Pause has been
  seen in a file made in Storyline; the other two follow the pattern of
  ordinary audio.
- Button sets, check boxes and radio buttons, in a form Storyline already
  opens: each member gets a Selected state, and each set member gets a click
  trigger that changes the other members back to Normal. They are not real
  Storyline button sets or check box objects; the report says so.
- Submit, review and reset results (`SubmitQuizSL`, `ReviewQuizSL`,
  `ResetQuizSL`), each with `<customData g>` naming the course's results
  slide, as CourseCraft's catalog of real files shows. Without a results
  block there is no slide to name, so the trigger is left out and the report
  says so. Print results travels as Execute JavaScript (`window.print()`).
  Not yet opened in Storyline.
- Quizzes: a file with one untimed quiz opens as a course with one score. A
  file with several quizzes, or a timed one, opens with a quiz for each
  (`quizMgr > quizLst > quiz`: `name`, `passScore`, `timed`, `timeLimit`,
  `resultSldG`, and the slides in `questionIdLst`), and the quiz manager's
  `lmsResultSlideG` picks the one sent to the LMS. Each quiz's
  `%Quiz1.ScorePercent%` style references and score conditions stay with
  that quiz. Saving writes one Storyline quiz, the one the course reports
  (or its only quiz), with its slides, pass mark and time limit; other
  quizzes are reported. Not read or written: the timer's start setting
  (`timerMode`) and the player's timer format (`TimerFormat`).
- Drag and drop options on a freeform question (snap style, one item per
  target, one at a time, return to start, when the drop states show) are
  read from the question's `<dragDrop>` element (`snapTarget`, `snapLoc`,
  `onlyOne`, `revealDrag`, `returnStart`, `returnMode`, `delay`) and written
  back there. "Stack offset" is `snapLoc="off"`. The
  Drop Correct, Drop Incorrect and Drag Over states themselves come and go
  as custom states with those names, and Midline switches to them by name.
- Drop on triggers (`OnDrop`, on the dragged object, targets in
  `shape > dropLst`), confirmed in Storyline. Drag over triggers are left out
  and reported: `OnDragOver` with the target in `dropLst` or `hoverLst`
  opens with an error.
- Object intersects triggers (`OnIntersect` on the moving object, the other
  object in `shape > intersectLst`). Not yet opened in Storyline. "Stops
  intersecting" is left out and reported: only `stopIntersectLst` is known,
  not its event name.
- Conditions on built-in variables (Project.Progress and the others Midline
  knows), pointed at the blank project's own built-in variable. Not yet
  opened in Storyline.
- Scenes, with their names, in story.xml, the menu tree and the file
  summary. The first scene keeps the blank project's scene id, which the
  story names as its primary scene. Go to scene is written as a jump to the
  scene's first slide. Not yet opened in Storyline.
- When revisiting on slides and layers, Hide other slide layers, Allow
  seeking. Read as `resetMode` (`auto`, `y` reset, `n` resume), `top` and
  `seek` (`auto`, `y`, `n`), following CourseCraft's notes on real files;
  not yet opened in Storyline. Hide objects on base layer is not written.
- Text (bold, italic, underline, size, colour, font, alignment, bullets).
- Links in text and shapes (web pages, email addresses and slides), as Storyline
  hyperlinks, on the object and on each of its states. The linked words go in
  `customData data`, which is where Storyline's trigger panel gets the name it
  shows; left empty, the panel says "unassigned". Inside questions,
  tables and panels they become underlined words.
- Fade and Morph transitions on slides and layers, with their length. The
  other kinds have no known form and are reported.
- Pictures (all saved as PNG), with alt text, rotation, crop, oval or rounded
  corners, flip, recolor, brightness and contrast. In a file opened from
  Storyline only the settings that changed are written. A picture clipped to
  any other shape is saved as a rectangle, with a warning.
- Rectangles, rounded rectangles, ovals, triangles, lines, stars, down
  arrows and rounded callouts. Pen shapes and every other preset are saved
  as their outline (a merged-shape path). A shape made with Merge shapes
  that has holes or separate pieces is written with one figure per outline,
  and Storyline's own merged shapes are read the same way (not yet opened
  in Storyline). Buttons become rounded rectangles
  with a label, keeping their corner radius, font and letter spacing.
- Drop shadows, glows, soft edges (`soft1`, `soft3`, `soft7`, `soft13`,
  `soft33` and `soft67`) and reflections on shapes, buttons and pictures.
  Storyline's nine reflections are tight, half and full, each touching the
  object, 5 below it or 10 below it: `tight`, `tigh5` (its own spelling),
  `half`, `full5` and `full10` have been seen in a file, and Storyline opened
  test files with `half5`, `half10` and `full`. Tight, 10 below is `tight10`,
  read from a file made in Storyline (`tigh10` and `tig10` make the file corrupt).
- See-through fills, letter spacing, paragraph spacing, list
  indents and line spacing.
- Cue points (timeline markers) and straight motion paths (a line path next
  to the object, played by a Move trigger).
- Resources (the player's Resources tab): packed files and web links.
- The player's logo with its description, and the glossary.
- Start time and duration, and the entrance and exit effects (`<entr>` and
  `<exit>` in `animEffect`): fade, fly, float, wipe, grow, zoom, spin, bounce
  and swivel. Fly and wipe name the side the object comes from or goes to.
  Stacked effects, and effects Storyline has no match for (blur, drop,
  flip and the like), are saved as an Execute JavaScript trigger on the
  object ("when the object enters") that plays the whole entrance or exit
  with Storyline's `object()` API (build 3.98 or later). These play only in
  published output, not in Storyline's preview, and Midline reads the
  script back into the original effects on import. A wipe inside a stack
  plays as a fade. The object id in the script is a guess (the object's
  part id without its leading R) and has not been checked in a published
  course. Exits are not yet confirmed in Storyline.
- Your variables.
- Triggers: click, slide loads, timeline ends, animation finishes, block
  enters, layer shown, hover, key press (arrows, letters, digits, with Ctrl, Alt or Shift held), custom Next; with jump to slide, next/previous slide,
  show and hide layer, lightbox, set/adjust variable, multiply or divide a
  number variable by a number (op="mult" / "div", opened in Storyline on
  2026-12-09), set state, show/hide block,
  complete course, play a motion path, emphasize (as Teeter). Also "timeline
  reaches a cue" and "when these objects are all in a state". Conditions on
  variables using =, < or >, and on an object being (or not being) in a state.

Confirmed in Storyline 360 (0.2.10, by opening a ladder of one-feature
files and a full 33-slide course): everything above, including cue markers,
line paths, Move, state-change and Emphasize triggers, merged-shape outlines,
stars, arrows, callouts, shadows, resources, object-state conditions, and a
button's own shapes and wipes inside its states. Not yet checked by a person
in Storyline: arcs and circles (not written), and how each animation plays.

Quiz blocks are saved as Storyline **freeform questions**:

| Midline block | Storyline question |
| --- | --- |
| Multiple choice | Pick One, or Pick Many when it allows several answers |
| Drag and drop | Drag and Drop: items on the left, targets on the right |
| Matching | Drag and Drop: drag each meaning onto its term |
| Sequence | Drag and Drop: drag each step into its numbered slot |

Each gets a question text box, a Submit button and Correct and Incorrect
feedback layers. Pick choices carry Normal, Hover and Selected states.
Storyline allows one question per slide, so a second quiz block on the same
slide stays an outlined box. Each question is worth the course's points per
question. Its attempts are its own, or the course's; with neither set it gets
one. More than one attempt adds a Try Again layer.

A slide's own **freeform question** (Slide inspector, Question) is saved
the same way, but on the shapes already on the slide: the question object
names your objects as its choices or drag items, your Correct, Incorrect and
Try again layers become its feedback layers (made for you when you set
none), and the player's Submit button submits it. Attempts of one to ten are
carried; anything else is saved as unlimited. A shortcut key
question is not written. None of this has been opened in Storyline yet.

**Fill in the blank** is saved as a freeform Text Entry question: a text-entry
field under the question, with your accepted answers.

A **results block** makes its slide a Storyline result slide. The file gets a
quiz with your pass mark, the question slides are listed in it, and the slide
shows `%Quiz1.ScorePercent%` and `%Quiz1.PassPercent%` with Success and
Failure layers. A value display that shows the score uses the same variable.
Without a results block, the score falls back to the stand-in `Score`
variable described below.

Other blocks:

| Block | In Storyline |
| --- | --- |
| Flashcards | A shape per card: front is the Normal state, back is the Selected state, so a click flips it |
| Checklist | A row per item that ticks through its Selected state |
| Scenario | A layer per passage, a button per choice; an ending choice goes to the next slide |
| Labelled graphic | The picture, a numbered marker per pin, and a layer per pin with its card |
| Table | A Storyline table, merged cells included |
| Hidden from screen readers (the accessibility switch on the timeline) | The object's accessibility switch, off. Turning it on an opened course changes only that value |
| Mouse pointer | A picture of the pointer on a straight motion path from its start to its end (no curve, click ring or sound; not a Storyline mouse cursor object) |
| Zoom region | Left out, with a line in the report (Storyline's XML for zoom regions is not known) |
| Text entry | A Storyline text-entry field writing to a text variable |
| Video | A Storyline video with a poster frame and captions. MP4 only; other formats stay an outlined box |
| Text that comes in by paragraph | Storyline's By Paragraph animation, with each paragraph's start. An effect Storyline has no form for becomes a fade, and the report says so |
| Slider and dial | Storyline's own slider or dial. A dial made from a shape or picture is that shape or picture, converted to a dial |
| Timer, code | A web object: a small page in a frame. A countdown writes its "done" flag to a Storyline variable. These run in the published course, not in Storyline's slide preview. When the course is opened from a folder, the browser keeps the page from Storyline's variables, so the slide gets an Execute JavaScript trigger, "Connect web objects to variables", that passes them on (`src/publish/storyBridge.ts`). Midline drops that trigger on opening the file and writes it again on saving |
| 360-degree picture | A web object: one page with the same viewer and the picture inside it. Opening every pin sets a Storyline variable. A pin that goes to a slide is left out, and the report says so. Storyline's own 360 images don't open here yet: no sample file has shown how they are stored |
| Code block showing a folder or an address | A Storyline web object: the folder's files, or a small page that frames the address |
| Equations in text | Plain text `\(LaTeX\)` or `\[LaTeX\]`, flagged in the report (Storyline's own equation editor is not written) |

These and the two above are written from forms found in real Storyline
files but have not yet been opened in Storyline.

**Tabs and accordions** become a button per panel and a layer
per panel (the first one shows when the slide starts). A **progress** block
becomes a text readout ("Slide 3 of 6", or the variable it follows). Sizes
scale with the slide, so a 1920-wide project gets proportionally larger text
and outlines.

**Font sizes.** Storyline defines a point size on a 540-high slide and scales
it with the slide's height, so 14pt on a 1920 x 1080 slide is twice as large
as on a 960 x 540 one, and just as large on a 720 x 540 one. Saving divides by that factor and opening multiplies by it, so
text keeps its real size both ways.

**Autofit.** A shape whose text fits the box as drawn keeps a fixed size
("Do not autofit"), so it does not change when selected in Storyline. Only a
shape whose text would not fit is set to "Expand height". Text margins are
always whole numbers: Storyline rejects a file with a decimal there.

**Audio.** An audio block, or audio attached to a block, is saved as a
Storyline sound at its start time. MP3 goes in as it is; anything else is
converted to MP3. The slide's captions become the clip's caption file, and
the slide is lengthened to cover its audio. Opening a file reads sounds
(including AI voice clips) back as audio blocks and their captions onto the
slide. Confirmed by opening test files in Storyline 360 (3.130), with and
without captions.

**Theme.** The project's twelve theme colors and its heading and body fonts
are written into every master (`clrLst`, `<fonts major minor>`); an older
project with only an accent gets Storyline's stock colors with Accent 1 set
to its accent. A theme color reference is written as Storyline writes one:
`<schemeClr val="accent1" />` plus `<grad val="6..10" />` for a tint or shade
on shapes, and `accent1,00` / `accent1,08` on text. Heading font and Body
font are written as `+major` and `+minor`, and text with no font of its own
as `+minor` (its headings `+major`) when the theme has fonts. A theme color
with see-through is written as its hex for now. Not yet confirmed in
Storyline.

**Backgrounds.** A slide's colour, gradient or picture background is saved as
a full-slide picture named Background at the back of the base layer.

**Value displays.** Slide number, total slides, slides viewed and progress
use Storyline's own `Project.` variables. The score has no built-in without a
result slide, so the file gets a number variable named `Score` and each
question's Correct layer adds its share of 100 to it.

Left out, and listed in the report:

- Fill-in-the-blank, flashcards, scenarios and the other interactive
  blocks not listed above: an outlined box marks where each one was.
- Audio and video. Add narration in Storyline (Insert > Audio).
- Actions with no Storyline equivalent are saved as Execute JavaScript
  triggers: Run JavaScript carries its code, Open URL becomes `window.open`,
  Send email becomes a `mailto:` link opened the same way, variable math other
  than multiply and divide (modulus, random, toggle, copy) becomes a GetVar /
  SetVar line, and anything else becomes a comment describing the action.
- Triggers on events with no confirmed Storyline form (double-click, cue
  point, mouse leave, Submit, right-click, mouse leaves the slide, swipe,
  timeline reaches a time).
- A course's other languages. The file is in the original language, and the
  save report names the ones that stay in the Midline project. A .story file
  with several languages opens in its original one, with a note.
- A layer's "resume" and "allow seeking" settings.
- State styles, shadows, gradients, custom (pen) shapes, groups (saved
  ungrouped).
