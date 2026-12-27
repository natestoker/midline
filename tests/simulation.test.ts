import { LOOK_H, LOOK_W, ScreenWatcher, buildSimulation, instruction, simulationEnd, stepProblem, type SimStep } from '../src/shared/simulation';
import type { Slide } from '../src/schema/types';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const step = (s: Partial<SimStep>): SimStep => ({ id: 'x', src: 'data:,', w: 1600, h: 1000, action: 'click', ...s });
const size = { width: 1280, height: 720 };
const box = { x: 0.1, y: 0.8, w: 0.1, h: 0.05 };
const names = (s: Slide, l = 0) => s.layers[l]?.blocks.map((b) => b.name);
const actions = (s: Slide) => s.triggers.map((t) => `${t.event}: ${t.actions.map((a) => a.type).join()}`);

eq('a click needs a spot', stepProblem(step({})), 'Mark where to click');
eq('typing needs words', stepProblem(step({ action: 'type', box })), 'Say what to type');
eq('looking needs nothing', stepProblem(step({ action: 'none' })), null);
eq('ready instructions', [instruction(step({ target: 'the Save button' })), instruction(step({ action: 'type', text: 'Ann' })), instruction(step({ action: 'key', text: 'Escape' })), instruction(step({ say: 'Go on.' }))], ['Click the Save button.', 'Type "Ann".', 'Press Esc.', 'Go on.']);

const all = [step({ box, target: 'the Save button' }), step({ action: 'type', text: 'Ann', box }), step({ action: 'key', text: 'Enter' }), step({ action: 'none', say: 'Look <here>' })];
const view = buildSimulation(all, 'view', size);
eq('view: every slide plays on by itself', view.slides.map((s) => [s.timeline?.autoAdvance, s.triggers.length]), [[true, 0], [true, 0], [true, 0], [true, 0]]);
eq('view: the pointer shows where there is a spot', view.slides.map((s) => names(s)!.includes('Pointer')), [true, true, false, false]);
const shot = view.slides[0].layers[0].blocks[0];
eq('the screen keeps its shape, centered', [shot.x, shot.y, shot.w, shot.h], [64, 0, 1152, 720]);
const words = view.slides[0].layers[0].blocks.find((b) => b.name === 'Instruction')!;
eq('words go to the top when the spot is low', words.y < 100, true);
eq('words are safe HTML', JSON.stringify(view.slides[3]).includes('Look &lt;here&gt;'), true);

const end = simulationEnd(size);
eq('the ending fills the slide size and leads nowhere', [end.width, end.height, names(end), actions(end)], [1280, 720, ['Panel', 'Finished'], []]);

const tryIt = buildSimulation(all, 'try', size);
eq('try: a click', actions(tryIt.slides[0]), ['onClick: showLayer', 'onClick: nextSlide']);
eq('try: the right spot is above the rest', names(tryIt.slides[0])!.indexOf('Right spot') > names(tryIt.slides[0])!.indexOf('Anywhere else'), true);
eq('try: help rings the spot', names(tryIt.slides[0], 1), ['Highlight']);
eq('try: a key, with a way on', actions(tryIt.slides[2]), ['onKeyPress: nextSlide', 'onClick: nextSlide']);
eq('try: reading only', actions(tryIt.slides[3]), []);
eq('one variable for the typed words', tryIt.variables.length, 1);

const test = buildSimulation(all, 'test', size);
eq('test: right and wrong are scored', actions(test.slides[0]), ['onClick: markIncorrect,showLayer', 'onClick: markCorrect,nextSlide', 'onClick: nextSlide']);
eq('test: the ready sentence is not shown', names(test.slides[0])!.includes('Task'), false);
eq('test: learners can\'t skip a step', test.slides.map((s) => s.nav?.next ?? 'shown'), ['hide', 'hide', 'hide', 'shown']);
for (const s of [...tryIt.slides, ...test.slides, ...view.slides]) {
  const known = new Set([...s.layers.map((l) => l.id), ...s.layers.flatMap((l) => l.blocks.map((b) => b.id))]);
  const refs = s.triggers.flatMap((t) => [t.sourceBlockId, ...t.actions.map((a) => ('layerId' in a ? a.layerId : undefined))]).filter(Boolean) as string[];
  if (!refs.every((r) => known.has(r))) eq(`${s.name}: triggers name things that exist`, refs, [...known]);
}

const screen = (n: number, v = 200) => { const d = new Uint8ClampedArray(LOOK_W * LOOK_H * 4).fill(20); d.fill(v, 0, n * 4); return d; };
const w = new ScreenWatcher();
eq('kept once it holds still, once', [screen(0), screen(0), screen(0)].map((s) => w.look(s)), [false, true, false]);
eq('a blinking caret is not a new screen', [screen(2), screen(0), screen(2)].map((s) => w.look(s)), [false, false, false]);
eq('a menu is, after it stops moving', [screen(400), screen(900), screen(900), screen(900)].map((s) => w.look(s)), [false, false, true, false]);
if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log('ALL PASSED');
