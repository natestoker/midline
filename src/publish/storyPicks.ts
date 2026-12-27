// Clicking a choice of a Storyline Pick One or Pick Many question selects it
// by itself; Midline's import spells that out as triggers on the choices.
// They are not triggers of the file, so they are not written back as such.
import type { Block, Slide, Trigger } from '../schema/types';

const flat = (blocks: Block[]): Block[] => blocks.flatMap((b) => [b, ...(b.type === 'group' ? flat((b.props as { blocks?: Block[] }).blocks ?? []) : [])]);

// The blocks that make up these choices.
function partsOf(slide: Slide, choices: string[]): Set<string> {
  const every = flat(slide.layers.flatMap((l) => l.blocks));
  const ids = new Set(choices.flatMap((c) => { const b = every.find((x) => x.id === c); return b ? flat([b]).map((x) => x.id) : []; }));
  // The words of a choice are a block of their own, right over it.
  for (const b of every) {
    if (b.type === 'text' && every.some((x) => ids.has(x.id) && b.name === `${x.name} text`)) ids.add(b.id);
  }
  return ids;
}

export function picksItself(slide: Slide, t: Trigger): boolean {
  const q = slide.question;
  if (!q || (q.kind !== 'pickOne' && q.kind !== 'pickMany') || t.event !== 'onClick' || !t.sourceBlockId || t.enabled === false) return false;
  const ids = partsOf(slide, q.choices.map((c) => c.blockId));
  const mine = (id: string | undefined) => !!id && (id === 'self' || ids.has(id));
  return ids.has(t.sourceBlockId)
    && t.actions.length > 0 && t.actions.every((a) => a.type === 'setState' && (a.state === 'selected' || a.state === 'normal') && mine(a.blockId))
    && t.conditions.every((c) => mine(c.blockId) && c.blockState === 'selected');
}

// An object that is an answer of a Pick One question clears the others when
// it is picked. Call this before it is taken off the question, so that it no
// longer does, and the answers no longer clear it.
export function leavePickOne(slide: Slide, blockId: string): void {
  const q = slide.question;
  if (q?.kind !== 'pickOne') return;
  const mine = partsOf(slide, [blockId]);
  const others = q.choices.filter((c) => c.blockId !== blockId);
  slide.triggers = slide.triggers.flatMap((t) => {
    // Only the ones the import made: they pick this answer and clear the rest.
    if (t.conditions.length || !picksItself(slide, t) || !t.actions.some((a) => a.type === 'setState' && a.state === 'normal')) return [t];
    if (mine.has(t.sourceBlockId!)) return [];
    return [{ ...t, actions: t.actions.filter((a) => !(a.type === 'setState' && a.blockId && mine.has(a.blockId))) }];
  });
  const every = flat(slide.layers.flatMap((l) => l.blocks));
  const sets = new Set(others.map((c) => every.find((b) => b.id === c.blockId)?.buttonSet));
  for (const b of every) if (mine.has(b.id) && b.buttonSet && sets.has(b.buttonSet)) delete b.buttonSet;
}

// A new answer of a Pick One question joins the button set its other answers
// share, if they have one.
export function joinPickOne(slide: Slide, blockId: string): void {
  const q = slide.question;
  if (q?.kind !== 'pickOne') return;
  const every = flat(slide.layers.flatMap((l) => l.blocks));
  const sets = new Set(q.choices.filter((c) => c.blockId !== blockId).flatMap((c) => every.find((b) => b.id === c.blockId)?.buttonSet ?? []));
  const b = every.find((x) => x.id === blockId);
  // "Radio buttons" is the set a radio button is in when it has none of its own.
  if (b && (!b.buttonSet || b.buttonSet === 'Radio buttons') && sets.size === 1) b.buttonSet = [...sets][0];
}
