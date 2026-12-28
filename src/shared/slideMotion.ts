import type { AnimSpec, Block, Slide } from '../schema/types';
import { textPropsOf } from './shapeText';

// Motion sets: one click gives a slide's objects entrances that belong
// together, in reading order. Every effect here is one Storyline has.

export interface MotionSet { id: string; name: string; about: string }
export const MOTIONS: readonly MotionSet[] = [
  { id: 'keep', name: 'Leave as it is', about: '' },
  { id: 'cascade', name: 'Rise in turn', about: 'Each piece comes up a little after the last' },
  { id: 'pop', name: 'Pop in', about: 'Pieces grow into place' },
  { id: 'sides', name: 'From both sides', about: 'Left, right, left' },
  { id: 'wipe', name: 'Wipe across', about: 'Pieces appear from left to right' },
  { id: 'none', name: 'No motion', about: 'Takes the entrances away' }
];

const pointOf = (b: Block) => /^item-(\d+)-/.exec(b.role ?? '')?.[1];

function effect(id: string, step: number, b: Block): AnimSpec {
  const e = (type: AnimSpec['type'], duration: number, ease: string, more: Partial<AnimSpec> = {}): AnimSpec => ({ type, duration, ease, ...more });
  // A turned object keeps its angle best with a plain effect.
  if (id === 'pop') return e('grow', 0.5, 'back.out(1.6)');
  if (id === 'sides') return e('slide', 0.6, 'power3.out', { direction: step % 2 ? 'left' : 'right', distance: 160 });
  if (id === 'wipe') return b.type === 'image' ? e('fade', 0.6, 'power1.out') : e('wipe', 0.6, 'power2.inOut', { direction: 'right' });
  return e('slide', 0.55, 'power3.out', { direction: 'up', distance: 48 });
}

export function applyMotion(slide: Slide, id: string): Slide {
  if (id === 'keep' || !slide.layers.length) return slide;
  const base = slide.layers[0].blocks;
  const put = (blocks: Block[], more: Partial<Slide> = {}): Slide => ({ ...slide, ...more, layers: [{ ...slide.layers[0], blocks }, ...slide.layers.slice(1)] });
  const timed = !!slide.timeline?.narrationSrc || base.some((b) => (b.timing?.start ?? 0) > 0);
  if (id === 'none') return put(base.map((b) => { if (!b.timing) return b; const { animIn: _a, animInStack: _s, ...timing } = b.timing; return { ...b, timing }; }));

  const covers = (o: Block, b: Block) => b.x + b.w / 2 >= o.x && b.x + b.w / 2 <= o.x + o.w && b.y + b.h / 2 >= o.y && b.y + b.h / 2 <= o.y + o.h;
  // Artwork and big panels are there from the start.
  const still = (b: Block) => b.role === 'art' || b.type === 'audio' || (!textPropsOf(b) && b.w * b.h > slide.width * slide.height * 0.3 && !pointOf(b));
  const bare = (b: Block) => b.type === 'shape' && !textPropsOf(b);
  const lead = base.filter((b) => !still(b) && !bare(b));
  // Steps: the heading, then point by point, then whatever is left, in place.
  const row = (a: Block, b: Block) => (Math.abs(a.y - b.y) > 32 ? a.y - b.y : a.x - b.x);
  const rank = (b: Block) => (b.role === 'eyebrow' ? 0 : b.role === 'title' ? 1 : b.role === 'lead' ? 2 : pointOf(b) ? 10 + Number(pointOf(b)) : b.role === 'footer' ? 99 : b.type === 'button' && !b.buttonSet && b.role !== 'decor' ? 90 : lead.some((x) => x.role === 'title') ? 50 : 1);
  const keys: string[] = [];
  const stepOf = new Map<string, number>();
  for (const b of [...lead].sort((a, z) => rank(a) - rank(z) || row(a, z))) {
    const key = pointOf(b) ? `p${pointOf(b)}` : rank(b) < 3 ? 'head' : b.id;
    if (!keys.includes(key)) keys.push(key);
    stepOf.set(b.id, keys.indexOf(key));
  }
  // A panel comes in with the words on it, a stray shape with the nearest.
  for (const b of base) {
    if (stepOf.has(b.id) || still(b)) continue;
    const on = lead.filter((t) => covers(b, t)).map((t) => stepOf.get(t.id)!);
    const near = () => [...lead].sort((p, q) => Math.hypot(p.x + p.w / 2 - b.x - b.w / 2, p.y + p.h / 2 - b.y - b.h / 2) - Math.hypot(q.x + q.w / 2 - b.x - b.w / 2, q.y + q.h / 2 - b.y - b.h / 2))[0];
    const n = near();
    stepOf.set(b.id, on.length ? Math.min(...on) : n ? stepOf.get(n.id)! : 0);
  }
  const gap = Math.min(0.35, 2.4 / Math.max(1, keys.length));
  let last = 0;
  const blocks = base.map((b) => {
    if (still(b)) return b;
    const step = stepOf.get(b.id) ?? 0;
    // Times an author set, or set to narration, stay.
    const start = timed ? b.timing?.start ?? 0 : Math.round((0.1 + step * gap) * 100) / 100;
    last = Math.max(last, start);
    const { animInStack: _s, ...was } = b.timing ?? { start: 0 };
    return { ...b, timing: { ...was, start, animIn: effect(id, step, b) } };
  });
  return put(blocks, { timeline: slide.timeline ?? { duration: Math.max(4, Math.ceil(last + 1.5)), autoAdvance: false } });
}
