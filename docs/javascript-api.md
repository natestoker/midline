# JavaScript in Midline

Execute JavaScript triggers and code blocks run in the published course and
in Preview (not on the editor canvas). Errors go to the browser console and
to Preview's JavaScript console; they never stop the course.

Two APIs are in scope. Use either, or both.

## Storyline's API

Midline runs the functions from Storyline 360's Advanced JavaScript API, so
a script written for Storyline runs as it is. Source: Articulate's
"Storyline 360: Advanced JavaScript API" support page.

| Call | What it does in Midline |
| --- | --- |
| `getVar('Name')` | A course variable, or a built-in one (`Project.TotalSlides` ...) |
| `setVar('Name', value)` | Sets a course variable. Built-ins are read-only. |
| `GetPlayer().GetVar / SetVar`, `player` | The older form of the same two |
| `object('name or id')` | An object on the current slide (see below) |
| `triggerObject` | The object whose trigger ran the script; on a slide trigger, `{ id, kind: 'slide' }` |
| `pointerX()`, `pointerY()` | The pointer, in slide pixels |
| `hidePointer()`, `showPointer()` | Hide or show the cursor over the slide |
| `slideWidth()`, `slideHeight()` | The slide's size |
| `keydown(fn)`, `keyup(fn)` | Key handlers for this slide (one each; the last set wins) |
| `getKeyDown()` | Which keys are held, e.g. `getKeyDown().ArrowLeft` |
| `update(fn)` | Runs `fn(ms since last frame)` every frame |
| `addToTimeline(animation)` | Accepted; the animation plays but does not follow the seekbar yet |
| `jumpToSlide('Title')`, `jumpToSlide('2.3')` | Go to a slide by title, or scene.slide number |
| `jumpToScene('Name')`, `jumpToScene(2)` | Go to a scene's first slide |
| `jumpToNextSlide()`, `jumpToPreviousSlide()` | Next and previous |
| `showLayer('Name')`, `hideLayer(1)` | Layers by name, or by number (1 is the first layer under the base layer) |
| `pauseTimeline()`, `resumeTimeline()`, `replayTimeline()`, `seekTimeline(1.5)` | The slide's timeline |

`update()` loops and key handlers stop when the learner leaves the slide.

### Objects

`object()` takes the object's name as shown in the timeline (or its Midline
id). Storyline's object ids are not saved in the .story file, so a script
imported from Storyline needs its ids changed to names; the importer adds a
comment that says so.

| Property | Units |
| --- | --- |
| `x`, `y` | Slide pixels |
| `rotation` | Degrees |
| `scaleX`, `scaleY`, `scale` | Percent (100 is normal size) |
| `opacity` | 0 to 100 |
| `depth` | Stacking order (CSS z-index) |
| `width`, `height` | Read-only, after scaling |
| `state` | State name: `Normal`, `Selected`, `Visited`, `Disabled`, `Hidden` or a custom state |
| `style` | The object's CSS style, e.g. `style.filter = 'blur(4px)'` |

Handlers: `click(fn)` (also `pointerup`), `pointerdown`, `pointerover`,
`pointerout`. One handler per event per object. An object given a click
handler becomes a focusable button that Enter and Space also press.
`animate(keyframes, options)` is the browser's own Web Animations call.

Moves made by script add to the object's place on the slide, the same way
a motion path does, and last until the slide is entered again.

## Midline's forge object

`forge.setVariable(name, value)`, `forge.getVariable(name)`,
`forge.goToSlide(n)`, `forge.nextSlide()`, `forge.prevSlide()`,
`forge.complete()`. Code blocks also get `root` (their own element) and
`forge.onVariableChange(fn)`. `gsap` is in scope everywhere.

Save as Storyline keeps scripts as Execute JavaScript triggers. Scripts that
use only Storyline's API work there unchanged; a script that uses `forge`
gets a comment saying it needs rewriting.
