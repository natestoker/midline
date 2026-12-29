// Course theme: Storyline's named theme colors and theme fonts.
//
// A color anywhere in a project can be a plain value ("#1f6feb") or a
// reference to a theme slot: "theme:accent1", or "theme:accent1/3" for the
// third tint or shade below it in the color menu (rows 1 to 5, top to
// bottom, the same rows Storyline saves as the ",06" to ",10" suffix).
// References are resolved to hex where the course is drawn (editor canvas,
// slide thumbnails, the player and so published HTML), so changing the
// theme recolors every object that uses it.
//
// Rich text keeps its references as CSS variables with the hex as fallback,
// "var(--mt-accent1-3, #8EB4E3)", because a contentEditable drops colors it
// can't parse. resolveThemeRefs refreshes the fallback.
//
// Fonts work the same way: a font family of "theme:heading" or "theme:body"
// follows the theme's heading or body font (see fontStack in fonts.ts).

import type { Project, ThemeColors, ThemeSlot } from '../schema/types';

export const THEME_SLOTS: readonly ThemeSlot[] = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];

export const THEME_SLOT_LABELS: Record<ThemeSlot, string> = {
  dk1: 'Text/Background - Dark 1',
  lt1: 'Text/Background - Light 1',
  dk2: 'Text/Background - Dark 2',
  lt2: 'Text/Background - Light 2',
  accent1: 'Accent 1',
  accent2: 'Accent 2',
  accent3: 'Accent 3',
  accent4: 'Accent 4',
  accent5: 'Accent 5',
  accent6: 'Accent 6',
  hlink: 'Hyperlink',
  folHlink: 'Followed hyperlink'
};
// Short names for the color menu and for describing a reference.
export const THEME_SLOT_SHORT: Record<ThemeSlot, string> = {
  dk1: 'Dark 1', lt1: 'Light 1', dk2: 'Dark 2', lt2: 'Light 2',
  accent1: 'Accent 1', accent2: 'Accent 2', accent3: 'Accent 3', accent4: 'Accent 4', accent5: 'Accent 5', accent6: 'Accent 6',
  hlink: 'Hyperlink', folHlink: 'Followed hyperlink'
};

// Storyline's stock "Office" theme, as a blank Storyline project saves it.
export const STORYLINE_THEME_COLORS: ThemeColors = {
  dk1: '#000000', lt1: '#FFFFFF', dk2: '#1F497D', lt2: '#EEECE1',
  accent1: '#4F81BD', accent2: '#C0504D', accent3: '#9BBB59', accent4: '#8064A2', accent5: '#4BACC6', accent6: '#F79646',
  hlink: '#0000FF', folHlink: '#800080'
};

export interface ThemePreset { id: string; name: string; colors: ThemeColors; fonts: { heading: string; body: string } }
export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'storyline', name: 'Storyline default', colors: STORYLINE_THEME_COLORS, fonts: { heading: 'Open Sans', body: 'Open Sans' }
  },
  {
    id: 'midline', name: 'Midline green',
    colors: { dk1: '#111412', lt1: '#FFFFFF', dk2: '#1C3A2E', lt2: '#EEF4F0', accent1: '#2F9E6E', accent2: '#1F6FEB', accent3: '#F2A93B', accent4: '#D9485F', accent5: '#7A5AF8', accent6: '#14B8A6', hlink: '#1F6FEB', folHlink: '#7A5AF8' },
    fonts: { heading: 'Montserrat', body: 'Open Sans' }
  },
  {
    id: 'corporate', name: 'Corporate blue',
    colors: { dk1: '#1A1A1A', lt1: '#FFFFFF', dk2: '#0B2545', lt2: '#EEF2F7', accent1: '#13315C', accent2: '#1E88E5', accent3: '#8DA9C4', accent4: '#F4A259', accent5: '#5C946E', accent6: '#BC4B51', hlink: '#1E88E5', folHlink: '#6A4C93' },
    fonts: { heading: 'Lato', body: 'Lato' }
  },
  {
    id: 'warm', name: 'Warm sunset',
    colors: { dk1: '#2B2118', lt1: '#FFFDF8', dk2: '#5A3A22', lt2: '#FBF1E6', accent1: '#E4572E', accent2: '#F3A712', accent3: '#A8C686', accent4: '#669BBC', accent5: '#8E5572', accent6: '#29335C', hlink: '#C1440E', folHlink: '#8E5572' },
    fonts: { heading: 'Merriweather', body: 'Nunito' }
  },
  {
    id: 'mono', name: 'Grayscale',
    colors: { dk1: '#000000', lt1: '#FFFFFF', dk2: '#3A3A3A', lt2: '#EDEDED', accent1: '#262626', accent2: '#595959', accent3: '#7F7F7F', accent4: '#A6A6A6', accent5: '#BFBFBF', accent6: '#D9D9D9', hlink: '#262626', folHlink: '#595959' },
    fonts: { heading: 'Roboto', body: 'Roboto' }
  }
];

type ThemeLike = Project['theme'] | undefined;

// Every slot's color. A project made before theme colors existed has only
// an accent (and maybe a brand palette): it gets Storyline's defaults with
// Accent 1 set to its accent, so the color menu still leads with it.
export function themeColorsOf(theme: ThemeLike): ThemeColors {
  if (theme?.colors) return { ...STORYLINE_THEME_COLORS, ...theme.colors };
  return theme?.accent && /^#[0-9a-f]{6}$/i.test(theme.accent) ? { ...STORYLINE_THEME_COLORS, accent1: theme.accent } : { ...STORYLINE_THEME_COLORS };
}

// ---------------------------------------------------------------- references
export interface ThemeColorRef { slot: ThemeSlot; row: number }
const SLOT_SET = new Set<string>(THEME_SLOTS);
const REF_RE = /^theme:([A-Za-z0-9]+)(?:\/([0-5]))?$/;

export function isThemeSlot(s: string): s is ThemeSlot { return SLOT_SET.has(s); }

export function parseThemeRef(v: unknown): ThemeColorRef | null {
  if (typeof v !== 'string' || !v.startsWith('theme:')) return null;
  const m = REF_RE.exec(v.trim());
  if (!m || !isThemeSlot(m[1])) return null;
  return { slot: m[1], row: m[2] ? Number(m[2]) : 0 };
}
export const themeRef = (slot: ThemeSlot, row = 0): string => (row ? `theme:${slot}/${row}` : `theme:${slot}`);
export const isThemeRef = (v: unknown): boolean => parseThemeRef(v) !== null;

// ---------------------------------------------------------------- color math
function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (rgb: number[]) => '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb(h: number, s: number, l: number): number[] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

// The five tints and shades under a theme color in the color menu, top to
// bottom, as Office and Storyline pick them from the color's lightness:
// positive = lighter by that fraction, negative = darker.
export function variantSteps(hex: string): number[] {
  const l = rgbToHsl(hexToRgb(hex))[2];
  if (l <= 0.001) return [0.5, 0.35, 0.25, 0.15, 0.05];
  if (l >= 0.999) return [-0.05, -0.15, -0.25, -0.35, -0.5];
  if (l < 0.2) return [0.9, 0.75, 0.5, 0.25, 0.1];
  if (l > 0.8) return [-0.1, -0.25, -0.5, -0.75, -0.9];
  return [0.8, 0.6, 0.4, -0.25, -0.5];
}
export function variantHex(hex: string, row: number): string {
  if (!row) return toHex(hexToRgb(hex));
  const step = variantSteps(hex)[row - 1] ?? 0;
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  const nl = step > 0 ? l + (1 - l) * step : l * (1 + step);
  return toHex(hslToRgb(h, s, nl));
}
export function describeVariant(hex: string, row: number): string {
  if (!row) return '';
  const step = variantSteps(hex)[row - 1] ?? 0;
  return `${step > 0 ? 'Lighter' : 'Darker'} ${Math.round(Math.abs(step) * 100)}%`;
}

// "Accent 1, Lighter 40%".
export function describeThemeRef(ref: ThemeColorRef, theme: ThemeLike): string {
  const v = describeVariant(themeColorsOf(theme)[ref.slot], ref.row);
  return v ? `${THEME_SLOT_SHORT[ref.slot]}, ${v}` : THEME_SLOT_SHORT[ref.slot];
}

export function refHex(ref: ThemeColorRef, theme: ThemeLike, colors = themeColorsOf(theme)): string {
  return variantHex(colors[ref.slot], ref.row);
}

// A color value as something CSS and the color math can use: a reference
// becomes its hex under the theme; anything else is returned as is.
export function resolveColor<T>(v: T, theme: ThemeLike): T | string {
  const ref = parseThemeRef(v);
  return ref ? refHex(ref, theme) : v;
}

// Rich text form of a reference: a CSS variable with the hex as fallback.
export function themeCssColor(ref: ThemeColorRef, theme: ThemeLike): string {
  return `var(--mt-${ref.slot}${ref.row ? `-${ref.row}` : ''}, ${refHex(ref, theme)})`;
}
const CSS_REF_RE = /var\(--mt-([A-Za-z0-9]+?)(?:-([1-5]))?,\s*#[0-9A-Fa-f]{6}\)/g;
export function cssRefOf(css: string): ThemeColorRef | null {
  const m = /var\(--mt-([A-Za-z0-9]+?)(?:-([1-5]))?\s*,/.exec(css);
  return m && isThemeSlot(m[1]) ? { slot: m[1], row: m[2] ? Number(m[2]) : 0 } : null;
}

// ---------------------------------------------------------------- resolving
// A copy of `value` with every theme reference turned into hex (and every
// rich-text fallback refreshed). Unchanged parts are returned as they are,
// so a block with no references comes back as the same object. Results are
// cached per object for the current theme, which keeps renders cheap and
// keeps zustand selectors stable.
// The last few themes keep their results: course covers and earlier versions
// put other themes on screen beside the open course's.
const caches = new Map<string, WeakMap<object, unknown>>();
let cache = new WeakMap<object, unknown>();

function themeSig(colors: ThemeColors): string { return THEME_SLOTS.map((s) => colors[s]).join(','); }

export function resolveThemeRefs<T>(value: T, theme: ThemeLike): T {
  const colors = themeColorsOf(theme);
  const sig = themeSig(colors);
  cache = caches.get(sig) ?? new WeakMap();
  caches.delete(sig);
  caches.set(sig, cache);
  if (caches.size > 24) caches.delete(caches.keys().next().value!);
  return walk(value, colors) as T;
}

function walkString(s: string, colors: ThemeColors): string {
  if (s.startsWith('theme:')) {
    const ref = parseThemeRef(s);
    return ref ? variantHex(colors[ref.slot], ref.row) : s;
  }
  if (s.includes('--mt-')) {
    return s.replace(CSS_REF_RE, (all, slot: string, row?: string) =>
      isThemeSlot(slot) ? `var(--mt-${slot}${row ? `-${row}` : ''}, ${variantHex(colors[slot], row ? Number(row) : 0)})` : all);
  }
  return s;
}

function walk(v: unknown, colors: ThemeColors): unknown {
  if (typeof v === 'string') return walkString(v, colors);
  if (!v || typeof v !== 'object') return v;
  const hit = cache.get(v as object);
  if (hit !== undefined) return hit;
  let out: unknown = v;
  if (Array.isArray(v)) {
    let copy: unknown[] | null = null;
    for (let i = 0; i < v.length; i++) {
      const r = walk(v[i], colors);
      if (r !== v[i]) { copy = copy ?? v.slice(); copy[i] = r; }
    }
    if (copy) out = copy;
  } else {
    let copy: Record<string, unknown> | null = null;
    for (const k of Object.keys(v as object)) {
      const cur = (v as Record<string, unknown>)[k];
      // Media and data URLs never hold a reference; skip the long strings.
      if (typeof cur === 'string' && cur.length > 4096 && cur.startsWith('data:')) continue;
      const r = walk(cur, colors);
      if (r !== cur) { copy = copy ?? { ...(v as Record<string, unknown>) }; copy[k] = r; }
    }
    if (copy) out = copy;
  }
  cache.set(v as object, out);
  return out;
}

// Does any part of this project use a theme color by reference?
export function usesThemeRefs(value: unknown): boolean {
  if (typeof value === 'string') return value.startsWith('theme:') ? isThemeRef(value) : value.includes('--mt-');
  if (!value || typeof value !== 'object') return false;
  return Object.values(value as object).some(usesThemeRefs);
}

// ---------------------------------------------------------------- fonts
export const THEME_HEADING_FONT = 'theme:heading';
export const THEME_BODY_FONT = 'theme:body';
export const isThemeFont = (f: unknown): f is string => f === THEME_HEADING_FONT || f === THEME_BODY_FONT;
// The family a theme font reference stands for (Storyline's default, Open
// Sans, when the theme has none). Plain families come back unchanged.
export function realFont(f: string, theme: ThemeLike): string {
  if (f === THEME_HEADING_FONT) return theme?.fonts?.heading || theme?.fonts?.body || 'Open Sans';
  if (f === THEME_BODY_FONT) return theme?.fonts?.body || 'Open Sans';
  return f;
}

// The two entries Storyline puts at the top of its font list.
export function themeFontOptions(theme: ThemeLike): { value: string; label: string }[] {
  return [
    { value: THEME_HEADING_FONT, label: `Heading font (${realFont(THEME_HEADING_FONT, theme)})` },
    { value: THEME_BODY_FONT, label: `Body font (${realFont(THEME_BODY_FONT, theme)})` }
  ];
}
