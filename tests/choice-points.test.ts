// Scoring by choice: points per choice (negative allowed), partial credit,
// and feedback by choice, for multiple choice blocks and freeform questions.
import { Runtime } from '../src/engine/runtime';
import { choicePoints } from '../src/engine/scoring';
import { questionProblems } from '../src/engine/slideQuestion';
import { resultsPrintHtml } from '../src/runtime/printResults';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

// The helper.
const pts = [{ id: 'a', points: 10 }, { id: 'b', points: 5 }, { id: 'c', points: -5 }, { id: 'd' }];
eq('pick many: worth every positive choice', choicePoints(pts, [], true).max, 15);
eq('pick many: partial credit', choicePoints(pts, ['a'], true), { earned: 10, max: 15, correct: false });
eq('pick many: a wrong pick takes points away', choicePoints(pts, ['a', 'b', 'c'], true), { earned: 10, max: 15, correct: false });
eq('pick many: every positive choice is right', choicePoints(pts, ['a', 'b', 'd'], true).correct, true);
eq('pick one: worth the best choice', choicePoints(pts, ['b'], false), { earned: 5, max: 10, correct: false });
eq('pick one: the best choice is right', choicePoints(pts, ['a'], false).correct, true);
eq('no points anywhere is never right', choicePoints([{ id: 'x' }], ['x'], false), { earned: 0, max: 0, correct: false });

// A course: one multiple choice block by choice, one freeform pick many by
// choice, one plain question.
const btn = (id: string, y: number) => ({ id, type: 'shape', name: id, x: 10, y, w: 100, h: 40, props: {} });
const make = (): any => ({
  id: 'p', title: 'Points', completion: { mode: 'allSlides', autoScore: true, passingScore: 80, pointsPerQuestion: 10 }, variables: [],
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' } },
  slides: [
    { id: 's1', name: 'MC', width: 960, height: 540, triggers: [], layers: [{ id: 'b1', name: 'Base', visibleByDefault: true, blocks: [
      { id: 'mc', type: 'multipleChoice', name: 'mc', x: 0, y: 0, w: 400, h: 300, props: { question: 'Pick', choices: [{ id: 'x', text: 'X' }, { id: 'y', text: 'Y' }, { id: 'z', text: 'Z' }], correctChoiceIds: ['x', 'y'], allowMultiple: true, feedbackCorrect: 'ok', feedbackIncorrect: 'no', scoreByChoice: true, choicePoints: { x: 6, y: 4, z: -2 } } }
    ] }] },
    { id: 's2', name: 'Freeform', width: 960, height: 540, triggers: [], layers: [
      { id: 'b2', name: 'Base', visibleByDefault: true, blocks: [btn('p1', 0), btn('p2', 50), btn('p3', 100)] },
      { id: 'ok', name: 'Correct', visibleByDefault: false, blocks: [] },
      { id: 'no', name: 'Incorrect', visibleByDefault: false, blocks: [] },
      { id: 'fb3', name: 'About p3', visibleByDefault: false, blocks: [] },
      { id: 'fb1', name: 'About p1', visibleByDefault: false, blocks: [] }
    ], question: { kind: 'pickMany', scoreByChoice: true, maxAttempts: 2, correctLayerId: 'ok', incorrectLayerId: 'no', choices: [
      { blockId: 'p1', points: 10, feedbackLayerId: 'fb1' }, { blockId: 'p2', points: 10 }, { blockId: 'p3', points: -10, feedbackLayerId: 'fb3' }
    ] } },
    { id: 's3', name: 'Plain', width: 960, height: 540, triggers: [], layers: [{ id: 'b3', name: 'Base', visibleByDefault: true, blocks: [
      { id: 'mc2', type: 'multipleChoice', name: 'mc2', x: 0, y: 0, w: 400, h: 300, props: { question: 'Plain', choices: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correctChoiceIds: ['a'], allowMultiple: false, feedbackCorrect: 'ok', feedbackIncorrect: 'no' } }
    ] }] }
  ]
});

let rt = new Runtime(make());
eq('max points: 10 (by choice) + 20 (by choice) + 10 (plain)', rt.resolveReference('MaxPoints'), '40');
rt.reportInteraction('mc', 'X', false, undefined, 6);
eq('partial credit counts: 6 of 40', [rt.resolveReference('ScorePoints'), rt.resolveReference('Score')], ['6', '15']);
rt.enterSlide('s2');
rt.clickBlock('p1'); rt.clickBlock('p3');
rt.submit();
eq('p1 and p3 earn 0: wrong, and both choice layers? only picked ones show', [rt.isLayerVisible('no'), rt.isLayerVisible('fb1'), rt.isLayerVisible('fb3')], [true, true, true]);
eq('negative points pull the question to 0', rt.earnedFor('q_s2'), 0);
rt.clickBlock('p3'); rt.clickBlock('p2');
rt.submit();
eq('second try: p1 and p2 is right', [rt.isLayerVisible('ok'), rt.isLayerVisible('no'), rt.isLayerVisible('fb3'), rt.isLayerVisible('fb1')], [true, false, false, true]);
eq('score is 6 + 20 of 40', [rt.resolveReference('ScorePoints'), rt.resolveReference('Score')], ['26', '65']);
eq('results list the points', rt.questionResults().map((q) => q.points ?? null), [{ earned: 6, max: 10 }, { earned: 20, max: 20 }, null]);

// Resume keeps the points.
const saved = JSON.parse(JSON.stringify(rt.exportResume()));
eq('the compact resume holds the points', saved.pt, { 0: 6, 1: 20 });
const back = new Runtime(make());
back.restoreState(saved);
eq('points come back after resume', [back.earnedFor('mc'), back.earnedFor('q_s2'), back.resolveReference('ScorePoints')], [6, 20, '26']);

// Print page.
const html = resultsPrintHtml(make(), 65, rt.questionResults());
eq('the print page shows points', html.includes('(6 of 10 points)'), true);

// Reset quiz clears points.
back.applyAction({ type: 'resetQuiz' } as any, 0);
eq('reset clears earned points', back.resolveReference('ScorePoints'), '0');

// Checks.
const p = make();
p.slides[1].question.choices.forEach((c: any) => { c.points = 0; });
eq('a by-choice question needs some points', questionProblems(p.slides[1]).includes('no choice is worth any points'), true);
eq('no correct mark needed when scored by choice', questionProblems(make().slides[1]), []);

// Test course answers by-choice questions both ways.
rt = new Runtime(make());
rt.enterSlide('s2');
eq('a right answer picks the positive choices', [rt.answerQuestion(true), rt.getBlockState('p1'), rt.getBlockState('p2'), rt.getBlockState('p3')], [true, 'selected', 'selected', 'normal']);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
