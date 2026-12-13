// Saved characters: what loads from storage or an imported file (untrusted),
// how a saved character becomes a choice the generator can draw, and the
// library store's save, rename, delete and import.
import { openPeeps } from '../src/editor/characters/openPeeps';
// A small localStorage for the store, set up before the store loads.
import { mem } from './memStorage';
import * as lib from '../src/editor/characters/library';
const { parseLibrary, parseSaved, cleanChoice, cleanName, libraryFile, mergeLibrary, nextCharacterName, useCharacterLibrary, LIBRARY_KEY, MAX_SAVED } = lib;

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const yes = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };

const good = { id: 'a1', name: 'Ana', generator: 'openPeeps', parts: { pose: 'standing/WalkingWB', face: 'Smile', hair: 'Short', facialHair: 'None', accessory: 'GlassRound' }, colors: { line: '#111111', skin: '#8D5A3B' }, flip: true, savedAt: 5 };

// ---- loading untrusted data ------------------------------------------------------------
eq('a good entry loads, colors lower case', parseSaved(good), { ...good, colors: { line: '#111111', skin: '#8d5a3b' } });
eq('an unknown generator is dropped', parseSaved({ ...good, generator: 'evil' }), null);
eq('no parts: dropped', parseSaved({ ...good, parts: {} }), null);
eq('not an object: dropped', [parseSaved(null), parseSaved('x'), parseSaved([good])], [null, null, null]);
const bad = parseSaved({ ...good, colors: { line: 'red', fill: '#fff', skin: 'url(javascript:alert(1))', hair: '#123456"/><script>', glasses: '#abcdef' } });
eq('only #rrggbb colors are kept', bad?.colors, { glasses: '#abcdef' });
const badParts = parseSaved({ ...good, parts: { pose: 'standing/WalkingWB', face: '<img src=x onerror=alert(1)>', '<b>': 'Smile', hair: 42 } });
eq('part names with markup or non-strings are dropped', badParts?.parts, { pose: 'standing/WalkingWB' });
eq('flip only when true', parseSaved({ ...good, flip: 'yes' })?.flip, undefined);
eq('a bad id gets a new one', /^ch_/.test(parseSaved({ ...good, id: '"><x' })?.id ?? ''), true);
eq('names are trimmed and cut to 60', cleanName('  A   very\nlong ' + 'x'.repeat(80)).length, 60);
eq('an empty name becomes Character', cleanName('   '), 'Character');
eq('control characters are removed', cleanName('Bo\u0000b'), 'Bob');

const list = parseLibrary([good, { ...good }, { nope: 1 }, { ...good, id: 'b2', name: 'Ben' }]);
eq('a list keeps good entries', list.map((c) => c.name), ['Ana', 'Ana', 'Ben']);
yes('a repeated id gets a new one', list[0].id !== list[1].id && list[0].id === 'a1');
eq('an exported file loads too', parseLibrary(JSON.parse(libraryFile(list))).map((c) => c.name), ['Ana', 'Ana', 'Ben']);
eq('the file says what it is', JSON.parse(libraryFile([])).format, 'midline-characters');
eq('a list is capped', parseLibrary(Array.from({ length: MAX_SAVED + 20 }, (_, i) => ({ ...good, id: `x${i}` }))).length, MAX_SAVED);
eq('rubbish is an empty list', [parseLibrary(null), parseLibrary({ format: 'other', characters: [good] }), parseLibrary(7)].map((l) => l.length), [0, 0, 0]);

// ---- turning a saved character into a choice ------------------------------------------
const ch = cleanChoice(openPeeps, parseSaved(good)!);
eq('real parts are kept', ch.parts, good.parts);
eq('mirror is kept', ch.flip, true);
eq('real colors are kept, the rest take defaults', ch.colors, { line: '#111111', fill: openPeeps.defaults().colors.fill, skin: '#8d5a3b' });
const gone = cleanChoice(openPeeps, { parts: { pose: 'standing/NoSuchBody', face: 'Smile', extra: 'Smile' }, colors: { line: '#222222', bogus: '#333333' } });
eq('a part the generator does not have takes its default', gone.parts.pose, openPeeps.defaults().parts.pose);
eq('slots the generator does not have are dropped', Object.keys(gone.parts).sort(), Object.keys(openPeeps.defaults().parts).sort());
eq('colors the generator does not have are dropped', 'bogus' in gone.colors, false);
const svg = openPeeps.render(cleanChoice(openPeeps, parseSaved({ ...good, colors: { line: '#123456"><script>' } })!));
yes('a hostile file never reaches the markup', !svg.includes('<script') && !svg.includes('onerror'));
yes('and the saved colors are drawn', openPeeps.render(ch).includes('#8d5a3b'));

// ---- merging an import ---------------------------------------------------------------------
const merged = mergeLibrary([list[0]], [{ ...list[0], name: 'Ana 2' }, list[2]]);
eq('an import replaces the same id and adds new ones', [merged.list.map((c) => c.name), merged.added], [['Ana 2', 'Ben'], 2]);

eq('the next name skips taken ones', nextCharacterName(parseLibrary([{ ...good, name: 'Character 2' }])), 'Character 3');
eq('the first name is Character 1', nextCharacterName([]), 'Character 1');

// ---- the store ------------------------------------------------------------------------------
const store = useCharacterLibrary.getState;
eq('the store starts empty', store().characters.length, 0);
const saved = store().save('  Nurse Kim ', 'openPeeps', { parts: { pose: 'standing/WalkingWB', face: 'Smile' }, colors: { line: '#000000', fill: 'nope' } });
eq('save keeps a clean copy', [saved.name, saved.colors], ['Nurse Kim', { line: '#000000' }]);
eq('and writes it to localStorage', JSON.parse(mem.get(LIBRARY_KEY)!).map((c: { name: string }) => c.name), ['Nurse Kim']);
yes('the change was kept', store().kept);
store().rename(saved.id, 'Kim');
eq('rename', store().characters[0].name, 'Kim');
store().rename(saved.id, '   ');
eq('a blank rename keeps the old name', store().characters[0].name, 'Kim');
eq('import adds characters from a file', store().importText(libraryFile([parseSaved({ ...good, id: 'imp1' })!])), 1);
eq('import of a bad file adds nothing', [store().importText('not json'), store().importText('{"format":"midline-characters","characters":[{"generator":"x"}]}')], [0, 0]);
eq('two saved now', store().characters.map((c) => c.name), ['Kim', 'Ana']);
store().remove(saved.id);
eq('delete', store().characters.map((c) => c.name), ['Ana']);
mem.set(LIBRARY_KEY, JSON.stringify([good, { ...good, id: 'z', generator: 'gone' }]));
store().reload();
eq('reload reads storage again and drops what it cannot use', store().characters.map((c) => c.id), ['a1']);
mem.set(LIBRARY_KEY, '{broken');
store().reload();
eq('broken storage is an empty library', store().characters.length, 0);
let threw = false;
try { store().save('X', 'openPeeps', { parts: {}, colors: {} }); } catch { threw = true; }
yes('a character with no parts cannot be saved', threw);

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall character library checks passed');
