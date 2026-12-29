# Midline user guide

Midline builds interactive e-learning in your browser: slides with layers, a
timeline and triggers, plus ready-made blocks for quizzes, drag and drop,
flashcards, scenarios and more. It publishes a course to SCORM, xAPI, cmi5,
AICC or a single web page. Nothing is uploaded anywhere. Your project lives in
the browser you work in, and in the files you save.

Open it at https://natestoker.github.io/midline/, or open `dist/index.html`
straight from disk. Both are the same one-file app and both work offline.

## Getting started

1. **Open Midline.** The Welcome dialog offers two ways in. *Start a blank
   course* gives you an empty slide. Above it are six sample courses you can
   open and take apart: phishing, fire extinguishers (a 3D model), a branching
   hotel story, food allergies (a question bank), an expense report (screen
   simulation) and the solar system. **File > Sample courses** brings them
   back later.
2. **Add a slide.** Use **Blank** or **Ready-made** under the last slide
   in the Slides panel on the left. It goes in after the slide you're on.
   Right-click a slide for duplicate, delete, scenes and masters. To change
   several at once, see [Several slides at once](#several-slides-at-once).
3. **Put things on it.** The **Insert** tab adds text, shapes, pictures,
   video, audio, buttons, quiz questions and widgets. Drag on the slide to
   move, the handles to resize. A new text box is ready to type in; press Esc
   when you're done, and Enter or a double-click to get back in. Double-click
   an empty picture, video or sound to choose its file.
4. **Make it do something.** Select a button and open **Triggers** on the
   right. Click **+ Add** and read the trigger as a sentence: *When Start
   button is clicked, go to slide 2.* Pick the event, the action and its
   target from the lists.
5. **Animate it.** The **Animate** tab sets entrance, exit, emphasis and
   motion paths. The **Timeline** under the slide sets when each object
   appears: drag a bar to move it, drag its ends to trim it.
6. **Try it.** **Preview** (top right) plays the course in the real player.
   Use the Desktop, Tablet and Phone buttons to check other screens. Turn on
   **Why?** to see which triggers ran and why one didn't.
7. **Publish.** **Publish** packages the course. Pick a target (Web, SCORM
   1.2, SCORM 2004, xAPI, cmi5, AICC, Storyline web object or Rise), choose a
   completion rule, read the checks list, and click the Publish button. You
   get a ZIP (or one HTML file for Web) to upload to your LMS.

**Save your work.** Midline autosaves to this browser and the status next to
the title says *All changes saved*. Browser storage can be cleared, so also
use **File > Save** (Ctrl+S) to keep a `.json` project file. That file opens
in any copy of Midline.

**My courses.** Midline keeps every course you work on. **File > My courses**
lists them: open, rename, copy or delete one there. A deleted course can be put
back for 30 days. **File > Go back to** opens the course you had open before.

**Version history.** Click *All changes saved*, or use **File > Version
history**, to see earlier versions of a course slide by slide. Go back to one,
or open it as a copy beside the course. Midline keeps a version when you open a
course and change it, then about every ten minutes while you work. Give a
version a name, such as "Sent to the client", to keep it for as long as you
keep the course.

Courses and versions are stored in this browser on this computer only, so save a
project file of anything you care about.

## The screen

| Area | What it is for |
| --- | --- |
| Top bar | Course title, save status, **Report** (everything to fix before publishing), **Comments**, command search (Ctrl+K), undo and redo, Help, **Course** settings, **File**, **Preview**, **Publish** |
| Ribbon | The Insert, Arrange, Animate, View and Format tabs. The arrow at its right edge collapses it |
| Slides panel (left) | Every slide as a thumbnail, grouped into scenes. Drag to reorder; the list scrolls when you reach its edge |
| Layers panel (left) | The slide's base layer and its extra layers. The eye hides a layer while you edit; Alt+click it to show only that layer |
| Slide (center) | The canvas. Right-click for cut, copy, paste, order and guides |
| Timeline (bottom) | When each object on the current layer appears and leaves, cue points, narration and Sync to narration. A slide with no timeline shows its speaker notes here |
| Right panel | **Inspect**, **Triggers**, **Variables** and **AI** |
| Status bar | Slide number, project name, version, selection, slide size and zoom |

## Several slides at once

In the Slides panel or Story View, hold **Ctrl** (Cmd on a Mac) and click to
add a slide to the selection, or hold **Shift** and click to take every slide
in between. With the Slides panel in use, Shift+Up and Shift+Down pick more
and Ctrl+A picks them all. Esc, or a plain click on a slide, lets them go.

- **Move:** drag any of them, or press Alt+Up and Alt+Down. They stay in order.
- **Copy, delete, new scene:** the buttons above the list, or a right-click.
  Links between slides you copy together lead to the copies.
- **Change:** Inspect > Slide sets the look, entrances, background, master,
  transition, size, scene, phone layout and player buttons of all of them.
  *Different on each* means the slides don't share that setting yet.

Each of these is one step to undo.

## Ribbon tabs

### Insert

- **Text:** text box, table (cells can be merged), and markers (callouts, a mouse pointer, zoom
  regions).
- **Shapes:** rectangles, ellipses, stars, arrows and the rest of the preset
  shapes; lines and arrows; an SVG file as shapes; a custom shape drawn with
  the pen tool; **All shapes** for the full list.
- **Media:** **Image** (a file, the free media library, or a character built
  from Open Peeps parts), **Video** (a file, a link, or a screen recording),
  **Audio** (a file, a recording, or text to speech). A video starts
  automatically, when clicked, or by a trigger, muted or not. Audio that plays
  across slides is under Course settings > **Background audio**.
- **Interactive:** button, hotspot, and the question types: quiz (pick one
  or pick many), true/false, matching, fill in the blank and its variants,
  drag and drop, flashcards, sequence, labeled graphic, scenario and survey.
- **Widgets:** panels (tabs, accordion, scrolling panel), statement,
  progress, timer, code, slider and dial, checklist, score and results. Any
  shape or picture can become a dial: **Convert to dial** in its properties.
  A slider bar has its own colors for each state.

New questions create a variable that turns true when they are answered
correctly, so a trigger can react to them.

### Arrange

Appears useful once something is selected. Align to the slide, to each
other or to a key object; distribute; group and ungroup (Ctrl+G and
Ctrl+Shift+G); bring forward or send back; lock. The format painter copies
one object's look to others (Ctrl+Shift+C, then Ctrl+Shift+V). Size and
position are on the Format tab and in the inspector.

The Effects tab has shadows, **Glow**, **Soft edges** and reflections. Under States, each
state can have its own glow.

To link words to a slide, double-click the text, select the words and pick a
slide from the **To slide** list beside the Link button.

### Animate

With an object selected: an **Entrance** effect (Fade, Fly In, Zoom, Spin and
16 more), extra effects stacked on top with **+ Layer effect**, an **Exit**,
a looping **Emphasis** (Pulse, Glow, Shake...) and a **Motion path** (line,
arc, circle, curve or freeform). Start time, duration, direction and easing
are set in the inspector's Animate tab or by dragging the bar on the
timeline.

To bring text in one paragraph at a time, give it an entrance and tick **One
paragraph at a time** in the inspector's Animate tab. Each paragraph then has
its own start, marked on its bar in the timeline.

### View

Grid and snap to grid, vertical and horizontal guides, **Story View** (the
whole course as a branching map of real slide thumbnails), and the editor
theme: follow the system, light or dark. The theme only changes the editor.
Published courses always look the way you designed them.

### Format

Appears when something is selected. Its label or text, size, fill, outline,
font and weight, corner radius, position (X, Y, W, H) and turn, alt text,
and the format painter. Every setting here is also in the inspector.

With several objects selected (Shift+click), a change applies to all of them,
and one undo takes it back. A setting that differs between them shows
**Mixed**. Position is left out: line objects up on the Arrange tab.

## Right panel

- **Inspect.** The switcher at the top chooses **Object**, **Slide** or
  **Course**. Object shows everything about the selection, with sub-tabs for
  Design, Animate, States and Interactions. Slide covers the name, master,
  transition, what happens on revisit, lightbox, size, background, player
  buttons for this slide, phone layout, freeform question and speaker notes.
  Course shows counts and opens the course-wide settings. Type in **Find a
  setting** to filter.
- **Triggers.** Every trigger on the slide as a sentence. *Whole slide* or
  *This object*, optional grouping by object. Each trigger has an event,
  optional conditions (variables, object states, the score, built-in values
  like the slide number) and one or more actions. Order matters: a trigger
  that leaves the slide stops the ones after it, as in Storyline.
- **Variables.** True/false, number and text variables, with their start
  values and where each one is used. A number can start at random each time
  the course opens.
- **AI.** An assistant that edits the course from a plain request ("add a
  quiz slide about passwords", "tidy this layout"). It uses an AI service you
  choose and pay for yourself (Claude, Gemini, OpenRouter, or Ollama running
  on your own computer); Midline does not supply one. See
  [ai-assistant.md](ai-assistant.md).

## Course settings

The **Design** tab has the ready-made themes, one click each.
**Course** in the top bar: theme (accent color, brand swatches, heading and
body fonts, default transition), player (navigation buttons and their
labels, menu, seekbar, replay, captions, colors, volume, speed, text size, presenter card,
player language), resources, glossary, pronunciation for text to speech,
question banks and quizzes.

Under the player's logo there is a field for its description, which screen
readers read out. In the glossary, **Show the Glossary button to learners** can
be turned off while you are still writing the terms. The logo, its description
and the glossary open from a Storyline file and save back to one.

Select a slide with nothing on it selected, then **Course menu** in the
inspector, to give the slide another title in the menu or leave it out.

## Question settings

**Question settings**, on the arrow beside **Course**, changes many questions at once. Pick the questions
one by one, or by scene, question bank or quiz. Then choose the attempts, the
points, whether the answers are shuffled and whether feedback shows. Anything
left at "Leave as is" stays the way each question has it, and one Ctrl+Z puts
everything back.

Points and feedback belong to questions built from a slide's own objects. Quiz
blocks from the Insert tab use the course's points per question and always show
their feedback. A question that allows more than one attempt can get a Try again
layer at the same time.

## Preview

**Preview** plays from the slide you are on. The arrow beside it has
**Preview from the start** and **Phone: this slide** at phone size.

To see the phone layout while you work, press **Phone** in the status bar. It
opens beside the slide and changes as you edit. Click an object in it, then use
the arrows to move it up or down on phones, or the crossed-out eye to leave it
out. None of that changes the slide itself. In Preview:

- **Live values** shows every variable as it changes.
- **Why?** lists each trigger that ran, was off, or failed a condition (and
  which one), and clicks that hit nothing.
- **Console** shows messages from your Execute JavaScript actions.

## Publish and checks

The **Report** button in the top bar and the checks list in Publish are the
same list: things to fix (a trigger aimed at a deleted slide, a slide no one
can reach, missing alt text, low contrast, resume data too big for SCORM 1.2)
and things to check. **Test the course** in Publish plays the course twice,
every answer right and every answer wrong, and reports where a learner could
get stuck, whether completion and resume work, and which slides are never
reached. The list also catches things that are easy to miss because the editor
fills the gap: a picture, video or sound with no file, a question that still has
its sample words, a button with no trigger and a trigger with no action.

**One-click accessibility fixes.** The issues list, the checks in Publish and
the Report show **Fix** where Midline can be sure of the answer, and **Fix
all** when a check covers several objects. Each is one undo step.

| Fix does it | You decide, Midline takes you there |
| --- | --- |
| Text too faint to read gets a darker or lighter color | Large pictures with no alt text (or let your AI service draft it) |
| Hover, double-click and right-click also work from a keyboard | Videos with no captions |
| Tab and screen readers go top to bottom | Directions that rest on a color ("click the green button") |
| Text under 8 point gets bigger, where the box has room | Links and buttons that only say "click here" |
| An audio clip made by an AI voice gets its transcript | Other audio clips with no transcript |
| The player gets its Transcript tab, pause button or Accessibility button | Text fields with no label |
| A video that starts by itself gets controls | Quizzes with a time limit |

**This is fine** takes a warning off the list when you've checked it. It comes
back if you change the words. **Check again** in Publish brings them all back.
Something drawn on a slide master or in a symbol has no Fix, because the change
would reach every slide that uses it.

**Transcripts for audio clips:** select the clip and type under *Transcript*.
Learners read it from the player's Transcript tab.

Completion rules: all slides viewed, a number of slides viewed, an explicit
*Complete course* action, passed quiz, or viewed and passed. The pass mark
and attempts are in Course settings > Quizzes.

Other ways out: **Publish to video** (an MP4 or WebM of the course playing),
**File > Word storyboard**, and **File > Save as Storyline (.story)**.

## Bringing work in

You can also drop a file on the slide: pictures, video and sound go on it, and a
Storyline, PowerPoint or Midline project file opens.

- **File > Import PPTX:** slides, text with its fonts and colors, pictures,
  shapes, animations and links.
- **File > Open Storyline (.story, .quiz):** slides, layers, states, triggers,
  variables, timing, masters and quizzes. A report lists anything that did
  not convert. See [storyline-import.md](storyline-import.md).
- **File > Import questions (Excel, CSV).** See
  [question-import.md](question-import.md).
- **Languages and translation**, on the arrow beside **Course**: add languages to the course, then
  export the text as Word, CSV or XLIFF 1.2, translate it, and import it into
  a language (or in place of the course's own text). It lists what is not
  translated yet and what changed after it was translated.
- **Working in a language:** pick it in the status bar. Text, pictures,
  video, sound, captions, timing, cue points, size and position, font size
  and resources you change there belong to that language. New objects,
  triggers, colors and everything else are shared by all of them. The bar
  above the canvas can match a slide's timing, media or layout to the original
  again.
- **For learners:** the player gets a language menu. A change of language
  restarts the current slide and keeps progress, answers and score. The course
  opens in the original language, or in the browser's if you choose that;
  `?lang=es` on the address opens Spanish.
- A .story file and a video hold one language: Storyline gets the original,
  a video the one on the canvas.

## Keyboard shortcuts

| Keys | Does |
| --- | --- |
| Ctrl+S / Ctrl+Shift+S | Save / save as |
| Ctrl+Enter | Preview from this slide |
| Ctrl+K | Search commands, in everyday words ("make the text bigger") |
| Ctrl+H | Find and replace |
| F7 | Spelling |
| Ctrl+Z / Ctrl+Y | Undo / redo (Ctrl+Shift+Z too) |
| Ctrl+A | Select everything on the layer |
| Ctrl+M | New slide after this one |
| Page Up / Page Down | Slide before / after |
| F6 / Shift+F6 | Next / previous part of the editor (top bar, ribbon, slides, slide, timeline, settings, status bar) |
| Tab | Next object, with the slide in use |
| Enter / Esc | Type in the selected text / finish typing |
| Ctrl+C, Ctrl+X, Ctrl+V | Copy, cut, paste onto the selected layer |
| Ctrl+D | Duplicate |
| Ctrl+Shift+C / Ctrl+Shift+V | Copy / paste an object's look |
| Delete | Delete the selection |
| Arrow keys / Shift+Arrow keys | Nudge 1 / 16 pixels |
| Ctrl+G / Ctrl+Shift+G | Group / ungroup |
| Shift+click | Add to or take from the selection |
| Double-click a group | Select an object inside it |
| Alt+click a layer eye | Show only that layer |
| Esc | Close Preview, Story view or a dialog |
| Shift+? | The full list, in the app |

## Limits worth knowing

- Media is stored inside the project, so big video makes big files. Publish
  shows the package size and can compress media for you.
- Midline is an alpha. Keep a saved project file, and report what breaks at
  https://github.com/natestoker/midline/issues.
