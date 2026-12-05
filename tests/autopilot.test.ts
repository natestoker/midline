import { runAutopilot } from '../src/engine/autopilot';
import { createDemoProject } from '../src/schema/factory';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const blk = (id: string, type = 'button', props: any = {}) => ({ id, type, name: id, props: { label: id, ...props }, x: 0, y: 0, w: 10, h: 10 }) as any;
const slide = (id: string, blocks: any[] = [], triggers: any[] = [], extra: any = {}) =>
  ({ id, name: id, width: 1, height: 1, triggers, layers: [{ id: 'base_' + id, name: 'base', visibleByDefault: true, blocks }], ...extra });
const mk = (slides: any[], extra: any = {}) => ({ id: 'p', title: 't', variables: [], slides, ...extra }) as any;
let n = 0;
const trig = (event: string, actions: any[], extra: any = {}) => ({ id: 'T' + n++, event, conditions: [], actions, ...extra });
const kinds = (r: ReturnType<typeof runAutopilot>) => r.issues.map((i) => i.kind);

// 1. A plain three-slide course: Next all the way, completes.
let r = runAutopilot(mk([slide('a'), slide('b'), slide('c')]));
eq('linear: one run (nothing scored)', r.runs.map((x) => x.mode), ['pass']);
eq('linear: visits every slide in order', r.runs[0].path, ['a', 'b', 'c']);
eq('linear: completes, no issues', [r.runs[0].completed, r.issues], [true, []]);

// 2. Next hidden and nothing to click: stuck.
r = runAutopilot(mk([slide('a'), slide('b', [], [], { nav: { next: 'hide' } }), slide('c')]));
eq('stuck: reported on the slide it happened', r.issues.filter((i) => i.kind === 'stuck').map((i) => [i.slideId, i.sev]), [['b', 'error']]);

// 3. A button that jumps past slide b: b is never reached.
r = runAutopilot(mk([
  slide('a', [blk('skip')], [trig('onClick', [{ type: 'goToSlide', slideId: 'c' }], { sourceBlockId: 'skip' })], { nav: { next: 'hide' } }),
  slide('b'), slide('c')
], { completion: { mode: 'explicit' } }));
eq('jump: follows the button', r.runs[0].path, ['a', 'c']);
eq('jump: flags the skipped slide and the missing completion', kinds(r).sort(), ['noCompletion', 'unreached']);

eq('jump: an open course menu means the skipped slide is reachable',
  kinds(runAutopilot(mk([
    slide('a', [blk('skip')], [trig('onClick', [{ type: 'goToSlide', slideId: 'c' }], { sourceBlockId: 'skip' })], { nav: { next: 'hide' } }),
    slide('b'), slide('c')
  ], { completion: { mode: 'explicit' }, player: { next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, submit: { show: false, label: 'Submit' }, menu: { show: true } } }))),
  ['noCompletion']);

// 4. A scored quiz with a pass mark: right answers complete, wrong do not.
const quiz = (extraTriggers: any[] = []) => mk([
  slide('q', [blk('mc1', 'multipleChoice')]),
  slide('end', [], extraTriggers)
], { completion: { mode: 'passed', autoScore: true, passingScore: 80 } });
r = runAutopilot(quiz());
eq('quiz: two runs', r.runs.map((x) => [x.mode, x.completed, x.score]), [['pass', true, 100], ['fail', false, 0]]);
eq('quiz: no issues', r.issues, []);

// 5. A course that completes even when every answer is wrong.
r = runAutopilot(quiz([trig('onSlideLoad', [{ type: 'completeCourse' }])]));
eq('quiz: completing on a fail is flagged', kinds(r), ['failCompleted']);

// 6. Next locked until the question is answered: the autopilot answers, then moves on.
r = runAutopilot(mk([
  slide('q', [blk('mc1', 'multipleChoice')], [
    trig('onSlideLoad', [{ type: 'setPlayerButton', button: 'next', enabled: false }]),
    trig('onVariableChange', [{ type: 'setPlayerButton', button: 'next', enabled: true }], { watchVariableId: 'v_mc' })
  ]),
  slide('end')
], { variables: [{ id: 'v_mc', name: 'mc_mc1_correct', type: 'boolean', defaultValue: false }], completion: { mode: 'allSlides', autoScore: true } }));
eq('gate: answering unlocks Next', r.runs.map((x) => x.path), [['q', 'end'], ['q', 'end']]);

// 7. A slide graded by its own triggers (a freeform question).
r = runAutopilot(mk([
  slide('ff', [blk('right'), blk('wrong')], [
    trig('onClick', [{ type: 'markCorrect' }], { sourceBlockId: 'right' }),
    trig('onClick', [{ type: 'markIncorrect' }], { sourceBlockId: 'wrong' })
  ]),
  slide('end')
], { completion: { mode: 'passed', autoScore: true } }));
eq('freeform: the right button in the pass run, the wrong one in the fail run', r.runs.map((x) => x.score), [100, 0]);

// 8. The demo course plays clean.
const demo = runAutopilot(createDemoProject());
eq('demo course: no errors', demo.issues.filter((i) => i.sev === 'error').map((i) => i.title), []);
console.log('   demo:', demo.runs.map((x) => `${x.mode} ${x.ending} ${x.path.length} slides`).join(' | '), '|', demo.issues.map((i) => i.title).join('; '));

// Codex, #11: only what a learner can reach.
r = runAutopilot(mk([
  slide('a', [blk('done')], [trig('onSubmit', [{ type: 'completeCourse' }]), trig('onClick', [{ type: 'nextSlide' }], { sourceBlockId: 'done' })], { nav: { submit: 'hide', next: 'hide' } }),
  slide('b')
], { completion: { mode: 'explicit' } }));
eq('a hidden Submit is never pressed', r.runs[0].completed, false);

const modalSlide = {
  id: 'a', name: 'a', width: 1, height: 1, nav: { next: 'hide' },
  triggers: [trig('onClick', [{ type: 'goToSlide', slideId: 'b' }], { sourceBlockId: 'under' })],
  layers: [
    { id: 'base_a', name: 'base', visibleByDefault: true, blocks: [blk('under')] },
    { id: 'M', name: 'Modal', visibleByDefault: true, modal: true, blocks: [] }
  ]
};
r = runAutopilot(mk([modalSlide, slide('b')]));
eq('a button under an open modal layer is out of reach', [r.runs[0].path, kinds(r).includes('stuck')], [['a'], true]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
