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
