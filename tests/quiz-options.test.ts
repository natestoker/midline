// Quiz options from the Storyline gap map: numeric answers, per-question
// attempt limits, and how numeric answers go to the LMS.
import { Runtime } from '../src/engine/runtime';
import { checkNumeric, numericRange, parseNumber } from '../src/engine/numeric';
import { toWire } from '../src/tracking/interactions';
import { makeTrueFalse, createBlock } from '../src/schema/factory';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

// Parsing what a learner types.
eq('plain and signed numbers', ['42', ' -3 ', '+7', '.5', '2.50'].map(parseNumber), [42, -3, 7, 0.5, 2.5]);
eq('thousands separators', ['1,234', '1,234,567.5'].map(parseNumber), [1234, 1234567.5]);
eq('a decimal comma', parseNumber('3,5'), 3.5);
eq('text is not a number', ['', 'abc', '3 apples', '1.2.3'].map((t) => Number.isNaN(parseNumber(t))), [true, true, true, true]);

// Every rule.
const r = (op: any, a: number, b?: number) => ({ op, a, b });
eq('equal', [checkNumeric(r('eq', 5), '5'), checkNumeric(r('eq', 5), '5.0'), checkNumeric(r('eq', 5), '6')], [true, true, false]);
eq('not equal', [checkNumeric(r('ne', 5), '4'), checkNumeric(r('ne', 5), '5')], [true, false]);
eq('between is inclusive, either way round', [checkNumeric(r('between', 1, 10), '1'), checkNumeric(r('between', 1, 10), '10'), checkNumeric(r('between', 10, 1), '5'), checkNumeric(r('between', 1, 10), '11')], [true, true, true, false]);
eq('greater / less', [checkNumeric(r('gt', 3), '3'), checkNumeric(r('gte', 3), '3'), checkNumeric(r('lt', 3), '3'), checkNumeric(r('lte', 3), '3')], [false, true, false, true]);
eq('not a number is wrong, even for not equal', checkNumeric(r('ne', 5), 'five'), false);
eq('ranges for the LMS', [numericRange(r('eq', 4)), numericRange(r('between', 9, 2)), numericRange(r('gte', 1)), numericRange(r('lte', 1)), numericRange(r('gt', 1))], [[4, 4], [2, 9], [1, null], [null, 1], null]);

// Wire formats.
const num = (min: number | null, max: number | null) => ({ kind: 'numeric' as const, description: 'q', learner: '7', min, max });
eq('SCORM 2004 / xAPI numeric range', toWire(num(2, 9), 'delimited'), { kind: 'numeric', response: '7', correct: ['2[:]9'] });
eq('open-ended range', toWire(num(1, null), 'delimited')?.correct, ['1[:]']);
eq('SCORM 1.2 writes only an exact answer', [toWire(num(4, 4), 'scorm12')?.correct, toWire(num(2, 9), 'scorm12')?.correct], [['4'], []]);
eq('no range, no pattern', toWire(num(null, null), 'delimited')?.correct, []);

// Per-question attempts override the course setting.
const q = (id: string, maxAttempts?: number) => ({ id, type: 'multipleChoice', x: 0, y: 0, w: 1, h: 1, props: { maxAttempts } }) as any;
const project = { id: 'p', title: 't', variables: [], completion: { maxAttempts: 3 },
  slides: [{ id: 's', name: 's', width: 1, height: 1, triggers: [], layers: [{ id: 'l', name: 'base', visibleByDefault: true, blocks: [q('course'), q('one', 1), q('free', 0)] }] }] } as any;
const rt = new Runtime(project);
['course', 'one', 'free'].forEach((id) => { rt.reportInteraction(id, 'x', false); rt.reportInteraction(id, 'x', false); });
eq('limits after two wrong answers', ['course', 'one', 'free'].map((id) => rt.attemptsExhausted(id)), [false, true, false]);
['course', 'free'].forEach((id) => rt.reportInteraction(id, 'x', false));
eq('course setting of 3 runs out; 0 stays unlimited', [rt.attemptsExhausted('course'), rt.attemptsExhausted('free')], [true, false]);

// True / false preset.
const tf = createBlock('multipleChoice', 0, 0);
makeTrueFalse(tf);
const tp = tf.props as any;
eq('true/false has two choices, True correct, single answer', [tp.choices.map((c: any) => c.text), tp.correctChoiceIds[0] === tp.choices[0].id, tp.allowMultiple], [['True', 'False'], true, false]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
