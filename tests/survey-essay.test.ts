// Essay and how many survey questions, and how an essay goes to the LMS.
import { toWire } from '../src/tracking/interactions';
import { createBlock, makeEssay, makeHowMany } from '../src/schema/factory';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const essay = { kind: 'long-fill-in' as const, description: 'q', learner: 'A long answer.' };
eq('SCORM 2004 and xAPI: long-fill-in, no correct pattern', toWire(essay, 'delimited'), { kind: 'long-fill-in', response: 'A long answer.', correct: [] });
eq('SCORM 1.2 has no long-fill-in, so fill-in', toWire(essay, 'scorm12')?.kind, 'fill-in');

const e = createBlock('fillBlank', 0, 0);
makeEssay(e);
const ep = e.props as any;
eq('Insert > Survey > Essay is a survey essay with no answers', [ep.survey, ep.essay, ep.correctAnswers, ep.numeric, e.name, e.h >= 280], [true, true, [], undefined, 'Essay', true]);
const h = createBlock('fillBlank', 0, 0);
makeHowMany(h);
const hp = h.props as any;
eq('Insert > Survey > How many takes a number, any answer', [hp.survey, hp.essay, hp.numeric, h.name], [true, undefined, { op: 'gte', a: 0 }, 'How many']);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
