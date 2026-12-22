// Clicking a choice of a Storyline Pick One or Pick Many question selects it
// by itself; Midline's import spells that out as triggers on the choices.
// They are not triggers of the file, so they are not written back as such.
import type { Block, Slide, Trigger } from '../schema/types';

const flat = (blocks: Block[]): Block[] => blocks.flatMap((b) => [b, ...(b.type === 'group' ? flat((b.props as { blocks?: Block[] }).blocks ?? []) : [])]);

export function picksItself(slide: Slide, t: Trigger): boolean {
  const q = slide.question;
  if (!q || (q.kind !== 'pickOne' && q.kind !== 'pickMany') || t.event !== 'onClick' || !t.sourceBlockId || t.enabled === false) return false;
  const all = slide.layers.flatMap((l) => l.blocks);
  const every = flat(all);
  const ids = new Set(q.choices.flatMap((c) => { const b = every.find((x) => x.id === c.blockId); return b ? flat([b]).map((x) => x.id) : []; }));
  // The words of a choice are a block of their own, right over it.
  for (const b of every) {
    if (b.type === 'text' && every.some((x) => ids.has(x.id) && b.name === `${x.name} text`)) ids.add(b.id);
  }
  const mine = (id: string | undefined) => !!id && (id === 'self' || ids.has(id));
  return ids.has(t.sourceBlockId)
    && t.actions.length > 0 && t.actions.every((a) => a.type === 'setState' && (a.state === 'selected' || a.state === 'normal') && mine(a.blockId))
    && t.conditions.every((c) => mine(c.blockId) && c.blockState === 'selected');
}
