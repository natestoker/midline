// A question's settings as Storyline writes them on its question object.
import type { Slide, SlideDragOptions } from '../schema/types';
import { Edits, attrOf, kidOf, readSpans, walkSpans, type Span } from './xmlSpans';

// Drag & Drop Options. Storyline's word for "stack offset" has not been seen
// in a file, so that one is saved as a loose pile.
export function dragDropAttrs(d: SlideDragOptions | undefined): Record<string, string> {
  const words = { tile: 'tile', center: 'cntr', stackRandom: 'rand', stackOffset: 'rand', free: 'free' } as const;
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
const EASY = ['drag', 'shuffle', 'points', 'maxAttempts', 'noFeedback', 'correctLayerId', 'incorrectLayerId', 'tryAgainLayerId'] as const;
// Where the question names each feedback layer.
const LAYER_REFS = [['correctLayerId', 'corFbG'], ['incorrectLayerId', 'incFbG'], ['tryAgainLayerId', 'tryFbG']] as const;

// True when a question differs only in settings that patchQuestion can write.
export function easyQuestionChange(before: Slide, after: Slide): boolean {
  const a = before.question, b = after.question;
  if (!same(before.answerShuffle?.answers, after.answerShuffle?.answers)) return false;
  if (!a || !b) return !a && !b;
  const rest = (q: typeof a) => { const r: Record<string, unknown> = { ...q }; for (const k of EASY) delete r[k]; return r; };
  return same(rest(a), rest(b));
}

// Changes those settings on the file's own question object. Only what the
// author changed is written. Null when the slide has no single question.
export function patchQuestion(xml: string, before: Slide, after: Slide, fresh: string): string | null {
  const a = before.question, b = after.question;
  if (same(a, b) && same(before.answerShuffle, after.answerShuffle)) return xml;
  const [el, second] = questionsOf(xml);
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
  if (!same(a?.drag, b?.drag)) {
    const drag = kidOf(props, 'dragDrop') ?? kidOf(el, 'dragDrop');
    if (!drag) return null;
    const was = dragDropAttrs(a?.drag), now = dragDropAttrs(b?.drag);
    const changed = Object.fromEntries(Object.entries(now).filter(([k, v]) => was[k] !== v));
    if (Object.keys(changed).length) e.attrs(drag, changed);
  }
  return e.apply();
}
