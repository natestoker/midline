import { Runtime } from '../src/engine/runtime';
import { bankWant } from '../src/engine/banks';
import { authoredSlideId, authoredTriggerId, expandDraws } from '../src/engine/redraws';
import { runAutopilot } from '../src/engine/autopilot';
import { learnerSlideCount, runChecks } from '../src/publish/checks';
import { addRedraw } from '../src/editor/addRedraw';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const slide = (id: string, blocks: any[] = [], extra: any = {}) => ({ id, name: id, width: 1, height: 1, triggers: [], layers: [{ id: 'l_' + id, name: 'b', visibleByDefault: true, blocks }], ...extra });
const mc = (n: number) => ({ id: 'b' + n, type: 'multipleChoice', props: { question: `Q${n}`, choices: [{ id: 'a', text: 'A', correct: true }, { id: 'c', text: 'C' }] } });
const q = (n: number) => slide('q' + n, [mc(n), { id: 't' + n, type: 'text', props: { html: `<p>%mc_b${n}_correct% <a href="#slide:q1">one</a></p>` } }], { triggers: [{ id: 'tr' + n, name: '', event: 'onClick', sourceBlockId: 'b' + n, conditions: [{ variableId: 'v' + n, operator: '==', value: true }], actions: [{ type: 'goToSlide', slideId: 'q2' }, { type: 'showLayer', layerId: 'l_q' + n }] }] });
const stub = (over: any = {}, id = 'again') => slide(id, [], { drawAgain: { bankId: 'bk', draw: 2, shuffle: true, ...over } });
const mk = (over: any = {}, extra: any = {}) => ({
  id: 'p', title: 't',
  variables: [1, 2, 3, 4].map((n) => ({ id: 'v' + n, name: `mc_b${n}_correct`, type: 'boolean', defaultValue: false })),
  slides: [slide('intro'), q(1), q(2), q(3), q(4), slide('mid'), stub(over), slide('end')],
  banks: [{ id: 'bk', name: 'Pool', slideIds: ['q1', 'q2', 'q3', 'q4'], draw: 2, shuffle: false }], ...extra
}) as any;
const order = (rt: Runtime) => rt.effectiveSlides().map((s) => s.id);

const plain = mk({}, { slides: [slide('a')], banks: [] });
eq('a course without further draws comes back as is', expandDraws(plain) === plain, true);

const p = mk();
const x = expandDraws(p);
eq('the stand-in becomes a copy of each question', x.slides.map((s) => s.id), ['intro', 'q1', 'q2', 'q3', 'q4', 'mid', 'again', 'q2@again', 'q3@again', 'q4@again', 'end']);
eq('with a bank of its own', x.banks!.map((b) => [b.id, b.draw, b.slideIds.length]), [['bk', 2, 4], ['again', 2, 4]]);
const copy = x.slides[7] as any;
eq('objects, layers and triggers get ids of their own', [copy.layers[0].id, copy.layers[0].blocks[0].id, copy.triggers[0].id], ['l_q2@again', 'b2@again', 'tr2@again']);
eq('triggers follow the copy', [copy.triggers[0].sourceBlockId, copy.triggers[0].conditions[0].variableId, copy.triggers[0].actions[0].slideId, copy.triggers[0].actions[1].layerId], ['b2@again', 'v2@again', 'q2@again', 'l_q2@again']);
eq('so do links and values in text', copy.layers[0].blocks[1].props.html, '<p>%mc_b2@again_correct% <a href="#slide:again">one</a></p>');
eq('result variables are copied', x.variables.length, 8);
eq('the authored course is untouched', p.slides[6].drawAgain.draw, 2);
eq('expanding twice changes nothing', expandDraws(x) === x, true);

const seen = new Set<string>();
for (let i = 0; i < 40; i++) {
  const o = order(new Runtime(p));
  if (o.length !== 7) eq('each learner gets seven slides', o, 7);
  const [first, second] = [o.slice(1, 3), o.slice(4, 6)];
  if (!first.every((id) => /^q\d$/.test(id)) || !second.every((id) => id === 'again' || id.endsWith('@again'))) eq('each draw stays in its place', o, '');
  const names = second.map((id) => (id === 'again' ? 'q1' : id.split('@')[0]));
  if (first.some((id) => names.includes(id))) seen.add('repeat'); else seen.add('fresh');
}
eq('a question can come up in both draws, or not', [...seen].sort(), ['fresh', 'repeat']);
const rt = new Runtime(p);
rt.enterSlide('mid');
rt.stepSlide(1);
eq('Next enters the further draw', rt.getSnapshot().slideId, order(rt)[4]);
rt.enterSlide('mid');
rt.enterSlide('again');
const back = new Runtime(p);
back.restoreState(rt.exportResume());
eq('resume keeps both draws', order(back), order(rt));
// Whichever questions were drawn, also when a jump led to one that was not.
let same = true;
for (let i = 0; i < 40; i++) {
  const from = new Runtime(p); from.enterSlide('again');
  const to = new Runtime(p); to.restoreState(from.exportResume());
  same &&= JSON.stringify(order(to)) === JSON.stringify(order(from)) && to.getSnapshot().slideId === 'again';
}
eq('and a jump outside the draw does not change it', same, true);
eq('a learner sees seven slides', learnerSlideCount(p), 7);

// Questions only one of the draws gives.
const split = mk({ never: ['q1', 'q2'], draw: 0 }, {});
split.banks[0].never = ['q3', 'q4']; split.banks[0].draw = 0;
eq('never: each draw gives its own', [order(new Runtime(split)).slice(1, 3), order(new Runtime(split)).slice(4, 6).sort()], [['q1', 'q2'], ['again', 'q4@again']]);
eq('never counts out', bankWant(split.banks[0], split.banks[0].slideIds), 2);
eq('and the count follows', learnerSlideCount(split), 7);

// Quizzes, the bank gone, and pointing back at the authored slides.
const quiz = mk({}, { quizzes: [{ id: 'z', name: 'Z', slideIds: ['again'] }] });
eq('a quiz on the draw holds its copies', expandDraws(quiz).quizzes![0].slideIds, ['again', 'q2@again', 'q3@again', 'q4@again']);
eq('and is not said to be empty', runChecks(quiz, 'web').some((c) => /no scored questions/.test(c.title)), false);
eq('copies lead back to the slides that are edited', [authoredSlideId(p, 'again'), authoredSlideId(p, 'q3@again'), authoredSlideId(p, 'mid'), authoredTriggerId(p, 'tr3@again')], ['q1', 'q3', 'mid', 'tr3']);
const lost = mk({ bankId: 'gone' });
eq('without its bank the draw is skipped', order(new Runtime(lost)).includes('again'), false);
eq('and a check says so', runChecks(lost, 'web').some((c) => /question bank that was deleted/.test(c.title)), true);
eq('no such check on a good one', runChecks(p, 'web').some((c) => /"again"/.test(c.title)), false);
const report = runAutopilot(p);
eq('Test course plays it to the end', report.runs.every((r) => r.ending !== 'stuck' && r.ending !== 'loop'), true);

const made = mk({}, { quizzes: [{ id: 'z', name: 'Z', slideIds: ['q1', 'q2', 'q3', 'q4'] }] });
made.slides = made.slides.filter((s: any) => !s.drawAgain);
addRedraw(made, 'bk');
eq('a new draw goes after the bank, in its quiz', [made.slides[5].drawAgain, made.quizzes[0].slideIds.length], [{ bankId: 'bk', draw: 2, shuffle: false }, 5]);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log('ALL PASSED');
