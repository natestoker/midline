// Freeform hotspot questions: a click anywhere on the slide, right when it
// lands in an area marked correct.
import { Runtime } from '../src/engine/runtime';
import { questionProblems } from '../src/engine/slideQuestion';
import { runAutopilot } from '../src/engine/autopilot';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const area = (id: string, x: number, y: number) => ({ id, type: 'hotspot', name: id, x, y, w: 100, h: 100, props: {} });
const layer = (id: string) => ({ id, name: id, visibleByDefault: false, blocks: [] });
const make = (question: any = {}): any => ({
  id: 'p', title: 'Hotspot', completion: { mode: 'allSlides', autoScore: true, passingScore: 50 }, variables: [],
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' } },
  slides: [{
    id: 'h', name: 'Find the valve', width: 960, height: 540, triggers: [],
    layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [area('valve', 100, 100), area('pump', 400, 100)] }, layer('ok'), layer('no'), layer('try')],
    question: { kind: 'hotspot', choices: [{ blockId: 'valve', correct: true }, { blockId: 'pump' }], correctLayerId: 'ok', incorrectLayerId: 'no', tryAgainLayerId: 'try', maxAttempts: 3, ...question }
  }, { id: 'end', name: 'End', width: 960, height: 540, triggers: [], layers: [{ id: 'b2', name: 'Base', visibleByDefault: true, blocks: [] }] }]
});

let rt = new Runtime(make());
eq('areas act as radio buttons for keyboard users', [rt.choiceRole('valve'), rt.choiceRole('pump')], ['radio', 'radio']);
eq('no mark yet', rt.hotspotMark(), null);
rt.submit();
eq('submit before a click asks for one', [rt.questionNotice(), rt.questionLocked()], ['Click your answer first.', false]);
rt.hotspotClick(700, 400);
eq('a click outside every area leaves a mark and picks nothing', [rt.hotspotMark(), rt.getBlockState('valve'), rt.getBlockState('pump'), rt.questionNotice()], [{ x: 700, y: 400 }, 'normal', 'normal', '']);
rt.submit();
eq('a miss is wrong (try again while tries are left)', [rt.isLayerVisible('try'), rt.questionLocked()], [true, false]);
rt.hotspotClick(450, 120);
eq('a click in an area picks it and marks the spot', [rt.getBlockState('pump'), rt.hotspotMark()], ['selected', { x: 450, y: 120 }]);
rt.hotspotClick(130, 180);
eq('another area clears the first', [rt.getBlockState('pump'), rt.getBlockState('valve')], ['normal', 'selected']);
rt.hotspotClick(700, 400);
eq('a miss after a pick clears the pick', rt.getBlockState('valve'), 'normal');
rt.hotspotClick(130, 180);
rt.submit();
eq('a click in the right area is right', [rt.isLayerVisible('ok'), rt.questionLocked(), rt.resolveReference('Score')], [true, true, '100']);
rt.hotspotClick(450, 120);
eq('a finished question keeps its mark', [rt.hotspotMark(), rt.getBlockState('pump')], [{ x: 130, y: 180 }, 'normal']);

// Keyboard: picking an area marks its middle.
rt = new Runtime(make());
rt.clickBlock('pump');
eq('a keyboard pick marks the area middle', rt.hotspotMark(), { x: 450, y: 150 });

// Coming back to the slide.
rt.enterSlide('end'); rt.enterSlide('h');
eq('an unfinished question starts clean', [rt.hotspotMark(), rt.getBlockState('pump')], [null, 'normal']);

// Checks
const empty = make({ choices: [] });
eq('a hotspot question needs areas', questionProblems(empty.slides[0]), ['it has no hotspot areas', 'no choice is marked correct']);
eq('one area is enough, and several can be right', questionProblems(make({ choices: [{ blockId: 'valve', correct: true }, { blockId: 'pump', correct: true }] }).slides[0]), []);

// Test course answers it both ways.
const report = runAutopilot(make());
eq('Test course passes and fails it', report.runs.map((r: any) => r.path.includes('end')), report.runs.map(() => true));
const everyRight = new Runtime(make({ choices: [{ blockId: 'valve', correct: true }] }));
eq('a wrong answer can miss every area', [everyRight.answerQuestion(false), everyRight.getBlockState('valve'), everyRight.hotspotMark() !== null], [true, 'normal', true]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
