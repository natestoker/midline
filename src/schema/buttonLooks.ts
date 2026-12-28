import type { Block, ButtonProps, Project, StateStyle } from './types';
import { resolveColor } from '../shared/theme';

// A button with no looks of its own for Hover, Down or Disabled gets these,
// in Midline's player and in a saved Storyline file alike. Storyline's own
// buttons come with those states; Midline's had none, so a saved button
// never changed under the mouse (Nathan, Dec 2026).

const DEFAULT_FILL = '#3ddc97';

// The colour text has when it has none of its own (.text-block in
// styles.css). The colour fields show this, not a guess.
export const TEXT_DEFAULT_COLOR = '#1c211d';
// What new text starts as on a dark slide, so it can be read at once.
export const TEXT_ON_DARK = '#f2f5f9';

function rgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Mixes a colour toward another: amount 0 keeps it, 1 is the other colour.
export function mixHex(hex: string, toward: string, amount: number): string {
  const a = rgb(hex); const b = rgb(toward);
  if (!a || !b) return hex;
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * amount));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// Black or white text depending on the fill's perceived luminance.
export function autoContrast(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#111412';
  const n = parseInt(m[1], 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 140 ? '#111412' : '#ffffff';
}

export const isDarkHex = (hex: string) => lum(hex) < 110;
const lum = (hex: string) => { const c = rgb(hex); return c ? 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] : 128; };

export function defaultButtonLooks(props: ButtonProps, accent?: string): { hover: StateStyle; down: StateStyle; disabled: StateStyle } {
  const fill = props.fill ?? accent ?? DEFAULT_FILL;
  const solid = props.variant === 'solid';
  // A dark fill lightens on hover; a light one darkens, so the change shows.
  const dark = lum(fill) < 110;
  if (solid) {
    return {
      hover: { fill: dark ? mixHex(fill, '#ffffff', 0.18) : mixHex(fill, '#000000', 0.12), borderColor: dark ? mixHex(fill, '#ffffff', 0.18) : mixHex(fill, '#000000', 0.12) },
      down: { fill: mixHex(fill, '#000000', 0.25), borderColor: mixHex(fill, '#000000', 0.25) },
      disabled: { fill: mixHex(fill, '#c8cdca', 0.7), borderColor: mixHex(fill, '#c8cdca', 0.7), textColor: '#5f6662' }
    };
  }
  // An outline button: its colour is the border and the words.
  return {
    hover: { fill: dark ? mixHex(fill, '#ffffff', 0.25) : mixHex(fill, '#000000', 0.2) },
    down: { fill: mixHex(fill, '#000000', 0.38) },
    disabled: { fill: mixHex(fill, '#c8cdca', 0.75) }
  };
}

// The block's state looks with the defaults under them. Only buttons get
// defaults; a look the author set always wins.
// theme: a fill that is a theme color reference is read as its color.
export function buttonStateStyles(block: Block, accent?: string, theme?: Project['theme']): Block['stateStyles'] {
  if (block.type !== 'button' || (block.props as ButtonProps).control) return block.stateStyles;
  const props = block.props as ButtonProps;
  const d = defaultButtonLooks(props.fill ? { ...props, fill: String(resolveColor(props.fill, theme)) } : props, accent);
  const own = block.stateStyles ?? {};
  return { ...own, hover: own.hover ?? d.hover, down: own.down ?? d.down, disabled: own.disabled ?? d.disabled };
}
