import type { CursorProps, CursorStyle } from '../../schema/types';

// The pointer pictures, on a 32 by 32 grid. `hot` is the point that does the
// pointing (the arrow's tip), as a fraction of the box.
export const CURSOR_GLYPHS: Record<CursorStyle, { d: string; hot: [number, number] }> = {
  arrow: { d: 'M5 2 L5 25 L10.8 19.6 L14.6 28.6 L18.4 27 L14.6 18.2 L22.6 18.2 Z', hot: [5 / 32, 2 / 32] },
  hand: {
    d: 'M12.5 3 c-1.4 0-2.5 1.1-2.5 2.5 V17.6 l-2-2 c-1-1-2.6-1-3.6 0 s-1 2.6 0 3.6 l6.4 7.2 c1.3 1.5 3.2 2.6 5.2 2.6 h4 c3.6 0 6.5-2.9 6.5-6.5 v-7 c0-1.2-1-2.2-2.2-2.2 -0.5 0-1 0.2-1.3 0.4 -0.2-1.1-1.1-1.9-2.2-1.9 -0.6 0-1.200 0.2-1.600 0.600 -0.300-0.900-1.200-1.600-2.200-1.600 -0.400 0-0.700 0.100-1 0.200 V5.500 C15 4.100 13.900 3 12.500 3 Z',
    hot: [12.5 / 32, 3 / 32]
  },
  ibeam: { d: 'M10 3 h4 c0.8 0 1.500 0.300 2 0.800 c0.500-0.500 1.200-0.800 2-0.800 h4 v2.500 h-4 c-0.400 0-0.750 0.350-0.750 0.750 v19.500 c0 0.400 0.350 0.750 0.750 0.750 h4 V29 h-4 c-0.800 0-1.500-0.300-2-0.800 c-0.500 0.500-1.200 0.800-2 0.800 h-4 v-2.500 h4 c0.400 0 0.750-0.350 0.750-0.750 V6.250 c0-0.400-0.350-0.750-0.750-0.750 h-4 Z', hot: [0.5, 0.5] },
  dot: { d: 'M16 5 a11 11 0 1 0 0.001 0 Z', hot: [0.5, 0.5] }
};

export const CURSOR_LABELS: Record<CursorStyle, string> = { arrow: 'Arrow', hand: 'Pointing hand', ibeam: 'Text cursor', dot: 'Touch dot' };

export function CursorGlyph({ p }: { p: Pick<CursorProps, 'style' | 'color' | 'outline'> }) {
  const g = CURSOR_GLYPHS[p.style] ?? CURSOR_GLYPHS.arrow;
  return (
    <svg className="cur-glyph" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d={g.d} fill={p.color} fillOpacity={p.style === 'dot' ? 0.55 : 1} stroke={p.outline} strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  );
}

// The same picture as a data URL, for formats that need a picture file.
export function cursorDataUrl(p: Pick<CursorProps, 'style' | 'color' | 'outline'>, px = 64): string {
  const g = CURSOR_GLYPHS[p.style] ?? CURSOR_GLYPHS.arrow;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 32 32"><path d="${g.d}" fill="${p.color}" fill-opacity="${p.style === 'dot' ? 0.55 : 1}" stroke="${p.outline}" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Where the pointer is at progress 0..1 of its trip, as an offset in slide
// px from where it ends. `bend` bows the path sideways (percent of its
// length); the ease is slow, fast, slow like a hand on a mouse.
export function cursorOffset(p: Pick<CursorProps, 'fromX' | 'fromY' | 'bend'>, progress: number): { x: number; y: number } {
  const k = Math.max(0, Math.min(1, progress));
  const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const len = Math.hypot(p.fromX, p.fromY);
  const bow = len ? Math.sin(Math.PI * e) * (p.bend / 100) * len : 0;
  const nx = len ? -p.fromY / len : 0, ny = len ? p.fromX / len : 0;
  return { x: p.fromX * (1 - e) + nx * bow, y: p.fromY * (1 - e) + ny * bow };
}

// The path as SVG path data, in the same offsets, for the editor's guide.
export function cursorPathD(p: Pick<CursorProps, 'fromX' | 'fromY' | 'bend'>, steps = 24): string {
  let d = '';
  for (let i = 0; i <= steps; i++) {
    // Even steps along the eased curve: undo the ease so the dashes are even.
    const k = i / steps;
    const len = Math.hypot(p.fromX, p.fromY);
    const bow = len ? Math.sin(Math.PI * k) * (p.bend / 100) * len : 0;
    const nx = len ? -p.fromY / len : 0, ny = len ? p.fromX / len : 0;
    const x = p.fromX * (1 - k) + nx * bow, y = p.fromY * (1 - k) + ny * bow;
    d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)} `;
  }
  return d.trim();
}

export const CLICK_TIME = 0.45; // seconds one click ring lasts
export const DOUBLE_GAP = 0.22;  // seconds between the two rings of a double click
