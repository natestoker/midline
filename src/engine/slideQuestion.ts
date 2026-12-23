import type { Block, Slide, SlideQuestion, SlideQuestionKind } from '../schema/types';

// Freeform questions (Slide.question): helpers shared by the runtime, the
// editor, the publish checks and the Storyline export.

export const QUESTION_KINDS: { value: SlideQuestionKind; label: string; hint: string }[] = [
  { value: 'pickOne', label: 'Pick one', hint: 'The learner selects one object.' },
  { value: 'pickMany', label: 'Pick many', hint: 'The learner selects every right object.' },
  { value: 'dragDrop', label: 'Drag and drop', hint: 'The learner drags objects onto their targets.' },
  { value: 'textEntry', label: 'Text entry', hint: 'The learner types an answer in a text entry field.' },
  { value: 'shortcutKey', label: 'Shortcut key', hint: 'The learner presses a key.' },
  { value: 'hotspot', label: 'Hotspot', hint: 'The learner clicks a spot on the slide; the choices are the areas that count.' }
];

function walk(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));
}

// Every block on the slide, groups opened, by id.
export function slideBlockMap(slide: Slide): Map<string, Block> {
  return new Map(slide.layers.flatMap((l) => walk(l.blocks)).map((b) => [b.id, b]));
}

// The slide's question with anything that points at a deleted object taken
// out, or undefined when the slide has none.
export function questionOf(slide: Slide | undefined): SlideQuestion | undefined {
  const q = slide?.question;
  if (!slide || !q) return undefined;
  const blocks = slideBlockMap(slide);
  const choices = q.choices
    .filter((c) => blocks.has(c.blockId))
    .map((c) => (c.targetId && !blocks.has(c.targetId) ? { ...c, targetId: undefined } : c));
  return { ...q, choices };
}

// The drop targets a drag-and-drop question names, in slide order.
export function questionTargets(slide: Slide, q: SlideQuestion): string[] {
  if (q.kind !== 'dragDrop') return [];
  const ids = new Set(q.choices.map((c) => c.targetId).filter((x): x is string => !!x));
  return [...slideBlockMap(slide).keys()].filter((id) => ids.has(id));
}

const pick = (q: SlideQuestion) => q.kind === 'pickOne' || q.kind === 'pickMany' || q.kind === 'hotspot';

// What is wrong with a question as authored, in plain words. Empty = ready.
export function questionProblems(slide: Slide): string[] {
  const raw = slide.question;
  const q = questionOf(slide);
  if (!raw || !q) return [];
  const out: string[] = [];
  const blocks = slideBlockMap(slide);
  const layers = new Set(slide.layers.slice(1).map((l) => l.id));
  if (raw.choices.length !== q.choices.length) out.push('an answer object was deleted');
  if (pick(q)) {
    if (q.kind !== 'hotspot' && q.choices.length < 2) out.push('it needs at least two choices');
    if (q.kind === 'hotspot' && !q.choices.length) out.push('it has no hotspot areas');
    const right = q.choices.filter((c) => c.correct).length;
    if (q.scoreByChoice) {
      if (!q.choices.some((c) => (c.points ?? 0) > 0)) out.push('no choice is worth any points');
    } else if (!right) out.push('no choice is marked correct');
    if (q.kind === 'pickOne' && right > 1) out.push('more than one choice is marked correct; a pick one question takes one');
  }
  if (q.kind === 'dragDrop') {
    if (!q.choices.length) out.push('it has no drag items');
    else if (!q.choices.some((c) => c.targetId)) out.push('no drag item has a target');
    if (q.choices.some((c) => c.targetId === c.blockId)) out.push('a drag item is its own target');
    if (q.choices.some((c) => q.choices.some((d) => d.targetId === c.blockId))) out.push('a drag item is also a drop target');
    const owned = q.choices.map((c) => c.targetId).filter(Boolean);
    if (q.drag?.onePerTarget && new Set(owned).size < owned.length) out.push('two drag items belong on the same target, but each target holds one item');
  }
  if (q.kind === 'textEntry') {
    const entry = q.entryBlockId ? blocks.get(q.entryBlockId) : undefined;
    if (!entry || entry.type !== 'textEntry') out.push('it has no text entry field');
    if (!(q.answers ?? []).some((a) => a.trim())) out.push('it has no accepted answer');
  }
  if (q.kind === 'shortcutKey' && !q.key) out.push('no key is set');
  for (const [id, name] of [[q.correctLayerId, 'correct'], [q.incorrectLayerId, 'incorrect'], [q.tryAgainLayerId, 'try again']] as const) {
    if (id && !layers.has(id)) out.push(`its ${name} feedback layer was deleted`);
  }
  if (q.choices.some((c) => c.feedbackLayerId && !layers.has(c.feedbackLayerId))) out.push('a choice\'s feedback layer was deleted');
  return out;
}

// Does the player show Submit for this slide's question without being
// asked? Yes, unless the question is answered by a key or the author gave
// the slide its own Submit (an object that runs "submit this slide's
// question").
export function questionWantsSubmit(slide: Slide): boolean {
  const q = slide.question;
  if (!q || q.kind === 'shortcutKey') return false;
  return !slide.triggers.some((t) => t.enabled !== false && t.event !== 'onSubmit' && t.actions.some((a) => a.type === 'submitQuestion'));
}

// Does the typed text match an accepted answer?
export function textMatches(q: SlideQuestion, typed: string): boolean {
  const norm = (s: string) => { const t = s.trim().replace(/\s+/g, ' '); return q.caseSensitive ? t : t.toLowerCase(); };
  const want = (q.answers ?? []).map(norm).filter(Boolean);
  return want.includes(norm(typed));
}

// Keys a shortcut key question never grades: the learner still needs them
// to move around the page.
const PASS_KEYS = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Escape', 'ContextMenu', 'NumLock', 'ScrollLock', 'AltGraph', 'Dead', 'Unidentified']);
export const isAnswerKey = (key: string) => !PASS_KEYS.has(key) && !/^F\d+$/.test(key);
export const sameKey = (a: string, b: string) => (a.length === 1 ? a.toLowerCase() : a) === (b.length === 1 ? b.toLowerCase() : b);

// A key as the author reads it.
export function keyLabel(key: string | undefined): string {
  if (!key) return 'none';
  if (key === ' ') return 'Space';
  return key.length === 1 ? key.toUpperCase() : key.replace(/^Arrow/, 'Arrow ');
}
