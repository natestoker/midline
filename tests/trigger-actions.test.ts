import { Runtime } from '../src/engine/runtime';
import { createForge, runAuthorJs } from '../src/engine/forge';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const blk = (id: string) => ({ id, type: 'text', props: {} }) as any;
const slide = (id: string, triggers: any[] = []) => ({ id, name: id, width: 1, height: 1, triggers,
  layers: [{ id: 'l_' + id, name: 'base', visibleByDefault: true, blocks: [blk('b_' + id)] }] });
const mk = (slides: any[], variables: any[] = []) => ({ id: 'p', title: 't', variables, slides }) as any;
const trig = (event: string, actions: any[], extra: any = {}) => ({ id: 't' + Math.random(), event, conditions: [], actions, ...extra });
const cur = (rt: Runtime) => rt.getSnapshot().slideId;

// next / prev stop at the ends
let rt = new Runtime(mk([slide('s0', [trig('onKeyPress', [{ type: 'nextSlide' }], { key: 'ArrowRight' }), trig('onKeyPress', [{ type: 'prevSlide' }], { key: 'ArrowLeft' })]), slide('s1'), slide('s2')]));
eq('prev on first slide is a no-op', (rt.keyPress('ArrowLeft'), cur(rt)), 's0');
eq('ArrowRight -> next slide', (rt.keyPress('ArrowRight'), cur(rt)), 's1');
rt.stepSlide(1); rt.stepSlide(1);
eq('next on last slide is a no-op', cur(rt), 's2');
rt.stepSlide(-1);
eq('stepSlide back', cur(rt), 's1');

// key matching
rt = new Runtime(mk([slide('s0', [trig('onKeyPress', [{ type: 'setScore', score: 10 }], { key: 'a' }), trig('onKeyPress', [{ type: 'setScore', score: 20 }], { key: ' ' })])]));
eq('unmatched key returns false', rt.keyPress('z'), false);
eq('matched key returns true', rt.keyPress('a'), true);
eq('uppercase A matches a', (rt.keyPress('A'), rt.getScore()), 10);
eq('space matches', (rt.keyPress(' '), rt.getScore()), 20);
eq('trigger without key never fires', new Runtime(mk([slide('s0', [trig('onKeyPress', [{ type: 'completeCourse' }])])])).keyPress('Enter'), false);
eq('key trigger on another slide does not fire', (() => { const r = new Runtime(mk([slide('s0'), slide('s1', [trig('onKeyPress', [{ type: 'completeCourse' }], { key: 'Enter' })])])); return r.keyPress('Enter'); })(), false);

// resetBlock / resetVariable
const vars = [{ id: 'v1', name: 'n', type: 'number', defaultValue: 5 }];
rt = new Runtime(mk([slide('s0', [
  trig('onKeyPress', [{ type: 'hideBlock', blockId: 'b_s0' }, { type: 'setState', blockId: 'b_s0', state: 'disabled' }, { type: 'setVariable', variableId: 'v1', value: 99 }], { key: 'h' }),
  trig('onKeyPress', [{ type: 'resetBlock', blockId: 'b_s0' }, { type: 'resetVariable', variableId: 'v1' }], { key: 'r' })])], vars));
rt.keyPress('h');
eq('hidden + disabled + changed', [rt.isBlockVisible('b_s0'), rt.getBlockState('b_s0'), rt.variableById('v1')], [false, 'disabled', 99]);
rt.keyPress('r');
eq('reset restores visibility, state, default', [rt.isBlockVisible('b_s0'), rt.getBlockState('b_s0'), rt.variableById('v1')], [true, 'normal', 5]);

// resetVariable fires onVariableChange triggers
rt = new Runtime(mk([slide('s0', [
  trig('onVariableChange', [{ type: 'setScore', score: 42 }], { watchVariableId: 'v1' }),
  trig('onKeyPress', [{ type: 'setVariable', variableId: 'v1', value: 9 }], { key: 'x' }),
  trig('onKeyPress', [{ type: 'resetVariable', variableId: 'v1' }], { key: 'y' })])], vars));
rt.keyPress('x'); (rt as any).lastScore = 0; (rt as any).scoreSet = false;
rt.keyPress('y');
eq('resetVariable triggers onVariableChange', rt.getScore(), 42);

// restartSlide: re-enters, resets layers/states, rewinds the clock, and never loops forever
rt = new Runtime(mk([slide('s0', [
  trig('onKeyPress', [{ type: 'hideBlock', blockId: 'b_s0' }], { key: 'h' }),
  trig('onKeyPress', [{ type: 'restartSlide' }], { key: 'r' })])]));
const effects: any[] = []; rt.onEffect((a) => effects.push(a));
rt.keyPress('h'); rt.keyPress('r');
eq('restartSlide resets visibility', rt.isBlockVisible('b_s0'), true);
eq('restartSlide asks the player to rewind', effects.map(e => e.type), ['restartTimeline']);
const loopy = new Runtime(mk([slide('s0', [trig('onSlideLoad', [{ type: 'restartSlide' }])])]));
eq('restartSlide inside onSlideLoad stops at the depth cap', loopy.currentSlide().id, 's0');

// executeJs / exitCourse go to the player as effects
rt = new Runtime(mk([slide('s0', [trig('onKeyPress', [{ type: 'executeJs', code: 'x' }, { type: 'exitCourse' }], { key: 'e' })])]));
const fx: any[] = []; rt.onEffect((a) => fx.push(a));
rt.keyPress('e');
eq('executeJs and exitCourse reach the player', fx.map(a => a.type), ['executeJs', 'exitCourse']);

// author JS: forge API works, errors are swallowed
rt = new Runtime(mk([slide('s0'), slide('s1'), slide('s2')], [{ id: 'v1', name: 'count', type: 'number', defaultValue: 0 }]));
runAuthorJs('forge.setVariable("count", forge.getVariable("count") + 7); forge.nextSlide(); forge.goToSlide(3);', createForge(rt), {});
eq('forge set/get/goToSlide', [rt.variableById('v1'), cur(rt)], [7, 's2']);
const origErr = console.error; let logged = 0; console.error = () => { logged++; };
runAuthorJs('throw new Error("boom")', createForge(rt), {});
runAuthorJs('this is not js', createForge(rt), {});
console.error = origErr;
eq('script errors are logged, not thrown', logged, 2);
rt.completeCourse();
// Variable math (Storyline's multiply, divide, modulus, random, toggle, copy)
{
  const mvars = [
    { id: 'n', name: 'n', type: 'number', defaultValue: 7 },
    { id: 'b', name: 'b', type: 'boolean', defaultValue: false },
    { id: 's', name: 's', type: 'string', defaultValue: 'x' },
    { id: 'r', name: 'r', type: 'number', defaultValue: 0 }
  ];
  const m = (key: string, op: string, extra: any = {}, variableId = 'n') => trig('onKeyPress', [{ type: 'mathVariable', variableId, op, ...extra }], { key });
  const r = new Runtime(mk([slide('s0', [
    m('1', 'multiply', { value: 3 }), m('2', 'divide', { value: 2 }), m('3', 'modulus', { value: 4 }), m('4', 'divide', { value: 0 }),
    m('5', 'toggle', {}, 'b'), m('6', 'copy', { fromVariableId: 'n' }, 's'), m('7', 'copy', { fromVariableId: 's' }, 'r'),
    m('8', 'random', { value: 3, max: 5 }, 'r'),
    m('e', 'random', { value: 1.2, max: 1.8 }, 'r'), m('a', 'multiply', { value: 3 }, 'b'), m('c', 'toggle', {}, 'n'), m('d', 'random', { value: 1, max: 6 }, 's')
  ])], mvars));
  const v = (id: string) => r.getSnapshot().variables[id];
  r.keyPress('1'); eq('multiply', v('n'), 21);
  r.keyPress('2'); eq('divide', v('n'), 10.5);
  r.keyPress('3'); eq('modulus', v('n'), 2.5);
  r.keyPress('4'); eq('divide by zero leaves the value', v('n'), 2.5);
  r.keyPress('5'); eq('toggle', v('b'), true);
  r.keyPress('5'); eq('toggle back', v('b'), false);
  r.keyPress('6'); eq('copy a number into text keeps text', v('s'), '2.5');
  r.keyPress('7'); eq('copy text into a number keeps a number', v('r'), 2.5);
  const seen = new Set<unknown>();
  for (let i = 0; i < 200; i++) { r.keyPress('8'); seen.add(v('r')); }
  eq('random stays in range and hits both ends', [...seen].sort(), [3, 4, 5]);
  // Codex on #30: an operation never changes a variable's type.
  r.keyPress('a'); eq('multiply on a true/false does nothing', v('b'), false);
  r.keyPress('c'); eq('toggle on a number does nothing', v('n'), 2.5);
  r.keyPress('d'); eq('random on text does nothing', v('s'), '2.5');
  const before = v('r'); r.keyPress('e'); eq('random with no whole number between the bounds does nothing', v('r'), before);
}

// Media end and lose focus fire their own triggers only
{
  const r = new Runtime(mk([slide('s0', [
    trig('onMediaEnd', [{ type: 'setScore', score: 11 }], { sourceBlockId: 'b_s0' }),
    trig('onLoseFocus', [{ type: 'setScore', score: 22 }], { sourceBlockId: 'b_s0' })
  ])]));
  r.mediaEnded('other'); eq('media end on another block does nothing', r.getScore(), null);
  r.mediaEnded('b_s0'); eq('media end fires', r.getScore(), 11);
  r.blockLostFocus('b_s0'); eq('lose focus fires', r.getScore(), 22);
}

// Layer options: hide other layers
{
  const layer = (id: string, extra: any = {}) => ({ id, name: id, visibleByDefault: false, blocks: [], ...extra });
  const s0: any = slide('s0', [
    trig('onKeyPress', [{ type: 'showLayer', layerId: 'a' }], { key: 'a' }),
    trig('onKeyPress', [{ type: 'showLayer', layerId: 'b' }], { key: 'b' }),
    trig('onKeyPress', [{ type: 'showLayer', layerId: 'c' }], { key: 'c' })
  ]);
  s0.layers.push(layer('a'), layer('b'), layer('c', { hideOthers: true }));
  const r = new Runtime(mk([s0]));
  r.keyPress('a'); r.keyPress('b');
  eq('plain layers stack', ['a', 'b', 'c'].map((id) => r.isLayerVisible(id)), [true, true, false]);
  r.keyPress('c');
  eq('a hide-others layer hides the rest but not the base', ['l_s0', 'a', 'b', 'c'].map((id) => r.isLayerVisible(id)), [true, false, false, true]);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
