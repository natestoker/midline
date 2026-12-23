// A Storyline shape with states is drawn through its Normal state's copy. The
// object's own fill and line can be left over from an older theme, so the
// copy's win when a file is opened, and a new color goes to both on saving.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
const partsOf = async (bytes) => {
  const parts = {};
  for (const [name, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir) parts[name] = await f.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
  return parts;
};
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  return bytes;
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Cards.story', mimeType: 'application/octet-stream', buffer: bytes });
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  return ed.evaluate(() => window.__forgeStore.getState().project);
}
const colors = (p, name) => { const b = p.slides[0].layers[0].blocks.find((x) => x.name === name); return [b?.props.fill, b?.props.borderColor, b?.props.borderWidth]; };

const card = (id, x) => ({ id, type: 'shape', name: id, x, y: 100, w: 200, h: 120, stateStyles: { hover: { fill: '#445566' } }, props: { kind: 'rectangle', fill: '#117788', borderColor: '#221133', borderWidth: 3 } });
await set({
  id: 'p', title: 'Cards', variables: [],
  slides: [{ id: 's1', title: 'Cards', name: 'Cards', width: 960, height: 540, background: '#ffffff', triggers: [], layers: [{ id: 'base', name: 'Base', visible: true, blocks: [card('Stale', 60), card('Plain', 320)] }] }]
});
const made = await save();
const slidePath = Object.keys(await partsOf(made)).find((p) => /^story\/slides\/slide\w*\.xml$/.test(p));

// The first card's own paint goes stale; its Normal copy keeps the real one.
// The second card's copy sets no paint, so its own still counts.
const zip = await JSZip.loadAsync(made);
const madeXml = await zip.file(slidePath).async('string');
const patched = await ed.evaluate((xml) => {
  const doc = new DOMParser().parseFromString(xml.replace(/^\uFEFF/, ''), 'text/xml');
  const kid = (e, n) => [...e.children].find((c) => c.localName === n);
  const card = (name) => [...doc.querySelectorAll('sld > shapeLst > *')].find((e) => e.getAttribute('typeName') === name || e.getAttribute('name') === name);
  const face = (e) => kid([...kid(e, 'stateLst').children].find((s) => s.getAttribute('name') === 'Normal'), 'shapeLst').children[0];
  for (const c of kid(card('Stale'), 'bG').querySelectorAll('srgbClr')) c.setAttribute('val', '0000FF');
  for (const c of [...kid(face(card('Plain')), 'bG').children]) if (/Fill$|Line$/.test(c.localName)) c.remove();
  return new XMLSerializer().serializeToString(doc);
}, madeXml);
zip.file(slidePath, patched, { createFolders: false });
const file = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });

const opened = await open(file);
eq('the Normal state decides the color and the line', colors(opened, 'Stale'), ['#117788', '#221133', 3]);
eq('a Normal state with no paint of its own leaves the object\'s', colors(opened, 'Plain'), ['#117788', '#221133', 3]);
const src = await partsOf(file);
const same = await partsOf(await save());
eq('saved with no edits, every part is identical', Object.keys({ ...src, ...same }).filter((k) => src[k] !== same[k]), []);

const p = structuredClone(opened);
for (const b of p.slides[0].layers[0].blocks) b.props.fill = '#AA2200';
await set(p);
const edited = await save();
const xml = (await partsOf(edited))[slidePath];
check('a new color reaches the object and its Normal state', (xml.match(/AA2200/g) ?? []).length >= 4, String((xml.match(/AA2200/g) ?? []).length));
check('the hover color stays', /445566/.test(xml));
const again = await open(edited);
eq('and it comes back', [colors(again, 'Stale')[0], colors(again, 'Plain')[0]], ['#AA2200', '#AA2200']);
eq('nothing went wrong on the page', errors, []);
await finish(browser);
