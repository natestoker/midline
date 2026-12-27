import type { MarkerIcon } from '../../schema/types';

// The glyph drawn on a marker's circle, on a 24 unit grid, in currentColor.
export function MarkerGlyph({ icon, number = 1 }: { icon: MarkerIcon; number?: number }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (icon) {
    case 'plus': return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12M12 6v12" {...common} /></svg>;
    case 'info': return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11v7M12 6.5v.01" {...common} /></svg>;
    case 'question': return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9a3 3 0 1 1 4.2 2.75c-.75.35-1.2 1-1.2 1.85V14M12 18v.01" {...common} /></svg>;
    case 'pin': return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 10c0 4-6 9-6 9s-6-5-6-9a6 6 0 0 1 12 0z" {...common} /><circle cx="12" cy="10" r="2" {...common} /></svg>;
    case 'star': return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5l2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7L5.2 10l4.7-.7z" {...common} strokeWidth={2} /></svg>;
    case 'dot': return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor" /></svg>;
    case 'number': return <svg viewBox="0 0 24 24" aria-hidden="true"><text x="12" y="12" textAnchor="middle" dominantBaseline="central" fontSize={number > 9 ? 13 : 16} fontWeight={700} fill="currentColor">{number}</text></svg>;
    default: return null;
  }
}

// Where the label opens: 'auto' puts it on the side of the slide with more
// room, the same as Storyline's automatic label position.
export function labelSide(pos: string, x: number, y: number, w: number, h: number, slideW: number, slideH: number): { right: boolean; down: boolean } {
  if (pos === 'tr') return { right: true, down: false };
  if (pos === 'tl') return { right: false, down: false };
  if (pos === 'bl') return { right: false, down: true };
  if (pos === 'br') return { right: true, down: true };
  return { right: x + w / 2 <= slideW / 2, down: y + h / 2 <= slideH / 2 };
}
