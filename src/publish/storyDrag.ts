// A question's settings as Storyline writes them on its question object.
import type { Block, Slide, SlideDragOptions, SlideQuestionChoice } from '../schema/types';
import { Edits, attrOf, innerOf, kidOf, readSpans, textOf, walkSpans, withAttr, type Span } from './xmlSpans';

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

// Answers can be added, taken off, marked right or wrong and given another
// target. Anything else about one that stays has no narrow form.
function easyChoices(before: Slide, after: Slide): boolean {
  const onBefore = new Set(placedIds(before)), on = new Set(placedIds(after));
  const was = new Map(liveChoices(before, onBefore).map((c) => [c.blockId, c]));
  const kind = before.question!.kind;
  const listed = kind === 'pickOne' || kind === 'pickMany' || kind === 'dragDrop' || kind === 'hotspot';
  if (!listed) return same(liveChoices(before, on), liveChoices(after, on));
  const rest = (c: SlideQuestionChoice | undefined) => { const { blockId: _b, correct: _c, targetId: _t, ...more } = c ?? { blockId: '' }; return more; };
  return liveChoices(after, on).every((c) => same(rest(was.get(c.blockId)), rest(c)));
}

// True when a question differs only in settings that patchQuestion can write.
export function easyQuestionChange(before: Slide, after: Slide): boolean {
  const a = before.question, b = after.question;
  if (!same(before.answerShuffle?.answers, after.answerShuffle?.answers)) return false;
  if (!a || !b) return !a && !b;
  const rest = (q: typeof a) => { const r: Record<string, unknown> = { ...q }; for (const k of EASY) delete r[k]; return r; };
  return same(rest(a), rest(b)) && easyChoices(before, after);
}

// An area of a hotspot question is written twice with the same id: on the
// slide, and again in the question's own list.
const AREA = /^clkArea/;
const stripMarks = (xml: string) => xml.replace(/<!--\/?mt[^>]*-->/g, '').replace(/(<trig) mt="[^"]*"/g, '$1');
const objectsOf = (xml: string) => new Map((kidOf(readSpans(xml).kids[0], 'shapeLst')?.kids ?? []).map((s) => [attrOf(xml, s, 'g') ?? '', s]));

// A list in the order the author has now. `items` are its entries, each with
// the answer it is (none for one Midline doesn't know, which keeps its place),
// and `make` writes an answer that is new to it.
function relist(items: { id?: string; text: string }[], want: string[], make: (id: string) => string): string {
  const has = new Set(items.map((x) => x.id));
  const kept = want.filter((id) => has.has(id));
  const byId = new Map(items.map((x) => [x.id, x]));
  let k = 0;
  const seq = items.map((x) => (x.id && kept.includes(x.id) ? byId.get(kept[k++])! : x));
  want.forEach((id, i) => {
    if (has.has(id)) return;
    const before = want.slice(0, i).reverse().map((p) => seq.findIndex((x) => x.id === p)).find((at) => at >= 0) ?? -1;
    seq.splice(before + 1, 0, { id, text: make(id) });
  });
  return seq.map((x) => x.text).join('');
}

// Changes those settings on the file's own question object. Only what the
// author changed is written. `gone` holds the ids of the objects taken off the
// slide, and `ids` the file's id of each block. Null when the slide has no
// single question, or an answer has no plain place in it.
export function patchQuestion(xml: string, before: Slide, after: Slide, fresh: string, gone: Set<string>, ids: Map<string, string>): string | null {
  const a = before.question, b = after.question;
  const [el, second] = questionsOf(xml);
  const list = el && kidOf(el, 'choices');
  const answers = (list?.kids ?? []).filter((c) => c.name === 'intrFreeChoice' || AREA.test(c.name));
  const names = (c: Span) => (AREA.test(c.name) ? ['g'] : ['shpG', 'shpMainGrpG']).map((k) => attrOf(xml, c, k) ?? '');
  const deleted = answers.some((c) => names(c).some((g) => gone.has(g)));
  if (!deleted && same(a, b) && same(before.answerShuffle, after.answerShuffle)) return xml;
  if (!el || second) return null;
  const props = kidOf(el, 'intrProps')!;
  const values: Record<string, string> = {};
  const shuffles = (s: Slide) => !!(s.question ? s.question.shuffle : s.answerShuffle?.on);
  if (shuffles(before) !== shuffles(after)) values.shuffle = String(shuffles(after));
  const linked = LAYER_REFS.filter(([k]) => a?.[k] !== b?.[k]);
  const made = questionsOf(fresh)[0];
  if (a?.points !== b?.points || a?.maxAttempts !== b?.maxAttempts || linked.length) {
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
  if (!patchAnswers()) return null;
  if (!same(a?.drag, b?.drag)) {
    const drag = kidOf(props, 'dragDrop') ?? kidOf(el, 'dragDrop');
    if (!drag) return null;
    const was = dragDropAttrs(a?.drag), now = dragDropAttrs(b?.drag);
    const changed = Object.fromEntries(Object.entries(now).filter(([k, v]) => was[k] !== v));
    if (Object.keys(changed).length) e.attrs(drag, changed);
  }
  return e.apply();

  // The question's list of answers, and what being one puts on an object.
  function patchAnswers(): boolean {
    const onBefore = new Set(placedIds(before)), on = new Set(placedIds(after));
    const target = (c: SlideQuestionChoice) => (c.targetId && on.has(c.targetId) ? c.targetId : undefined);
    const plain = (c: SlideQuestionChoice) => [c.blockId, !!c.correct, target(c)];
    const was = liveChoices(before, onBefore), now = liveChoices(after, on);
    if (!deleted && same(was.map(plain), now.map(plain))) return true;
    const objects = objectsOf(xml), theirs = objectsOf(fresh);
    const gOf = (id: string) => ids.get(id) ?? '-';
    const idOf = new Map([...was, ...now].map((c) => [gOf(c.blockId), c.blockId]));
    // A shape and its words are one object, so one answer.
    if (new Set(now.map((c) => gOf(c.blockId))).size !== now.length) return false;
    const answerOf = (c: Span) => names(c).map((g) => idOf.get(g)).find(Boolean);
    const wasBy = new Map(was.map((c) => [c.blockId, c])), nowBy = new Map(now.map((c) => [c.blockId, c]));
    const out = new Set(answers.filter((c) => names(c).some((g) => gone.has(g)) || (!!answerOf(c) && !nowBy.has(answerOf(c)!))));
    const left = answers.filter((c) => !out.has(c));
    const listed = new Set(left.map(answerOf));
    // One that was an answer already has to be in the file's list.
    if (now.some((c) => wasBy.has(c.blockId) && !listed.has(c.blockId)) || (!left.length && !now.length)) return false;
    const madeFor = (id: string) => (kidOf(made, 'choices')?.kids ?? []).find((c) => attrOf(fresh, c, AREA.test(c.name) ? 'g' : 'shpG') === gOf(id));
    const added = now.filter((c) => !wasBy.has(c.blockId));
    for (const c of added) {
      const entry = madeFor(c.blockId);
      if (!entry || !list || answers.some((x) => AREA.test(x.name) !== AREA.test(entry.name))) return false;
    }

    const entries: { id?: string; text: string }[] = [];
    for (const c of list?.kids ?? []) {
      if (out.has(c)) continue;
      const id = answers.includes(c) ? answerOf(c) : undefined;
      const from = id ? wasBy.get(id) : undefined, to = id ? nowBy.get(id) : undefined;
      let text = textOf(xml, c);
      if (from && to && !!from.correct !== !!to.correct && !AREA.test(c.name)) {
        if (!/<scoringData /.test(text)) return false;
        text = text.replace(/<scoringData [^>]*>/, (tag) => withAttr(tag, 'correct', String(!!to.correct)));
      }
      if (from && to && target(from) !== target(to)) {
        const entry = madeFor(id!);
        if (!entry) return false;
        const open = c.openEnd - c.start;
        const tag = ['matchShpG', 'matchShpMainGrpG'].reduce((t, k) => withAttr(t, k, attrOf(fresh, entry, k) ?? ''), text.slice(0, open));
        text = tag + text.slice(open);
      }
      entries.push({ id, text });
    }
    const want = now.map((c) => c.blockId);
    if (list) e.inner(list, relist(entries, want, (id) => stripMarks(textOf(fresh, madeFor(id)!))));
    // The order its drag items come in.
    const order = kidOf(kidOf(props, 'dragDrop') ?? kidOf(el, 'dragDrop'), 'order');
    if (order && (order.kids.length || b?.kind === 'dragDrop')) {
      const drop = new Set([...out].flatMap(names));
      const lines = order.kids.filter((g) => !drop.has(innerOf(xml, g))).map((g) => ({ id: idOf.get(innerOf(xml, g)), text: textOf(xml, g) }));
      const listedNow = new Set(lines.map((x) => x.id));
      e.inner(order, relist(lines, want.filter((id) => listedNow.has(id) || !wasBy.has(id)), (id) => `<g>${gOf(id)}</g>`));
    }

    // An area's right or wrong mark is on the area itself. Its copy in the
    // question follows it (matchAreas).
    if (b?.kind === 'hotspot' && answers.some((c) => AREA.test(c.name))) {
      for (const id of new Set([...was, ...now].map((c) => c.blockId))) {
        const mine = objects.get(gOf(id)), from = wasBy.get(id), to = nowBy.get(id);
        if (!mine) { if (to) return false; continue; }
        const mark = kidOf(mine, 'scoreData');
        if (!to) { if (mark) e.replace(mark, ''); continue; }
        if (from && !!from.correct === !!to.correct) continue;
        if (mark) { e.attrs(mark, { correct: String(!!to.correct) }); continue; }
        const theirMark = kidOf(theirs.get(gOf(id)), 'scoreData'), dial = kidOf(mine, 'dialData');
        if (!theirMark || !dial) return false;
        e.insert(dial.start, textOf(fresh, theirMark));
      }
      return true;
    }
    // A new answer needs a Selected state, and in a Pick One question the name
    // of the set its answers form.
    if (b?.kind === 'pickOne' || b?.kind === 'pickMany') for (const c of added) {
      const mine = objects.get(gOf(c.blockId)), other = theirs.get(gOf(c.blockId));
      if (!mine || !other) return false;
      const tag: Record<string, string> = {};
      const set = attrOf(fresh, other, 'grpId');
      if (set && !attrOf(xml, mine, 'grpId')) tag.grpId = set;
      const states = kidOf(mine, 'stateLst'), theirStates = kidOf(other, 'stateLst');
      const picked = (src: string, s: Span | undefined) => s?.kids.find((k) => attrOf(src, k, 'name') === 'Selected');
      const look = picked(fresh, theirStates);
      if (look && !picked(xml, states)) {
        if (!states) return false;
        e.inner(states, innerOf(xml, states) + (states.kids.length ? textOf(fresh, look) : innerOf(fresh, theirStates!)));
        if (!attrOf(xml, mine, 'initState')) tag.initState = 'Normal';
      }
      if (Object.keys(tag).length) e.attrs(mine, tag);
    }
    return true;
  }
}

// Once the slide is patched, the copy of each hotspot area in the question is
// made the same as the area on the slide again. Only the place in the drawing
// order is each one's own. `original` is the slide as the file had it. Null
// when the two did not match to begin with.
export function matchAreas(original: string, xml: string): string | null {
  const areasOf = (x: string) => questionsOf(x).filter((q) => /hotspot/i.test(q.name)).flatMap((q) => kidOf(q, 'choices')?.kids ?? []).filter((c) => AREA.test(c.name));
  const copies = areasOf(xml);
  if (!copies.length) return xml;
  const now = objectsOf(xml), was = objectsOf(original);
  const wasCopy = new Map(areasOf(original).map((c) => [attrOf(original, c, 'g'), c]));
  const bare = (x: string, s: Span) => textOf(x, s).replace(/^(<[^>]*?) zOrder="[^"]*"/, '$1');
  const e = new Edits(xml);
  for (const c of copies) {
    const g = attrOf(xml, c, 'g') ?? '';
    const area = now.get(g), old = was.get(g), oldCopy = wasCopy.get(g);
    if (!area) return null;
    if (old && oldCopy) {
      if (bare(original, old) === bare(xml, area)) continue;
      if (bare(original, old) !== bare(original, oldCopy)) return null;
    }
    const text = textOf(xml, area), open = area.openEnd - area.start;
    e.replace(c, withAttr(text.slice(0, open), 'zOrder', attrOf(xml, c, 'zOrder') ?? '0') + text.slice(open));
  }
  return e.apply();
}
