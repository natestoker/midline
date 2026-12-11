// Sync to narration: objects start when the narration first says their words.
import { applySync, blockWords, findSpoken, planSync, spokenWords, stem, wordsOf } from '../src/engine/syncNarration';
import { parseVtt } from '../src/runtime/captions';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const VTT = `WEBVTT

00:00.000 --> 00:04.000
Welcome to forklift safety. Before every shift,

00:04.000 --> 00:08.000
check the brakes and test the horn.

00:08.000 --> 00:14.000
Then look at the tires. Worn tires are the most common cause of tipping.

00:14.000 --> 00:18.000
Finally, sound your horn at every corner.
`;
const text = (id: string, html: string, extra: any = {}) => ({ id, type: 'text', name: id, x: 0, y: 0, w: 10, h: 10, props: { html }, ...extra });
const make = (): any => ({
  id: 's', name: 'Checks', width: 960, height: 540, triggers: [],
  timeline: { duration: 18, autoAdvance: false, captionsVtt: VTT },
  layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
    text('title', '<p><strong>Forklift safety</strong></p>'),
    text('brakes', '<p>Check the brakes</p>'),
    text('tires', '<p>Look at the tyres and tires</p>', { timing: { start: 1, end: 6, animIn: { type: 'zoom', duration: 0.4, ease: 'power2.out' } } }),
    { id: 'pic', type: 'image', name: 'Horn photo', x: 0, y: 0, w: 10, h: 10, props: { src: 'x', alt: 'A driver sounding the horn at a corner' } },
    text('lunch', '<p>Lunch menu</p>'),
    { id: 'box', type: 'shape', name: 'Box', x: 0, y: 0, w: 10, h: 10, props: { kind: 'rectangle' } },
    text('pinned', '<p>Check the brakes</p>', { locked: true }),
    { id: 'voice', type: 'audio', name: 'Narration', x: 0, y: 0, w: 10, h: 10, props: { src: 'x' } },
    { id: 'grp', type: 'group', name: 'Tipping', x: 0, y: 0, w: 10, h: 10, props: { blocks: [text('g1', '<p>Common cause of tipping</p>')] } }
  ] }, { id: 'l2', name: 'Layer', visibleByDefault: false, blocks: [text('onLayer', '<p>Check the brakes</p>')] }]
});

eq('words are lowercased and tags dropped', wordsOf('<p>Check the <b>Brakes</b>, driver\'s seat!</p>'), ['check', 'the', 'brakes', "driver's", 'seat']);
eq('a light stem joins plurals and -ing', ['brakes', 'checking', 'tested', 'glass', 'boxes', "driver's"].map(stem), ['brake', 'check', 'test', 'glass', 'box', 'driver']);
const said = spokenWords(parseVtt(VTT));
eq('the first word of a cue is at its start', [said[0].word, said[0].time], ['welcome', 0]);
const brakes = said.find((w) => w.word === 'brakes')!;
eq('a later word is placed along its cue', brakes.time > 4.5 && brakes.time < 6.5, true);
eq('a picture is known by its alt text, a group by its objects', [blockWords(make().layers[0].blocks[3]), blockWords(make().layers[0].blocks[8])], ['A driver sounding the horn at a corner', 'Common cause of tipping']);
eq('words are found in order', findSpoken(['check', 'brake'], ['welcome', 'forklift', 'check', 'brake', 'horn']), 2);
eq('a match must start near the object\'s first words', findSpoken(['alpha', 'beta', 'gamma'], ['gamma', 'x', 'alpha', 'beta']), 2);
eq('one stray word is not a match for a phrase', findSpoken(['lunch', 'menu'], ['lunch', 'is', 'late']), -1);
eq('a short one-word label is not matched', findSpoken(['ok'], ['ok', 'then']), -1);

const rows = planSync(make());
const row = (id: string) => rows.find((r) => r.blockId === id)!;
eq('only the base layer\'s objects are planned, and not the audio', rows.map((r) => r.blockId), ['title', 'brakes', 'tires', 'pic', 'lunch', 'box', 'pinned', 'grp']);
eq('words said in the first second and a half start at 0', row('title').to, 0);
eq('an object starts just before its words are said', row('brakes').to! >= 3.5 && row('brakes').to! < 5.5, true);
eq('the row shows what was heard', row('brakes').heard, 'check the brakes and test the horn.');
eq('later words land in the later cue', row('tires').to! >= 8 && row('tires').to! < 10, true);
eq('the picture follows its alt text to the last cue', row('pic').to! >= 14, true);
eq('the group follows its own text', row('grp').to! >= 10 && row('grp').to! < 14, true);
eq('words the narration never says are reported', [row('lunch').to, row('lunch').why], [null, 'not said']);
eq('an object with no words is reported', [row('box').to, row('box').why], [null, 'no words']);
eq('a locked object is left alone', [row('pinned').to, row('pinned').why], [null, 'locked']);
eq('no captions means nothing to match', planSync({ ...make(), timeline: { duration: 5, autoAdvance: false } }).filter((r) => r.to !== null), []);

const s = make();
const picks = rows.filter((r) => r.to !== null).map((r) => ({ blockId: r.blockId, to: r.to! }));
eq('every matched object moves', applySync(s, picks, true), picks.length);
const b = (id: string) => s.layers[0].blocks.find((x: any) => x.id === id);
eq('the start is set', b('brakes').timing.start, row('brakes').to);
eq('an object with no entrance gets a fade', b('brakes').timing.animIn, { type: 'fade', duration: 0.5, ease: 'power2.out' });
eq('an entrance that was there is kept, and an end before the new start is dropped', [b('tires').timing.animIn.type, b('tires').timing.end], ['zoom', undefined]);
eq('an object that starts at 0 gets no fade', b('title').timing, { start: 0 });
const s2 = make();
applySync(s2, picks, false);
eq('with fade off nothing is added', s2.layers[0].blocks[1].timing, { start: row('brakes').to });

if (fails) { console.error(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
