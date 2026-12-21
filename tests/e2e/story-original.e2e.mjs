// A course opened from a .story file is saved over that file: what the author
// did not touch goes back exactly as Storyline wrote it, and an edit changes
// only the object that was edited. The file is made up (nothing from a real
// course): Midline saves a small course, then settings Midline does not read
// are added to its XML, standing in for the rest of Storyline.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const box = (id, name, x, more = {}, props = {}) => ({ id, type: 'shape', name, x, y: 100, w: 200, h: 120, props: { kind: 'rectangle', fill: '#117788', borderColor: 'transparent', borderWidth: 0, ...props }, ...more });
const words = (id, name, text, y) => ({ id, type: 'text', name, x: 80, y, w: 500, h: 60, props: { html: `<p>${text}</p>` } });
const slide = (n, title, blocks, more = {}) => ({ id: `s${n}`, title, name: title, width: 960, height: 540, background: '#ffffff', triggers: [], layers: [{ id: `s${n}-base`, name: 'Base', visible: true, blocks }], ...more });
const project = {
  id: 'p', title: 'Original', variables: [{ id: 'v1', name: 'Seen', type: 'boolean', defaultValue: false }, { id: 'v2', name: 'Tries', type: 'number', defaultValue: 2 }],
  slides: [
    slide(1, 'Welcome', [words('t1', 'Heading', 'Hello there', 40), box('a1', 'Left box', 80), box('a2', 'Right box', 400), { id: 'i1', type: 'image', name: 'Photo', x: 700, y: 100, w: 100, h: 100, props: { src: png, alt: 'A dot', fit: 'fill' } }]),
    slide(2, 'Middle', [words('t2', 'Middle words', 'Second slide', 40), box('b1', 'Opener', 80)], {
      triggers: [{ id: 'tr1', name: 'Open it', event: 'onClick', sourceBlockId: 'b1', conditions: [], actions: [{ type: 'showLayer', layerId: 's2-l' }] }, { id: 'tr2', name: 'Mark it', event: 'onClick', sourceBlockId: 'b1', conditions: [], actions: [{ type: 'setVariable', variableId: 'v1', value: true }] }]
    }),
    slide(3, 'Third', [box('c1', 'Third box', 80), box('c2', 'Third other', 400)]),
    slide(4, 'Last', [words('t4', 'Bye', 'The end', 40)])
  ]
};
project.slides[1].layers.push({ id: 's2-l', name: 'More', visible: false, blocks: [box('l1', 'On the layer', 300)] });

const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const get = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await ed.waitForSelector('.story-report');
  const report = await ed.locator('.story-report').innerText();
  await ed.locator('.story-report .btn-accent').click();
  const zip = await JSZip.loadAsync(bytes);
  const parts = {};
  for (const [name, f] of Object.entries(zip.files)) if (!f.dir) parts[name] = await f.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
  return { bytes, parts, report };
}
async function open(bytes, name = 'Client.story') {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: bytes });
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  return get();
}
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
// Every element and attribute of `a` whose text is not in `b`, roughly: the
// part of the string between the common start and the common end.
const span = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++; return { was: a.slice(i, a.length - j), now: b.slice(i, b.length - j) }; };

// ---------- the file ----------
await set(project);
const first = await save();
check('a course that was not opened from Storyline is saved as before', !/saved over/i.test(first.report), first.report);
const zip = await JSZip.loadAsync(first.bytes);
const edit = async (path, run) => { const t = await zip.file(path).async('string'); const n = run(t); if (n === t) throw new Error(`nothing to change in ${path}`); zip.file(path, n, { createFolders: false }); };
const slidePaths = Object.keys(first.parts).filter((p) => /^story\/slides\/slide\w*\.xml$/.test(p));
for (const p of slidePaths) await edit(p, (t) => t.replace(/<trans[ >/]/, (m) => `<futureThing keep="me"><inner a="1" /></futureThing>${m}`).replace(/<animEffect \/>/, '<animEffect mystery="yes" />'));
await edit('story/playerProps.xml', (t) => t.replace(/(<[a-zA-Z]+)( |>)(?![\s\S]*\?>)/, '$1 secretSetting="on"$2'));
await edit('story/story.xml', (t) => t.replace('</varLst>', '<var g="11111111-2222-3333-4444-555555555555" verG="11111111-2222-3333-4444-555555555556" name="Dice" dataType="num" val="0" type="user" propPath="" isRandom="true" randomMin="1" randomMax="6" defaultEmptyIfZero="false" /></varLst>').replace(/(<tocSlideEntry [^>]*>[\s\S]*?)<localizedName \/>/, '$1<localizedName note="renamed in the menu" />'));
const source = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
const src = {};
for (const [name, f] of Object.entries((await JSZip.loadAsync(source)).files)) if (!f.dir) src[name] = await f.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
const pathByName = Object.fromEntries(slidePaths.map((p) => [/<sld [^>]*?\sname="([^"]*)"/.exec(src[p])?.[1], p]));

// ---------- nothing edited ----------
const opened = await open(source);
eq('all four slides open', opened.slides.map((s) => s.name), ['Welcome', 'Middle', 'Third', 'Last']);
check('the course remembers the file it came from', opened.storySource?.fileName === 'Client.story' && opened.storySource.slides.length === 4);
let out = await save();
eq('opened and saved with no edits, every part of the file is identical', differ(src, out.parts), []);
check('the report says the slides went back as they were', /4 slides are exactly as Storyline saved them/.test(out.report), out.report);

// ---------- one object moved, one reworded ----------
const by = (p, slideName, blockName) => p.slides.find((s) => s.name === slideName).layers.flatMap((l) => l.blocks).find((b) => b.name === blockName);
let p = structuredClone(opened);
by(p, 'Welcome', 'Left box').x += 25;
await set(p);
out = await save();
eq('moving one object changes that slide alone', differ(src, out.parts), [pathByName.Welcome]);
let d = span(src[pathByName.Welcome], out.parts[pathByName.Welcome]);
check('and only a little of its XML', d.was.length < 1500 && out.parts[pathByName.Welcome].includes('mystery="yes"') && out.parts[pathByName.Welcome].includes('<futureThing keep="me"><inner a="1" /></futureThing>'), JSON.stringify([d.was.length, d.now.length]));
check('the report counts it as edited in place', /1 edited slide: only what you changed was written/.test(out.report), out.report);
let back = await open(out.bytes, 'Moved.story');
eq('the move is there when the saved file is opened', by(back, 'Welcome', 'Left box').x, by(opened, 'Welcome', 'Left box').x + 25);
eq('and nothing else moved', by(back, 'Welcome', 'Right box').x, by(opened, 'Welcome', 'Right box').x);

await open(source);
p = structuredClone(await get());
const h = p.slides[0].layers[0].blocks.find((b) => JSON.stringify(b.props).includes('Hello there'));
h.props = JSON.parse(JSON.stringify(h.props).replace('Hello there', 'Good &amp; ready'));
await set(p);
out = await save();
eq('changing words changes that slide alone', differ(src, out.parts), [pathByName.Welcome]);
check('the rest of the slide keeps what Midline does not read', out.parts[pathByName.Welcome].includes('<futureThing keep="me">'), out.report);
back = await open(out.bytes, 'Words.story');
check('the new words come back', back.slides[0].layers[0].blocks.some((b) => JSON.stringify(b.props).includes('Good &amp; ready')), JSON.stringify(back.slides[0].layers[0].blocks.map((b) => b.props)).slice(0, 600));

// ---------- triggers, deletes, adds, variables ----------
await open(source);
p = structuredClone(await get());
const mid = p.slides.find((s) => s.name === 'Middle');
mid.triggers = mid.triggers.filter((t) => !t.actions.some((a) => a.type === 'setVariable'));
mid.triggers.push({ id: 'new-tr', name: 'Count up', event: 'onClick', sourceBlockId: by(p, 'Middle', 'Opener').id, conditions: [], actions: [{ type: 'setVariable', variableId: p.variables.find((v) => v.name === 'Fresh')?.id ?? 'v-fresh', value: 7 }] });
p.variables.push({ id: 'v-fresh', name: 'Fresh', type: 'number', defaultValue: 3 });
p.variables.find((v) => v.name === 'Tries').defaultValue = 5;
const third = p.slides.find((s) => s.name === 'Third');
third.layers[0].blocks = third.layers[0].blocks.filter((b) => b.name !== 'Third other');
third.layers[0].blocks.push(box('n1', 'Brand new', 600, {}, { fill: '#aa3300' }));
await set(p);
out = await save();
check('only the two edited slides and the course list changed', differ(src, out.parts).filter((x) => !/story\.xml$|summary\.xml$/.test(x)).join() === [pathByName.Middle, pathByName.Third].sort().join(), differ(src, out.parts).join());
check('no slide had to be written new', !/written new/.test(out.report), out.report);
check('the random number variable is still random', out.parts['story/story.xml'].includes('name="Dice" dataType="num" val="0" type="user" propPath="" isRandom="true" randomMin="1" randomMax="6"'));
back = await open(out.bytes, 'Logic.story');
const vname = (id) => back.variables.find((v) => v.id === id)?.name;
eq('the trigger list is the edited one', back.slides[1].triggers.flatMap((t) => t.actions.map((a) => (a.type === 'setVariable' ? `${vname(a.variableId)}=${a.value}` : a.type))), ['showLayer', 'Fresh=7']);
eq('variable values are the edited ones', ['Tries', 'Fresh'].map((n) => back.variables.find((v) => v.name === n)?.defaultValue), [5, 3]);
eq('the deleted object is gone and the new one is there', back.slides[2].layers[0].blocks.map((b) => b.name).sort(), ['Brand new', 'Third box']);

// ---------- slides added, removed, reordered ----------
await open(source);
p = structuredClone(await get());
const [w, m, t, l] = p.slides;
const added = slide(9, 'Inserted', [words('t9', 'Extra', 'Put in later', 40), { id: 'i9', type: 'image', name: 'Same photo', x: 700, y: 100, w: 100, h: 100, props: { src: png, alt: 'A dot', fit: 'fill' } }]);
p.slides = [w, added, l, m];
void t;
await set(p);
out = await save();
const changedParts = differ(src, out.parts);
check('slides that only moved are not rewritten', !changedParts.includes(pathByName.Welcome) && !changedParts.includes(pathByName.Last) && !changedParts.includes(pathByName.Middle), changedParts.join());
check('the deleted slide is out of the package everywhere', !(pathByName.Third in out.parts) && !out.parts['story/_rels/story.xml.rels'].includes(`/${pathByName.Third}`) && !out.parts['[Content_Types].xml'].includes(`/${pathByName.Third}`));
check('a picture the file already has is not stored twice', Object.keys(out.parts).filter((x) => x.startsWith('story/media/')).length === Object.keys(src).filter((x) => x.startsWith('story/media/')).length, Object.keys(out.parts).filter((x) => x.startsWith('story/media/')).join());
check('a title changed in the Storyline menu is kept', out.parts['story/story.xml'].includes('note="renamed in the menu"'));
const rels = [...out.parts['story/_rels/story.xml.rels'].matchAll(/Target="\/([^"]+)"/g)].map((x) => x[1]);
eq('every part the course points at exists', rels.filter((x) => !(x in out.parts)), []);
eq('every part has a type', [...out.parts['[Content_Types].xml'].matchAll(/PartName="\/([^"]+)"/g)].map((x) => x[1]).filter((x) => !(x in out.parts)), []);
back = await open(out.bytes, 'Order.story');
eq('the new order is there', back.slides.map((s) => s.name), ['Welcome', 'Inserted', 'Last', 'Middle']);
check('the new slide has its picture', back.slides[1].layers[0].blocks.some((b) => b.type === 'image' && b.props.src));

// ---------- the original is gone from this browser ----------
await open(source);
p = structuredClone(await get());
p.storySource.hash = '0'.repeat(64);
await set(p);
await ed.getByRole('button', { name: /^File/ }).click();
await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
check('without the original the report asks for it', /Saved without the original file/.test(await ed.locator('.story-report').innerText()));
await ed.locator('input[aria-label="Original Storyline file"]').setInputFiles({ name: 'Other.story', mimeType: 'application/octet-stream', buffer: source });
await ed.waitForTimeout(500);
check('a file that is not the original is refused', errors.some((e) => /is not the file this course was opened from/.test(e)), errors.join(' | '));
const real = errors.filter((e) => !/is not the file this course was opened from/.test(e));
await ed.locator('.story-report .btn-accent').click();

// The original survives a reload: it is kept in the browser, not the tab.
await open(source);
p = await get();
await ed.reload();
await ed.waitForFunction(() => window.__forgeStore);
await set(p);
out = await save();
eq('after a reload the save still uses the original', differ(src, out.parts), []);
eq('no errors on the page', real, []);
await finish(browser);
