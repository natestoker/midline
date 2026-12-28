import type { CSSProperties } from 'react';
import type { SlideBackground } from '../schema/types';
import { isDarkHex, TEXT_ON_DARK } from '../schema/buttonLooks';

// --slide-ink: a text color that shows on this background, for objects that
// have no color of their own (the timer, a matching question). Not set over a
// picture, or a gradient from dark to light, where neither is certain.
const INK = '#1c211d';
const hex = (c: string | undefined, or: string) => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? c! : or);
const ink = (...colors: string[]): CSSProperties => {
  const dark = colors.map(isDarkHex);
  if (dark.some((d) => d !== dark[0])) return {};
  return { '--slide-ink': dark[0] ? TEXT_ON_DARK : INK } as CSSProperties;
};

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
