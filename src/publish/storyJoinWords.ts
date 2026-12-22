// A Storyline shape holds its own words, and so does a Midline one. Before
// 0.2.200 such a shape opened as a shape with a text block over it, named
// "<shape> text". Saving puts such a pair back into one object, so a styled button comes back as the one button it was and not as a
// shape and a text box that each carry the click.
import type { Block, Project, Slide, Trigger } from '../schema/types';
import { textPropsOf } from '../shared/shapeText';
import { fingerprint } from './storyPrint';

type Words = Record<string, unknown>;
// The words a shape is written with.
export const wordsIn = (b: Block): Words | undefined => textPropsOf(b) as unknown as Words | undefined;

const CALLOUTS = new Set(['calloutRectangle', 'calloutRoundRect']);

function belongs(shape: Block, text: Block): boolean {
  if (shape.type !== 'shape' || text.type !== 'text' || !shape.name || text.name !== `${shape.name} text`) return false;
  const p = shape.props as unknown as Words, t = text.props as unknown as Words;
  if (typeof (p.text as { html?: unknown } | undefined)?.html === 'string' || p.isLine || p.openPath || t.autofit === 'shrink' || t.direction || Number(t.columns) > 1) return false;
  const h = CALLOUTS.has(String(p.kind)) && p.tail ? shape.h * 0.7 : shape.h;
  const near = (a: number, b: number) => Math.abs(a - b) <= 1;
  if (!near(shape.x, text.x) || !near(shape.y, text.y) || !near(Math.max(20, shape.w), text.w) || !near(Math.max(16, h), text.h)) return false;
  const rest = (b: Block) => { const { id: _i, type: _t, name: _n, x: _x, y: _y, w: _w, h: _h, props: _p, shadow: _s, locked: _l, editorHidden: _e, ...more } = b; return fingerprint(more); };
  return rest(shape) === rest(text);
}

// `apart`: text blocks that are objects of their own in the file being saved
// over, whatever they are called.
export function joinWords(project: Project, apart?: (textId: string) => boolean): Project {
  let any = false;
  const slides = project.slides.map((s): Slide => {
    const into = new Map<string, string>(); // text block -> its shape
    const walk = (blocks: Block[]): Block[] => {
      const out: Block[] = [];
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i], next = blocks[i + 1];
        if (next && belongs(b, next) && !apart?.(next.id)) {
          into.set(next.id, b.id);
          out.push({ ...b, props: { ...b.props, text: next.props } as unknown as Block['props'] });
          i++;
        } else if (b.type === 'group') out.push({ ...b, props: { ...b.props, blocks: walk((b.props as { blocks?: Block[] }).blocks ?? []) } as unknown as Block['props'] });
        else out.push(b);
      }
      return out;
    };
    const layers = s.layers.map((l) => ({ ...l, blocks: walk(l.blocks) }));
    if (!into.size) return s;
    any = true;
    const swap = <T,>(v: T): T => {
      if (typeof v === 'string') return (into.get(v) ?? v) as T;
      if (Array.isArray(v)) return v.map(swap) as T;
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'value' || k === 'code' ? x : swap(x)])) as T;
      return v;
    };
    // The two carried the same triggers; one copy of each is enough.
    const seen = new Set<string>();
    const once = <T,>(list: T[]): T[] => { const have = new Set<string>(); return list.filter((x) => { const k = fingerprint(x); if (have.has(k)) return false; have.add(k); return true; }); };
    const touched = new Set([...into.keys(), ...into.values()]);
    const names = (t: Trigger) => [...touched].some((id) => JSON.stringify(t).includes(id));
    const triggers = s.triggers.flatMap((t): Trigger[] => {
      if (!names(t)) return [t];
      const x = swap(t);
      const y = { ...x, actions: once(x.actions), ...(x.watchBlockIds ? { watchBlockIds: [...new Set(x.watchBlockIds)] } : {}) };
      const { id: _id, ...body } = y;
      const k = fingerprint(body);
      if (seen.has(k)) return [];
      seen.add(k);
      return [y];
    });
    return {
      ...s, layers, triggers,
      ...(s.question ? { question: swap(s.question) } : {}),
      ...(s.focusOrder ? { focusOrder: [...new Set(swap(s.focusOrder))] } : {})
    };
  });
  return any ? { ...project, slides } : project;
}
