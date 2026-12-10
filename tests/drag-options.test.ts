// Drag and drop options on a freeform question (Slide.question.drag): snap
// styles, one item per target, where a missed item goes, one at a time, and
// the Drop Correct / Drop Incorrect / Drag Over states.
import { Runtime } from '../src/engine/runtime';
import { runAutopilot } from '../src/engine/autopilot';
import { questionProblems } from '../src/engine/slideQuestion';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const looks = { 'Drop Correct': { fill: '#0a0' }, 'Drop Incorrect': { fill: '#a00' }, 'Drag Over': { fill: '#00a' } };
const item = (id: string, y: number, states = true) => ({ id, type: 'shape', name: id, x: 0, y, w: 100, h: 40, props: {}, ...(states ? { customStates: looks } : {}) });
const target = (id: string, y: number) => ({ id, type: 'shape', name: id, x: 400, y, w: 300, h: 100, props: {}, customStates: { 'Drag Over': { fill: '#ff0' } } });
const make = (drag: any, extra: any = {}): any => ({
  id: 'p', title: 'Drag options', completion: { mode: 'allSlides', autoScore: true, passingScore: 50 },
  variables: [],
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' } },
  slides: [{
    id: 's', name: 's', width: 1280, height: 720, triggers: [],
    layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [item('d1', 0), item('d2', 100), item('d3', 200), target('t1', 0), target('t2', 300)] }],
    question: { kind: 'dragDrop', choices: [{ blockId: 'd1', targetId: 't1' }, { blockId: 'd2', targetId: 't2' }, { blockId: 'd3', targetId: 't1' }], ...(drag ? { drag } : {}), ...extra }
  }, { id: 'end', name: 'end', width: 1280, height: 720, triggers: [], layers: [{ id: 'eb', name: 'Base layer', visibleByDefault: true, blocks: [] }] }]
});
// Where an item's top left sits on the slide.
const at = (rt: Runtime, id: string, y: number) => { const o = rt.dragOffsetOf(id); return o ? [Math.round(o.x), Math.round(y + o.y)] : 'home'; };

// ---- snap styles ----
let rt = new Runtime(make(undefined));
rt.dropBlock('d1', 't1'); rt.dropBlock('d3', 't1');
eq('with no options the items fan out, as before', [at(rt, 'd1', 0), at(rt, 'd3', 200)], [[500, 30], [514, 44]]);

rt = new Runtime(make({ snap: 'center' }));
rt.dropBlock('d1', 't1'); rt.dropBlock('d3', 't1');
eq('center puts every item on the middle', [at(rt, 'd1', 0), at(rt, 'd3', 200)], [[500, 30], [500, 30]]);

rt = new Runtime(make({ snap: 'tile' }));
rt.dropBlock('d1', 't1'); rt.dropBlock('d3', 't1'); rt.dropBlock('d2', 't1');
eq('tile sets them side by side and wraps at the target edge', [at(rt, 'd1', 0), at(rt, 'd3', 200), at(rt, 'd2', 100)], [[406, 6], [512, 6], [406, 52]]);
rt.dropBlock('d1', 't2');
eq('taking one away closes the gap', [at(rt, 'd3', 200), at(rt, 'd2', 100), at(rt, 'd1', 0)], [[406, 6], [512, 6], [406, 306]]);

rt = new Runtime(make({ snap: 'stackRandom' }));
rt.dropBlock('d1', 't1');
const pile = at(rt, 'd1', 0) as number[];
eq('a loose pile stays near the middle', Math.abs(pile[0] - 500) <= 20 && Math.abs(pile[1] - 30) <= 15, true);
const again = new Runtime(make({ snap: 'stackRandom' }));
again.dropBlock('d1', 't1');
eq('and is the same pile every time', at(again, 'd1', 0), pile);

rt = new Runtime(make({ snap: 'free' }));
rt.dragMove('d1', { x: 433, y: 21 }, 't1');
rt.dropBlock('d1', 't1');
eq('free leaves the item where it was let go, and it still counts', [at(rt, 'd1', 0), rt.droppedTarget('d1')], [[433, 21], 't1']);

// ---- one per target ----
rt = new Runtime(make({ onePerTarget: true, snap: 'center' }));
rt.dropBlock('d1', 't1'); rt.dropBlock('d3', 't1');
eq('a second item on a full target sends the first one back', [rt.droppedTarget('d1'), at(rt, 'd1', 0), rt.droppedTarget('d3')], [null, 'home', 't1']);

// ---- where a missed item goes ----
rt = new Runtime(make({ returnTo: 'correct' }));
rt.dropBlock('d1', 't2');
eq('back to the start unless it lands on its own target', [rt.droppedTarget('d1'), at(rt, 'd1', 0)], [null, 'home']);
rt.dropBlock('d1', 't1');
eq('its own target takes it', rt.droppedTarget('d1'), 't1');

rt = new Runtime(make({ returnTo: 'never' }));
rt.dragMove('d1', { x: 150, y: 500 }, null);
rt.dropBlock('d1', null);
eq('never: it stays where it was let go, and counts for nothing', [at(rt, 'd1', 0), rt.droppedTarget('d1')], [[150, 500], null]);

rt = new Runtime(make(undefined));
rt.dragMove('d1', { x: 150, y: 500 }, null);
rt.dropBlock('d1', null);
eq('by default a miss goes home', at(rt, 'd1', 0), 'home');

// ---- one at a time ----
rt = new Runtime(make({ oneAtATime: true }));
const shown = () => ['d1', 'd2', 'd3'].filter((id) => rt.isBlockVisible(id));
eq('only the first item shows', shown(), ['d1']);
rt.dropBlock('d1', 't1');
eq('placing it brings the next', shown(), ['d1', 'd2']);
rt.dropBlock('d2', 't1'); rt.dropBlock('d3', 't1');
eq('until all are out', shown(), ['d1', 'd2', 'd3']);
rt.dropBlock('d2', null);
eq('an item taken back off is the next one up', shown(), ['d1', 'd2', 'd3']);
eq('targets are never held back', rt.isBlockVisible('t1'), true);

// ---- states ----
rt = new Runtime(make(undefined));
rt.dragMove('d1', { x: 400, y: 0 }, 't1');
eq('over a target, the item and the target show Drag Over', [rt.getBlockState('d1'), rt.getBlockState('t1')], ['custom:Drag Over', 'custom:Drag Over']);
rt.dragMove('d1', { x: 200, y: 0 }, null);
eq('and lose it when the item moves off', [rt.getBlockState('d1'), rt.getBlockState('t1')], ['normal', 'normal']);
rt.dragMove('d1', { x: 400, y: 0 }, 't1');
rt.dropBlock('d1', 't1');
rt.dropBlock('d2', 't1');
eq('the drop states wait for Submit', [rt.getBlockState('d1'), rt.getBlockState('d2'), rt.getBlockState('t1')], ['normal', 'normal', 'normal']);
rt.submit();
eq('Submit shows them', [rt.getBlockState('d1'), rt.getBlockState('d2'), rt.getBlockState('d3')], ['custom:Drop Correct', 'custom:Drop Incorrect', 'normal']);

rt = new Runtime(make({ dropStates: 'drop' }));
rt.dropBlock('d2', 't1');
eq('set to show at once, a wrong drop turns Drop Incorrect', rt.getBlockState('d2'), 'custom:Drop Incorrect');
rt.dropBlock('d2', 't2');
eq('moving it to the right target turns it Drop Correct', rt.getBlockState('d2'), 'custom:Drop Correct');
rt.dropBlock('d2', null);
eq('and going home clears it', rt.getBlockState('d2'), 'normal');

// An item without the states is left alone, and a state set by the author
// is not overwritten.
const plain = make({ dropStates: 'drop' });
plain.slides[0].layers[0].blocks[0] = item('d1', 0, false);
rt = new Runtime(plain);
rt.dropBlock('d1', 't1');
eq('an item with no drop states stays normal', rt.getBlockState('d1'), 'normal');
rt = new Runtime(make({ dropStates: 'drop' }));
rt.setBlockState('d1', 'visited');
rt.dropBlock('d1', 't1');
eq('a state the author set is kept', rt.getBlockState('d1'), 'visited');

// A finished question shows its answer with the states on coming back.
rt = new Runtime(make(undefined, { maxAttempts: 1 }));
rt.dropBlock('d1', 't1'); rt.dropBlock('d2', 't1');
rt.submit();
rt.enterSlide('end');
rt.enterSlide('s');
eq('coming back to a finished question shows the states again', [rt.getBlockState('d1'), rt.getBlockState('d2'), rt.droppedTarget('d2')], ['custom:Drop Correct', 'custom:Drop Incorrect', 't1']);

// Test course still passes and fails the question with every option on.
const solo = [{ blockId: 'd1', targetId: 't1' }, { blockId: 'd2', targetId: 't2' }, { blockId: 'd3' }];
for (const drag of [{ oneAtATime: true, snap: 'tile' }, { returnTo: 'correct', dropStates: 'drop' }, { onePerTarget: true }]) {
  const report = runAutopilot(make(drag, { choices: solo }));
  eq(`test course passes and fails with ${JSON.stringify(drag)}`, report.runs.map((r) => [r.ending, r.score]), [['finished', 100], ['finished', 0]]);
}
eq('two items for one target that holds one is a problem', questionProblems(make({ onePerTarget: true }).slides[0]).length, 1);
eq('and not otherwise', questionProblems(make({ onePerTarget: true }, { choices: solo }).slides[0]), []);

if (fails) { console.error(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
