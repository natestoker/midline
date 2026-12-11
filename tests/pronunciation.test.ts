// Pronunciations: respellings the text-to-speech voice reads in place of
// words it says wrong.
import { applyPronunciations } from '../src/engine/pronounce';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const p = (word: string, sayAs: string) => ({ id: word, word, sayAs });
const list = [p('SCORM', 'skorm'), p('SQL', 'sequel'), p('SQL Server', 'sequel server'), p('C#', 'C sharp'), p('.NET', 'dot net'), p('Nguyen', 'win'), p('', 'x'), p('LMS', '')];

eq('a word is respelled, any case', applyPronunciations('Publish to scorm or SCORM.', list), 'Publish to skorm or skorm.');
eq('whole words only', applyPronunciations('SCORMish and SQLite stay as they are.', list), 'SCORMish and SQLite stay as they are.');
eq('the longer phrase wins', applyPronunciations('Open SQL Server, then run SQL.', list), 'Open sequel server, then run sequel.');
eq('words with symbols at the edge', applyPronunciations('Write it in C# on .NET today.', list), 'Write it in C sharp on dot net today.');
eq('names', applyPronunciations("Ask Dr. Nguyen's team.", list), "Ask Dr. win's team.");
eq('empty entries are ignored', applyPronunciations('The LMS and x.', list), 'The LMS and x.');
eq('no list, no change', applyPronunciations('SCORM', undefined), 'SCORM');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
