// Drag and drop options on a freeform question: snapping, one item per
// target, one at a time, and the Drop Correct / Drop Incorrect states, in
// the player (mouse and keyboard), the slide inspector, and the Storyline
// export report.
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const looks = { 'Drop Correct': { fill: '#1f9d55', textColor: '#ffffff' }, 'Drop Incorrect': { fill: '#c53030', textColor: '#ffffff' }, 'Drag Over': { fill: '#f6d860' } };
const item = (id, name, y) => ({ id, type: 'shape', name, x: 60, y, w: 120, h: 50, props: { kind: 'rectangle', fill: '#dfeee6', borderColor: '#1c5a41', borderWidth: 2, cornerRadius: 8, text: name, textColor: '#12281d' }, customStates: looks });
const target = (id, name, y) => ({ id, type: 'shape', name, x: 500, y, w: 300, h: 130, props: { kind: 'rectangle', fill: '#eef2f7', borderColor: '#33475b', borderWidth: 2, cornerRadius: 8 } });
const slide = (id, name, drag, extra = {}) => ({
  id, name, width: 960, height: 540, triggers: [],
  layers: [{ id: `${id}_base`, name: 'Base layer', visibleByDefault: true, blocks: [item(`${id}d1`, 'Cat', 40), item(`${id}d2`, 'Trout', 120), item(`${id}d3`, 'Dog', 200), target(`${id}t1`, 'Land', 40), target(`${id}t2`, 'Water', 220)] }],
  question: { kind: 'dragDrop', maxAttempts: 1, choices: [{ blockId: `${id}d1`, targetId: `${id}t1` }, { blockId: `${id}d2`, targetId: `${id}t2` }, { blockId: `${id}d3`, targetId: `${id}t1` }], ...(drag ? { drag } : {}), ...extra }
});
const project = f.createDemoProject();
project.banks = [];
project.completion = { ...(project.completion ?? {}), autoScore: true, passingScore: 50 };
project.slides = [
  slide('a', 'Tile', { snap: 'tile', oneAtATime: true }),
  slide('b', 'Single', { onePerTarget: true, snap: 'center', dropStates: 'drop', returnTo: 'correct' }, { choices: [{ blockId: 'bd1', targetId: 'bt1' }, { blockId: 'bd2', targetId: 'bt2' }, { blockId: 'bd3' }] }),
  slide('c', 'Loose', { snap: 'free', returnTo: 'never' })
];

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, project);
const el = (id) => pl.locator(`[data-block-id="${id}"]`);
const box = async (id) => el(id).boundingBox();
const mid = async (id) => { const r = await box(id); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
const scale = async () => (await box('at1')).width / 300;
const fillOf = (id) => el(id).evaluate((n) => { const s = n.querySelector('.shape-block, [style*="background"]') ?? n; return getComputedStyle(s).backgroundColor; });
const drag = async (id, to, check2) => {
  const from = await mid(id);
  await pl.mouse.move(from.x, from.y);
  await pl.mouse.down();
  await pl.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await pl.mouse.move(to.x, to.y, { steps: 6 });
  if (check2) await check2();
  await pl.mouse.up();
  await pl.waitForTimeout(200);
};
const submit = pl.getByRole('button', { name: 'Submit', exact: true });
const next = pl.getByRole('button', { name: /^Next/ });

// One at a time, tiled.
eq('only the first drag item shows', [await el('ad1').count(), await el('ad2').count(), await el('ad3').count()], [1, 0, 0]);
const normal = await fillOf('ad1');
await drag('ad1', await mid('at1'), async () => {
  check('while it is over a target the item shows its Drag Over look', (await fillOf('ad1')) === 'rgb(246, 216, 96)', await fillOf('ad1'));
});
eq('placing it brings the next item', [await el('ad2').count(), await el('ad3').count()], [1, 0]);
check('the dropped item goes back to its normal look until Submit', (await fillOf('ad1')) === normal, `${await fillOf('ad1')} vs ${normal}`);
await drag('ad2', await mid('at1'));
await drag('ad3', await mid('at1'));
const s = await scale();
const t1 = await box('at1');
const rel = async (id) => { const r = await box(id); return [Math.round((r.x - t1.x) / s), Math.round((r.y - t1.y) / s)]; };
eq('the three items sit side by side in the target, wrapping to a second row', [await rel('ad1'), await rel('ad2'), await rel('ad3')], [[6, 6], [132, 6], [6, 62]]);
eq('the tiled slide has no axe violations', await axeViolations(pl, '.player-stage'), []);
await submit.click();
await pl.waitForTimeout(200);
eq('Submit turns each item to Drop Correct or Drop Incorrect', [await fillOf('ad1'), await fillOf('ad2'), await fillOf('ad3')], ['rgb(31, 157, 85)', 'rgb(197, 48, 48)', 'rgb(31, 157, 85)']);

// One per target, only the right target takes an item, states at once.
await next.click();
await pl.waitForTimeout(500);
const home = await mid('bd2');
await drag('bd2', await mid('bt1'));
const back = await mid('bd2');
check('an item dropped on the wrong target goes back to its start', Math.abs(back.x - home.x) < 2 && Math.abs(back.y - home.y) < 2, JSON.stringify([home, back]));
await drag('bd2', await mid('bt2'));
const on = await mid('bd2'), t2 = await mid('bt2');
check('its own target takes it, on the center', Math.abs(on.x - t2.x) < 2 && Math.abs(on.y - t2.y) < 2, JSON.stringify([on, t2]));
eq('and it turns Drop Correct at once', await fillOf('bd2'), 'rgb(31, 157, 85)');
// The keyboard: a wrong target says the item went back.
await el('bd1').focus();
await pl.keyboard.press('Enter');
await pl.keyboard.press('ArrowRight');
await pl.keyboard.press('ArrowRight');
await pl.keyboard.press('Enter');
await pl.waitForTimeout(150);
const said = await pl.locator('.player-drag-status').textContent();
check('the keyboard hears that a refused item went back', said.includes('Cat went back to its start'), said);
await submit.click();
await pl.waitForTimeout(200);

// Free placement, never returning.
await next.click();
await pl.waitForTimeout(500);
const t = await box('ct1');
const spot = { x: t.x + 70 * s + 10, y: t.y + 100 * s };
await drag('cd1', spot);
const landed = await mid('cd1');
check('a free item stays where it was let go on the target', Math.abs(landed.x - spot.x) < 3 && Math.abs(landed.y - spot.y) < 3, JSON.stringify([landed, spot]));
const stage = await pl.locator('.player-stage').boundingBox();
const nowhere = { x: stage.x + 300 * s, y: stage.y + 450 * s };
await drag('cd2', nowhere);
const stay = await mid('cd2');
check('and an item let go off every target stays there too', Math.abs(stay.x - nowhere.x) < 3 && Math.abs(stay.y - nowhere.y) < 3, JSON.stringify([stay, nowhere]));
await pl.context().close();

// ---- the slide inspector --------------------------------------------------------------
const ed = await editorPage(browser);
const bare = JSON.parse(JSON.stringify(project));
bare.slides = [slide('a', 'Tile', undefined)];
for (const b of bare.slides[0].layers[0].blocks) delete b.customStates;
await ed.evaluate((p) => { const st = window.__forgeStore.getState(); st.setProject(p); st.select({ slideId: 'a' }); }, bare);
await ed.waitForTimeout(300);
const head = ed.locator('[data-section="slide.question"] .insp-fold-head');
if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
await ed.waitForTimeout(150);
const section = ed.locator('[data-section="slide.question"]');
const q = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].question);
await section.getByLabel('A dropped item').selectOption('tile');
await section.getByLabel('Goes back to its start').selectOption('correct');
await section.getByLabel('Correct and incorrect looks show').selectOption('drop');
await section.getByLabel('Show the drag items one at a time').check();
await section.getByLabel('Each target holds one item').check();
eq('the options are saved on the question', (await q()).drag, { snap: 'tile', returnTo: 'correct', dropStates: 'drop', oneAtATime: true, onePerTarget: true });
check('two items for one single-item target is flagged', (await section.locator('.question-problems').textContent()).includes('each target holds one item'), await section.locator('.question-problems').textContent());
await section.getByRole('button', { name: 'Add correct and incorrect looks' }).click();
const made = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.map((b) => Object.keys(b.customStates ?? {})));
eq('Add correct and incorrect looks gives the drag items both states, and leaves the targets alone', made, [['Drop Correct', 'Drop Incorrect'], ['Drop Correct', 'Drop Incorrect'], ['Drop Correct', 'Drop Incorrect'], [], []]);
check('the button goes once every item has them', (await section.getByRole('button', { name: 'Add correct and incorrect looks' }).count()) === 0);
eq('the drag options pass axe', await axeViolations(ed, '[data-section="slide.question"]'), []);
await section.getByLabel('A dropped item').selectOption('stackOffset');
await section.getByLabel('Goes back to its start').selectOption('any');
await section.getByLabel('Correct and incorrect looks show').selectOption('submit');
await section.getByLabel('Show the drag items one at a time').uncheck();
await section.getByLabel('Each target holds one item').uncheck();
eq('back at the defaults nothing is stored', (await q()).drag, undefined);

// ---- Storyline file -------------------------------------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await download.path();
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').textContent();
check('the Storyline report has nothing to say about the drag and drop options', !report.includes('drag and drop options'), report.slice(0, 500));

await finish(browser);
