// A question's settings as Storyline writes them on its question object.
import type { Block, Slide, SlideDragOptions, SlideQuestionChoice } from '../schema/types';
import { Edits, attrOf, innerOf, kidOf, readSpans, walkSpans, type Span } from './xmlSpans';

// Drag & Drop Options, in Storyline's own words.
export function dragDropAttrs(d: SlideDragOptions | undefined): Record<string, string> {
  const words = { tile: 'tile', center: 'cntr', stackRandom: 'rand', stackOffset: 'off', free: 'free' } as const;
  return {
    snapTarget: 'true', returnStart: String(d?.returnTo !== 'never'), revealDrag: String(!!d?.oneAtATime), snapLoc: words[d?.snap ?? 'stackOffset'],
    onlyOne: String(!!d?.onePerTarget), delay: String(d?.dropStates !== 'drop'), returnMode: d?.returnTo === 'correct' ? 'correct' : 'any'
  };
}

// The slide's question objects (not their choices or feedback).
function questionsOf(xml: string): Span[] {
  const found: Span[] = [];
  walkSpans(readSpans(xml), (s) => { if (/Intr$/.test(s.name) && kidOf(s, 'intrProps')) found.push(s); });
  return found;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const EASY = ['choices', 'drag', 'shuffle', 'points', 'maxAttempts', 'noFeedback', 'correctLayerId', 'incorrectLayerId', 'tryAgainLayerId'] as const;
// Where the question names each feedback layer.
const LAYER_REFS = [['correctLayerId', 'corFbG'], ['incorrectLayerId', 'incFbG'], ['tryAgainLayerId', 'tryFbG']] as const;

// Every block on a slide, groups opened.
const placedIds = (s: Slide): string[] => {
  const walk = (blocks: Block[]): string[] => blocks.flatMap((b) => [b.id, ...(b.type === 'group' ? walk((b.props as { blocks?: Block[] }).blocks ?? []) : [])]);
  return s.layers.flatMap((l) => walk(l.blocks));
};

// The question's answers whose objects are still on the slide: one that is
// deleted stays listed in Slide.question.
const liveChoices = (s: Slide, on: Set<string>) => (s.question?.choices ?? []).filter((c) => on.has(c.blockId));

// The answers left are the file's own, in its order, and differ at most in
// which of them is right.
function easyChoices(before: Slide, after: Slide): boolean {
  const on = new Set(placedIds(after));
  // An answer that was unticked but is still on the slide stays in this list,
  // so it counts as a change with no narrow form.
  const was = liveChoices(before, on), now = liveChoices(after, on);
  const marks = before.question!.kind === 'pickOne' || before.question!.kind === 'pickMany';
  const bare = (c: SlideQuestionChoice) => {
    const { correct, targetId, ...rest } = c;
    return { ...rest, ...(marks ? {} : { correct }), ...(targetId && on.has(targetId) ? { targetId } : {}) };
  };
  return same(was.map(bare), now.map(bare));
}

// True when a question differs only in settings that patchQuestion can write.
export function easyQuestionChange(before: Slide, after: Slide): boolean {
  const a = before.question, b = after.question;
  if (!same(before.answerShuffle?.answers, after.answerShuffle?.answers)) return false;
  if (!a || !b) return !a && !b;
  const rest = (q: typeof a) => { const r: Record<string, unknown> = { ...q }; for (const k of EASY) delete r[k]; return r; };
  return same(rest(a), rest(b)) && easyChoices(before, after);
}

// Changes those settings on the file's own question object. Only what the
// author changed is written. `gone` holds the ids of the objects taken off the
// slide, and `ids` the file's id of each block. Null when the slide has no
// single question.
export function patchQuestion(xml: string, before: Slide, after: Slide, fresh: string, gone: Set<string>, ids: Map<string, string>): string | null {
  const a = before.question, b = after.question;
  const [el, second] = questionsOf(xml);
  const answers = (el ? kidOf(el, 'choices')?.kids ?? [] : []).filter((c) => c.name === 'intrFreeChoice');
  const names = (c: Span) => ['shpG', 'shpMainGrpG'].map((k) => attrOf(xml, c, k) ?? '');
  const lost = answers.filter((c) => names(c).some((g) => gone.has(g)));
  if (!lost.length && same(a, b) && same(before.answerShuffle, after.answerShuffle)) return xml;
  if (!el || second) return null;
  const props = kidOf(el, 'intrProps')!;
  const values: Record<string, string> = {};
  const shuffles = (s: Slide) => !!(s.question ? s.question.shuffle : s.answerShuffle?.on);
  if (shuffles(before) !== shuffles(after)) values.shuffle = String(shuffles(after));
  const linked = LAYER_REFS.filter(([k]) => a?.[k] !== b?.[k]);
  if (a?.points !== b?.points || a?.maxAttempts !== b?.maxAttempts || linked.length) {
    const made = questionsOf(fresh)[0];
    const from = kidOf(made, 'intrProps');
    if (!from) return null;
    for (const [k, attr] of linked) {
      if (!b?.[k]) return null; // a feedback layer was taken off the question
      values[attr] = attrOf(fresh, from, attr)!;
      if (attr === 'tryFbG') values.showTryFb = 'true';
    }
    if (a?.points !== b?.points) values.corPts = attrOf(fresh, from, 'corPts')!;
    if (a?.maxAttempts !== b?.maxAttempts) values.attempts = attrOf(fresh, from, 'attempts')!;
  }
  if (!!a?.noFeedback !== !!b?.noFeedback) {
    if (b?.noFeedback) values.feedbk = 'none';
    else if (attrOf(xml, props, 'feedbk') === 'none') values.feedbk = 'intr';
  }
  const e = new Edits(xml);
  if (Object.keys(values).length) e.attrs(props, values);
  // An answer whose object was deleted leaves the question with it.
  if (lost.length && lost.length === answers.length) return null;
  for (const c of lost) e.replace(c, '');
  for (const g of kidOf(el, 'order')?.kids ?? []) if (lost.some((c) => names(c).includes(innerOf(xml, g)))) e.replace(g, '');
  // Which answers are right.
  for (const c of b?.choices ?? []) {
    const was = a?.choices.find((x) => x.blockId === c.blockId);
    if (!was || !!was.correct === !!c.correct) continue;
    const own = answers.filter((x) => !lost.includes(x) && names(x).includes(ids.get(c.blockId) ?? '-'));
    const mark = own.length === 1 ? kidOf(own[0], 'scoringData') : undefined;
    if (!mark) return null;
    e.attrs(mark, { correct: String(!!c.correct) });
  }
  if (!same(a?.drag, b?.drag)) {
    const drag = kidOf(props, 'dragDrop') ?? kidOf(el, 'dragDrop');
    if (!drag) return null;
    const was = dragDropAttrs(a?.drag), now = dragDropAttrs(b?.drag);
    const changed = Object.fromEntries(Object.entries(now).filter(([k, v]) => was[k] !== v));
    if (Object.keys(changed).length) e.attrs(drag, changed);
  }
  return e.apply();
}
