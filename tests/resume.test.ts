import { Runtime } from '../src/engine/runtime';
import { encodeResume, decodeResume } from '../src/tracking/adapter';
import { idsForKeys, keyOf, keysOf, rememberLayout } from '../src/engine/resumeKeys';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`); };
let seed = 1; // the same ids on every run
const uid = () => { seed = (seed * 48271) % 2147483647; return seed.toString(36).padStart(8, '0'); };
const build = (nSlides: number, nVars: number, every: number) => {
  const slides = Array.from({ length: nSlides }, (_, i) => ({ id: 'sld_' + uid(), name: 's' + i, width: 1, height: 1, triggers: [],
    layers: [{ id: 'lay_' + uid(), name: 'b', visibleByDefault: true, blocks: i % every === 0 ? [{ id: 'blk_' + uid(), type: 'multipleChoice', props: {} }] : [] }] }));
  const variables = Array.from({ length: nVars }, (_, i) => ({ id: 'var_' + uid(), name: 'flag_number_' + i, type: 'number', defaultValue: 0 }));
  return { id: 'p', title: 't', slides, variables, completion: { mode: 'allSlides', autoScore: true, maxAttempts: 3 } } as any;
};
const play = (project: any) => {
  const rt = new Runtime(project);
  project.slides.forEach((s: any) => rt.enterSlide(s.id));
  project.variables.forEach((v: any) => rt.setVariable(v.id, 7));
  project.slides.flatMap((s: any) => s.layers[0].blocks).forEach((b: any, i: number) => { rt.reportInteraction(b.id, 'x', i % 3 !== 0); rt.reportInteraction(b.id, 'x', i % 2 === 0); });
  return rt;
};
// big course: 250 slides, 90 variables, 125 questions
const big = build(250, 90, 2);
let rt = play(big);
const rich = JSON.stringify(rt.getResumeState());
const compact = encodeResume(rt.exportResume());
console.log(`   rich ${rich.length} chars (old format would be trimmed to fit) | compact ${compact.length} chars`);
eq('compact is much smaller than rich', compact.length < rich.length / 2, true);
const rt2 = new Runtime(build(250, 90, 2));
// round trip on the SAME project
rt2.restoreState(decodeResume(encodeResume(play(big).exportResume()))!);
const back = new Runtime(big); back.restoreState(decodeResume(encodeResume(rt.exportResume()))!);
eq('score restored', back.getScore(), rt.getScore());
eq('position restored', back.getSnapshot().slideId, rt.getSnapshot().slideId);
eq('all slides viewed restored', back.getResumeState().viewedSlideIds.length, 250);
eq('answers restored', JSON.stringify(back.getResumeState().answers), JSON.stringify(rt.getResumeState().answers));
eq('attempts restored', JSON.stringify(back.getResumeState().attempts), JSON.stringify(rt.getResumeState().attempts));
eq('variables restored', Object.keys(back.getResumeState().variables).length, 90);
eq('stays under the SCORM 1.2 cap', compact.length <= 4000, true);

// progress from a course that shares no slide with this one
const other = build(251, 90, 2);
const e1 = new Runtime(other); e1.restoreState(decodeResume(compact)!);
eq('no slide in common: starts at slide 1, viewed ignored', [e1.getSnapshot().slideId === other.slides[0].id, e1.getResumeState().viewedSlideIds.length], [true, 1]);
eq('no slide in common: variables still restored', Object.keys(e1.getResumeState().variables).length, 90);

// The course is changed and published again ---------------------------------
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
// Six slides a..f; b, d and f ask a question (qb, qd, qf).
const mk = (id: string, question = false): any => ({ id, name: id, width: 1, height: 1, triggers: [],
  layers: [{ id: 'l' + id, name: 'b', visibleByDefault: true, blocks: question ? [{ id: 'q' + id, type: 'multipleChoice', props: {} }] : [] }] });
const base = (): any => ({ id: 'p', title: 't', variables: [], completion: { mode: 'allSlides', autoScore: true, maxAttempts: 3 },
  slides: [mk('a'), mk('b', true), mk('c'), mk('d', true), mk('e'), mk('f', true)] });
const after = (then: any, now: any, steps: (r: Runtime) => void, edit: (saved: any) => void = () => {}) => {
  const first = new Runtime(then); steps(first);
  const saved: any = JSON.parse(encodeResume(first.exportResume())); edit(saved);
  const again = new Runtime(now); again.restoreState(decodeResume(JSON.stringify(saved))!);
  const s = again.getResumeState();
  return { at: again.getSnapshot().slideId, viewed: [...s.viewedSlideIds].sort().join(''), answers: s.answers ?? {}, attempts: s.attempts ?? {}, rt: again, first };
};
const look = (r: { at: string; viewed: string; answers: unknown }) => [r.at, r.viewed, r.answers];
const toD = (r: Runtime) => { r.enterSlide('b'); r.reportInteraction('qb', 'x', true); r.enterSlide('c'); r.enterSlide('d'); r.reportInteraction('qd', 'x', false); };
const want = ['d', 'abcd', { qb: true, qd: false }];
const change = (fn: (p: any) => void) => { const p = base(); fn(p); return p; };
const added = change((p) => p.slides.splice(1, 0, mk('n', true)));
const moved = change((p) => p.slides.unshift(p.slides.pop()));
const swapped = change((p) => { p.slides.splice(2, 1); p.slides.push(mk('z')); });
eq('unchanged course', look(after(base(), base(), toD)), want);
eq('slide added', look(after(base(), added, toD)), want);
eq('slides moved', look(after(base(), moved, toD)), want);
eq('attempts follow the question', after(base(), moved, toD).attempts, { qb: 1, qd: 1 });
eq('one deleted, one added: same count, other slides', look(after(base(), swapped, toD)), ['d', 'abd', { qb: true, qd: false }]);
eq('current slide deleted: the one before it', look(after(base(), change((p) => p.slides.splice(3, 1)), toD)), ['c', 'abc', { qb: true }]);
eq('first slide deleted while on it: the next one', after(base(), change((p) => p.slides.shift()), () => {}).at, 'b');
eq('question deleted, slide kept', look(after(base(), change((p) => { p.slides[1].layers[0].blocks = []; }), toD)), ['d', 'abcd', { qd: false }]);

// No room for the keys: the slide is still right, and nothing is put on a wrong one.
const dropKeys = (s: any) => { delete s.sk; delete s.qk; };
eq('without keys, unchanged course', look(after(base(), base(), toD, dropKeys)), want);
eq('without keys, slides moved', look(after(base(), moved, toD, dropKeys)), ['d', 'd', {}]);

// Progress saved before the keys existed.
const old = (s: any) => { for (const k of ['fp', 'ck', 'sk', 'qk', 'bi', 'zk']) delete s[k]; };
const remembered = (now: any) => ({ ...now, resumeBase: rememberLayout(base()).resumeBase });
eq('old progress, unchanged course', look(after(base(), base(), toD, old)), want);
eq('old progress, slide added', look(after(base(), remembered(added), toD, old)), want);
eq('old progress, slides moved', look(after(base(), remembered(moved), toD, old)), want);
eq('old progress, slide swapped', look(after(base(), remembered(swapped), toD, old)), ['d', 'abd', { qb: true, qd: false }]);
eq('old progress, nothing remembered, slide added: starts over', look(after(base(), added, toD, old)), ['a', 'a', {}]);
eq('the layout is written down once', rememberLayout(remembered(moved)).resumeBase![0][0], 'a');

// Question banks: the same questions come back.
const banked = (ids: string[], slides: any[], draw = 2): any => ({ ...base(), slides, banks: [{ id: 'bank', name: 'B', slideIds: ids, draw, shuffle: true }] });
const five = ['q1', 'q2', 'q3', 'q4', 'q5'];
const bankOld = () => banked(five, [mk('a'), ...five.map((i) => mk(i, true)), mk('e')]);
const bankNew = banked(['q5', 'q4', 'q3', 'q2', 'q1', 'q6'], [mk('n'), mk('a'), ...['q5', 'q4', 'q3', 'q2', 'q1', 'q6'].map((i) => mk(i, true)), mk('e')]);
const drawnIn = (r: Runtime) => r.effectiveSlides().map((s) => s.id).filter((i) => i.startsWith('q'));
const sorted = (o: any) => JSON.stringify(Object.entries(o ?? {}).sort());
const answerDraw = (r: Runtime) => drawnIn(r).forEach((id, i) => { r.enterSlide(id); r.reportInteraction('q' + id, 'x', i === 0); });
for (const [label, edit, now] of [['new', () => {}, bankNew], ['old', old, { ...bankNew, resumeBase: rememberLayout(bankOld()).resumeBase }]] as const) {
  let ok = true;
  for (let i = 0; i < 25; i++) {
    const r = after(bankOld(), copy(now), answerDraw, edit);
    ok &&= JSON.stringify(drawnIn(r.rt)) === JSON.stringify(drawnIn(r.first)) && sorted(r.answers) === sorted(r.first.getResumeState().answers) && r.at === drawnIn(r.first)[1];
  }
  eq(`bank reordered and grown, ${label} progress: same draw and answers`, ok, true);
}
let topped = true;
for (let i = 0; i < 25; i++) {
  const first = new Runtime(bankOld()); answerDraw(first);
  const [gone, kept] = drawnIn(first);
  const p = bankOld(); p.slides = p.slides.filter((s: any) => s.id !== gone); p.banks[0].slideIds = five.filter((x) => x !== gone);
  const again = new Runtime(p); again.restoreState(decodeResume(encodeResume(first.exportResume()))!);
  const now = drawnIn(again);
  topped &&= now.length === 2 && now.includes(kept) && !now.includes(gone) && again.getSnapshot().slideId === kept;
}
eq('drawn question deleted: the other stays, one is made up', topped, true);

// No room for the keys: the question the learner was on joins the new draw.
let inside = true;
for (let i = 0; i < 25; i++) {
  const r = after(bankOld(), copy(bankNew), answerDraw, (s) => { for (const k of ['sk', 'qk', 'bi']) delete s[k]; });
  inside &&= r.at === drawnIn(r.first)[1] && drawnIn(r.rt).includes(r.at) && drawnIn(r.rt).length === 2;
}
eq('without keys, a bank question is in the draw it comes back to', inside, true);

// Two ids that would share a short key.
const twins = (() => { const seen = new Map<string, string>(); for (let i = 0; ; i++) { const k = keyOf('t' + i); if (seen.has(k)) return [seen.get(k)!, 't' + i]; seen.set(k, 't' + i); } })();
eq('they get longer keys, so their order can change', idsForKeys(keysOf(['x', ...twins]), 3, [twins[1], 'y', twins[0], 'x']), ['x', ...twins]);
eq('a key that fits two ids now is taken as gone', idsForKeys(keysOf([twins[0], 'x']), 2, ['x', ...twins]), [null, 'x']);
const pair = (order: number[]) => { const p = base(); p.slides[0] = mk(twins[0]); p.slides[2] = mk(twins[1]); return { ...p, slides: order.map((i) => p.slides[i]) }; };
eq('and the learner lands on the right one', after(pair([0, 1, 2, 3, 4, 5]), pair([2, 1, 0, 3, 4, 5]), (r) => r.enterSlide(twins[1])).at, twins[1]);

// legacy (id-keyed) state still restores
const small = build(5, 2, 1); const r0 = play(small);
const legacy = JSON.stringify(r0.getResumeState());
const l = new Runtime(small); l.restoreState(decodeResume(legacy)!);
eq('legacy rich state restores', [l.getScore(), l.getResumeState().viewedSlideIds.length], [r0.getScore(), 5]);

// over the cap: shed variables first, keep score + answers
const huge = build(400, 300, 1); const rh = play(huge);
const enc = encodeResume(rh.exportResume());
eq('even a huge course stays under the cap', enc.length <= 4000, true);
const dec: any = JSON.parse(enc);
eq('huge course keeps position and score', [typeof dec.si, dec.sc], ['number', rh.getScore()]);
eq('a huge course knows its slide after a change', (() => { const p = copy(huge); p.slides.unshift(mk('new')); const r = new Runtime(p); r.restoreState(decodeResume(enc)!); return r.getSnapshot().slideId; })(), huge.slides[399].id);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
