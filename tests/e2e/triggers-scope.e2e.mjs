// Triggers tab (0.2.2-alpha): Whole slide / This object, Group by object,
// and the "When clicked > action" tree rows.
import { check, eq, finish, launch, editorPage, factory, axeViolations } from './harness.mjs';

const f = await factory();
const p = f.createProject('Triggers scope');
const go = f.createBlock('button', 100, 100); go.name = 'Go button';
const pic = f.createBlock('image', 400, 100); pic.name = 'Logo';
const s1 = f.createSlide('One');
const s2 = f.createSlide('Two');
p.slides = [s1, s2];
s1.layers[0].blocks = [go];
s1.layers.push({ id: 'popL', name: 'Popup', visibleByDefault: false, blocks: [pic] });
s1.triggers = [
  { id: 't1', event: 'onClick', sourceBlockId: go.id, conditions: [], actions: [{ type: 'nextSlide' }] },
  { id: 't2', event: 'onSlideLoad', conditions: [], actions: [{ type: 'hideBlock', blockId: pic.id }] },
  { id: 't3', event: 'onClick', sourceBlockId: pic.id, conditions: [], actions: [{ type: 'goToSlide', slideId: s2.id }, { type: 'completeCourse' }] },
  { id: 't4', event: 'onKeyPress', key: 'p', conditions: [], actions: [{ type: 'showLayer', layerId: 'popL' }] }
];

const browser = await launch();
const ed = await editorPage(browser);
await ed.evaluate((pr) => window.__forgeStore.getState().setProject(pr), p);
await ed.waitForTimeout(500);
await ed.locator('.rtab', { hasText: 'Triggers' }).click();
await ed.waitForTimeout(200);

eq('whole slide lists every trigger', await ed.locator('.tp-card').count(), 4);
check('This object is off with nothing selected', await ed.locator('.tp-seg button', { hasText: 'This object' }).isDisabled());

await ed.locator('.tp-group-toggle input').check();
await ed.waitForTimeout(200);
eq('grouped by object, in slide order, slide-level last',
  await ed.locator('.tp-group-head').allInnerTexts().then((x) => x.map((t) => t.replace(/\s*\d+$/, '').trim())),
  ['Go button', 'Logo', 'Slide and player']);
const tree = await ed.locator('.tp-group[aria-label="Logo"]').locator('.tp-tree-act').allInnerTexts();
eq('tree rows list every action under its event', tree.length, 2);
check('the event reads as When ...', /^When clicked/.test(await ed.locator('.tp-group[aria-label="Logo"]').locator('.tp-tree-when').innerText()));
await ed.locator('.tp-card').first().locator('.tp-summary').click();
await ed.waitForTimeout(150);
check('reordering is off while grouped', await ed.locator('.tp-card.open [aria-label^="Move down"]').isDisabled());
await ed.locator('.tp-card.open .tp-summary').click();
eq('axe: triggers grouped', await axeViolations(ed, '.tp-root'), []);
if (process.env.SHOT) await ed.locator('.sidebar-right').screenshot({ path: process.env.SHOT });

await ed.evaluate((id) => {
  const st = window.__forgeStore.getState();
  const sl = st.project.slides[0];
  st.select({ slideId: sl.id, layerId: sl.layers[1].id, blockId: id, blockIds: [] });
}, pic.id);
await ed.waitForTimeout(200);
await ed.locator('.rtab', { hasText: 'Triggers' }).click();
await ed.locator('.tp-seg button', { hasText: 'This object' }).click();
await ed.waitForTimeout(200);
eq('This object shows its own trigger and the ones acting on it, layer included (Codex, #17)', await ed.locator('.tp-card').count(), 3);
eq('in two groups', await ed.locator('.tp-group-head').allInnerTexts().then((x) => x.map((t) => t.replace(/\s*\d+$/, '').trim())), ['On Logo', 'Acting on it from elsewhere']);
check('the count reads 3 of 4', /3 of 4/.test(await ed.locator('.tp-head .tp-count').innerText()));
if (process.env.SHOT2) await ed.locator('.sidebar-right').screenshot({ path: process.env.SHOT2 });

await ed.locator('.tp-add').click();
await ed.waitForTimeout(200);
const added = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].triggers.at(-1).sourceBlockId);
eq('Add in This object starts the trigger on that object', added, pic.id);

await ed.locator('.tp-seg button', { hasText: 'Whole slide' }).click();
await ed.locator('.tp-group-toggle input').uncheck();
await ed.waitForTimeout(200);
eq('back to the full list', await ed.locator('.tp-card').count(), 5);
await ed.locator('.tp-card').first().locator('.tp-summary').click();
await ed.waitForTimeout(150);
check('reordering works again', await ed.locator('.tp-card.open [aria-label^="Move down"]').isEnabled());

await browser.close();
finish();
