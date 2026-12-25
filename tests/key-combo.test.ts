// Keys with Ctrl, Alt or Shift held: how they are written, read and run.
import { browserKeeps, comboOf, joinKey, keyComboLabel, normalKey, splitKey, storylineKeeps } from '../src/shared/keyCombo';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `${JSON.stringify(got)} not ${JSON.stringify(want)}`); };
const press = (key: string, code: string, held: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) => comboOf({ key, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...held } as KeyboardEvent);

eq('the order is always the same', normalKey('Shift+Ctrl+a'), 'Ctrl+Shift+a');
eq('split and join', joinKey(splitKey('Ctrl+Alt+ArrowLeft').key, splitKey('Ctrl+Alt+ArrowLeft').mods), 'Ctrl+Alt+ArrowLeft');
eq('the plus key is a key', splitKey('+').key, '+');
eq('and can be held with Ctrl', splitKey('Ctrl++').key, '+');
eq('Ctrl and A', press('a', 'KeyA', { ctrlKey: true }), 'Ctrl+a');
eq('Shift and 1 is not an exclamation mark', press('!', 'Digit1', { shiftKey: true }), 'Shift+1');
eq('people read it as Ctrl + A', keyComboLabel('Ctrl+a'), 'Ctrl + A');
eq('Storyline keeps Alt and C', [storylineKeeps('Alt+C'), storylineKeeps('Ctrl+Alt+c'), storylineKeeps('c')], [true, false, false]);
eq('the browser keeps Ctrl and W', [!!browserKeeps('Ctrl+w'), !!browserKeeps('Alt+k')], [true, false]);

if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log('ALL PASSED');
