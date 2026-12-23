// Morph transition: objects that are on both the slide being left and the
// slide being shown glide from their old place, size and turn to the new
// ones. Everything else on the new slide fades in.
//
// Two objects are the same object when they are the same kind and either
// carry the same name, or are unnamed and identical inside (the usual
// result of duplicating a slide and moving things around).
import type { Block, Slide } from '../schema/types';

export interface MorphBox { x: number; y: number; w: number; h: number; rotation: number }
export interface MorphMove { id: string; fromId: string; from: MorphBox; to: MorphBox; resize: boolean }
export interface MorphPlan {
  moves: MorphMove[];  // on both slides, and something about them changed
  fresh: string[];     // only on the new slide: these fade in
  same: string[];      // on both slides and unchanged: these stay put
}

export const MORPH_EASE = 'cubic-bezier(0.65, 0, 0.35, 1)';

const box = (b: Block): MorphBox => ({ x: b.x, y: b.y, w: b.w, h: b.h, rotation: b.rotation ?? 0 });
const sameBox = (a: MorphBox, b: MorphBox) => (Object.keys(a) as (keyof MorphBox)[]).every((k) => Math.abs(a[k] - b[k]) < 0.01);

// Long strings (embedded pictures and media) are compared by length and
// their two ends, which is enough to tell two files apart.
const brief = (_k: string, v: unknown) => (typeof v === 'string' && v.length > 200 ? `${v.length}:${v.slice(0, 48)}:${v.slice(-48)}` : v);
function keyOf(b: Block): string {
  const name = (b.name ?? '').trim().toLowerCase();
  if (name) return `${b.type}|name|${name}`;
  let inside = '';
  try { inside = JSON.stringify(b.props, brief); } catch { inside = b.id; }
  return `${b.type}|same|${inside}`;
}

// The objects a learner sees when a slide opens: the base layer and any
// layer shown from the start, top level only (a group moves as one object).
// An object that arrives later on the timeline, or with its own entrance,
// is left to that entrance.
function opening(slide: Slide): Block[] {
  const out: Block[] = [];
  slide.layers.forEach((l, i) => {
    if (i > 0 && !l.visibleByDefault) return;
    for (const b of l.blocks) {
      const t = b.timing;
      if (t && ((t.start ?? 0) > 0.01 || t.animIn || t.animInStack?.length)) continue;
      out.push(b);
    }
  });
  return out;
}

export function planMorph(prev: Slide | null | undefined, next: Slide): MorphPlan {
  return planBetween(prev && prev.id !== next.id ? opening(prev) : [], opening(next));
}

// A layer that morphs in: its objects start from where their match on the
// base layer sits.
export function planLayerMorph(slide: Slide, layerId: string): MorphPlan {
  const layer = slide.layers.find((l) => l.id === layerId);
  const only = (l: Slide['layers'][number] | undefined) => (l ? opening({ ...slide, layers: [l] }) : []);
  return planBetween(only(slide.layers[0]), only(layer));
}

function planBetween(before: Block[], after: Block[]): MorphPlan {
  const plan: MorphPlan = { moves: [], fresh: [], same: [] };
  const waiting = new Map<string, Block[]>();
  for (const b of before) {
    const k = keyOf(b);
    const list = waiting.get(k);
    if (list) list.push(b); else waiting.set(k, [b]);
  }
  for (const b of after) {
    // Twins on both slides pair up in order: first with first.
    const old = waiting.get(keyOf(b))?.shift();
    if (!old) { plan.fresh.push(b.id); continue; }
    const from = box(old), to = box(b);
    if (sameBox(from, to)) { plan.same.push(b.id); continue; }
    // What is inside a group or a quiz block is laid out for one size, so
    // those move without stretching.
    plan.moves.push({ id: b.id, fromId: old.id, from, to, resize: b.type !== 'group' });
  }
  return plan;
}

// The frames a browser animates through for one move (Web Animations).
// `rotate` is the difference only: the object's own rotation is already drawn.
export function moveFrames(m: MorphMove): Keyframe[] {
  const first: Keyframe = { left: `${m.from.x}px`, top: `${m.from.y}px`, rotate: `${m.from.rotation - m.to.rotation}deg` };
  const last: Keyframe = { left: `${m.to.x}px`, top: `${m.to.y}px`, rotate: '0deg' };
  if (m.resize) {
    first.width = `${m.from.w}px`; first.height = `${m.from.h}px`;
    last.width = `${m.to.w}px`; last.height = `${m.to.h}px`;
  } else {
    // Keep the middle on course when only the place can change.
    first.left = `${m.from.x + (m.from.w - m.to.w) / 2}px`;
    first.top = `${m.from.y + (m.from.h - m.to.h) / 2}px`;
  }
  return [first, last];
}
