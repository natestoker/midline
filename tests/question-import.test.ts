import { parseQuestionRows, parseQuestions } from '../src/publish/questionImport';

// Spreadsheet questions: CSV text and rows from a workbook.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const csv = parseQuestions('Type,Question,Choices,Answer\nMC,Which is red?,Apple|Sky,Apple\n');
eq('CSV still works', csv.questions.map((q) => [q.kind, q.answers]), [['mc', ['Apple']]]);

const rows = [
  ['Question Type', 'Question', 'Answer 1', 'Answer 2', 'Answer 3'],
  ['MC', 'Red planet?', '*Mars', 'Venus', ''],
  [],
  ['MC', 'Primes?', '*2', '*3', '4'],
  ['MC', 'No star', 'A', 'B', '']
];
const r = parseQuestionRows(rows);
eq('starred answer columns', r.questions.map((q) => [q.kind, q.choices, q.answers]), [['mc', ['Mars', 'Venus'], ['Mars']], ['mr', ['2', '3', '4'], ['2', '3']]]);
eq('empty rows are skipped, and a row with no answer is reported', r.warnings.length, 2);
eq('the warnings say why', r.warnings.map((w) => /^Row \d+:/.test(w)), [true, true]);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
