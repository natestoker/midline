// Key names in a .story file (Windows key names) to Midline keys and back.
// The real-file values come from client courses and Nathan's templates.
import { fromStoryKey, plainStoryKey, toStoryKey } from '../src/publish/storyKeys';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const from = (k: string) => fromStoryKey(k).key;

eq('letters come in lower case', from('D'), 'd');
eq('arrows', [from('Right'), from('Left'), from('Up'), from('Down')], ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']);
eq('D1 is the 1 key', from('D1'), '1');
eq('Oemtilde is the backtick key (published as key code 192)', from('Oemtilde'), '`');
eq('OemPeriod, Oem2 and OemQuestion', [from('OemPeriod'), from('Oem2'), from('OemQuestion')], ['.', '/', '/']);
eq('Return, Escape and Space', [from('Return'), from('Escape'), from('Space')], ['Enter', 'Escape', ' ']);
eq('524325 and 524326 are plain Left and Up (published as 37 and 38, no modifiers)', [from('524325'), from('524326')], ['ArrowLeft', 'ArrowUp']);
eq('a Ctrl combo', fromStoryKey('Z, Control'), { key: 'Ctrl+z', unknown: false });
eq('all three, in any order', from('Right, Alt, Shift, Control'), 'Ctrl+Alt+Shift+ArrowRight');
eq('a number with a Ctrl bit', fromStoryKey(String(0x20000 + 90)), { key: 'Ctrl+z', unknown: false });
eq('a key with no name here is marked', fromStoryKey('BrowserHome, Control').unknown, true);
eq('files opened before 0.2.211 kept a combo as it was', plainStoryKey('Z, Control'), { key: 'Z, Control', combo: true });
eq('and it goes out as Storyline writes it', ['Ctrl+z', 'Ctrl+Alt+Shift+ArrowRight', 'Shift+Enter'].map(toStoryKey), ['Z, Control', 'Right, Shift, Control, Alt', 'Return, Shift']);

eq('back out: letters, digits and arrows', ['a', '1', 'ArrowLeft'].map(toStoryKey), ['A', 'D1', 'Left']);
eq('back out: punctuation and named keys', ['`', '.', '/', 'Enter', 'Escape', ' ', 'Tab', 'F5'].map(toStoryKey), ['Oemtilde', 'OemPeriod', 'OemQuestion', 'Return', 'Escape', 'Space', 'Tab', 'F5']);
eq('back out: a Storyline combo or code is written as it came', ['Z, Control, Alt', '524326'].map(toStoryKey), ['Z, Control, Alt', '524326']);
eq('back out: a key Storyline has no name for', toStoryKey('Dead'), '');
for (const k of ['A', 'D7', 'Oemtilde', 'OemPeriod', 'Return', 'Escape', 'Space', 'Right', 'F2']) eq(`${k} survives a round trip`, toStoryKey(from(k)), k);

if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log('ALL PASSED');
