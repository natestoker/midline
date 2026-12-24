import { Runtime } from '../src/engine/runtime';
import { answersToShuffle, shuffleAnswers } from '../src/engine/shuffleAnswers';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const block = (id: string, y: number) => ({ id, type: 'shape', name: id, x: 10, y, w: 50, h: 20, props: {} });
const slide = (id: string, over: any = {}) => ({ id, name: id, width: 900, height: 500, triggers: [], layers: [{ id: `l_${id}`, name: 'b', visible: true, blocks: [block('a', 0), block('b', 100), block('c', 200), block('other', 300)] }], ...over });
const mk = (slides: any[], extra: any = {}) => ({ id: 'p', title: 't', variables: [], slides, ...extra }) as any;
const picks = { kind: 'pickOne', shuffle: true, choices: [{ blockId: 'a', correct: true }, { blockId: 'b' }, { blockId: 'c' }] };
const ys = (p: any, i = 0) => Object.fromEntries(p.slides[i].layers[0].blocks.map((b: any) => [b.id, b.y]));

const p = mk([slide('s', { question: picks })]);
const before = JSON.stringify(p);
const seen = new Set<string>();
for (let i = 0; i < 60; i++) {
  const at = ys(shuffleAnswers(p));
  seen.add(JSON.stringify(at));
  if (at.other !== 300) eq('objects that are no answers stay', at.other, 300);
  if ([at.a, at.b, at.c].sort((x, y) => x - y).join() !== '0,100,200') eq('answers trade places only', at, 'a permutation');
}
eq('learners get different orders', seen.size > 3, true);
eq('the course itself is not changed', JSON.stringify(p), before);
eq('shuffle off leaves the slide alone', ys(shuffleAnswers(mk([slide('s', { question: { ...picks, shuffle: undefined } })]))), { a: 0, b: 100, c: 200, other: 300 });
eq('answers graded by triggers shuffle when that is on', answersToShuffle(slide('s', { answerShuffle: { answers: [['a'], ['b']], on: true } }) as any).length > 0, true);

// A jump to a bank from outside starts with the first question drawn.
const s = [slide('intro', { triggers: [{ id: 't', event: 'onSlideLoad', conditions: [], actions: [] }] }), ...[1, 2, 3, 4].map((n) => slide(`q${n}`)), slide('end')];
const banks = [{ id: 'bk', name: 'B', slideIds: ['q1', 'q2', 'q3', 'q4'], draw: 2, shuffle: true }];
let right = 0;
for (let i = 0; i < 30; i++) {
  const c = mk(s.map((x) => ({ ...x })), { banks });
  c.slides[0] = slide('intro', { triggers: [{ id: 't', name: 't', event: 'onClick', sourceBlockId: 'a', conditions: [], actions: [{ type: 'goToSlide', slideId: 'q1' }] }] });
  const rt = new Runtime(c);
  rt.start?.();
  rt.clickBlock('a');
  if (rt.getSnapshot().slideId === rt.effectiveSlides()[1].id) right++;
}
eq('a jump to a bank lands on the first question drawn', right, 30);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
