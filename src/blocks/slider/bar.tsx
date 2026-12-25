import type { CSSProperties } from 'react';
import type { BlockState, SliderLook, SliderProps } from '../../schema/types';

// Storyline's own slider artwork: a round thumb (22 px across, its outline
// centered on the edge) on a 12 px track with round ends. Checked against
// Storyline's published player, which drew a slider with a 12 px outline
// as a 22 px circle and its track as a 291 x 12 rounded bar.
export const THUMB = 22;
export const TRACK = 12;

// The class and CSS variables that draw a slider with its own look, in its
// current state, with the Hover and Down looks as -hover and -down variables
// the CSS uses under the pointer. No look = the browser's slider in Midline's colors.
export function barLook(p: SliderProps, state: BlockState = 'normal'): { className: string; style: CSSProperties } {
  const l = p.look;
  if (!l) return { className: '', style: {} };
  const own = state === 'disabled' ? l.disabled : state === 'hover' ? l.hover : l.states?.[state];
  const base: SliderLook = { ...l, ...(own ?? {}) };
  // As for any object, a state it was put in wins over Hover.
  const hover: SliderLook = { ...base, ...(state === 'normal' ? l.hover ?? {} : {}) };
  const down: SliderLook = { ...hover, ...(state === 'normal' ? l.states?.down ?? {} : {}) };
  const vars: Record<string, string> = {};
  const put = (s: SliderLook, suffix: string) => {
    const tw = Math.max(0, s.thumbLineWidth ?? 0), kw = Math.max(0, s.trackLineWidth ?? 0);
    vars[`--thumb${suffix}`] = s.thumb ?? '#ffffff';
    vars[`--thumb-line${suffix}`] = s.thumbLine ?? 'transparent';
    vars[`--track${suffix}`] = s.track ?? '#d9ddd9';
    vars[`--track-line${suffix}`] = s.trackLine ?? 'transparent';
    if (!suffix) {
      vars['--thumb-lw'] = `${tw}px`;
      vars['--thumb-size'] = `${THUMB + tw}px`;
      vars['--track-lw'] = `${kw}px`;
      vars['--track-h'] = `${TRACK + kw}px`;
    }
  };
  put(base, '');
  put(hover, '-hover');
  put(down, '-down');
  if (l.thumbImage && /^data:image\//.test(l.thumbImage)) vars['--thumb-img'] = `url("${l.thumbImage.replace(/["\\\s<>]/g, (c) => encodeURIComponent(c))}")`;
  if (l.trackImage && /^data:image\//.test(l.trackImage)) vars['--track-img'] = `url("${l.trackImage.replace(/["\\\s<>]/g, (c) => encodeURIComponent(c))}")`;
  return { className: 'looked', style: vars as CSSProperties };
}
