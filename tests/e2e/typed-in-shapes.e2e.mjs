// Words typed into a shape: one object in the editor, the player and a
// Storyline file. Typing and formatting on the slide, the phone layout, and
// saving over an opened .story file, including a project opened by a version
// that read a shape with words as two blocks.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { axeViolations, check, demoProject, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser, { width: 1500, height: 900 });

const words = (html, more = {}) => ({ html, fontSize: 18, align: 'center', valign: 'center', color: '#ffffff', inset: { top: 5, right: 10, bottom: 5, left: 10 }, ...more });
const shape = (id, name, x, y, props = {}, more = {}) => ({ id, type: 'shape', name, x, y, w: 200, h: 100, props: { kind: 'rectangle', fill: '#115566', borderColor: 'transparent', borderWidth: 0, ...props }, ...more });
const project = {
  ...(await demoProject()), title: 'Words', variables: [],
  slides: [{
    id: 's1', title: 'One', name: 'One', width: 960, height: 540, background: '#ffffff',
    triggers: [{ id: 'tr', name: 'Go', event: 'onClick', sourceBlockId: 'a', conditions: [], actions: [{ type: 'goToSlide', slideId: 's2' }] }],
    layers: [{ id: 'l1', name: 'Base', visibleByDefault: true, blocks: [
      shape('a', 'Start', 40, 40, { text: words('<p>Start here</p>') }, { stateStyles: { hover: { fill: '#003344' }, disabled: { fill: '#cccccc', textColor: '#222222' } } }),
      shape('b', 'Empty', 300, 40),
      shape('c', 'Bubble', 560, 40, { kind: 'calloutRectangle', text: words('<p>I say this</p>') }),
      shape('d', 'Round', 40, 220, { kind: 'ellipse', text: words('<p>In the oval</p>', { align: 'left', valign: 'bottom' }) }),
      shape('e', 'Tall', 300, 220, { text: words('<p>Side</p>', { direction: 'rot90' }) }, { w: 80, h: 200 })
    ] }]
  }, { id: 's2', title: 'Two', name: 'Two', width: 960, height: 540, background: '#ffffff', triggers: [], layers: [{ id: 'l2', name: 'Base', visibleByDefault: true, blocks: [shape('z', 'Last', 40, 40, { text: words('<p>The end</p>') })] }] }]
};
ed.on('dialog', (d) => { check('no alert', false, d.message()); void d.accept(); });
const get = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
const by = (p, name) => p.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).find((b) => b.name === name);
const plain = (b) => (b.props.text?.html ?? '').replace(/<[^>]*>/g, '');

// ---------- typing on the slide ----------
await set(project);
const el = (id) => ed.locator(`.stage-block[data-block-id="${id}"]`);
await el('b').dblclick();
await ed.locator('.shape-words .text-block.editing').waitFor();
await ed.keyboard.type('Typed in');
await ed.mouse.click(1000, 780);
await ed.waitForTimeout(500);
let p = await get();
eq('a double-click on a plain shape types into it', plain(by(p, 'Empty')), 'Typed in');
eq('no other object is made', p.slides[0].layers[0].blocks.length, 5);
eq('the words are light on a dark fill', by(p, 'Empty').props.text.color, '#f2f5f9');
await el('b').dblclick();
await ed.locator('.shape-words .text-block.editing').waitFor();
await ed.keyboard.press('ControlOrMeta+a');
await ed.keyboard.press('Delete');
await ed.mouse.click(1000, 780);
await ed.waitForTimeout(500);
check('clearing the words gives a plain shape again', by(await get(), 'Empty') && !by(await get(), 'Empty').props.text, JSON.stringify(by(await get(), 'Empty')?.props));

await el('a').click();
await ed.waitForTimeout(300);
eq('axe: a shape with words selected', await axeViolations(ed, '.sidebar-right'), []);
await ed.locator('.sidebar-right').getByRole('button', { name: 'Remove the words' }).click();
check('Remove the words keeps the shape', !by(await get(), 'Start').props.text && by(await get(), 'Start').props.fill === '#115566');
await ed.keyboard.press('ControlOrMeta+z');

// ---------- where the words sit ----------
await set(project);
await ed.waitForTimeout(300);
const box = (id, sel) => ed.evaluate(([i, s]) => { const b = document.querySelector(`.stage-block[data-block-id="${i}"]`); const r = b.getBoundingClientRect(), t = b.querySelector(s).getBoundingClientRect(); return { top: (t.top - r.top) / r.height, bottom: (t.bottom - r.top) / r.height, mid: (t.left + t.width / 2 - r.left) / r.width }; }, [id, sel]);
const inBody = await box('c', '.shape-words p');
check('a callout keeps its words in its body, above the tail', inBody.bottom <= 0.7 && Math.abs(inBody.mid - 0.5) < 0.05, JSON.stringify(inBody));

// ---------- the player ----------
const pl = await playerPage(browser, project);
const start = pl.locator('.player-block', { hasText: 'Start here' }).first();
check('the player shows the words in the shape', /Start here/.test(await start.innerText()));
eq('axe: shapes with words in the player', await axeViolations(pl, '.player-stage'), []);
await start.getByText('Start here').click();
await pl.waitForTimeout(600);
check('a click on the words is a click on the shape', /The end/.test(await pl.locator('.player-stage').innerText()));
const ph = await playerPage(browser, project, { viewport: { width: 390, height: 844 }, mobile: true });
const fits = await ph.evaluate(() => [...document.querySelectorAll('.player-block .shape-with-words')].filter((b) => { const t = b.querySelector('.shape-words').getBoundingClientRect(), a = b.querySelector('.shape-art').getBoundingClientRect(); return t.height < 10 || t.bottom > a.bottom + 1 || t.right > innerWidth + 1; }).length);
eq('on a phone every shape is as tall as its words', fits, 0);
await pl.context().close(); await ph.context().close();

// ---------- to Storyline and back ----------
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await ed.waitForSelector('.story-report');
  const report = await ed.locator('.story-report').innerText();
  await ed.locator('.story-report .btn-accent').click();
  const parts = {};
  for (const [n, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir) parts[n] = await f.async(/\.(xml|rels)$/.test(n) ? 'string' : 'base64');
  return { bytes, parts, report };
}
async function open(bytes, name) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: bytes });
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  return get();
}
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
const src = await save();
const first = Object.keys(src.parts).find((n) => /^story\/slides\/slide\w*\.xml$/.test(n) && src.parts[n].includes('Start here'));
let back = await open(src.bytes, 'Words.story');
eq('every shape comes back with its words inside', back.slides[0].layers[0].blocks.map((b) => [b.name, b.type, plain(b)]), [['Start', 'shape', 'Start here'], ['Empty', 'shape', ''], ['Bubble', 'shape', 'I say this'], ['Round', 'shape', 'In the oval'], ['Tall', 'shape', 'Side']]);
eq('alignment and direction come back', [by(back, 'Round').props.text.align, by(back, 'Round').props.text.valign, by(back, 'Tall').props.text.direction], ['left', 'bottom', 'rot90']);
eq('a state keeps a word color only when it has its own', [by(back, 'Start').stateStyles.hover.textColor, by(back, 'Start').stateStyles.disabled.textColor], [undefined, '#222222']);
eq('one click trigger, not one for the shape and one for the words', back.slides[0].triggers.length, 1);
eq('saved with no edits, the file is identical', differ(src.parts, (await save()).parts), []);

const shapeXml = (parts, name) => [...parts[first].matchAll(/<(rect|ellipse|rectCallout)\b[\s\S]*?<\/\1>/g)].map((m) => m[0]).filter((x) => x.includes(`name="${name}"`) || x.includes(`typeName="${name}"`)).join('');
p = structuredClone(back);
by(p, 'Start').props.text.html = by(p, 'Start').props.text.html.replace('Start here', 'Begin');
by(p, 'Start').props.text.color = '#ffee00';
by(p, 'Empty').props.text = words('<p>New words</p>');
await set(p);
let out = await save();
eq('edited words change that slide alone', differ(src.parts, out.parts), [first]);
check('and it is edited in place', /1 edited slide: only what you changed was written/.test(out.report) && !/written new/.test(out.report), out.report);
check('the other shapes stay as Storyline wrote them', ['Bubble', 'Round', 'Tall'].every((n) => shapeXml(src.parts, n) === shapeXml(out.parts, n)));
back = await open(out.bytes, 'Edited.story');
eq('the edits come back', [plain(by(back, 'Start')), by(back, 'Start').props.text.color.toLowerCase(), plain(by(back, 'Empty'))], ['Begin', '#ffee00', 'New words']);
eq('hover follows the new color, disabled keeps its own', [by(back, 'Start').stateStyles.hover.textColor, by(back, 'Start').stateStyles.disabled.textColor], [undefined, '#222222']);
p = structuredClone(back);
delete by(p, 'Empty').props.text;
await set(p);
back = await open((await save()).bytes, 'Cleared.story');
check('words taken out of a shape are gone from the file', by(back, 'Empty') && !by(back, 'Empty').props.text);

// ---------- a project opened before shapes held words ----------
const lib = await build({ stdin: { contents: "export { importStory } from './src/publish/storyImport'; export { saveOverStory } from './src/publish/storyMerge';", resolveDir: fileURLToPath(new URL('../..', import.meta.url)), loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'midlineStory', define: { 'import.meta.env': '{}' }, loader: { '.svg': 'text' }, logLevel: 'error' });
await ed.addScriptTag({ content: lib.outputFiles[0].text });
const old = await ed.evaluate(async (b64) => {
  const file = new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]);
  const b = async (r) => { const u = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 9000) s += String.fromCharCode(...u.subarray(i, i + 9000)); return btoa(s); };
  const { project: pr } = await window.midlineStory.importStory(file, 'Old.story', 'oldseed', { splitWords: true });
  const names = pr.slides[0].layers[0].blocks.map((x) => x.name);
  const same = await b(await window.midlineStory.saveOverStory(pr, file));
  const twin = pr.slides[0].layers[0].blocks.find((x) => x.name === 'Start text');
  twin.props.html = twin.props.html.replace('Start here', 'Old project');
  return { names, same, edited: await b(await window.midlineStory.saveOverStory(pr, file)) };
}, src.bytes.toString('base64'));
const partsOf = async (b64) => { const parts = {}; for (const [n, f] of Object.entries((await JSZip.loadAsync(Buffer.from(b64, 'base64'))).files)) if (!f.dir) parts[n] = await f.async(/\.(xml|rels)$/.test(n) ? 'string' : 'base64'); return parts; };
check('such a project has the words as a block of their own', old.names.includes('Start text'), old.names.join());
eq('saved with no edits it still gives the same file', differ(src.parts, await partsOf(old.same)), []);
const op = await partsOf(old.edited);
eq('its edited words change that slide alone', differ(src.parts, op), [first]);
eq('and go back into the shape', [plain(by(await open(Buffer.from(old.edited, 'base64'), 'Old.story'), 'Start'))], ['Old project']);

await browser.close();
finish();
