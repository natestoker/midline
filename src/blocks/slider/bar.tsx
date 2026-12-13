import type { CSSProperties } from 'react';
import type { SliderProps } from '../../schema/types';

// Storyline's own slider artwork: a round thumb (22 px across, its outline
// centered on the edge) on a 12 px track with round ends. Checked against
// Storyline's published player, which drew a slider with a 12 px outline
// as a 22 px circle and its track as a 291 x 12 rounded bar.
export const THUMB = 22;
export const TRACK = 12;

// The class and CSS variables that draw a slider with its own look. No look
// = the browser's slider in Midline's colors.
export function barLook(p: SliderProps): { className: string; style: CSSProperties } {
  const l = p.look;
  if (!l) return { className: '', style: {} };
  const tw = Math.max(0, l.thumbLineWidth ?? 0), kw = Math.max(0, l.trackLineWidth ?? 0);
  const vars: Record<string, string> = {
    '--thumb': l.thumb ?? '#ffffff',
    '--thumb-line': l.thumbLine ?? 'transparent',
    '--thumb-lw': `${tw}px`,
    '--thumb-size': `${THUMB + tw}px`,
    '--track': l.track ?? '#d9ddd9',
    '--track-line': l.trackLine ?? 'transparent',
    '--track-lw': `${kw}px`,
    '--track-h': `${TRACK + kw}px`
  };
  return { className: 'looked', style: vars as CSSProperties };
}
