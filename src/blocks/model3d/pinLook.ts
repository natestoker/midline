// The look of a 3D model's hotspot pins, set once for the whole model: colour,
// size, shape and what the pin shows. Shared by the editor's still, the live
// viewers, the player and the Storyline web object page, which all draw pins
// from the same CSS variables and classes.
import type { Model3dPinStyle } from '../../schema/types';
import { contrast, parseHex } from '../../shared/accent';

export const DEFAULT_PIN_COLOR = '#3ddc97';
const SIZES = { small: 20, medium: 26, large: 34 } as const;
const FONTS = { small: 10, medium: 12, large: 15 } as const;

const toHex = (c: number[]) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (c: [number, number, number], to: [number, number, number], t: number): [number, number, number] =>
  [c[0] + (to[0] - c[0]) * t, c[1] + (to[1] - c[1]) * t, c[2] + (to[2] - c[2]) * t];
const WHITE: [number, number, number] = [255, 255, 255];
const BLACK: [number, number, number] = [0, 0, 0];

export function pinColors(color: string | undefined) {
  const bg = parseHex(color ?? '') ?? (parseHex(DEFAULT_PIN_COLOR) as [number, number, number]);
  // Number or plus on the pin: whichever of near-black and white reads better.
  const ink: [number, number, number] = [5, 22, 15];
  const fg = contrast(bg, ink) >= contrast(bg, WHITE) ? ink : WHITE;
  // A pin already opened turns white with the colour as its text, darkened
  // until it reads on white (4.5:1).
  let seen = bg;
  for (let i = 0; i < 20 && contrast(seen, WHITE) < 4.5; i++) seen = mix(seen, BLACK, 0.08);
  // Hover: a little lighter, or a little darker for a very light colour.
  const hover = contrast(bg, WHITE) < 1.4 ? mix(bg, BLACK, 0.12) : mix(bg, WHITE, 0.22);
  return { bg: toHex(bg), fg: toHex(fg), seen: toHex(seen), hover: toHex(hover) };
}

// CSS variables for the element that holds the pins.
export function pinVars(s: Model3dPinStyle | undefined): Record<string, string> {
  const c = pinColors(s?.color);
  const size = s?.size ?? 'medium';
  const dot = s?.label === 'dot' || s?.label === 'name';
  const px = Math.round(SIZES[size] * (dot ? 0.62 : 1));
  return {
    '--pin-bg': c.bg,
    '--pin-fg': c.fg,
    '--pin-seen': c.seen,
    '--pin-hover': c.hover,
    '--pin-size': `${px}px`,
    '--pin-font': `${FONTS[size]}px`
  };
}

// Classes for each pin, next to m3d-pin (or the web object's pin).
export function pinClass(s: Model3dPinStyle | undefined): string {
  return `shape-${s?.shape ?? 'circle'} label-${s?.label ?? 'number'}${viewedMarks(s).check ? ' marks-viewed' : ''}`;
}

// Which signs of an opened hotspot learners get (Model3dPinStyle.viewed).
export function viewedMarks(s: Model3dPinStyle | undefined): { check: boolean; count: boolean } {
  const v = s?.viewed ?? 'both';
  return { check: v === 'both' || v === 'check', count: v === 'both' || v === 'count' };
}

// The count's words: "2 of 5 viewed", then "All 5 viewed".
export function viewedText(seen: number, total: number): string {
  return seen >= total ? `All ${total} viewed` : `${seen} of ${total} viewed`;
}

// The text inside a pin; '' for a dot or a pin with its name beside it.
export function pinText(s: Model3dPinStyle | undefined, index: number): string {
  const label = s?.label ?? 'number';
  return label === 'number' || label === 'numberName' ? String(index + 1) : label === 'plus' ? '+' : '';
}

export const showsName = (s: Model3dPinStyle | undefined) => s?.label === 'name' || s?.label === 'numberName';

// Where a hotspot's popup goes when it opens beside its pin: to the right of
// the pin, level with it, or to the left when there is no room, and always
// inside the model's area. pin = its centre and size; all in pixels.
export function placeBeside(
  pin: { x: number; y: number; size: number },
  box: { w: number; h: number },
  area: { w: number; h: number },
  gap = 10,
  margin = 8
): { left: number; top: number } {
  const half = pin.size / 2;
  let left = pin.x + half + gap;
  if (left + box.w > area.w - margin) left = pin.x - half - gap - box.w;
  left = Math.max(margin, Math.min(left, area.w - margin - box.w));
  const top = Math.max(margin, Math.min(pin.y - box.h / 2, area.h - margin - box.h));
  return { left: Math.round(left), top: Math.round(top) };
}
