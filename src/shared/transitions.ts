import type { SlideTransition } from '../schema/types';

// Slide transitions in the order the pickers list them.
export const TRANSITION_OPTIONS: { value: SlideTransition; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'fade', label: 'Fade' },
  { value: 'morph', label: 'Morph (matching objects move)' },
  { value: 'blur', label: 'Dissolve (blur)' },
  { value: 'slide', label: 'Slide (subtle)' },
  { value: 'slideLeft', label: 'Slide from right' },
  { value: 'slideRight', label: 'Slide from left' },
  { value: 'slideUp', label: 'Slide up' },
  { value: 'slideDown', label: 'Slide down' },
  { value: 'wipeLeft', label: 'Wipe from right' },
  { value: 'wipeRight', label: 'Wipe from left' },
  { value: 'wipeUp', label: 'Wipe up' },
  { value: 'wipeDown', label: 'Wipe down' },
  { value: 'splitHorizontal', label: 'Split from the middle, sideways' },
  { value: 'splitVertical', label: 'Split from the middle, up and down' },
  { value: 'blinds', label: 'Blinds' },
  { value: 'clock', label: 'Clock' },
  { value: 'circle', label: 'Circle' },
  { value: 'box', label: 'Box' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'cover', label: 'Cover' },
  { value: 'newsflash', label: 'Newsflash' },
  { value: 'zoom', label: 'Zoom in' },
  { value: 'zoomOut', label: 'Zoom out' },
  { value: 'flip', label: 'Flip' },
  { value: 'pageFlip', label: 'Page flip' }
];

// How long each kind takes when the slide does not say, in seconds.
const PACE: Partial<Record<SlideTransition, number>> = {
  fade: 0.4, slide: 0.45, wipeLeft: 0.55, wipeRight: 0.55, wipeUp: 0.55, wipeDown: 0.55, splitHorizontal: 0.55, splitVertical: 0.55, box: 0.55, diamond: 0.6, newsflash: 0.6, circle: 0.6, zoom: 0.4, zoomOut: 0.4, flip: 0.55, clock: 0.7, blinds: 0.55, pageFlip: 0.7, morph: 0.6
};
export const transitionPace = (kind: SlideTransition): number => PACE[kind] ?? 0.5;
// A layer's transition, which has no pace of its own per kind.
export const LAYER_SECONDS = 0.5;
