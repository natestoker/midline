// Object intersects / stops intersecting triggers: a drag and a motion path
// in the player, the trigger editor, and the Storyline round trip.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const shape = (id, x, y, w, h, fill, extra = {}) => ({ id, type: 'shape', name: id, x, y, w, h, props: { kind: 'rectangle', fill, borderColor: 'transparent', borderWidth: 0 }, ...extra });
const text = (id, html, x, y) => { const b = f.createBlock('text', x, y); return { ...b, id, name: id, w: 400, h: 60, props: { ...b.props, html } }; };
const project = f.createDemoProject();
project.banks = [];
project.variables = [{ id: 'v-hits', name: 'Hits', type: 'number', defaultValue: 0 }, { id: 'v-out', name: 'Outs', type: 'number', defaultValue: 0 }];
project.slides = [{
  id: 's1', name: 'Crash', width: 960, height: 540,
  layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
    shape('Car', 40, 40, 100, 100, '#cc3333'),
    shape('Wall', 500, 20, 60, 160, '#555555'),
    shape('Flag', 40, 300, 80, 80, '#33aa55'),
    text('count', '<p>Hits: %Hits% Outs: %Outs%</p>', 40, 460)
  ] }],
  triggers: [
    { id: 't-drop', event: 'onDropOn', sourceBlockId: 'Car', targetBlockId: 'Flag', conditions: [], actions: [] },
    { id: 't-hit', event: 'onIntersect', sourceBlockId: 'Car', targetBlockId: 'Wall', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v-hits', delta: 1 }] },
    { id: 't-out', event: 'onIntersectEnd', sourceBlockId: 'Car', targetBlockId: 'Wall', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v-out', delta: 1 }] }
  ]
}, {
  id: 's2', name: 'Path', width: 960, height: 540,
  timeline: { duration: 3, autoAdvance: false },
  layers: [{ id: 'base2', name: 'Base layer', visibleByDefault: true, blocks: [
    shape('Ball', 40, 200, 60, 60, '#3366cc', { motion: { preset: 'line', vector: { x: 700, y: 0 }, start: 0.2, duration: 1, ease: 'none' } }),
    shape('Goal', 500, 150, 60, 160, '#555555'),
    text('goal-t', '<p>Goals: %Hits%</p>', 40, 460)
  ] }],
  triggers: [
    { id: 't-goal', event: 'onIntersect', sourceBlockId: 'Ball', targetBlockId: 'Goal', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v-hits', delta: 10 }] }
  ]
}];

// ---- the player: drag into the wall and out ----------------------------------------
const pl = await playerPage(browser, project);
const box = async (id) => pl.locator(`[data-block-id="${id}"]`).boundingBox();
const centre = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const moveCar = async (to) => {
  const a = centre(await box('Car'));
  await pl.mouse.move(a.x, a.y);
  await pl.mouse.down();
  await pl.mouse.move(a.x + 10, a.y + 10, { steps: 3 });
  await pl.mouse.move(to.x, to.y, { steps: 12 });
  await pl.mouse.up();
  await pl.waitForTimeout(300);
};
check('nothing has run yet', await pl.getByText('Hits: 0 Outs: 0').isVisible());
await moveCar(centre(await box('Wall')));
check('dragging the car into the wall runs "starts to overlap"', await pl.getByText('Hits: 1 Outs: 0').isVisible(), await pl.locator('[data-block-id="count"]').textContent());
const w = await box('Wall');
await moveCar({ x: w.x - 200, y: w.y + 300 });
check('dragging it out runs "stops overlapping"', await pl.getByText('Hits: 1 Outs: 1').isVisible(), await pl.locator('[data-block-id="count"]').textContent());
eq('the player has no axe violations', await axeViolations(pl, '.player-stage'), []);

// ---- the player: a motion path carries the ball into the goal ----------------------
await pl.getByRole('button', { name: /^Next/ }).first().click();
await pl.waitForTimeout(2000);
check('a motion path into the goal runs it once', await pl.getByText('Goals: 11').isVisible(), await pl.locator('[data-block-id="goal-t"]').textContent());
await pl.context().close();

// ---- the editor -------------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', blockId: 'Car' }); }, project);
await ed.waitForTimeout(300);
await ed.locator('.rtab', { hasText: 'Triggers' }).click();
await ed.waitForTimeout(300);
const titles = await ed.locator('.tp-summary').evaluateAll((els) => els.map((e) => e.getAttribute('title')));
check('the trigger list reads as an overlap', titles.includes('Add 1 to Hits when Car starts to overlap Wall.'), JSON.stringify(titles));
const hit = ed.locator('.tp-summary', { hasText: /starts to overlap|overlaps/ }).first();
await hit.click();
await ed.locator('.tp-chip', { hasText: 'Wall' }).first().click();
await ed.getByRole('button', { name: /Flag/ }).first().click();
eq('choosing another object saves it', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].triggers.find((t) => t.id === 't-hit').targetBlockId), 'Flag');
await ed.evaluate(() => window.__forgeStore.getState().undo());

// ---- Storyline round trip ------------------------------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
check('the report says "stops overlapping" was left out', (await ed.locator('.story-report').textContent()).includes('a "stops overlapping" trigger was left out'));
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(file));
const xml = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map(async (n) => (await zip.file(n).async('string'))))).join('');
const gOf = (name) => new RegExp(`<\\w+ g="([^"]+)"[^>]*name="${name}"`).exec(xml)?.[1];
check('the overlap is written on the car with the wall in intersectLst', xml.includes('event="OnIntersect"') && xml.includes(`<intersectLst><g>${gOf('Wall')}</g></intersectLst>`));
check('and on the ball with the goal', xml.includes(`<intersectLst><g>${gOf('Goal')}</g></intersectLst>`));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Crash.story', mimeType: 'application/octet-stream', buffer: readFileSync(file) });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
eq('the overlap triggers come back', await ed.evaluate(() => {
  const p = window.__forgeStore.getState().project;
  return p.slides.flatMap((s) => {
    const name = (id) => s.layers.flatMap((l) => l.blocks).find((b) => b.id === id)?.name;
    return s.triggers.filter((t) => t.event === 'onIntersect' || t.event === 'onIntersectEnd').map((t) => [t.event, name(t.sourceBlockId), name(t.targetBlockId)]);
  }).sort();
}), [['onIntersect', 'Ball', 'Goal'], ['onIntersect', 'Car', 'Wall']]);

await browser.close();
finish();
