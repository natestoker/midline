import { createContext } from 'react';
import type { Slide } from '../schema/types';

// Every Execute JavaScript on a slide that can run: triggers turned off do
// not count.
export const scriptsOn = (slide: Slide): string[] =>
  slide.triggers.filter((t) => t.enabled !== false).flatMap((t) => t.actions.flatMap((a) => (a.type === 'executeJs' ? [a.code] : [])));

// Is the slide drawn the way Storyline publishes one? Only for slides with a
// script that finds objects by their Storyline id: it may also read the
// object's place out of its transform, or its color off its <path>.
export const StoryPage = createContext(false);
