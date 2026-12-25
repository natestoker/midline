// Links in text that lead to a slide, and glow, soft edges and reflections:
// set in the editor, played in the player, saved to a .story file, read back,
// and changed there without touching the rest.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(e.message));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
const partsOf = async (bytes) => {
  const parts = {};
  for (const [name, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir) parts[name] = await f.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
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
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Effects.story', mimeType: 'application/octet-stream', buffer: bytes });
  await closeReport();
  return project();
}
const blockOf = (p, name, slide = 0) => p.slides[slide].layers.flatMap((l) => l.blocks).find((x) => x.name === name);
const htmlOf = (b) => (b.type === 'text' ? b.props : b.props.text).html;
const hrefs = (html) => [...html.matchAll(/<a [^>]*?href="([^"]*)"/g)].map((m) => m[1]);

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const TIGHT = { opacity: 0.5, size: 0.5, distance: 2, direction: 'below' };
const words = { fontSize: 20, color: '#112233', align: 'left', valign: 'top' };
const text = (id, y, html, extra = {}) => ({ id, type: 'text', name: id, x: 40, y, w: 420, h: 60, ...extra, props: { ...words, html } });
const shape = (id, x, y, extra = {}, props = {}) => ({ id, type: 'shape', name: id, x, y, w: 200, h: 90, ...extra, props: { kind: 'rectangle', fill: '#3366cc', borderColor: 'transparent', borderWidth: 0, ...props } });
const slide = (id, blocks) => ({ id, title: id, name: id, width: 960, height: 540, triggers: [], layers: [{ id: `${id}-base`, name: 'base', visible: true, visibleByDefault: true, blocks }] });
const course = {
  id: 'p', title: 'Links', variables: [],
  slides: [
    slide('One', [
      text('Go', 40, '<p>To <a href="#slide:next">the next one</a>, <a href="#slide:Three">the third</a> or <a href="#slide:gone">nowhere</a></p>'),
      shape('Card', 520, 40, {}, { fill: '#ffffff', text: { ...words, html: '<p>See <a href="#slide:Three">three</a></p>' } })
    ]),
    slide('Two', [
      text('Back', 40, '<p><a href="#slide:previous">Back</a></p>'),
      shape('Glowing', 40, 200, { glow: { color: '#ff8800', opacity: 0.4, size: 11 }, stateStyles: { hover: { fill: '#112233' } } }),
      shape('Soft', 280, 200, { softEdge: 7 }),
      shape('Mirrored', 520, 200, { reflection: TIGHT }),
      { id: 'Pic', type: 'image', name: 'Pic', x: 40, y: 360, w: 120, h: 90, shadow: { color: '#000000', opacity: 0.4, blur: 8, distance: 6, angle: 45 }, softEdge: 13, props: { src: PNG, fit: 'fill', alt: '' } },
      shape('Odd', 280, 380, { softEdge: 40, reflection: { opacity: 0.9, size: 0.8, distance: 10, direction: 'below' } }),
      text('Lit', 460, '<p>Lit</p>', { glow: { color: '#ff0000', opacity: 1, size: 5 } }),
      shape('Plain', 760, 200)
    ]),
    slide('Three', [text('End', 40, '<p>Three</p>')])
  ]
};

// ---- in the player ----
const pl = await playerPage(browser, course);
const see = (id) => pl.waitForSelector(`[data-block-id="${id}"]`);
await see('Go');
eq('a slide link opens no window', await pl.locator('[data-block-id="Go"] a').first().evaluate((a) => a.target), '');
await pl.locator('[data-block-id="Go"] a').nth(2).click();
eq('a link to a deleted slide does nothing', await pl.locator('[data-block-id="Go"]').count(), 1);
await pl.locator('[data-block-id="Go"] a').nth(0).click();
await see('Back');
check('a link leads to the next slide', true);
await pl.locator('[data-block-id="Back"] a').focus();
await pl.keyboard.press('Enter');
await see('Go');
check('and back, from the keyboard', true);
await pl.locator('[data-block-id="Card"] a').click();
await see('End');
check('and to a chosen slide, from words in a shape', true);

const fx = await playerPage(browser, { ...course, slides: [course.slides[1]] });
const filterOf = (id) => fx.locator(`[data-block-id="${id}"]`).evaluate((el) => [el, ...el.querySelectorAll('*'), el.parentElement].map((x) => getComputedStyle(x).filter).find((f) => f !== 'none') ?? '');
check('a glow is drawn', /drop-shadow\(rgba\(255, 136, 0/.test(await filterOf('Glowing')), await filterOf('Glowing'));
check('soft edges are drawn', /url\(.*midline-soft-edge-7/.test(await filterOf('Soft')), await filterOf('Soft'));
eq('a plain shape has no filter', await filterOf('Plain'), '');

// ---- to a file and back ----
await set(course);
const made = await save();
check('a link to a deleted slide is reported', /1 link in text does not lead to a web page, an email address or a slide/.test(report), report);
check('so are sizes Storyline has no form for', /1 object had soft edges of a size/.test(report) && /1 reflection was saved as/.test(report), report);
check('and a glow on text', /on 1 object was left out/.test(report), report);
const before = await partsOf(made);
const slidePath = (n) => Object.keys(before).find((p) => /^story\/slides\/slide\w*\.xml$/.test(p) && new RegExp(`<sld [^>]* name="${n}"`).test(before[p]));
const [one, two, three] = ['One', 'Two', 'Three'].map(slidePath);
const g3 = /<sld g="([^"]+)"/.exec(before[three])[1];
const jumps = (xml) => [...xml.matchAll(/<hlinkTrig [\s\S]*?<\/hlinkTrig>/g)].map(([t]) => [/ action="(\w+)"/.exec(t)[1], / actSubType="(\w*)"/.exec(t)?.[1], /jumpG="([^"]+)"/.exec(t)?.[1] ?? '']);
const w = jumps(before[one]);
eq('the links are jump triggers', w.slice(0, 2), [['jumpToSlide', 'next', w[0][2]], ['jumpToSlide', 'spec', g3]]);
check('every copy of the words has them', w.length > 2 && w.slice(2).every((x) => x[1] === 'spec' && x[2] === g3), JSON.stringify(w));
eq('a link back is one too', jumps(before[two])[0].slice(0, 2), ['jumpToSlide', 'prev']);
// The whole object, with the copies of itself its states hold.
const tag = (xml, name) => {
  const m = new RegExp(`<(\\w+) [^>]*typeName="${name}"`).exec(xml);
  if (!m) return '';
  let depth = 0;
  for (const t of xml.slice(m.index).matchAll(new RegExp(`<(/?)${m[1]}(?=[ >/])[^>]*?(/?)>`, 'g'))) {
    if (!t[2]) depth += t[1] ? -1 : 1;
    if (!depth) return xml.slice(m.index, m.index + t.index + t[0].length);
  }
  return '';
};
const fxOf = (xml) => [...xml.matchAll(/<(glow|softEdge|reflection) type="(\w+)"(?: spread="([\d.]+)")?/g)].map((m) => m.slice(1).filter(Boolean).join(' '));
const last = (xml, name) => fxOf(tag(xml, name)).slice(-3);
eq('a glow is written', last(before[two], 'Glowing'), ['glow cstm 11', 'softEdge none 0', 'reflection none']);
eq('on its Hover state as well', fxOf(tag(before[two], 'Glowing')).filter((x) => x === 'glow cstm 11').length > 1, true);
eq('soft edges are written', last(before[two], 'Soft'), ['glow none 0', 'softEdge soft7 7', 'reflection none']);
eq('a reflection is written', last(before[two], 'Mirrored'), ['glow none 0', 'softEdge none 0', 'reflection tight']);
eq('a picture keeps its effects', last(before[two], 'Pic'), ['glow none 0', 'softEdge soft13 13', 'reflection none']);
check('and its shadow', /<shdw [^>]*blur="8"/.test(tag(before[two], 'Pic')), /<shdw[\s\S]*?<\/shdw>/.exec(tag(before[two], 'Pic'))?.[0]);
eq('a plain shape has none', fxOf(tag(before[two], 'Plain')), []);

const opened = await open(made);
const id3 = opened.slides[2].id;
eq('the links come back', [hrefs(htmlOf(blockOf(opened, 'Go'))), hrefs(htmlOf(blockOf(opened, 'Card'))), hrefs(htmlOf(blockOf(opened, 'Back', 1)))], [['#slide:next', `#slide:${id3}`], [`#slide:${id3}`], ['#slide:previous']]);
const look = (n) => { const b = blockOf(opened, n, 1); return [b.glow ?? null, b.softEdge ?? null, b.reflection ?? null]; };
eq('the glow comes back', look('Glowing').map((x) => (x?.color ? { ...x, color: x.color.toLowerCase() } : x)), [{ color: '#ff8800', opacity: 0.4, size: 11 }, null, null]);
eq('so do soft edges and the reflection', [look('Soft'), look('Mirrored')[2] !== null, look('Pic')[1], look('Plain')], [[null, 7, null], true, 13, [null, null, null]]);
const again = await partsOf(await save());
eq('saved with no edits, every part is identical', Object.keys({ ...before, ...again }).filter((k) => before[k] !== again[k]), []);

// ---- a changed effect ----
const p2 = structuredClone(opened);
const glowing = blockOf(p2, 'Glowing', 1);
delete glowing.glow;
glowing.softEdge = 3;
blockOf(p2, 'Mirrored', 1).glow = { color: '#00ff00', opacity: 1, size: 15 };
blockOf(p2, 'Plain', 1).reflection = TIGHT;
await set(p2);
const edited = await partsOf(await save());
eq('only the changed slide is written', Object.keys({ ...before, ...edited }).filter((k) => before[k] !== edited[k]), [two]);
const strip = (xml) => xml.replace(/<(shdw|glow|softEdge|reflection)\b[^>]*?(\/>|>[\s\S]*?<\/\1>)/g, '');
eq('and only its effects', strip(edited[two]) === strip(before[two]), true);
eq('a glow is taken off, on every state', fxOf(tag(edited[two], 'Glowing')).filter((x) => /^glow cstm/.test(x)), []);
eq('new effects are in', [last(edited[two], 'Glowing'), last(edited[two], 'Mirrored'), last(edited[two], 'Plain')], [
  ['glow none 0', 'softEdge soft3 3', 'reflection none'], ['glow cstm 15', 'softEdge none 0', 'reflection tight'], ['reflection tight']]);
for (const n of ['Soft', 'Pic', 'Back']) eq(`${n} is untouched`, tag(edited[two], n) === tag(before[two], n), true);

// ---- the editor ----
await set(structuredClone(opened));
const go = blockOf(opened, 'Go').id;
const onCanvas = ed.locator(`[data-block-id="${go}"]`).first();
await onCanvas.dblclick();
await ed.locator('.text-block.editing a').first().click();
await ed.getByLabel('Link to a slide').selectOption('previous');
await ed.keyboard.press('Escape');
await ed.evaluate(() => document.activeElement?.blur());
await ed.waitForTimeout(300);
eq('the toolbar changes the whole link', hrefs(htmlOf(blockOf(await project(), 'Go'))), ['#slide:previous', `#slide:${id3}`]);
await ed.keyboard.press('Escape');

await ed.locator(`[data-block-id="${blockOf(opened, 'Card').id}"]`).first().click({ position: { x: 5, y: 5 } });
await ed.getByRole('tab', { name: /Effects/ }).or(ed.getByRole('button', { name: /^Effects/ })).first().click();
await ed.getByLabel('Glow', { exact: true }).check();
await ed.getByLabel('Soft edges', { exact: true }).check();
const card = blockOf(await project(), 'Card');
eq('the Effects tab sets both', [card.glow?.size, card.softEdge], [11, 7]);
eq('the panel passes axe', await axeViolations(ed, '.sidebar-right'), []);
const self = structuredClone(opened);
blockOf(self, 'End', 2).props.html = `<p><a href="#slide:${id3}">Again</a></p>`;
await set(self);
await ed.evaluate((id) => window.__forgeStore.getState().duplicateSlide(id), id3);
const copy = (await project()).slides.find((x) => x.id !== id3 && x.layers[0].blocks.some((b) => b.name === 'End'));
eq('a slide that links to itself is copied with its link', hrefs(htmlOf(copy.layers[0].blocks[0])), [`#slide:${copy.id}`]);
eq('nothing went wrong on the page', errors, []);
await finish(browser);
