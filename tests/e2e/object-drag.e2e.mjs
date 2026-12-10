// Drag over and drop on triggers on any object: drag with the mouse, drag
// with the keyboard, the trigger editor, the Drag and drop options, and the
// Storyline round trip.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const shape = (id, x, y, w, h, fill, extra = {}) => ({ id, type: 'shape', name: id, x, y, w, h, props: { kind: 'rectangle', fill, borderColor: 'transparent', borderWidth: 0 }, ...extra });
const text = (id, html, x, y) => { const b = f.createBlock('text', x, y); return { ...b, id, name: id, w: 400, h: 60, props: { ...b.props, html } }; };
const project = f.createDemoProject();
project.banks = [];
project.variables = [{ id: 'v-over', name: 'Overs', type: 'number', defaultValue: 0 }];
project.slides = [{
  id: 's1', name: 'Sort', width: 960, height: 540,
  layers: [
    { id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
      shape('Apple', 40, 40, 100, 100, '#cc3333', { drag: { returnIfMissed: true, snap: true } }),
      shape('Basket', 600, 300, 200, 200, '#33aa55'),
      shape('Bin', 600, 20, 140, 140, '#555555'),
      text('count', '<p>Overs: %Overs%</p>', 40, 460)
    ] },
    { id: 'yay', name: 'Well done', visibleByDefault: false, blocks: [text('yay-t', '<p>Into the basket</p>', 200, 200)] }
  ],
  triggers: [
    { id: 't-drop', event: 'onDropOn', sourceBlockId: 'Apple', targetBlockId: 'Basket', conditions: [], actions: [{ type: 'showLayer', layerId: 'yay' }] },
    { id: 't-over', event: 'onDragOver', sourceBlockId: 'Apple', targetBlockId: 'Bin', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v-over', delta: 1 }] }
  ]
}];

// ---- the player, mouse ---------------------------------------------------------
const pl = await playerPage(browser, project);
const apple = pl.locator('[data-block-id="Apple"]');
const box = async (id) => pl.locator(`[data-block-id="${id}"]`).boundingBox();
const centre = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const dragTo = async (id, to) => {
  const a = centre(await box('Apple'));
  await pl.mouse.move(a.x, a.y);
  await pl.mouse.down();
  await pl.mouse.move(a.x + 10, a.y + 10, { steps: 3 });
  await pl.mouse.move(to.x, to.y, { steps: 12 });
  await pl.mouse.up();
  await pl.waitForTimeout(300);
};
eq('the object says it can be dragged', await apple.getAttribute('aria-roledescription'), 'draggable');
const start = await box('Apple');
await dragTo('Apple', { x: start.x + 300, y: start.y + 20 });
const afterMiss = await box('Apple');
check('dropped on nothing, it returns to its start', Math.abs(afterMiss.x - start.x) < 2 && Math.abs(afterMiss.y - start.y) < 2, JSON.stringify([start, afterMiss]));
await dragTo('Apple', centre(await box('Bin')));
check('dragging over the bin ran its trigger', await pl.getByText('Overs: 1').isVisible());
await dragTo('Apple', centre(await box('Basket')));
check('dropping on the basket shows the layer', await pl.getByText('Into the basket').isVisible());
const snapped = centre(await box('Apple'));
const basket = centre(await box('Basket'));
check('it snaps to the basket centre', Math.abs(snapped.x - basket.x) < 2 && Math.abs(snapped.y - basket.y) < 2, JSON.stringify([snapped, basket]));
eq('the player has no axe violations', await axeViolations(pl, '.player-stage'), []);
await pl.context().close();

// ---- the player, keyboard -------------------------------------------------------
const kb = await playerPage(browser, project);
await kb.locator('[data-block-id="Apple"]').focus();
await kb.keyboard.press('Enter');
check('Enter picks it up and says how to move it', (await kb.locator('.player-drag-status').textContent()).includes('Picked up Apple'));
await kb.keyboard.press('ArrowRight');
await kb.waitForTimeout(150);
eq('arrows move between its targets', (await kb.locator('.player-drag-status').textContent()), 'Over Basket');
await kb.keyboard.press('ArrowRight');
await kb.waitForTimeout(150);
check('passing over the bin runs drag over', await kb.getByText('Overs: 1').isVisible());
await kb.keyboard.press('ArrowLeft');
await kb.keyboard.press('Enter');
await kb.waitForTimeout(300);
check('Enter drops it on the basket', await kb.getByText('Into the basket').isVisible());
eq('and says so', await kb.locator('.player-drag-status').textContent(), 'Dropped Apple on Basket');
await kb.context().close();

// ---- the editor -------------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', blockId: 'Apple' }); }, project);
await ed.waitForTimeout(300);
await ed.locator('.rtab', { hasText: 'Triggers' }).click();
await ed.waitForTimeout(300);
check('the trigger list reads as a drop', (await ed.locator('.tp-summary').first().getAttribute('title')) === 'Show layer Well done when Apple is dropped on Basket.', await ed.locator('.tp-summary').first().getAttribute('title'));
await ed.locator('.tp-summary').first().click();
await ed.locator('.tp-chip', { hasText: 'Basket' }).click();
await ed.getByRole('button', { name: /Bin/ }).first().click();
eq('choosing another target saves it', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].triggers[0].targetBlockId), 'Bin');
await ed.evaluate(() => window.__forgeStore.getState().undo());
await ed.locator('.rtab', { hasText: /Inspect|Design|Properties/ }).first().click().catch(() => {});
await ed.waitForTimeout(300);
const dragSec = ed.getByText('Drag and drop', { exact: true });
if (await dragSec.count()) await dragSec.first().click();
await ed.waitForTimeout(150);
const snapBox = ed.getByLabel('Snap to the center of the target');
check('the object has Drag and drop options', await snapBox.isChecked());
await snapBox.uncheck();
eq('turning snap off saves it', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].drag), { returnIfMissed: true });

// ---- Storyline round trip ------------------------------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
check('the report says the drag over trigger was left out', (await ed.locator('.story-report').textContent()).includes('a "drag over" trigger was left out'));
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(file));
const xml = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map(async (n) => (await zip.file(n).async('string'))))).join('');
const gOf = (name) => new RegExp(`<\\w+ g="([^"]+)"[^>]*name="${name}"`).exec(xml)?.[1];
check('the drop is written on the apple with the basket in dropLst', xml.includes('event="OnDrop"') && xml.includes(`<dropLst><g>${gOf('Basket')}</g></dropLst>`));
check('drag over is not written (Storyline rejects the only form tried)', !xml.includes('event="OnDragOver"'));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Drag.story', mimeType: 'application/octet-stream', buffer: readFileSync(file) });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
eq('the drop trigger comes back', await ed.evaluate(() => {
  const s = window.__forgeStore.getState().project.slides[0];
  const name = (id) => s.layers.flatMap((l) => l.blocks).find((b) => b.id === id)?.name;
  return s.triggers.filter((t) => t.event === 'onDropOn' || t.event === 'onDragOver').map((t) => [t.event, name(t.sourceBlockId), name(t.targetBlockId)]).sort();
}), [['onDropOn', 'Apple', 'Basket']]);

await browser.close();
finish();
