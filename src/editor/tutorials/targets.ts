import type { RibbonTab, RightTab } from '../../state/uiStore';

// Names for the controls the tutorials point at. A control carries its name
// with {...tut('publish')}, which puts data-tut="publish" on it, so a tutorial
// never depends on a label, a class or a place in the layout. Move or restyle
// a control freely, but keep its name on it. tests/tutorials.test.ts fails when
// a tutorial points at a name that no control carries.
export type TutTarget =
  | `tab-${RibbonTab}` | `rtab-${RightTab}`
  | 'slides-blank' | 'slides-blank-icon' | 'slides-ready' | 'slides-ready-icon' | 'scene-add' | 'masters'
  | 'layers' | 'layer-add' | 'stage' | 'timeline' | 'ribbon-more'
  | 'rail-left' | 'rail-right' | 'rail-timeline'
  | 'insert-text' | 'insert-shapes' | 'insert-button' | 'insert-quiz' | 'shape-fill'
  | 'trigger-show-layer' | 'trigger-add'
  | 'quiz-question' | 'quiz-choices' | 'quiz-feedback'
  | 'block-effects'
  | 'report' | 'search' | 'help' | 'course' | 'file' | 'preview' | 'publish' | 'story-view' | 'phone';

export const tut = (name: TutTarget) => ({ 'data-tut': name });
