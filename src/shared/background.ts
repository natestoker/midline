import type { CSSProperties } from 'react';
import type { Block, GroupProps, ShapeProps, SlideBackground } from '../schema/types';
import { isDarkHex, TEXT_ON_DARK } from '../schema/buttonLooks';

// --slide-ink: a text color that shows on this background, for objects that
// have no color of their own (the timer, tabs, a question). Not set over a
// picture, or a gradient from dark to light, where neither is certain.
const INK = '#1c211d';
const hex = (c: string | undefined, or: string) => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? c! : or);
const ink = (...colors: string[]): CSSProperties => {
  const dark = colors.map(isDarkHex);
  if (dark.some((d) => d !== dark[0])) return {};
  return { '--slide-ink': dark[0] ? TEXT_ON_DARK : INK } as CSSProperties;
};

// The same for one object, when it sits on something other than the slide:
// the nearest filled shape under its middle. Over a picture nothing is
// certain, so the object goes back to the color it always had. `drawn`: what
// is on screen, back to front, with theme colors resolved.
const INKLESS = new Set(['tabs', 'progress', 'timer', 'matching', 'dragDrop', 'sequence', 'fillBlank', 'likert', 'slider', 'checklist', 'group']);
export function objectInk(b: Block, drawn: Block[]): CSSProperties | undefined {
  if (!INKLESS.has(b.type)) return undefined;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const on = (o: Block, x: number, y: number) => o.x <= x && o.x + o.w >= x && o.y <= y && o.y + o.h >= y;
  const end = drawn.findIndex((o) => o.id === b.id);
  const look = (list: Block[], x: number, y: number): CSSProperties | undefined => {
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i];
      if (!on(o, x, y)) continue;
      if (o.type === 'image' || o.type === 'video') return { '--slide-ink': 'initial' } as CSSProperties;
      if (o.type === 'group') { const hit = look((o.props as GroupProps).blocks, x - o.x, y - o.y); if (hit) return hit; continue; }
      const p = o.props as ShapeProps;
      if (o.type !== 'shape' || p.noFill || p.isLine || p.openPath) continue;
      if (/^#[0-9a-f]{6}(f[0-9a-f])?$/i.test(p.fill ?? '')) return ink(p.fill.slice(0, 7));
    }
    return undefined;
  };
  return look(end < 0 ? drawn : drawn.slice(0, end), cx, cy);
}

// Turn a slide's background spec into inline styles, shared by the editor
// stage and the runtime player so the two always match. Absent = no styles
// (the theme surface shows through).
export function slideBackgroundStyle(bg?: SlideBackground): CSSProperties {
  if (!bg) return ink('#ffffff');
  switch (bg.type) {
    case 'color':
      return { background: bg.color || '#ffffff', ...ink(hex(bg.color, '#ffffff')) };
    case 'gradient':
      return { background: `linear-gradient(${bg.angle ?? 135}deg, ${bg.from || '#3ddc97'}, ${bg.to || '#0b1f17'})`, ...ink(hex(bg.from, '#3ddc97'), hex(bg.to, '#0b1f17')) };
    case 'image':
      if (!bg.src) return ink('#ffffff');
      return bg.fit === 'tile'
        ? { backgroundImage: `url("${bg.src}")`, backgroundRepeat: 'repeat' }
        : { backgroundImage: `url("${bg.src}")`, backgroundSize: bg.fit ?? 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' };
    default:
      return {};
  }
}
