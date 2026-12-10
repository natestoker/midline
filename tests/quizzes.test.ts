// Several quizzes in one course (Project.quizzes), each with its own score
// and pass mark, and a time limit that ends a quiz when it runs out.
import { Runtime } from '../src/engine/runtime';
import { passingScoreOf } from '../src/engine/scoring';
import { describeTrigger, describeCondition } from '../src/engine/describeTrigger';
import { slideTriggerIssues } from '../src/engine/validate';
import { resultsPrintHtml } from '../src/runtime/printResults';
import { runChecks } from '../src/publish/checks';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const shape = (id: string) => ({ id, type: 'shape', name: id, x: 0, y: 0, w: 100, h: 40, props: {} });
// A pick one slide: <id>y is right, <id>n is wrong.
const qslide = (id: string) => ({
  id, name: id, width: 960, height: 540, triggers: [],
  layers: [{ id: `l_${id}`, name: 'Base layer', visibleByDefault: true, blocks: [shape(`${id}y`), shape(`${id}n`)] }],
  question: { kind: 'pickOne', choices: [{ blockId: `${id}y`, correct: true }, { blockId: `${id}n` }] }
});
const plain = (id: string, triggers: any[] = []) => ({ id, name: id, width: 960, height: 540, triggers, layers: [{ id: `l_${id}`, name: 'Base layer', visibleByDefault: true, blocks: [] }] });
const make = (over: any = {}): any => ({
  id: 'p', title: 'Two quizzes', completion: { mode: 'passed', autoScore: true, passingScore: 80, ...(over.completion ?? {}) },
  variables: [],
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' } },
  slides: [plain('intro'), qslide('a1'), qslide('a2'), plain('aEnd'), qslide('b1'), qslide('b2'), qslide('b3'), qslide('b4'), plain('bEnd')],
  quizzes: over.quizzes ?? [
    { id: 'qa', name: 'Pretest', slideIds: ['a1', 'a2'], passingScore: 50, resultSlideId: 'aEnd' },
    { id: 'qb', name: 'Final exam', slideIds: ['b1', 'b2', 'b3', 'b4'], resultSlideId: 'bEnd' }
  ]
});
const answer = (rt: Runtime, slideId: string, right: boolean) => { rt.enterSlide(slideId); rt.clickBlock(`${slideId}${right ? 'y' : 'n'}`); rt.submit(); };
const pct = (rt: Runtime, id: string) => rt.quizScore(id)?.percent ?? null;

// ---- each quiz keeps its own score ----
let project = make();
let rt = new Runtime(project);
eq('no score before any answer', [pct(rt, 'qa'), pct(rt, 'qb'), rt.getScore()], [null, null, null]);
answer(rt, 'a1', true);
answer(rt, 'a2', false);
eq('the pretest is scored on its own two questions', [pct(rt, 'qa'), pct(rt, 'qb')], [50, null]);
eq('with no quiz named, the course score still counts every question', rt.getScore(), 17);
eq('the pretest passes on its own pass mark', [rt.quizScore('qa')!.passed, rt.passMarkOf('qa'), rt.passMarkOf('qb'), rt.passMarkOf()], [true, 50, 80, 80]);
answer(rt, 'b1', true); answer(rt, 'b2', true); answer(rt, 'b3', true); answer(rt, 'b4', false);
eq('the exam is scored on its own four', [pct(rt, 'qb'), rt.quizScore('qb')!.passed, rt.quizScore('qb')!.points, rt.quizScore('qb')!.max], [75, false, 30, 40]);
eq('text can read one quiz', rt.substituteReferences('%Pretest.ScorePercent% of %Pretest.PassPercent%, %Finalexam.ScorePoints%/%Finalexam.MaxPoints% (pass %Finalexam.PassPoints%), %Nope.ScorePercent%'), '50 of 50, 30/40 (pass 32), %Nope.ScorePercent%');
eq('review walks one quiz', (rt.startReview(0, 'qa'), [rt.currentSlide().id, rt.reviewInfo()?.total]), ['a1', 2]);
eq('results list one quiz', rt.questionResults('qb').map((q) => q.result), ['correct', 'correct', 'correct', 'incorrect']);

// Resetting one quiz leaves the other alone.
rt.runAction({ type: 'resetQuiz', quizId: 'qa' });
eq('reset one quiz: its answers go, the other stays', [pct(rt, 'qa'), pct(rt, 'qb'), rt.questionResults('qa').map((q) => q.result)], [null, 75, ['unanswered', 'unanswered']]);
eq('and the course score follows', rt.getScore(), 50);

// ---- the quiz the LMS gets ----
project = make({ completion: { quizId: 'qb' } });
rt = new Runtime(project);
const events: any[] = [];
rt.onTrack((e: any) => events.push(e));
answer(rt, 'a1', true); answer(rt, 'a2', true);
eq('answers in another quiz do not move the reported score', [rt.getScore(), events.filter((e) => e.type === 'scored').length], [null, 0]);
answer(rt, 'b1', true); answer(rt, 'b2', true); answer(rt, 'b3', true);
eq('the reported score is the named quiz', [rt.getScore(), rt.isCompleted()], [75, false]);
answer(rt, 'b4', true);
eq('passing it completes the course', [rt.getScore(), rt.isCompleted(), events.filter((e) => e.type === 'scored').pop()?.passed], [100, true, true]);
eq('the course pass mark is the reported quiz\'s own when it has one', passingScoreOf(make({ completion: { quizId: 'qa' } })), 50);
eq('a deleted quiz falls back to every question', passingScoreOf(make({ completion: { quizId: 'gone' } })), 80);

// ---- conditions and wording ----
project = make();
project.slides[3].triggers = [{ id: 't1', event: 'onSlideLoad', conditions: [{ variableId: '', score: true, quizId: 'qa', operator: 'gte', value: 50 }], actions: [{ type: 'reviewResults', quizId: 'qa' }] }];
eq('a trigger reads as a sentence', describeTrigger(project.slides[3].triggers[0], project.slides[3], project), 'Review the results of Pretest when the slide loads, if the score of Pretest is at least 50.');
eq('and so does its condition', describeCondition(project.slides[3].triggers[0].conditions[0], project.slides[3], project), 'the score of Pretest is at least 50');
rt = new Runtime(project);
answer(rt, 'a1', false); answer(rt, 'a2', false);
rt.enterSlide('aEnd');
eq('the condition holds the trigger back on a failing quiz', rt.currentSlide().id, 'aEnd');
rt.runAction({ type: 'resetQuiz', quizId: 'qa' });
answer(rt, 'a1', true); answer(rt, 'a2', false);
rt.enterSlide('aEnd');
eq('and lets it run on a passing one (review starts)', rt.currentSlide().id, 'a1');
project.quizzes = project.quizzes.filter((q: any) => q.id !== 'qa');
eq('a deleted quiz is flagged on the condition and the action', slideTriggerIssues(project.slides[3], project).map((i) => i.part).sort(), ['action', 'condition']);

// ---- the timer ----
project = make({ quizzes: [
  { id: 'qa', name: 'Pretest', slideIds: ['a1', 'a2'], passingScore: 50, resultSlideId: 'aEnd' },
  { id: 'qb', name: 'Final exam', slideIds: ['b1', 'b2', 'b3', 'b4'], resultSlideId: 'bEnd', timeLimit: 120 }
] });
rt = new Runtime(project);
eq('no clock before the quiz starts', [rt.hasTimedQuiz(), rt.quizTimer()], [true, null]);
answer(rt, 'a1', true);
eq('an untimed quiz has no clock', rt.quizTimer(), null);
rt.enterSlide('b1');
const t0 = Date.now();
eq('the clock starts on the quiz\'s first slide', [rt.quizTimer(t0 + 1000)?.quizId, Math.round(rt.quizTimer(t0 + 30000)!.leftMs / 1000)], ['qb', 90]);
rt.clickBlock('b1y'); rt.submit();
rt.enterSlide('intro');
eq('it keeps running off the quiz\'s slides', Math.round(rt.quizTimer(t0 + 60000)!.elapsedMs / 1000), 60);
rt.enterSlide('b2');
rt.tickQuizTimers(t0 + 119000);
eq('nothing happens before the limit', [rt.currentSlide().id, rt.quizExpired('qb')], ['b2', false]);
rt.clickBlock('b2y');
rt.tickQuizTimers(t0 + 120500);
eq('at the limit the learner goes to the result slide', [rt.currentSlide().id, rt.quizExpired('qb'), rt.timeUp()?.name, rt.quizTimer()], ['bEnd', true, 'Final exam', null]);
eq('unanswered questions count as wrong', [pct(rt, 'qb'), rt.questionResults('qb').map((q) => q.result)], [25, ['correct', 'unanswered', 'unanswered', 'unanswered']]);
rt.enterSlide('b3');
rt.clickBlock('b3y'); rt.submit();
eq('the questions are locked', [rt.questionLocked(), pct(rt, 'qb'), rt.timeUp()], [true, 25, undefined]);
rt.enterSlide('a2');
eq('the other quiz is not', rt.questionLocked(), false);
rt.tickQuizTimers(t0 + 500000);
eq('a finished clock does not fire twice', rt.currentSlide().id, 'a2');

// Resume: the clock picks up where it stopped, and an expired quiz stays so.
const saved = JSON.parse(JSON.stringify(rt.exportResume()));
const back = new Runtime(make({ quizzes: project.quizzes }));
back.restoreState(saved);
eq('an expired quiz is still expired after resume', [back.quizExpired('qb'), pct(back, 'qb')], [true, 25]);
rt = new Runtime(make({ quizzes: project.quizzes }));
rt.enterSlide('b1');
const mid = JSON.parse(JSON.stringify(rt.exportResume()));
mid.qz[1][0] = 45000;
const again = new Runtime(make({ quizzes: project.quizzes }));
again.restoreState(mid);
eq('a running clock resumes with the time already used', Math.round(again.quizTimer()!.elapsedMs / 1000), 45);

// Reaching the result slide, or submitting, stops the clock.
rt = new Runtime(make({ quizzes: project.quizzes }));
rt.enterSlide('b1');
rt.enterSlide('bEnd');
rt.tickQuizTimers(Date.now() + 999000);
eq('the result slide stops the clock', [rt.quizTimer(), rt.quizExpired('qb')], [null, false]);
rt.enterSlide('b1');
eq('and going back in does not restart it', rt.quizTimer(), null);
rt.runAction({ type: 'resetQuiz', quizId: 'qb' });
rt.enterSlide('b1');
eq('until the quiz is reset', rt.quizTimer()?.quizId, 'qb');
rt.runAction({ type: 'submitResults', quizId: 'qb' });
eq('submit results stops it too, and scores the quiz', [rt.quizTimer(), pct(rt, 'qb')], [null, 0]);

// Printed results name the quiz and use its pass mark.
project = make();
rt = new Runtime(project);
answer(rt, 'a1', true); answer(rt, 'a2', false);
const html = resultsPrintHtml(project, rt.scoreOf('qa'), rt.questionResults('qa'), new Date(0), rt.quizById('qa'));
eq('the printout is for the one quiz', [html.includes('Two quizzes: Pretest results'), html.includes('pass mark 50%'), (html.match(/<tr><td>/g) ?? []).length], [true, true, 2]);

// Publish checks.
const flawed = make({ completion: { quizId: 'gone' }, quizzes: [
  { id: 'qa', name: 'Pretest', slideIds: ['intro'] },
  { id: 'qb', name: 'Final exam', slideIds: ['b1'], timeLimit: 60 }
] });
flawed.slides[8].layers[0].blocks.push({ id: 'card', type: 'results', name: 'card', x: 0, y: 0, w: 300, h: 200, props: { quizId: 'nope', heading: '', passMessage: '', failMessage: '', noScoreMessage: '', showPassMark: true, fontSize: 40, align: 'center' } });
const titles = runChecks(flawed, 'web').map((c) => c.title);
eq('the checks flag quiz mistakes', ['Quiz "Pretest" has no scored questions', '"Final exam" is timed but has nowhere to go when time runs out', 'The quiz sent to the LMS was deleted', 'A results card on "bEnd" shows a deleted quiz'].filter((t) => !titles.includes(t)), []);
eq('and a sound course raises none of them', runChecks(make(), 'web').map((c) => c.title).filter((t) => /quiz/i.test(t) && !/Score comes/.test(t)), []);

// A course with no quizzes behaves as before.
const old = make();
delete old.quizzes;
rt = new Runtime(old);
answer(rt, 'a1', true);
eq('no quizzes: one score over every question', [rt.getScore(), rt.quizScore('qa'), rt.hasTimedQuiz(), rt.exportResume().qz], [17, null, false, undefined]);

if (fails) { console.error(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
