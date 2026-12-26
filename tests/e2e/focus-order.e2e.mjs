// Custom focus order per slide: Tab and the page order follow it in the
// player while the stacking stays the same; the Slide inspector sets it;
// Save as Storyline keeps it (story-focus-media covers the file itself).
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const btn = (id, label, x, y) => { const b = f.createBlock('button', x, y); return { ...b, id, name: label, w: 200, h: 60, props: { ...b.props, label } }; };
const click = (id) => ({ id: 't' + id, event: 'onClick', sourceBlockId: id, conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v', delta: 1 }] });
const project = f.createDemoProject();
project.banks = [];
project.variables = [{ id: 'v', name: 'Clicks', type: 'number', defaultValue: 0 }];
// Stacking order (bottom to top): First, Second, Third. Third overlaps First.
project.slides = [{
  id: 's1', name: 'Order', width: 960, height: 540,
  layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [btn('one', 'First', 40, 40), btn('two', 'Second', 400, 40), btn('three', 'Third', 100, 60)] }],
  triggers: ['one', 'two', 'three'].map(click),
  focusOrder: ['three', 'one', 'two']
}];

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, project);
eq('the page lists the objects in the focus order', await pl.locator('.player-stage [data-block-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-block-id'))), ['three', 'one', 'two']);
const at = await pl.locator('[data-block-id="three"]').boundingBox();
eq('the stacking is unchanged: Third is still on top where they overlap', await pl.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-block-id]')?.getAttribute('data-block-id'), [at.x + 20, at.y + 20]), 'three');
const hit = await pl.locator('[data-block-id="one"]').boundingBox();
eq('and First still shows where nothing covers it', await pl.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-block-id]')?.getAttribute('data-block-id'), [hit.x + 10, hit.y + 5]), 'one');
await pl.locator('[data-block-id="three"]').focus();
await pl.keyboard.press('Tab');
eq('Tab goes from Third to First', await pl.evaluate(() => document.activeElement?.getAttribute('data-block-id')), 'one');
await pl.keyboard.press('Tab');
eq('then to Second', await pl.evaluate(() => document.activeElement?.getAttribute('data-block-id')), 'two');
eq('the player has no axe violations', await axeViolations(pl, '.player-stage'), []);
await pl.context().close();

// ---- the editor ---------------------------------------------------------------------
const plain = JSON.parse(JSON.stringify(project));
delete plain.slides[0].focusOrder;
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1' }); }, plain);
await ed.waitForTimeout(300);
const head = ed.locator('[data-section="slide.focus-order"] .insp-fold-head');
if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
await ed.waitForTimeout(150);
await ed.getByLabel('Custom focus order').check();
eq('turning it on starts from the stacking order', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].focusOrder), ['one', 'two', 'three']);
eq('the list shows that order', await ed.locator('.focus-order-name').allTextContents(), ['First', 'Second', 'Third']);
await ed.getByRole('button', { name: 'Move Third earlier' }).click();
await ed.getByRole('button', { name: 'Move Third earlier' }).click();
eq('moving Third up twice puts it first', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].focusOrder), ['three', 'one', 'two']);
check('the first row cannot move earlier', await ed.getByRole('button', { name: 'Move Third earlier' }).isDisabled());
eq('the focus order list passes axe', await axeViolations(ed, '[data-section="slide.focus-order"]'), []);
await ed.getByLabel('Custom focus order').uncheck();
eq('turning it off goes back to the stacking order', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].focusOrder), undefined);

// The same list in the light theme.
const light = await editorPage(browser, undefined, 'light');
await light.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1' }); }, project);
await light.waitForTimeout(300);
const lhead = light.locator('[data-section="slide.focus-order"] .insp-fold-head');
if (await lhead.getAttribute('aria-expanded') !== 'true') await lhead.click();
await light.waitForTimeout(150);
eq('light: the focus order list passes axe', await axeViolations(light, '[data-section="slide.focus-order"]'), []);
await light.context().close();

// ---- Storyline file -------------------------------------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await download.path();
await ed.waitForSelector('.story-report');
check('Save as Storyline has nothing to say about the focus order', !/focus order/i.test(await ed.locator('.story-report').textContent()));

await browser.close();
finish();
