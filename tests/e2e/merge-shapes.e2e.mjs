// Merge shapes in the editor: the Arrange menu, each of the five merges on
// the canvas, undo, the player drawing the result, and the .story file.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { axeViolations, check, eq, finish, launch, editorPage, playerPage, factory, BASE } from './harness.mjs';
const JSZip = createRequire(import.meta.url)('jszip');

const browser = await launch();
const f = await factory();
const shape = (id, kind, x, y, w, h, fill, more = {}) => {
  const b = { ...f.createBlock('shape', x, y), id, name: id, w, h };
  b.props = { ...b.props, kind, fill, borderColor: '#102030', borderWidth: 2, cornerRadius: 0, ...more };
  return b;
};
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  const text = { ...f.createBlock('text', 600, 40), id: 'txt', name: 'Note' };
  p.slides = [{
    id: 's1', name: 'Shapes', width: 960, height: 540,
    triggers: [{ id: 't1', event: 'onClick', sourceBlockId: 'back', conditions: [], actions: [{ type: 'nextSlide' }] }],
    layers: [{ id: 's1_base', name: 'Base layer', visibleByDefault: true, blocks: [
      shape('back', 'rectangle', 100, 100, 200, 200, '#cc3344'),
      shape('front', 'ellipse', 200, 200, 200, 200, '#3355cc'),
      text
    ] }]
  }];
  return p;
};

const ed = await editorPage(browser, { width: 1280, height: 860 });
const load = async (sel) => {
  await ed.evaluate(({ p, sel }) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: sel[0], blockIds: sel }); }, { p: make(), sel });
  await ed.waitForTimeout(350);
  await ed.locator('.ribbon-tab', { hasText: 'Arrange' }).click();
  await ed.waitForTimeout(200);
};
const blocks = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.map((b) => ({ id: b.id, type: b.type, name: b.name, x: b.x, y: b.y, w: b.w, h: b.h, kind: b.props.kind, fill: b.props.fill, nodes: b.props.nodes?.length ?? 0, rings: b.props.rings?.length ?? 0 })));
const past = () => ed.evaluate(() => window.__forgeStore.getState().past.length);
const mergeBtn = ed.getByRole('button', { name: /^Merge shapes/ });
const merge = async (label) => { await mergeBtn.click(); await ed.getByRole('menuitem', { name: label, exact: true }).click(); await ed.waitForTimeout(350); };
// The color drawn at a slide point, read from the canvas as the author sees it.
const colorAt = (page, sel, x, y) => page.evaluate(({ sel, x, y }) => {
  const stage = document.querySelector(sel);
  const r = stage.getBoundingClientRect();
  const k = r.width / 960;
  const el = document.elementFromPoint(r.left + x * k, r.top + y * k);
  const hit = el?.closest('path, polygon, ellipse, rect');
  return hit ? getComputedStyle(hit).fill : 'none';
}, { sel, x, y });
const stageSel = await ed.evaluate(() => ['.stage', '.editor-stage', '.canvas-stage'].find((s) => document.querySelector(s)) ?? '');
check('the test found the stage', !!stageSel, stageSel);
const RED = 'rgb(204, 51, 68)';

// ---- the menu ----------------------------------------------------------------------
await load(['back', 'front']);
check('with two shapes selected, Merge shapes is ready', await mergeBtn.isEnabled());
await mergeBtn.click();
eq('the menu offers the five merges', await ed.getByRole('menuitem').allInnerTexts(), ['Union', 'Combine', 'Fragment', 'Intersect', 'Subtract']);
eq('the open menu passes axe', await axeViolations(ed, '.ribbon'), []);
await ed.keyboard.press('Escape');
await ed.waitForTimeout(150);
eq('Escape closes the menu', await ed.getByRole('menuitem').count(), 0);

// ---- union ------------------------------------------------------------------------
let before = await past();
await merge('Union');
let list = await blocks();
eq('union leaves one shape and the text', list.map((b) => b.id), ['back', 'txt']);
eq('it covers both shapes, keeps the back shape\'s id, name and color', [list[0].x, list[0].y, list[0].w, list[0].h, list[0].name, list[0].fill, list[0].kind], [100, 100, 300, 300, 'back', '#cc3344', 'rectangle']);
check('as one outline', list[0].nodes > 20 && list[0].rings === 0, JSON.stringify(list[0]));
eq('one undo step', await past(), before + 1);
eq('the merged shape is the selection', await ed.evaluate(() => window.__forgeStore.getState().selection.blockId), 'back');
eq('the trigger on the back shape still points at it', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].triggers[0].sourceBlockId), 'back');
eq('the canvas draws it: red where either shape was, nothing in the empty corner', [await colorAt(ed, stageSel, 150, 150), await colorAt(ed, stageSel, 330, 330), await colorAt(ed, stageSel, 380, 120)], [RED, RED, 'none']);
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(300);
eq('undo brings both shapes back', (await blocks()).map((b) => [b.id, b.kind, b.nodes]), [['back', 'rectangle', 0], ['front', 'ellipse', 0], ['txt', undefined, 0]]);

// ---- subtract, intersect, combine, fragment ----------------------------------------------
await load(['back', 'front']);
await merge('Subtract');
list = await blocks();
eq('subtract keeps the back square\'s box', [list.length, list[0].x, list[0].y, list[0].w, list[0].h], [2, 100, 100, 200, 200]);
eq('with the circle bitten out of its corner', [await colorAt(ed, stageSel, 150, 150), await colorAt(ed, stageSel, 280, 280)], [RED, 'none']);

await load(['back', 'front']);
await merge('Intersect');
list = await blocks();
eq('intersect keeps only the overlap', [list.length, list[0].x, list[0].y, list[0].w, list[0].h], [2, 200, 200, 100, 100]);
eq('drawn in the back shape\'s color', [await colorAt(ed, stageSel, 280, 280), await colorAt(ed, stageSel, 150, 150), await colorAt(ed, stageSel, 215, 215)], [RED, 'none', 'none']);

await load(['back', 'front']);
await merge('Combine');
list = await blocks();
check('combine is one shape with the overlap cut out', list.length === 2 && list[0].w === 300 && list[0].rings >= 1, JSON.stringify(list[0]));
eq('filled outside the overlap, empty in it', [await colorAt(ed, stageSel, 150, 150), await colorAt(ed, stageSel, 350, 350), await colorAt(ed, stageSel, 280, 280)], [RED, RED, 'none']);

await load(['back', 'front']);
before = await past();
await merge('Fragment');
list = await blocks();
eq('fragment makes three shapes, the first keeping the id', [list.filter((b) => b.type === 'shape').length, list[0].id, list.filter((b) => b.type === 'shape').every((b) => b.fill === '#cc3344')], [3, 'back', true]);
eq('named after the back shape', list.filter((b) => b.type === 'shape').map((b) => b.name), ['back', 'back 2', 'back 3']);
eq('all three pieces are selected', (await ed.evaluate(() => window.__forgeStore.getState().selection.blockIds)).length, 3);
eq('still one undo step', await past(), before + 1);

// ---- what cannot be merged -------------------------------------------------------------
await load(['back']);
check('one shape: there is no merge to offer', await mergeBtn.count() === 0 || await mergeBtn.isDisabled());
await load(['back', 'txt']);
check('a shape and a text box: Merge shapes is off', await mergeBtn.isDisabled());
eq('and says why', await mergeBtn.getAttribute('title'), 'Only shapes can be merged. Take the other objects out of the selection.');

await ed.evaluate((p) => {
  p.slides[0].layers[0].blocks[1].x = 600;
  const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: 'back', blockIds: ['back', 'front'] });
}, make());
await ed.waitForTimeout(300);
await merge('Intersect');
check('shapes that do not overlap: Intersect explains in a toast', /do not all overlap/.test(await ed.locator('.toast').innerText()));
eq('and nothing changed', (await blocks()).map((b) => b.id), ['back', 'front', 'txt']);

// ---- command search --------------------------------------------------------------------
await load(['back', 'front']);
await ed.keyboard.press('Control+k');
await ed.waitForTimeout(300);
await ed.keyboard.type('merge shapes: subtract');
await ed.waitForTimeout(300);
await ed.keyboard.press('Enter');
await ed.waitForTimeout(400);
eq('Ctrl+K "merge shapes: subtract" does it', (await blocks()).map((b) => b.id), ['back', 'txt']);

// ---- the player and the .story file ----------------------------------------------------
await load(['back', 'front']);
await merge('Combine');
const project = await ed.evaluate(() => window.__forgeStore.getState().project);
const player = await playerPage(browser, project);
await player.waitForTimeout(800);
const drawn = await player.evaluate(() => {
  const path = document.querySelector('[data-block-id="back"] path');
  return path ? { rule: path.getAttribute('fill-rule'), figures: (path.getAttribute('d').match(/M /g) ?? []).length, fill: getComputedStyle(path).fill } : null;
});
check('the player draws the merged shape with its hole', !!drawn && drawn.rule === 'evenodd' && drawn.figures >= 2 && drawn.fill === RED, JSON.stringify(drawn));

// Save as Storyline: the merged shape goes out as Storyline's own merged
// shape, with one figure per outline.
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const out = await JSZip.loadAsync(readFileSync(await dl.path()));
let figures = null;
for (const n of Object.keys(out.files).filter((x) => /^story\/slides\/[^/]+\.xml$/.test(x))) {
  const sx = await out.file(n).async('string');
  const m = /<mergedShape [^>]*name="back"(?:(?!<\/mergedShape>).)*?<pathPoints>(.*?)<\/pathPoints><pathTypes>([^<]+)<\/pathTypes>/s.exec(sx);
  if (!m) continue;
  const types = [...Buffer.from(m[2], 'base64')];
  figures = { points: (m[1].match(/<pt /g) ?? []).length, types: types.length, starts: types.filter((t) => (t & 0x7f) === 0).length, closes: types.filter((t) => t & 0x80).length };
}
check('the .story file holds it as a merged shape', !!figures, 'no mergedShape named back');
check('with a type for every point, and a start and a close for each outline', !!figures && figures.points === figures.types && figures.starts >= 2 && figures.starts === figures.closes, JSON.stringify(figures));

const playerHtml = await (await fetch(`${BASE}/player.html`)).text();
check('the published player does not carry the merge code', !/polygon-clipping|splaytree|SweepEvent/i.test(playerHtml));

await browser.close();
finish();
