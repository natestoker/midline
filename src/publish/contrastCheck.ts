// Text that is hard to read: the contrast between learner text and what it
// sits on, judged the way WCAG 1.4.3 does (4.5:1, or 3:1 for large text).
// Judged from the slide model, so only when both colors are certain: the
// text's own colors, and a solid fill under it (a shape, a button, or the
// slide's color or gradient). Text over a picture or video is skipped.
import { resolveMasters } from '../engine/masters';
import type { Block, Project, ShapeProps, Slide } from '../schema/types';
import { textPropsOf } from '../shared/shapeText';
import { contrast, parseHex } from '../shared/accent';

type RGB = [number, number, number];

export interface ContrastFinding {
  slideId: string;
  blockId: string;
  ratio: number;   // the worst pair found
  need: number;    // 4.5 or 3
}

// The player draws text in this color when the author set none.
const DEFAULT_TEXT = '#1c211d';
const DEFAULT_STAGE = '#ffffff';

export function parseColor(c: string | undefined): RGB | null {
  if (!c) return null;
  const s = c.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255];
  if (s === 'black') return [0, 0, 0];
  const hex = parseHex(s);
  if (hex) return hex;
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
  if (!m) return null;
  // A see-through color blends with what is behind it: not certain.
  if (m[4] !== undefined && parseFloat(m[4]) < (m[4].endsWith('%') ? 100 : 1)) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

// Every color the text is drawn in: inline styles and <font color>, plus
// the block's own color for runs with none.
export function textColors(html: string, own: string | undefined): (RGB | null)[] {
  const found: (RGB | null)[] = [];
  const re = /(?:[^-\w]|^)color\s*:\s*([^;"']+)|<font[^>]*\bcolor\s*=\s*["']?([^"'\s>]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) found.push(parseColor((m[1] ?? m[2]).trim()));
  // Text outside any colored span takes the block color.
  const plain = html.replace(/<span[^>]*color[^>]*>[\s\S]*?<\/span>/gi, '').replace(/<font[^>]*color[^>]*>[\s\S]*?<\/font>/gi, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
  if (plain || !found.length) found.push(parseColor(own ?? DEFAULT_TEXT));
  return found;
}

const hasWords = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;|\s|%\w+%/g, '').length > 0;

// What is directly under the middle of a block: the colors a solid fill
// shows there, [] when nothing opaque is known, or null when it is a
// picture or something else that can't be judged.
function backdrop(slide: Slide, layerIndex: number, blockIndex: number, b: Block): RGB[] | null {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const stack: Block[] = [];
  slide.layers.forEach((l, li) => {
    if (li > layerIndex || (li !== layerIndex && li !== 0 && !l.visibleByDefault)) return;
    l.blocks.forEach((x, xi) => { if (li < layerIndex || xi < blockIndex) stack.push(x); });
  });
  for (let i = stack.length - 1; i >= 0; i--) {
    const x = stack[i];
    if (x.editorHidden || cx < x.x || cx > x.x + x.w || cy < x.y || cy > x.y + x.h) continue;
    if (x.type === 'shape') {
      const p = x.props as { fill?: string; noFill?: boolean; isLine?: boolean; kind?: string };
      if (p.noFill || p.isLine || !p.fill || p.fill === 'transparent') continue;
      const c = parseColor(p.fill);
      return c ? [c] : null;
    }
    if (x.type === 'text') continue;
    return null;
  }
  const bg = slide.background;
  if (!bg) return [parseColor(DEFAULT_STAGE)!];
  if (bg.type === 'color') { const c = parseColor(bg.color ?? DEFAULT_STAGE); return c ? [c] : null; }
  if (bg.type === 'gradient') {
    const a = parseColor(bg.from); const z = parseColor(bg.to);
    return a && z ? [a, z] : null;
  }
  return null;
}

const large = (size: number, weight: number) => size >= 24 || (size >= 18.66 && weight >= 700);

export function lowContrastText(authored: Project): ContrastFinding[] {
  // Text is judged over what is really behind it, master artwork included.
  const project = resolveMasters(authored);
  const out: ContrastFinding[] = [];
  for (const slide of project.slides) {
    slide.layers.forEach((layer, li) => {
      layer.blocks.forEach((b, bi) => {
        let fgs: (RGB | null)[] = [];
        let size = 16;
        let weight = 400;
        let bgs: RGB[] | null = null;
        const p = textPropsOf(b);
        if (p) {
          if (!p.html || !hasWords(p.html)) return;
          fgs = textColors(p.html, p.color);
          size = p.fontSize ?? 16;
          weight = p.fontWeight ?? (p.bold ? 700 : 400);
          // Words in a shape sit on its own fill, or on what shows through it.
          const s = b.type === 'shape' ? (b.props as ShapeProps) : null;
          const own = s && !s.noFill && s.fill && s.fill !== 'transparent' ? parseColor(s.fill) : undefined;
          bgs = own ? [own] : own === null ? null : backdrop(slide, li, bi, b);
        } else if (b.type === 'button') {
          const p = b.props as { label?: string; fill?: string; textColor?: string; variant?: string; fontSize?: number; fontWeight?: number };
          // Midline picks a readable ink itself when the author set none.
          if (!p.label?.trim() || !p.textColor || p.variant === 'outline' || !p.fill) return;
          fgs = [parseColor(p.textColor)];
          bgs = parseColor(p.fill) ? [parseColor(p.fill)!] : null;
          size = p.fontSize ?? 16;
          weight = p.fontWeight ?? 600;
        } else return;
        if (!bgs || !bgs.length || fgs.some((c) => !c)) return;
        let worst = 21;
        for (const fg of fgs as RGB[]) for (const bg of bgs) worst = Math.min(worst, contrast(fg, bg));
        const need = large(size, weight) ? 3 : 4.5;
        if (worst < need) out.push({ slideId: slide.id, blockId: b.id, ratio: Math.round(worst * 10) / 10, need });
      });
    });
  }
  return out;
}
