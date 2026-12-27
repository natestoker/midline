// Three small things a .story file can hold: a slider picture that only one
// state has, questions locked together in a bank, and the focus order inside a
// layer. Saved, read back, and saved again without touching the rest. Also the
// glow of a state the author named, set in the editor.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, factory, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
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
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Gaps.story', mimeType: 'application/octet-stream', buffer: bytes });
  await closeReport();
  return project();
}
const differ = (a, b) => Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]);
// Two one-pixel pictures, red and blue.
const RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const BLUE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADAgH/OSkZvgAAAABJRU5ErkJggg==';

const button = (id, x, y = 40) => { const b = f.createBlock('button', x, y); return { ...b, id, name: id, w: 180, h: 60, props: { ...b.props, label: id } }; };
const slide = (id, blocks, more = {}, layers = []) => ({ id, title: id, name: id, width: 960, height: 540, triggers: [], layers: [{ id: `${id}-base`, name: 'base', visible: true, visibleByDefault: true, blocks }, ...layers], ...more });
const slider = (id, y, look) => ({ id, type: 'slider', name: id, x: 120, y, w: 500, h: 40, props: { label: '', min: 0, max: 10, step: 1, defaultValue: 5, showValue: false, bare: true, look } });
const question = (n) => slide(`Q${n}`, [{ id: `mc${n}`, type: 'multipleChoice', name: `Choice ${n}`, x: 80, y: 80, w: 700, h: 360, props: { question: `Number ${n}?`, allowMultiple: false, correctChoiceIds: ['a'], choices: [{ id: 'a', text: 'Yes' }, { id: 'b', text: 'No' }] } }]);
const course = {
  id: 'p', title: 'Gaps', variables: [],
  slides: [
    slide('Sliders', [
      slider('Swap', 120, { thumb: '#ffffff', thumbImage: RED, hover: { thumbImage: BLUE }, disabled: { thumb: '#808080', thumbImage: '' } }),
      slider('Track', 220, { thumb: '#ffffff', track: '#cccccc', hover: { trackImage: BLUE } }),
      { ...f.createBlock('button', 120, 320), id: 'Own', name: 'Own', customStates: { Done: { fill: '#00aa00' } } }
    ]),
    slide('Panel', [button('One', 40), button('Two', 260)], { focusOrder: ['Two', 'One', 'Right', 'Left'] },
      [{ id: 'more', name: 'More', visible: false, visibleByDefault: false, blocks: [button('Left', 40, 300), button('Right', 260, 300)] }]),
    question(1), question(2), question(3), question(4),
    slide('End', [button('Done', 40)])
  ],
  banks: [{ id: 'bk', name: 'Quiz', slideIds: ['Q1', 'Q2', 'Q3', 'Q4'], draw: 0, shuffle: true }]
};

// ---- in the player ----
const page = await playerPage(browser, course);
const vars = await page.evaluate(() => ['Swap', 'Track'].map((n) => { const s = getComputedStyle(document.querySelector(`input[aria-label="${n}"]`)); return ['--thumb-img', '--thumb-img-hover', '--track-img', '--track-img-hover'].map((v) => s.getPropertyValue(v).trim()); }));
check('the thumb swaps its picture on hover', vars[0][0].includes(RED) && vars[0][1].includes(BLUE), vars[0]);
check('the track only has one on hover', !vars[1][2] && vars[1][3].includes(BLUE), vars[1]);

// ---- saved and opened ----
await set(course);
const made = await save();
const first = await partsOf(made);
check('nothing is reported as dropped', !/slider picture|focus order|locked/i.test(report), report);
const opened = await open(made);
const at = (p, s, name) => p.slides[s].layers.flatMap((l) => l.blocks).find((b) => b.name === name);
const swap = at(opened, 0, 'Swap').props.look;
eq('each state has its own picture', [swap.thumbImage === RED, swap.hover?.thumbImage === BLUE, swap.disabled?.thumbImage, (swap.disabled?.thumb ?? '').toLowerCase()], [true, true, '', '#808080']);
const track = at(opened, 0, 'Track').props.look;
eq('and the track too', [track.trackImage ?? null, track.hover?.trackImage === BLUE], [null, true]);
const order = (p) => { const all = p.slides[1].layers.flatMap((l) => l.blocks); return (p.slides[1].focusOrder ?? []).map((id) => all.find((b) => b.id === id)?.name); };
eq('the order inside the layer comes back', order(opened), ['Two', 'One', 'Right', 'Left']);
eq('saved with no edits, every part is identical', differ(first, await partsOf(await save())), []);

const turned = structuredClone(opened);
turned.slides[1].focusOrder = [...turned.slides[1].focusOrder.slice(0, 2), ...turned.slides[1].focusOrder.slice(2).reverse()];
await set(turned);
const again = await save();
eq('a new order in the layer changes one slide', differ(first, await partsOf(again)).length, 1);
eq('and comes back', order(await open(again)), ['Two', 'One', 'Left', 'Right']);

// ---- questions locked together ----
// Each question names the neighbors it is locked to: "blw" and "abv", or
// "above, below" in the middle of a chain.
const zip = await JSZip.loadAsync(made);
const drawPart = Object.keys(first).find((k) => k.startsWith('story/slides/slide') && /<bankSld [^>]*bankG=/.test(first[k]));
const spots = [...first[drawPart].matchAll(/link="none"/g)].map((m) => m.index);
eq('four questions, none locked', spots.length, 4);
const withLinks = (words) => { let i = 0; return first[drawPart].replace(/link="none"/g, () => `link="${words[i++]}"`); };
zip.file(drawPart, withLinks(['blw', 'abv', 'none', 'none']));
const lockedBytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
const lockedParts = await partsOf(lockedBytes);
const locked = await open(lockedBytes);
const names = (p, ids) => (ids ?? []).map((id) => p.slides.find((s) => s.id === id)?.name);
eq('the lock opens', names(locked, locked.banks[0].linked), ['Q2']);
check('with nothing to warn about', !/locked to the one above/.test(report), report);
eq('and is left as it was', differ(lockedParts, await partsOf(await save())), []);
const links = (parts) => [...parts[drawPart].matchAll(/link="([^"]+)"/g)].map((m) => m[1]);
const both = structuredClone(locked);
both.banks[0].linked = [both.banks[0].slideIds[1], both.banks[0].slideIds[3]];
await set(both);
eq('a second lock is written', links(await partsOf(await save())), ['blw', 'abv', 'blw', 'abv']);
const chain = structuredClone(locked);
chain.banks[0].linked = chain.banks[0].slideIds.slice(1, 3);
await set(chain);
const chained = await save();
eq('and so is a chain of three', links(await partsOf(chained)), ['blw', 'above, below', 'abv', 'none']);
const chainBack = await open(chained);
eq('which opens again', names(chainBack, chainBack.banks[0].linked), ['Q2', 'Q3']);
await open(lockedBytes);
const none = structuredClone(locked);
none.banks[0].linked = undefined;
await set(none);
eq('and a lock can be taken off', links(await partsOf(await save())), ['none', 'none', 'none', 'none']);
await set({ ...course, banks: [{ ...course.banks[0], linked: ['Q3'] }] });
const fresh = await partsOf(await save());
check('a lock in a new file needs no warning', !/unlocked/.test(report), report);
eq('and is saved', links({ [drawPart]: fresh[Object.keys(fresh).find((k) => k.startsWith('story/slides/slide') && /<bankSld [^>]*bankG=/.test(fresh[k]))] }), ['none', 'blw', 'abv', 'none']);

// ---- the chain button, and a named state's glow ----
await set(course);
await ed.evaluate(() => window.__forgeStore.getState().selectBlock?.('Own'));
await ed.locator('[data-block-id="Own"]').first().click();
await ed.getByRole('tab', { name: /^Effects/ }).or(ed.getByRole('button', { name: /^Effects/ })).first().click();
await ed.getByLabel('Glow when Done').check();
const glow = (await project()).slides[0].layers[0].blocks.find((b) => b.id === 'Own').customStates.Done;
check('a named state can glow', !!glow.glow && glow.fill === '#00aa00', glow);

eq('no errors on the page', errors, []);
await finish(browser);
