// Focus order, a video that starts when clicked, background audio triggers,
// stacked drops, soft edges and reflections: saved to a .story file, read
// back, and changed there without touching the rest.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const MP4 = /'(data:video\/mp4;base64,[^']+)'/.exec(readFileSync(new URL('./story-export-quiz.e2e.mjs', import.meta.url), 'utf8'))[1];
const browser = await launch();
const f = await factory();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(e.message));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
const partsOf = async (bytes) => {
  const parts = {};
  for (const [name, file] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!file.dir) parts[name] = await file.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
  return parts;
};
let report = '';
const closeReport = async () => { await ed.waitForSelector('.story-report'); report = await ed.locator('.story-report').innerText(); await ed.locator('.story-report .btn-accent').click(); };
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await closeReport();
  return bytes;
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Focus.story', mimeType: 'application/octet-stream', buffer: bytes });
  await closeReport();
  return project();
}
const differ = (a, b) => Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]);
const tone = () => {
  const b = Buffer.alloc(44 + 16000);
  b.write('RIFF', 0); b.writeUInt32LE(16036, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(16000, 40);
  return `data:audio/wav;base64,${b.toString('base64')}`;
};

// ---- a new file ----
const shape = (id, x, y, extra = {}) => ({ id, type: 'shape', name: id, x, y, w: 160, h: 80, ...extra, props: { kind: 'rectangle', fill: '#3366cc', borderColor: 'transparent', borderWidth: 0 } });
const button = (id, x) => { const b = f.createBlock('button', x, 40); return { ...b, id, name: id, w: 180, h: 60, props: { ...b.props, label: id } }; };
const slide = (id, blocks, more = {}) => ({ id, title: id, name: id, width: 960, height: 540, triggers: [], layers: [{ id: `${id}-base`, name: 'base', visible: true, visibleByDefault: true, blocks }], ...more });
const onClick = (id, sourceBlockId, action) => ({ id, event: 'onClick', sourceBlockId, conditions: [], actions: [action] });
const mirror = (opacity, size, distance) => ({ reflection: { opacity, size, distance, direction: 'below' } });
const course = {
  id: 'p', title: 'Focus', variables: [],
  backgroundAudio: { tracks: [{ id: 'm', name: 'Tune', src: tone() }], volume: 0.5, loop: true, fade: false, duck: false, pauseForVideo: false, autoplay: true },
  slides: [
    slide('Order', [button('First', 40), button('Second', 260), button('Third', 480)], {
      focusOrder: ['Third', 'First', 'Second'],
      triggers: ['play', 'pause', 'stop'].map((op, i) => onClick(op, ['First', 'Second', 'Third'][i], { type: 'backgroundAudio', op }))
    }),
    slide('Looks', [
      ...[1, 3, 7, 13, 33, 67].map((s, i) => shape(`Soft ${s}`, 20 + i * 155, 40, { softEdge: s })),
      shape('Tight', 40, 200, mirror(0.5, 0.5, 2)), shape('Tight 5', 240, 200, mirror(0.5, 0.5, 7)), shape('Tight 10', 440, 200, mirror(0.5, 0.5, 12)),
      { id: 'Clip', type: 'video', name: 'Clip', x: 660, y: 300, w: 240, h: 135, props: { src: MP4, controls: false, autoplay: false, loop: false, startOn: 'click' } }
    ])
  ]
};
await set(course);
const made = await save();
check('the report has nothing to say about focus order, video or background audio', !/focus order|video|background audio|soft edges/i.test(report), report);
check('one reflection is not a kind Midline has seen in a file', /1 reflection was saved as/.test(report), report);
const first = await partsOf(made);
const pathOf = (parts, name) => Object.keys(parts).find((p) => /^story\/slides\/slide\w*\.xml$/.test(p) && new RegExp(`<sld [^>]* name="${name}"`).test(parts[p]));
const [order, looks] = [pathOf(first, 'Order'), pathOf(first, 'Looks')];
const entries = (xml) => [...xml.matchAll(/<key>(TabOrderShape_\w+)<\/key><val int="(\d+)" \/>/g)].map((m) => m[2]);
eq('one entry for each object, counted from 0', entries(first[order]), ['0', '1', '2']);
eq('a slide with no order of its own has none', entries(first[looks]), []);
const list = /<bgPlaylist [^>]*?\bg="([^"]+)"/.exec(first['story/story.xml'])[1];
const audio = [...first[order].matchAll(/<data [^>]*action="(\w+Media)" actSubType="audio"[\s\S]*?<\/data>/g)].map((m) => [m[1], /<audio [^>]*?\b(\w+G)="([^"]+)"/.exec(m[0])?.slice(1)]);
eq('the triggers name the background audio', audio, [['playMedia', ['playG', list]], ['pauseMedia', ['pauseG', list]], ['stopMedia', ['stopG', list]]]);
eq('the video starts when clicked', /<video [^>]*? play="(\w+)"/.exec(first[looks])[1], 'clk');
eq('every size of soft edge is kept', [...new Set([...first[looks].matchAll(/<softEdge type="soft(\d+)"/g)].map((m) => +m[1]))], [1, 3, 7, 13, 33, 67]);
eq('reflections: an unseen word is never written', [...new Set([...first[looks].matchAll(/<reflection type="(\w+)"/g)].map((m) => m[1]))].sort(), ['none', 'tigh5', 'tight']);

// ---- opened again ----
const opened = await open(made);
const names = (p, i = 0) => (p.slides[i].focusOrder ?? []).map((id) => p.slides[i].layers[0].blocks.find((b) => b.id === id)?.name);
const block = (p, name, i = 1) => p.slides[i].layers[0].blocks.find((b) => b.name === name);
eq('the focus order comes back', names(opened), ['Third', 'First', 'Second']);
eq('the other slide has none', opened.slides[1].focusOrder, undefined);
eq('so do the triggers', opened.slides[0].triggers.flatMap((t) => t.actions).map((a) => [a.type, a.op]), [['backgroundAudio', 'play'], ['backgroundAudio', 'pause'], ['backgroundAudio', 'stop']]);
eq('the video', [block(opened, 'Clip').props.startOn, opened.slides[1].triggers.length], ['click', 0]);
eq('the soft edges', [1, 3, 7, 13, 33, 67].map((s) => block(opened, `Soft ${s}`).softEdge), [1, 3, 7, 13, 33, 67]);
eq('and the gap under a reflection', ['Tight', 'Tight 5'].map((n) => block(opened, n).reflection), [mirror(0.5, 0.5, 2).reflection, mirror(0.5, 0.5, 7).reflection]);
eq('saved with no edits, every part is identical', differ(first, await partsOf(await save())), []);
const pl = await playerPage(browser, opened);
eq('the player follows the order', await pl.locator('.player-stage [data-block-id]').evaluateAll((els) => els.map((e) => e.innerText.trim())), ['Third', 'First', 'Second']);
await pl.context().close();

// ---- changed in place ----
const swapped = structuredClone(opened);
swapped.slides[0].focusOrder.reverse();
await set(swapped);
const second = await partsOf(await save());
const bagless = (xml) => xml.replace(/<propBag>.*?<\/propBag>|<propBag \/>/gs, '');
eq('only that slide is written', differ(first, second), [order]);
eq('and only its focus order', bagless(second[order]) === bagless(first[order]), true);
const off = structuredClone(opened);
delete off.slides[0].focusOrder;
await set(off);
const third = await partsOf(await save());
eq('turned off, the entries are gone', [entries(third[order]), bagless(third[order]) === bagless(first[order])], [[], true]);
const on = structuredClone(opened);
on.slides[1].focusOrder = ['Tight 5', 'Soft 1'].map((n) => block(on, n).id);
await set(on);
const fourth = await partsOf(await save());
eq('an order can be added to a slide that had none', [differ(first, fourth), entries(fourth[looks]).length], [[looks], 10]);

// ---- objects added and deleted ----
const added = structuredClone(opened);
added.slides[0].layers[0].blocks.push(shape('New one', 40, 300));
await set(added);
const again = await open(await save());
eq('a new object comes last', names(again), ['Third', 'First', 'Second', 'New one']);
const fewer = structuredClone(opened);
fewer.slides[0].layers[0].blocks = fewer.slides[0].layers[0].blocks.filter((b) => b.name !== 'First');
fewer.slides[0].triggers = fewer.slides[0].triggers.filter((t) => t.id !== opened.slides[0].triggers[0].id);
await set(fewer);
const fifth = await partsOf(await save());
eq('a deleted one leaves no entry', entries(fifth[order]), ['0', '1']);

eq('a project says which version read its file', opened.storySource.since, 218);
eq('no errors', errors, []);
await browser.close();
finish();
