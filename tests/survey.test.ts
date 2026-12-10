// Survey questions: neutral interactions, never scored.
import { toWire } from '../src/tracking/interactions';
import { gradedBlockIds } from '../src/engine/scoring';
import { Runtime } from '../src/engine/runtime';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

eq('likert on the wire', toWire({ kind: 'likert', description: 'q', scale: ['a', 'b', 'c'], learner: 2 }, 'scorm12'), { kind: 'likert', response: '2', correct: [] });
eq('a choice with no right answer writes no correct pattern', toWire({ kind: 'choice', description: 'q', choices: ['a', 'b'], learner: [1], correct: [] }, 'delimited')?.correct, []);
eq('a ranking with no right order writes no correct pattern', toWire({ kind: 'sequencing', description: 'q', items: ['a', 'b'], learner: [1, 0], correct: [] }, 'scorm12')?.correct, []);

const mc = (id: string, survey?: boolean) => ({ id, type: 'multipleChoice', name: id, x: 0, y: 0, w: 10, h: 10, props: { question: 'q', choices: [{ id: 'a', text: 'A' }], correctChoiceIds: survey ? [] : ['a'], allowMultiple: false, feedbackCorrect: '', feedbackIncorrect: '', ...(survey ? { survey: true } : {}) } });
const project: any = {
  id: 'p', title: 't', variables: [], completion: { mode: 'allSlides', autoScore: true },
  slides: [{ id: 's', name: 's', width: 960, height: 540, triggers: [], layers: [{ id: 'l', name: 'b', visibleByDefault: true, blocks: [mc('quiz'), mc('poll', true), { id: 'lk', type: 'likert', name: 'lk', x: 0, y: 0, w: 10, h: 10, props: { question: 'q', statements: [], scale: [] } }] }] }]
};
eq('surveys and Likert scales are not graded', gradedBlockIds(project), ['quiz']);

const rt = new Runtime(project);
const events: any[] = [];
rt.onTrack((e: any) => events.push(e));
rt.reportSurvey('poll', 'A', { kind: 'choice', description: 'q', choices: ['A'], learner: [0], correct: [] });
eq('a survey answer is a neutral interaction', events.filter((e) => e.type === 'interaction').map((e) => [e.blockId, e.neutral, e.attempt]), [['poll', true, 1]]);
eq('a survey answer is remembered for the session', rt.surveyDone('poll'), true);
eq('a survey answer sets no score', rt.getScore(), null);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
