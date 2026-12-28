import type { Block, GlowSpec, Project, ShadowSpec, ShapeProps, Slide, TextProps, ThemeColors, ThemeSlot } from '../schema/types';
import { createBlock } from '../schema/factory';
import { contrast, parseHex } from './accent';
import { GOOGLE_FONTS } from './fonts';
import { ring } from './slideIdeas';
import { DRAWN, type Measure } from './slideDesigns';
import { textPropsOf } from './shapeText';
import { THEME_BODY_FONT, THEME_HEADING_FONT, THEME_SLOTS, cssRefOf, parseThemeRef, refHex, resolveThemeRefs, themeColorsOf, themeCssColor, themeRef, variantHex } from './theme';

// Design looks: colors, two fonts, a way to draw panels, and a little artwork.
//
// A look goes on one slide or on the whole course. On the whole course it
// becomes the course theme, so every object that uses a theme color follows
// it. On one slide the colors are written into that slide, and the rest of the
// course keeps its theme.
//
// restyle() puts a look on a slide as it is: nothing moves. Colors that are
// not theme colors are matched to the nearest one, and words that would be
// hard to read on their new background get a color that isn't.

// How a design draws its panels. art: the look's own shapes, on a 1280 by 720
// slide, behind everything else.
export interface DesignStyle {
  radius?: number;
  border?: { width: number; color: string };
  shadow?: ShadowSpec;
  glow?: GlowSpec;
  art?: () => Block[];
}
export interface Look { id: string; name: string; colors: ThemeColors; fonts: { heading: string; body: string }; style: DesignStyle }

type Theme = Project['theme'];

const art = (kind: ShapeProps['kind'], x: number, y: number, w: number, h: number, fill: string, props: Partial<ShapeProps> = {}, more: Partial<Block> = {}): Block => {
  const b = createBlock('shape', x, y);
  return { ...b, name: 'Artwork', role: 'art', w, h, aria: 'exclude', props: { ...(b.props as ShapeProps), kind, fill, borderColor: fill, borderWidth: 0, cornerRadius: 0, ...props }, ...more };
};
// Many small dots in one shape, getting smaller from one corner.
const dots = (x: number, y: number, size: number, fill: string, turn: boolean): Block => {
  const all = [];
  for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
    const far = turn ? (6 - r + 6 - c) / 12 : (r + c) / 12;
    if (far > 0.62) continue;
    const s = 5.2 * (1 - far * 1.2);
    all.push(ring(7 + c * 14.3, 7 + r * 14.3, s, s));
  }
  return art('rectangle', x, y, size, size, fill, { nodes: all[0], rings: all.slice(1) });
};
const line = (x: number, y: number, w: number, h: number, color: string, width: number, points: string): Block =>
  art('rectangle', x, y, w, h, color, { isLine: true, points, borderColor: color, borderWidth: width });

export const LOOKS: readonly Look[] = [
  {
    id: 'comic', name: 'Comic',
    colors: { dk1: '#14110F', lt1: '#FFFFFF', dk2: '#1B2A6B', lt2: '#FFF1B8', accent1: '#FFD400', accent2: '#E8352E', accent3: '#1FA3E0', accent4: '#F26CA7', accent5: '#33B249', accent6: '#FF8A00', hlink: '#1B4FD8', folHlink: '#7A3FB0' },
    fonts: { heading: 'Bangers', body: 'Comic Neue' },
    style: {
      radius: 4, border: { width: 4, color: themeRef('dk1') }, shadow: { color: '#14110F', opacity: 1, blur: 0, distance: 9, angle: 45 },
      art: () => [dots(-60, -60, 170, themeRef('accent1'), false), dots(1080, 500, 220, themeRef('accent2'), true)]
    }
  },
  {
    id: 'chalkboard', name: 'Chalkboard',
    colors: { dk1: '#F6F3E8', lt1: '#24382F', dk2: '#F2D16B', lt2: '#30493D', accent1: '#F2D16B', accent2: '#F2A488', accent3: '#9AD0EC', accent4: '#F4B6D2', accent5: '#B7DD9B', accent6: '#FFFFFF', hlink: '#9AD0EC', folHlink: '#F4B6D2' },
    fonts: { heading: 'Patrick Hand', body: 'Patrick Hand' },
    style: {
      radius: 10, border: { width: 2, color: themeRef('dk1') },
      art: () => [
        art('rectangle', 0, 706, 1280, 14, '#9A6B3F'),
        art('roundedRectangle', 1090, 698, 58, 9, themeRef('dk1'), { cornerRadius: 4 }), art('roundedRectangle', 1160, 698, 34, 9, themeRef('accent1'), { cornerRadius: 4 })
      ]
    }
  },
  {
    id: 'blueprint', name: 'Blueprint',
    colors: { dk1: '#F2F8FF', lt1: '#123C73', dk2: '#0A2549', lt2: '#1B4C8C', accent1: '#7FD6FF', accent2: '#FFC857', accent3: '#9BE8C8', accent4: '#FF9E9E', accent5: '#C7B8FF', accent6: '#FFFFFF', hlink: '#7FD6FF', folHlink: '#C7B8FF' },
    fonts: { heading: 'Space Mono', body: 'Open Sans' },
    style: {
      radius: 0, border: { width: 2, color: themeRef('accent1') },
      art: () => {
        const box = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
        const grid = [...Array.from({ length: 15 }, (_, i) => box((i + 1) * 6.25 - 0.05, 0, (i + 1) * 6.25 + 0.05, 100)), ...Array.from({ length: 8 }, (_, i) => box(0, (i + 1) * 11.11 - 0.09, 100, (i + 1) * 11.11 + 0.09))];
        return [
          // Two sets of bars, so the places where they cross are filled too.
          art('rectangle', 0, 0, 1280, 720, themeRef('lt2'), { nodes: grid[0], rings: grid.slice(1, 15) }),
          art('rectangle', 0, 0, 1280, 720, themeRef('lt2'), { nodes: grid[15], rings: grid.slice(16) }),
          art('rectangle', 20, 20, 1240, 680, themeRef('accent1'), { noFill: true, borderColor: themeRef('accent1'), borderWidth: 2 })
        ];
      }
    }
  },
  {
    id: 'neon', name: 'Neon night',
    colors: { dk1: '#F5F2FF', lt1: '#130F26', dk2: '#2B1055', lt2: '#221A42', accent1: '#FF4FD8', accent2: '#2DE2E6', accent3: '#F9F871', accent4: '#FF6C6C', accent5: '#8C7BFF', accent6: '#5CFFB0', hlink: '#2DE2E6', folHlink: '#8C7BFF' },
    fonts: { heading: 'Bebas Neue', body: 'Poppins' },
    style: {
      radius: 14, border: { width: 2, color: themeRef('accent2') }, glow: { color: '#2DE2E6', opacity: 0.35, size: 12 },
      art: () => [
        art('ellipse', 1060, -140, 360, 360, themeRef('lt2')),
        line(0, 700, 1280, 1, themeRef('accent1'), 3, '0,0 100,0'), line(0, 710, 1280, 1, themeRef('accent2'), 3, '0,0 100,0')
      ]
    }
  },
  {
    id: 'shapes', name: 'Bold shapes',
    colors: { dk1: '#1D1D1B', lt1: '#F6EFE0', dk2: '#1E3F8A', lt2: '#EADFC6', accent1: '#D8322A', accent2: '#1E3F8A', accent3: '#F2B21B', accent4: '#1D1D1B', accent5: '#4E8F7C', accent6: '#E98A5B', hlink: '#1E3F8A', folHlink: '#7A2E6B' },
    fonts: { heading: 'Josefin Sans', body: 'Work Sans' },
    style: {
      radius: 0,
      art: () => [
        art('ellipse', 1190, -90, 180, 180, themeRef('accent1')), art('rectangle', 1100, 0, 60, 60, themeRef('accent2')),
        art('triangle', 0, 640, 80, 80, themeRef('accent3')), art('rectangle', 80, 690, 80, 30, themeRef('accent2'))
      ]
    }
  },
  {
    id: 'soft', name: 'Soft pastel',
    colors: { dk1: '#3A3350', lt1: '#FFFBFE', dk2: '#5B4B8A', lt2: '#EFE7FB', accent1: '#7B5EA7', accent2: '#F29CB7', accent3: '#F7C873', accent4: '#7FC8A9', accent5: '#8DB7F2', accent6: '#F2A07B', hlink: '#5B4B8A', folHlink: '#A05B86' },
    fonts: { heading: 'Fredoka', body: 'Nunito' },
    style: {
      radius: 26, shadow: { color: '#5B4B8A', opacity: 0.18, blur: 22, distance: 8, angle: 90 },
      art: () => [art('ellipse', -120, 560, 320, 320, themeRef('accent2', 1)), art('ellipse', 1090, -150, 330, 330, themeRef('accent3', 1)), art('ellipse', 1160, 590, 210, 210, themeRef('accent5', 1))]
    }
  },
  {
    id: 'press', name: 'Newspaper',
    colors: { dk1: '#201C18', lt1: '#FAF5EA', dk2: '#3B332B', lt2: '#EFE6D3', accent1: '#A63A1E', accent2: '#2F4B4E', accent3: '#C79A3B', accent4: '#7B5B6B', accent5: '#5E7A52', accent6: '#8A8175', hlink: '#A63A1E', folHlink: '#7B5B6B' },
    fonts: { heading: 'Playfair Display', body: 'Lora' },
    style: {
      radius: 0, border: { width: 1, color: themeRef('dk1') },
      art: () => [art('rectangle', 40, 22, 1200, 5, themeRef('dk1')), art('rectangle', 40, 31, 1200, 1, themeRef('dk1')), art('rectangle', 40, 696, 1200, 1, themeRef('dk1'))]
    }
  },
  {
    id: 'swiss', name: 'Swiss poster',
    colors: { dk1: '#0E0E0E', lt1: '#FFFFFF', dk2: '#0E0E0E', lt2: '#EFEFEF', accent1: '#E30613', accent2: '#0E0E0E', accent3: '#8C8C8C', accent4: '#0057B8', accent5: '#F5B700', accent6: '#5A5A5A', hlink: '#E30613', folHlink: '#5A5A5A' },
    fonts: { heading: 'Archivo Black', body: 'Inter' },
    style: { radius: 0, art: () => [art('rectangle', 0, 0, 24, 720, themeRef('accent1')), art('rectangle', 1204, 40, 36, 36, themeRef('accent1'))] }
  }
];

export const lookById = (id: string | undefined): Look | undefined => LOOKS.find((l) => l.id === id);
// The look the whole course is in, until its theme colors are changed.
export const courseLook = (theme: Theme): Look | undefined => {
  const l = lookById(theme?.look);
  return l && theme?.colors && Object.entries(l.colors).every(([k, v]) => String(theme.colors![k as keyof typeof theme.colors]).toLowerCase() === v.toLowerCase()) ? l : undefined;
};
export const lookTheme = (l: Look, was?: Theme): NonNullable<Theme> => ({ ...was, accent: l.colors.accent1.toLowerCase(), colors: { ...l.colors }, name: l.name, look: l.id, fonts: { ...l.fonts } });
export const lookFonts = (l: Look): string[] => [l.fonts.heading, l.fonts.body].filter((f) => GOOGLE_FONTS.some((g) => g.family === f));

// The look's artwork at the size of this slide.
export function artFor(style: DesignStyle | undefined, slide: { width: number; height: number }): Block[] {
  const sx = slide.width / 1280, sy = slide.height / 720, s = Math.min(sx, sy);
  return (style?.art?.() ?? []).map((b) => {
    const p = b.props as ShapeProps;
    // Circles stay round; whatever sits on an edge stays on it.
    const w = b.w >= 1200 ? b.w * sx : b.w * s, h = b.h >= 600 ? b.h * sy : b.h * s;
    const at = (v: number, size: number, max: number, k: number, now: number) => (v + size / 2 > max / 2 ? max * k - (max - v - size) * s - now : v * s);
    return { ...b, x: Math.round(b.w >= 1200 ? b.x * sx : at(b.x, b.w, 1280, sx, w)), y: Math.round(b.h >= 600 ? b.y * sy : at(b.y, b.h, 720, sy, h)), w: Math.round(w) || 1, h: Math.round(h) || 1, props: { ...p, cornerRadius: p.cornerRadius * s } };
  });
}

// ---------------------------------------------------------------- colors

const rgb = (c: string) => parseHex(c) ?? [0, 0, 0];
function hsl(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}

const ACCENTS: ThemeSlot[] = ['accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];

// Turns the plain colors of a slide into theme colors. `from`: the colors it
// was made with. Colors it hasn't got take the accents in the order they are
// seen, so two colors that were different stay different.
function matcher(from: ThemeColors): (hex: string, ink: boolean) => string {
  const exact = new Map<string, string>();
  for (const slot of [...THEME_SLOTS].reverse()) for (let row = 5; row >= 0; row--) exact.set(variantHex(from[slot], row).toLowerCase(), themeRef(slot, row));
  for (const slot of [...THEME_SLOTS].reverse()) exact.set(from[slot].toLowerCase(), themeRef(slot));
  const hues: { h: number; slot: ThemeSlot }[] = [];
  return (hex, ink) => {
    const key = hex.toLowerCase();
    const hit = exact.get(key);
    if (hit) return hit;
    const [h, s, l] = hsl(key);
    const chroma = s * (1 - Math.abs(2 * l - 1));
    if (chroma < 0.09) return ink ? (l > 0.6 ? themeRef('lt1') : themeRef('dk1')) : l > 0.97 ? themeRef('lt1') : l > 0.75 ? themeRef('lt2') : l < 0.35 ? themeRef('dk2') : themeRef('lt2', 2);
    const away = (a: number) => Math.min(Math.abs(a - h), 360 - Math.abs(a - h));
    let near = hues.find((x) => away(x.h) < 24);
    if (!near) { near = { h, slot: ACCENTS[hues.length % 6] }; hues.push(near); }
    if (ink) return themeRef(near.slot);
    return l > 0.85 ? themeRef(near.slot, 1) : l < 0.2 ? themeRef('dk2') : themeRef(near.slot);
  };
}

const RECOLOR = new Set(['text', 'shape', 'button', 'progress', 'varDisplay', 'table', 'flashcards', 'marker', 'group']);
const COLOR_KEY = /^(fill|color|borderColor|textColor|accent|headerFill|stripeFill)$/;
const INK_KEY = /^(color|textColor)$/;
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

// ---------------------------------------------------------------- restyle

export function restyle(slide: Slide, from: Theme, theme: Theme, style: DesignStyle | undefined, measure?: Measure): Slide {
  const match = matcher(themeColorsOf(from));
  const real = (c: string) => { const r = parseThemeRef(c); return r ? refHex(r, theme) : c; };
  const s = Math.min(slide.width / 1280, slide.height / 720);

  const recolor = (v: unknown, key = ''): unknown => {
    if (typeof v === 'string') return COLOR_KEY.test(key) && HEX.test(v) ? match(v.slice(0, 7), INK_KEY.test(key)) : v;
    if (Array.isArray(v)) return v.map((x) => recolor(x));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, recolor(x, k)]));
    return v;
  };

  const bg = slide.background;
  const photo = bg?.type === 'image';
  const background: Slide['background'] = photo ? bg
    : bg?.type === 'gradient' ? { ...bg, ...(bg.from ? { from: match(bg.from, false) } : {}), ...(bg.to ? { to: match(bg.to, false) } : {}) }
      : { type: 'color', color: bg?.color && HEX.test(bg.color) ? match(bg.color.slice(0, 7), false) : bg?.color || themeRef('lt1') };
  const ground = photo ? null : background?.type === 'gradient' ? background.from ?? null : background?.color ?? null;

  const big = (b: Block, p: TextProps) => /^\s*<h[12]\b/i.test(p.html) || p.fontSize >= 28 * s;

  const block = (b: Block): Block => {
    if (!RECOLOR.has(b.type)) return b;
    const next: Block = { ...b, props: recolor(b.props) as Block['props'], ...(b.stateStyles ? { stateStyles: recolor(b.stateStyles) as Block['stateStyles'] } : {}) };
    const face = (p: TextProps): TextProps => ({ ...p, fontFamily: big(b, p) ? THEME_HEADING_FONT : THEME_BODY_FONT, color: p.color ?? themeRef('dk1'), html: inline(p.html) });
    if (b.type === 'text') next.props = face(next.props as TextProps);
    if (b.type === 'button') next.props = { ...next.props, fontFamily: THEME_HEADING_FONT } as Block['props'];
    if (b.type === 'shape') {
      const p = next.props as ShapeProps;
      if (p.text) p.text = face(p.text);
      // Panels take the look's corners, outline and shadow.
      const panel = style && ['rectangle', 'roundedRectangle'].includes(p.kind) && !p.nodes && !p.points && !p.isLine && !p.noFill && b.w > 120 * s && b.h > 60 * s
        && b.x > 0 && b.y > 0 && b.x + b.w < slide.width && b.y + b.h < slide.height;
      if (panel) {
        const radius = (style.radius ?? 0) * s;
        next.props = { ...p, kind: radius ? 'roundedRectangle' : 'rectangle', cornerRadius: radius, borderWidth: style.border?.width ?? 0, borderColor: style.border?.color ?? p.fill } as ShapeProps;
        delete next.shadow; delete next.glow;
        if (style.shadow) next.shadow = { ...style.shadow };
        if (style.glow) next.glow = { ...style.glow };
      }
    }
    if (b.type === 'group') next.props = { ...b.props, blocks: (b.props as { blocks: Block[] }).blocks.map(block) } as Block['props'];
    return next;
  };

  // Colors typed into the words. The fonts go, so the look's own show.
  const inline = (html: string) => html.replace(/\sstyle="([^"]*)"/gi, (_m, css: string) => {
    const kept = css.replace(/&quot;/g, "'").split(';').filter((d) => d.trim() && !/^\s*font-family\s*:/i.test(d)).map((d) => {
      const m = /^\s*color\s*:\s*(.+)$/i.exec(d);
      if (!m) return d;
      const r = cssRefOf(m[1]) ?? parseThemeRef(match(cssHex(m[1]) ?? '#000000', true));
      return r ? `color: ${themeCssColor(r, theme)}` : d;
    }).join(';');
    return kept ? ` style="${kept}"` : '';
  });

  const layers = slide.layers.map((l, li) => {
    const kept = l.blocks.filter((b) => b.role !== 'art');
    const blocks = kept.map(block);
    // What each text sits on: the nearest filled shape under it, else the slide.
    blocks.forEach((b, i) => {
      const fix = (p: TextProps, under: string | null): TextProps => {
        if (!under || !parseHex(real(under))) return p;
        const need = p.fontSize >= 24 * s ? 3 : 4.5;
        const on = (c: string) => contrast(rgb(real(c)), rgb(real(under)));
        const best = on(themeRef('dk1')) >= on(themeRef('lt1')) ? themeRef('dk1') : themeRef('lt1');
        const color = p.color && on(p.color) >= need ? p.color : best;
        const html = p.html.replace(/color: (var\([^)]*\))/g, (all, c: string) => { const r = cssRefOf(c); return !r || contrast(rgb(refHex(r, theme)), rgb(real(under))) >= need ? all : 'color: inherit'; });
        return { ...p, color, html };
      };
      if (b.type === 'button') {
        const p = b.props as { fill?: string; textColor?: string; variant?: string; control?: string };
        const fill = p.control || p.variant === 'outline' ? behind(blocks, i, b, li, slide, ground) : p.fill ?? themeRef('accent1');
        if (!fill) return;
        const on = (c: string) => contrast(rgb(real(c)), rgb(real(fill)));
        const best = on(themeRef('dk1')) >= on(themeRef('lt1')) ? themeRef('dk1') : themeRef('lt1');
        const textColor = p.textColor && on(p.textColor) >= 4.5 ? p.textColor : p.variant === 'outline' && p.fill && on(p.fill) >= 4.5 ? p.fill : best;
        blocks[i] = { ...b, props: { ...b.props, ...(p.fill ? {} : p.control ? {} : { fill: themeRef('accent1') }), textColor } as Block['props'] };
        return;
      }
      const t = textPropsOf(b);
      if (!t) return;
      const sp = b.type === 'shape' ? (b.props as ShapeProps) : null;
      const under = sp && !sp.noFill && sp.fill !== 'transparent' ? sp.fill : behind(blocks, i, b, li, slide, ground);
      let p = fix(t, under);
      // Another font can need more room: the type shrinks to stay in its box.
      if (measure && !p.direction && !p.scroll && !(p.columns && p.columns > 1)) {
        const pad = (side: 'left' | 'right' | 'top' | 'bottom') => p.inset ? p.inset[side] ?? 0 : b.type === 'text' ? 8 : 0;
        const w = b.w - pad('left') - pad('right'), h = b.h - pad('top') - pad('bottom');
        const was = measure(t0(slide, b).html, resolveThemeRefs(t0(slide, b), from), w);
        const room = Math.max(h, was);
        const tall = (size: number) => { const q = resolveThemeRefs({ ...p, fontSize: size }, theme); return measure(q.html, { ...q, fontFamily: p.fontFamily === THEME_HEADING_FONT ? theme?.fonts?.heading : theme?.fonts?.body }, w); };
        let size = p.fontSize;
        while (size > p.fontSize * 0.6 && tall(size) > room + 2) size *= 0.95;
        p = { ...p, fontSize: Math.round(size * 10) / 10 };
      }
      blocks[i] = { ...b, props: sp ? { ...sp, text: p } : p };
    });
    if (li) return { ...l, blocks };
    const art = photo || blocks.some((b) => (b.type === 'image' || b.type === 'video') && b.w * b.h > slide.width * slide.height * 0.8) ? [] : artFor(style, slide).filter((a) => a.w > slide.width * 0.9 || !blocks.some((b) => !DRAWN.test(b.role ?? '') && hits(a, b)));
    return { ...l, blocks: [...art, ...blocks] };
  });
  return { ...slide, background, layers };
}

const t0 = (slide: Slide, b: Block): TextProps => {
  const find = (list: Block[]): Block | undefined => list.reduce<Block | undefined>((hit, x) => hit ?? (x.id === b.id ? x : x.type === 'group' ? find((x.props as { blocks: Block[] }).blocks) : undefined), undefined);
  return textPropsOf(slide.layers.reduce<Block | undefined>((hit, l) => hit ?? find(l.blocks), undefined) ?? b)!;
};
const hits = (a: Block, b: Block) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function cssHex(c: string): string | null {
  const v = c.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(v);
  return m ? '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('') : { white: '#ffffff', black: '#000000', red: '#ff0000', blue: '#0000ff', green: '#008000' }[v.toLowerCase()] ?? null;
}

// Null when it is a picture: then the words keep the color they have.
function behind(blocks: Block[], i: number, b: Block, li: number, slide: Slide, ground: string | null): string | null {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const covers = (o: Block) => o.x <= cx && o.x + o.w >= cx && o.y <= cy && o.y + o.h >= cy;
  for (let j = i - 1; j >= 0; j--) {
    const o = blocks[j];
    if (!covers(o)) continue;
    if (o.type === 'image' || o.type === 'video') return null;
    const p = o.props as ShapeProps;
    if (o.type === 'shape' && !p.noFill && !p.isLine && !p.openPath && p.fill !== 'transparent') return p.fill;
  }
  if (li && slide.layers[0].blocks.some((o) => (o.type === 'image' || o.type === 'video') && covers(o))) return null;
  return ground;
}

// The slide with its colors and fonts written in, for a look on one slide.
export function baked(slide: Slide, look: Look): Slide {
  const theme = lookTheme(look);
  const faces = (v: unknown): unknown => {
    if (v === THEME_HEADING_FONT) return look.fonts.heading;
    if (v === THEME_BODY_FONT) return look.fonts.body;
    if (typeof v === 'string') return v.includes('--mt-') ? v.replace(/var\(--mt-[^,]+,\s*(#[0-9A-Fa-f]{6})\)/g, '$1') : v;
    if (Array.isArray(v)) return v.map(faces);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'src' ? x : faces(x)]));
    return v;
  };
  return { ...(faces(resolveThemeRefs(slide, theme)) as Slide), look: look.id };
}

// The colors a slide was drawn with: its own look's, or the course's.
export const themeOfSlide = (slide: Slide, project: Project): Theme => { const l = lookById(slide.look); return l ? lookTheme(l) : project.theme; };

// Every slide of the course in this look. The course theme becomes the look's.
export function restyleCourse(project: Project, look: Look, measure?: Measure): Pick<Project, 'slides' | 'theme' | 'fonts'> {
  const theme = lookTheme(look, project.theme);
  return {
    theme,
    fonts: [...new Set([...(project.fonts ?? []), ...lookFonts(look)])],
    slides: project.slides.map((s) => {
      // Masters and symbols are drawn under or inside other slides.
      const { look: _l, ...next } = restyle(s, themeOfSlide(s, project), theme, s.master ? { ...look.style, art: undefined } : look.style, measure);
      return next;
    })
  };
}
