// Blended results: a quiz that adds up other quizzes (Storyline's result
// slide that tracks other result slides).
import { Runtime } from '../src/engine/runtime';
import { quizSlideIds } from '../src/engine/scoring';
import { runChecks } from '../src/publish/checks';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const shape = (id: string) => ({ id, type: 'shape', name: id, x: 0, y: 0, w: 100, h: 40, props: {} });
const qslide = (id: string) => ({
  id, name: id, width: 960, height: 540, triggers: [],
  layers: [{ id: `l_${id}`, name: 'Base layer', visibleByDefault: true, blocks: [shape(`${id}y`), shape(`${id}n`)] }],
  question: { kind: 'pickOne', choices: [{ blockId: `${id}y`, correct: true }, { blockId: `${id}n` }] }
});
const plain = (id: string) => ({ id, name: id, width: 960, height: 540, triggers: [], layers: [{ id: `l_${id}`, name: 'Base layer', visibleByDefault: true, blocks: [] }] });
const make = (over: any = {}): any => ({
  id: 'p', title: 'Blended', completion: { mode: 'passed', autoScore: true, passingScore: 80, ...(over.completion ?? {}) },
  variables: [],
  slides: [qslide('a1'), qslide('a2'), plain('aEnd'), qslide('b1'), qslide('b2'), qslide('b3'), qslide('b4'), plain('bEnd'), plain('final')],
  quizzes: over.quizzes ?? [
    { id: 'qa', name: 'Part A', slideIds: ['a1', 'a2'], resultSlideId: 'aEnd' },
    { id: 'qb', name: 'Part B', slideIds: ['b1', 'b2', 'b3', 'b4'], resultSlideId: 'bEnd', timeLimit: 60 },
    { id: 'all', name: 'Overall', slideIds: ['a1'], blend: ['qa', 'qb'], passingScore: 70, resultSlideId: 'final' }
  ]
});
const answer = (rt: Runtime, slideId: string, right: boolean) => { rt.enterSlide(slideId); rt.clickBlock(`${slideId}${right ? 'y' : 'n'}`); rt.submit(); };
const pct = (rt: Runtime, id: string) => rt.quizScore(id)?.percent ?? null;

let project = make();
eq('a blended quiz covers the slides of the quizzes it adds up, not its own', quizSlideIds(project, project.quizzes[2]), ['a1', 'a2', 'b1', 'b2', 'b3', 'b4']);
let rt = new Runtime(project);
eq('no score yet', pct(rt, 'all'), null);
answer(rt, 'a1', true); answer(rt, 'a2', true);
eq('answers in one part already count', [pct(rt, 'qa'), pct(rt, 'all')], [100, 33]);
answer(rt, 'b1', true); answer(rt, 'b2', false); answer(rt, 'b3', true); answer(rt, 'b4', false);
eq('the blend is points over points across both parts, not the average of percents', [pct(rt, 'qa'), pct(rt, 'qb'), pct(rt, 'all')], [100, 50, 67]);
eq('its own pass mark', [rt.quizScore('all')!.passed, rt.passMarkOf('all'), rt.quizScore('all')!.points, rt.quizScore('all')!.max], [false, 70, 40, 60]);
eq('text references read it', rt.substituteReferences('%Overall.ScorePercent%/%Overall.PassPercent%'), '67/70');
eq('review and results walk every part', [rt.questionResults('all').length, (rt.startReview(0, 'all'), rt.reviewInfo()?.total)], [6, 6]);

// Submitting the blend finishes its parts; resetting it starts them over.
rt = new Runtime(make());
rt.runAction({ type: 'submitResults', quizId: 'all' });
eq('submitting the blend scores every part, unanswered as wrong', [pct(rt, 'qa'), pct(rt, 'qb'), pct(rt, 'all')], [0, 0, 0]);
rt = new Runtime(make());
answer(rt, 'a1', true); answer(rt, 'b1', true);
rt.runAction({ type: 'resetQuiz', quizId: 'all' });
eq('retrying the blend clears every part', [pct(rt, 'qa'), pct(rt, 'qb'), pct(rt, 'all')], [null, null, null]);

// Submitting each part on its own also gives the blend a score.
rt = new Runtime(make());
rt.runAction({ type: 'submitResults', quizId: 'qa' });
eq('one part submitted is not enough', pct(rt, 'all'), null);
rt.runAction({ type: 'submitResults', quizId: 'qb' });
eq('both parts submitted gives the blend a score', pct(rt, 'all'), 0);

// The LMS gets the blend.
project = make({ completion: { quizId: 'all' } });
rt = new Runtime(project);
answer(rt, 'a1', true); answer(rt, 'a2', true); answer(rt, 'b1', true); answer(rt, 'b2', true); answer(rt, 'b3', true);
eq('the course score follows the blend', [rt.getScore(), rt.isCompleted()], [83, true]);

// A blend is never timed, even with a time limit left on it.
project = make();
project.quizzes[2].timeLimit = 30;
rt = new Runtime(project);
rt.enterSlide('a1');
eq('the timed part runs its clock, the blend does not', rt.quizTimer(), null);
rt.enterSlide('b1');
eq('only the part on the slide is timed', rt.quizTimer()?.quizId, 'qb');

// A blend of a blend, and a loop, do not run forever.
project = make({ quizzes: [
  { id: 'qa', name: 'A', slideIds: ['a1', 'a2'] },
  { id: 'qb', name: 'B', slideIds: ['b1'] },
  { id: 'x', name: 'X', slideIds: [], blend: ['qa', 'y'] },
  { id: 'y', name: 'Y', slideIds: [], blend: ['qb', 'x'] }
] });
eq('nested blends add up once each, loops stop', [quizSlideIds(project, project.quizzes[2]), quizSlideIds(project, project.quizzes[3])], [['a1', 'a2', 'b1'], ['a1', 'a2', 'b1']]);

// Checks.
project = make();
project.quizzes[2].blend = ['qa', 'gone'];
const titles = runChecks(project, 'web').map((c) => c.title);
eq('a blend that counts a deleted quiz is flagged', titles.some((t) => t.includes('counts a quiz that was deleted')), true);
eq('a blend is not flagged as timed with nowhere to go', titles.some((t) => t.includes('"Overall" is timed')), false);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
