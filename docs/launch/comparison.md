# Midline compared, December 2026

How Midline (0.2.132-alpha) stands next to the tools people use to build
their own e-learning. Competitor facts come from their own sites and public
reviews, checked on 12 December 2026, with links at the end. Where a vendor
publishes nothing, the table says "not stated" rather than guessing.

Two names from the brief could not be pinned down:

- **Course Solutions.** No authoring product by that name turned up. If it
  is a specific app, its site is needed before it can go in the table.
- **CourseForge.** Several small, unrelated AI course generators use the
  name. The November review in `ROADMAP.md` used one that lists 20 question
  types; none of them documents SCORM output or slide authoring, so none is
  in the table.

## At a glance

| | **Midline** | Storyline 360 | Rise 360 | Lectora | Xogogy | iSpring Suite | Mindsmith | CourseCraft |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Price | **Free, open source (MPL-2.0)** | $1,449/yr (bundle) | in the bundle | about $1,400/yr | $399 once | $970/yr | free, $39/mo | free, open source |
| Runs on | **Any browser, any OS, offline, from one file** | Windows only | Browser | Browser, or Windows | Windows, Apple-silicon Mac | Windows + PowerPoint | Browser | Desktop + browser |
| Account or server | **None** | Articulate ID | Articulate ID | Account | None | Account | Account | None |
| Slides, layers, states, triggers, variables | Yes | Yes | No (blocks) | Yes (actions) | Yes | Limited | No | Yes |
| Timeline, motion paths | Yes | Yes | No | Yes | Yes | PowerPoint's | No | Not stated |
| Graded question types | 11, plus freeform on any slide and surveys | 20+ | knowledge checks | not stated | 13 | 14 | not stated | 13 |
| Question banks, results, attempts | Yes | Yes | Partly | Yes | Yes | Yes | Not stated | Not stated |
| SCORM 1.2 / 2004 | Yes / 2nd to 4th ed. | Yes / Yes | Yes / Yes | Yes / Yes | Yes / 4th ed. | Yes / Yes | SCORM | Yes / Yes |
| xAPI / cmi5 / AICC | Yes / Yes* / Yes* | Yes / Yes / Yes | Partly | Yes / Yes / Yes | Yes / Yes / No | Yes / Yes / Yes | Enterprise only | Yes / Yes / No |
| Single offline HTML file | **Yes** | No | No | No | Not stated | No | Static export | No |
| Opens Storyline `.story` | Yes | Native | No | No | Yes | No | No | No |
| Saves Storyline `.story` | Yes | Native | No | No | Yes | No | No | No |
| PowerPoint import | Yes, with fonts and animations | Yes | Beta | Yes | Yes | Native | Yes | Not stated |
| AI | Optional, author's own service or a local model | Built in, credits extra | Built in | Course wizard | None built in; bring your own agent | Paid tier | Built in | Optional, off by default |
| Text to speech | Free, in the browser | AI credits | AI credits | Not stated | Not stated | Paid | Yes | Not stated |
| 3D models with hotspots | Yes | No | No | No | No | No | No | No |
| Review comments | Yes, no server | Review 360 | Review 360 | ReviewLink | No | Not stated | Business plan | Not stated |
| Real-time co-authoring | **No** | Teams | Teams | Multi-author | No | Not stated | Business plan | Not stated |
| Accessibility evidence | axe-clean editor and player; Orca screen reader; no VPAT | WCAG 2.1 AA, VPAT | VPAT | "ADA and WCAG" | Checker, no level | Not stated | Not stated | Checks |
| Maturity | **Alpha** | 10+ years | Mature | 20+ years | New, beta to 2.0 | Mature | Young | Early |

\* cmi5 is tested against a mocked LMS, and AICC is built, but neither has
yet run in a real LMS. SCORM 1.2 and 2004 have run in Moodle and SCORM
Cloud, and xAPI against a real LRS.

## Where Midline wins

1. **Nothing to install, nothing to sign up for, nothing to pay.** One HTML
   file opens on Windows, Mac, Linux or a Chromebook, online or off. Storyline
   is Windows-only at about $1,449 a year, and its top complaint is the lack
   of a Mac version. Xogogy is the closest on price at $399, and needs a
   desktop install.
2. **Storyline files both ways.** Midline and Xogogy are the only tools found
   that open and save `.story`. Midline does it in a browser, on any OS, as
   open source. A team can move a course out of Storyline and back without a
   seat.
3. **Storyline-class logic without Storyline.** Layers, states, triggers with
   conditions, variables, timeline, motion paths, masters and banks. Rise and
   Mindsmith have no variables at all, a known Rise complaint for branching
   scenarios.
4. **Checks no one else ships.** The Why? panel says which trigger ran and
   which condition failed. Logic Guard finds actions after a jump and layers
   no one can close. The autopilot plays the course right and wrong to find
   stuck slides and broken resume. All of it runs before you publish.
5. **AI on your terms.** It works with no AI at all. If you want it, use your
   own Claude, Gemini or OpenRouter key, or a model on your own computer.
   Nothing is sent anywhere you didn't pick. Articulate charges AI credits
   that expire; Xogogy has no built-in AI.
6. **Things the big tools don't have.** 3D models with hotspots and camera
   moves, an Open Peeps character builder, publish to video, a single-file
   web course, free in-browser narration with captions from speech, and a
   player in 18 languages including Arabic and Hebrew.

## Where Midline loses today

Say these plainly at launch. They are the questions people will ask.

1. **It's an alpha.** Storyline and Lectora have years of courses behind
   them. Midline is tested hard (93 unit suites, 109 browser suites, Moodle,
   SCORM Cloud, a real LRS), but has not been through thousands of real
   courses.
2. **Projects live in the browser.** Autosave goes to the browser's own
   storage, which a user or IT policy can clear. Saving a project file is
   one keystroke, but people have to do it. There is no cloud library and no
   version history yet.
3. **No real-time co-authoring.** Review comments work without a server, but
   two authors can't edit one course at once. Articulate Teams, Lectora and
   Easygenerator can.
4. **No VPAT, and no NVDA, JAWS or VoiceOver pass yet.** The player is
   axe-clean and was checked with the Orca screen reader. Buyers in
   government and education will ask for a conformance report.
5. **cmi5 and AICC haven't run in a real LMS yet.** SCORM and xAPI have.
6. **No support contract.** Issues go to GitHub. Lectora, iSpring and
   Articulate sell support.
7. **Big media makes big projects.** Media is stored inside the project.
   Publish shows the size and can compress it, but a long video course gets
   heavy in a way server-based tools hide.

## Who it's for at launch

- **Storyline users without a seat**, or on a Mac: open the `.story`, make
  the change, save it back.
- **Freelancers and small teams** who want Storyline-style interaction
  without $1,449 per author per year.
- **Developers and technical designers** who want an open-source tool they
  can read, script and extend.
- Not yet for: a large team that needs shared cloud projects and roles, or
  a buyer who needs a VPAT on day one.

## Sources

- Articulate pricing: https://articulate.com/360/pricing
- Articulate accessibility and VPAT: https://articulate.com/about/accessibility
- Storyline publishing formats: https://community.articulate.com/articles/storyline-360-publishing-a-course-for-lms-distribution
- Articulate reviews (Mac, learning curve, AI cost): https://www.capterra.com/p/156978/Articulate-360/reviews
- Rise scenario limits: https://community.articulate.com/discussions/rise-360/limitations-of-the-rise-scenario-block-for-building-branching-scenarios
- Lectora: https://products.elblearning.com/create-learning/lectora ; pricing: https://www.capterra.com/p/205885/Lectora/pricing/ ; reviews: https://www.g2.com/products/lectora/reviews
- Xogogy: https://xogogy.com ; on AI: https://sigsub.substack.com/p/thats-so-last-model
- iSpring Suite: https://www.ispringsolutions.com/suite ; pricing: https://www.ispringsolutions.com/ispring-suite/pricing
- Mindsmith pricing: https://www.mindsmith.ai/pricing
- Easygenerator pricing: https://www.easygenerator.com/en/pricing/
- CourseCraft: https://github.com/ad1-kamath/coursecraft
- CourseForge (name search): https://www.producthunt.com/products/courseforge
- Midline's own test evidence: `AUDIT.md` (Moodle, SCORM Cloud, LRS, Orca)
