import type { Block, Project, Slide } from '../../schema/types';
import { realSlides } from '../../engine/masters';
import { textPropsOf } from '../../shared/shapeText';
import { useProjectStore, walkBlocks, type Selection } from '../../state/projectStore';
import { useUiStore, type RibbonTab, type RightTab } from '../../state/uiStore';
import type { TutTarget } from './targets';

// The tutorials: what each step says, the control it points at, and how to
// tell that the author has done it. They run in whatever course is open and
// work on a slide the author adds, so nothing of theirs is replaced.

// What a step can look at. `seen` collects windows that were open at some
// point during the step, so "open Preview, then come back" can be told apart
// from never opening it.
export interface Now {
  project: Project;
  selection: Selection;
  open: { preview: boolean; publish: boolean; report: boolean; phone: boolean };
}
export type Seen = Now['open'];

export interface TutorialStep {
  text: string;
  // First choice first. The later ones are the way there: when the shapes are
  // not on screen because another ribbon tab is open, the Insert tab is ringed.
  targets: TutTarget[];
  // Has the author done it? Leave it out for a step that only shows something.
  done?: (now: Now, start: Now, seen: Seen) => boolean;
  // Typing and dragging are finished when the author says so, not at the first
  // keystroke, so these wait for Next.
  wait?: boolean;
  // Puts the control on screen, for the Show me button.
  show?: () => void;
}

export interface Tutorial {
  id: string;
  title: string;
  about: string;
  // Starts better on an empty course when there is no work to lose.
  blank?: boolean;
  steps: TutorialStep[];
  end: string;
  next?: string;
}

// ---- reading the course -----------------------------------------------------

const slideOf = (n: Now): Slide | undefined => n.project.slides.find((s) => s.id === n.selection.slideId);
const blocksOf = (s: Slide | undefined): Block[] => (s ? walkBlocks(s.layers.flatMap((l) => l.blocks)) : []);
const slideCount = (n: Now) => realSlides(n.project).length;
const count = (n: Now, type: Block['type']) => blocksOf(slideOf(n)).filter((b) => b.type === type).length;
const added = (type: Block['type']) => (now: Now, start: Now) => count(now, type) > count(start, type);
const newSlide = (now: Now, start: Now) => slideCount(now) > slideCount(start);

// True when `part` of any object on the slide differs from when the step began.
const changed = (type: Block['type'] | null, part: (b: Block) => unknown) => (now: Now, start: Now) => {
  const before = new Map(blocksOf(start.project.slides.find((s) => s.id === now.selection.slideId)).map((b) => [b.id, b]));
  return blocksOf(slideOf(now)).some((b) => {
    const was = before.get(b.id);
    return !!was && (!type || b.type === type) && JSON.stringify(part(b)) !== JSON.stringify(part(was));
  });
};
const cameBack = (what: keyof Seen) => (now: Now, _start: Now, seen: Seen) => seen[what] && !now.open[what];

// ---- putting a control on screen --------------------------------------------

const ui = () => useUiStore.getState();
const left = () => { if (ui().collapsed.left) ui().toggleCollapsed('left'); };
const ribbon = (tab: RibbonTab) => () => { if (ui().ribbonCollapsed) ui().toggleRibbonCollapsed(); ui().setRibbonTab(tab); };
const right = (tab: RightTab) => () => { if (ui().collapsed.right) ui().toggleCollapsed('right'); ui().setRightTab(tab); };
const layersOpen = () => { left(); if (ui().layersCollapsed) ui().toggleLayersCollapsed(); };

const here = () => {
  const { project, selection } = useProjectStore.getState();
  return project.slides.find((s) => s.id === selection.slideId);
};
const pick = (find: (b: Block) => boolean) => {
  const slide = here();
  const layer = slide?.layers.find((l) => l.blocks.some(find));
  const block = layer?.blocks.find(find);
  if (layer && block) useProjectStore.getState().select({ layerId: layer.id, blockId: block.id, blockIds: [] });
  return block;
};
const typeInHeading = () => {
  const b = pick((x) => x.type === 'text');
  if (b) ui().setEditNewTextId(b.id);
};
const pickShape = () => { pick((x) => x.type === 'shape' && !textPropsOf(x)?.html) ?? pick((x) => x.type === 'shape'); };
const pickNewLayer = () => {
  const layer = here()?.layers.slice(1).pop();
  if (layer) useProjectStore.getState().select({ layerId: layer.id, blockId: null, blockIds: [] });
};
const pickQuestion = () => { pick((x) => x.type === 'multipleChoice'); right('inspect')(); };

// ---- the tutorials ----------------------------------------------------------

const BLANK: TutorialStep = {
  text: 'Start with an empty slide. Press Blank, under the last slide on the left.',
  targets: ['slides-blank', 'slides-blank-icon', 'rail-left'],
  done: newSlide,
  show: left
};

const quizProps = (b: Block) => b.props as { question?: string; choices?: unknown; correctChoiceIds?: unknown; feedbackCorrect?: string; feedbackIncorrect?: string; choiceFeedback?: unknown };

export const TUTORIALS: Tutorial[] = [
  {
    id: 'first-slide',
    title: 'Build your first slide',
    about: 'Pick a layout, type your own words, add a shape and play it.',
    blank: true,
    steps: [
      {
        text: 'Press Ready-made, under the last slide on the left, and pick Heading and text. You get a slide that is already laid out.',
        targets: ['slides-ready', 'slides-ready-icon', 'rail-left'], done: newSlide, show: left
      },
      {
        text: 'Double-click the heading on the slide and type your own. Click outside the box when you are done.',
        targets: ['stage'], done: changed(null, (b) => textPropsOf(b)?.html), wait: true, show: typeInHeading
      },
      {
        text: 'Now add a shape. They are on the Insert tab, along with pictures, video and everything else that goes on a slide.',
        targets: ['insert-shapes', 'tab-insert'], done: added('shape'), show: ribbon('insert')
      },
      {
        text: 'Drag the shape where you want it. With the shape selected, the arrow keys move it too, one pixel at a time.',
        targets: ['stage'], done: changed('shape', (b) => [b.x, b.y]), wait: true, show: pickShape
      },
      {
        text: 'Give it a different color. The Format tab has the settings for whatever is selected, and Fill is the first one for a shape.',
        targets: ['shape-fill', 'tab-format', 'stage'], done: changed('shape', (b) => (b.props as { fill?: string }).fill), wait: true,
        show: () => { pickShape(); ribbon('format')(); }
      },
      {
        text: 'See it the way a learner will. Open Preview, choose Preview this slide, and press Esc to come back.',
        targets: ['preview'], done: cameBack('preview')
      },
      {
        text: 'Midline saves in this browser as you work. For a copy you can back up or move to another computer, use Save in the File menu.',
        targets: ['file']
      }
    ],
    end: 'You built a slide. Keep it, or delete it with the trash can under its picture on the left.',
    next: 'click-to-reveal'
  },
  {
    id: 'click-to-reveal',
    title: 'Show something on a click',
    about: 'A button, a hidden layer, and the trigger that joins them.',
    blank: true,
    steps: [
      BLANK,
      {
        text: 'Add a Button from the Insert tab. This is what learners will click.',
        targets: ['insert-button', 'ribbon-more', 'tab-insert'], done: added('button'), show: ribbon('insert')
      },
      {
        text: 'Next, a place for the hidden part. Press the plus next to Layers, at the bottom left. A layer sits on top of the slide and stays out of sight until something shows it.',
        targets: ['layer-add', 'layers', 'rail-left'], done: (now, start) => (slideOf(now)?.layers.length ?? 0) > (slideOf(start)?.layers.length ?? 0), show: layersOpen
      },
      {
        text: 'Add Text from the Insert tab and type what learners should see. New things land on the selected layer, and that is the one you just made.',
        targets: ['insert-text', 'tab-insert'], done: (now) => !!slideOf(now)?.layers.slice(1).some((l) => l.blocks.length), wait: true,
        show: () => { pickNewLayer(); ribbon('insert')(); }
      },
      {
        text: 'Now join them. Open Triggers on the right, and press "Click → show layer". Midline picks your new layer for you.',
        targets: ['trigger-show-layer', 'rtab-triggers', 'trigger-add', 'rail-right'],
        done: (now) => { const s = slideOf(now); return !!s?.triggers.some((t) => t.event === 'onClick' && t.actions.some((a) => a.type === 'showLayer' && s.layers.slice(1).some((l) => l.id === a.layerId))); },
        show: right('triggers')
      },
      {
        text: 'Try it. Open Preview, choose Preview this slide, and click your button. Press Esc to come back.',
        targets: ['preview'], done: cameBack('preview')
      }
    ],
    end: 'Layers and triggers are behind most interactions in Midline. For a head start next time, Ready-made has Click to learn more and Pop-up with all of this set up.',
    next: 'quiz-question'
  },
  {
    id: 'quiz-question',
    title: 'Add a quiz question',
    about: 'Write a question, mark the right answer and say why.',
    blank: true,
    steps: [
      BLANK,
      {
        text: 'Press Quiz on the Insert tab. True/False, Match, Drag & Drop and the other question types are next to it.',
        targets: ['insert-quiz', 'ribbon-more', 'tab-insert'], done: added('multipleChoice'), show: ribbon('insert')
      },
      {
        text: 'Type your question in the Question box on the right.',
        targets: ['quiz-question', 'rtab-inspect', 'rail-right', 'stage'], done: changed('multipleChoice', (b) => quizProps(b).question), wait: true, show: pickQuestion
      },
      {
        text: 'Write the choices under it. The dot beside a choice marks it as the right answer.',
        targets: ['quiz-choices', 'rtab-inspect', 'rail-right', 'stage'], done: changed('multipleChoice', (b) => [quizProps(b).choices, quizProps(b).correctChoiceIds]), wait: true, show: pickQuestion
      },
      {
        text: 'Scroll down to the two Feedback boxes and write what learners see after they answer. Tell them why, not only whether they were right.',
        targets: ['quiz-feedback', 'quiz-choices', 'rtab-inspect', 'rail-right', 'stage'],
        done: changed('multipleChoice', (b) => [quizProps(b).feedbackCorrect, quizProps(b).feedbackIncorrect, quizProps(b).choiceFeedback]), wait: true, show: pickQuestion
      },
      {
        text: 'Open Preview, choose Preview this slide, and answer it wrong on purpose to read your feedback. Press Esc to come back.',
        targets: ['preview'], done: cameBack('preview')
      }
    ],
    end: 'Your question counts toward the course score. To show learners that score, put Results from the Insert tab on your last slide.',
    next: 'preview-publish'
  },
  {
    id: 'preview-publish',
    title: 'Check it and publish',
    about: 'Find problems, try it as a learner, and make the file for your LMS.',
    steps: [
      {
        text: 'Open the Report. It lists what to fix before anyone sees the course, and a problem with one sure answer has a Fix button. Close it when you have had a look.',
        targets: ['report'], done: cameBack('report')
      },
      {
        text: 'Open Preview and choose Preview project. This is the real player, so click through the way a learner would. Esc brings you back.',
        targets: ['preview'], done: cameBack('preview')
      },
      {
        text: 'Press Phone at the bottom right to see the slide on a phone, beside your work. It changes as you edit. Press Phone again to put it away.',
        targets: ['phone'], done: cameBack('phone')
      },
      {
        text: 'Press Publish. Choose SCORM 1.2 if the course is going in an LMS and nobody told you which format, or Web for a page that opens in any browser. The button at the bottom makes the file. Close the window when you are done.',
        targets: ['publish'], done: cameBack('publish')
      }
    ],
    end: 'Upload the file to your LMS and take the course there once yourself before you send it out.'
  },
  {
    id: 'open-storyline',
    title: 'Open a Storyline file',
    about: 'Bring in a .story, read what changed, and save it back.',
    steps: [
      {
        text: 'Opening a file replaces the course you have open now. To keep this one, choose Save in the File menu first.',
        targets: ['file']
      },
      {
        text: 'Choose Open Storyline in the File menu and pick a .story file. Midline reads it and leaves your original alone.',
        targets: ['file'], done: (now, start) => now.project.id !== start.project.id && !!now.project.storySource
      },
      {
        text: 'Midline lists anything it could not bring over exactly, slide by slide. Read it, then close the window.',
        targets: ['stage'], done: (now, _start, seen) => seen.report && !now.open.report
      },
      {
        text: 'Only the base layer of each slide shows at first, so a busy slide is easier to read. The eye beside a layer shows it on the canvas.',
        targets: ['layers', 'rail-left'], show: layersOpen
      },
      {
        text: 'To take it back to Storyline, choose Save as Storyline in the File menu. You get a new .story file and another list, this time of what was saved differently.',
        targets: ['file']
      }
    ],
    end: 'Open the saved file in Storyline and look through it before you rely on it.',
    next: 'from-storyline'
  },
  {
    id: 'from-storyline',
    title: 'Coming from Storyline?',
    about: 'Where Midline keeps the things you already know. Nothing to build.',
    steps: [
      { text: 'Scenes and slides are in the list on the left. The first button above it adds a scene.', targets: ['scene-add', 'rail-left'], show: left },
      { text: 'Story View is down here in the status bar.', targets: ['story-view'] },
      { text: 'Slide layers are under the slide list, not on the right. Press the bar to open them, with hide others, hide base and the rest.', targets: ['layers', 'rail-left'], show: layersOpen },
      { text: 'Triggers are on the right and work the same way: when, if, then. Variables have the tab beside them.', targets: ['rtab-triggers', 'rail-right'], show: right('triggers') },
      { text: 'For an object\'s states, select it, then open Effects in the Inspect tab.', targets: ['block-effects', 'rtab-inspect', 'rail-right'], show: () => { pick(() => true); right('inspect')(); } },
      { text: 'The timeline is at the bottom. A new slide starts without one, so press Add a timeline when you want to time things or add narration.', targets: ['timeline', 'rail-timeline'], show: () => { if (ui().collapsed.timeline) ui().toggleCollapsed('timeline'); } },
      { text: 'Slide masters and feedback masters are at the end of the slide list.', targets: ['masters', 'rail-left'], show: left },
      { text: 'Course holds the player settings, theme colors and fonts, resources, glossary and question banks.', targets: ['course'] },
      { text: 'The File menu opens .story and .quiz files, and saves back to .story.', targets: ['file'] },
      { text: 'Can\'t find something? Press Ctrl+K, or Cmd+K on a Mac, and type what Storyline calls it.', targets: ['search'] }
    ],
    end: 'That covers the main places. If you have a course to hand, open it next.',
    next: 'open-storyline'
  }
];

export const tutorialById = (id: string) => TUTORIALS.find((t) => t.id === id);
