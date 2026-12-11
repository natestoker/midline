// Feedback masters: one shared look for a question's feedback layers. Made
// in the slides panel, picked per layer, drawn under the layer's own words
// on the stage and in the player, and changed in one place.
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const shape = (id, name, x, y) => ({ id, type: 'shape', name, x, y, w: 160, h: 70, props: { kind: 'rectangle', fill: '#dfeee6', borderColor: '#1c5a41', borderWidth: 2, cornerRadius: 8, text: name, textColor: '#12281d' } });
const project = f.createDemoProject();
project.banks = [];
project.variables = [];
project.slides = [
  { id: 's1', name: 'Pick', width: 960, height: 540, triggers: [], layers: [{ id: 's1_base', name: 'Base layer', visibleByDefault: true, blocks: [shape('a', 'Apple', 60, 80), shape('b', 'Brick', 260, 80)] }] },
  { id: 's2', name: 'After', width: 960, height: 540, triggers: [], layers: [{ id: 's2_base', name: 'Base layer', visibleByDefault: true, blocks: [shape('z', 'Done', 60, 80)] }] }
];

// ---- the editor ---------------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1' }); }, project);
await ed.waitForTimeout(300);
const proj = () => ed.evaluate(() => window.__forgeStore.getState().project);
const state = () => ed.evaluate(() => window.__forgeStore.getState());

await ed.getByRole('button', { name: 'New feedback master' }).click();
await ed.waitForTimeout(300);
let p = await proj();
const fm = p.slides.find((s) => s.masterKind === 'feedback');
check('New feedback master adds a master and opens it', !!fm && fm.master === true && (await state()).selection.slideId === fm.id);
eq('it starts with a panel, a marker for the words and a Close button', fm.layers[0].blocks.map((b) => b.name), ['Feedback panel', 'Feedback text', 'Close']);
check('the master is in the slides panel with an F tag', (await ed.locator('.slides-list').getByText('Feedback master 1').count()) > 0);
eq('the slides panel passes axe with a feedback master in it', await axeViolations(ed, '.slides-list'), []);

// A question's feedback layers use the master.
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's1' }));
await ed.waitForTimeout(200);
const head = ed.locator('[data-section="slide.question"] .insp-fold-head');
if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
const section = ed.locator('[data-section="slide.question"]');
await section.getByLabel('Question type').selectOption('pickOne');
await section.getByLabel('Apple is a choice').check();
await section.getByLabel('Brick is a choice').check();
await section.getByLabel('Brick is correct').check();
await section.getByRole('button', { name: 'Add feedback layers' }).click();
await ed.waitForTimeout(200);
p = await proj();
const s1 = p.slides[0];
eq('Add feedback layers makes layers that use the master and hold only their words', s1.layers.slice(1).map((l) => [l.name, l.masterId === fm.id, l.blocks.map((b) => b.type)]), [['Correct', true, ['text']], ['Incorrect', true, ['text']]]);
const slot = fm.layers[0].blocks[1];
eq('the words sit where the master\'s marker is', s1.layers.slice(1).map((l) => [l.blocks[0].x, l.blocks[0].y, l.blocks[0].w]), [[slot.x, slot.y, slot.w], [slot.x, slot.y, slot.w]]);
eq('no triggers of their own are needed', s1.triggers.length, 0);

// On the stage the master shows under the selected layer.
await ed.evaluate((id) => window.__forgeStore.getState().select({ slideId: 's1', layerId: id, blockId: null }), s1.layers[2].id);
await ed.waitForTimeout(300);
const ghost = ed.locator('.stage-feedback-master');
check('the stage draws the master under the layer being worked on', await ghost.count() === 1 && await ghost.locator('[data-block-id], .preview-block, *').first().isVisible());
check('the marker itself is not drawn', !(await ghost.innerText()).includes('goes here'));
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's1', layerId: 's1_base', blockId: null }));
await ed.waitForTimeout(200);
check('and not on the base layer', await ghost.count() === 0);

// The layer's own picker.
await ed.evaluate((id) => window.__forgeStore.getState().select({ slideId: 's1', layerId: id, blockId: null }), s1.layers[2].id);
await ed.waitForTimeout(200);
const picker = ed.getByLabel('Feedback master for Incorrect');
check('the layers panel has a feedback master picker for the layer', await picker.isVisible());
await picker.selectOption('');
eq('None takes the master off the layer', (await proj()).slides[0].layers[2].masterId, undefined);
await picker.selectOption(fm.id);
eq('and it can be put back', (await proj()).slides[0].layers[2].masterId, fm.id);
eq('the layers panel passes axe', await axeViolations(ed, '.layers-list'), []);

// The master's settings say who uses it.
await ed.evaluate((id) => window.__forgeStore.getState().select({ slideId: id }), fm.id);
await ed.waitForTimeout(300);
check('the master lists the slide that uses it', (await ed.locator('.sidebar-right').innerText()).includes('Pick'));

// Command search.
await ed.keyboard.press('Control+k');
await ed.keyboard.type('feedback master');
await ed.waitForTimeout(200);
check('command search offers Add a feedback master', await ed.getByText('Add a feedback master').first().isVisible());
await ed.keyboard.press('Escape');

// ---- the player ---------------------------------------------------------------------
// Restyle the master first: both layers must pick it up.
await ed.evaluate((id) => window.__forgeStore.getState().mutate((pr) => { const m = pr.slides.find((s) => s.id === id); m.layers[0].blocks[0].props.fill = '#f0e8d0'; }), fm.id);
const built = await proj();
await ed.context().close();

const pl = await playerPage(browser, built);
const el = (id) => pl.locator(`[data-block-id="${id}"]`);
const submit = pl.getByRole('button', { name: 'Submit', exact: true });
const ids = { panel: fm.layers[0].blocks[0].id, close: fm.layers[0].blocks[2].id, ok: s1.layers[1].id, no: s1.layers[2].id };
await el('a').click();
await submit.click();
await pl.waitForTimeout(400);
check('a wrong answer shows the Incorrect layer with the master\'s panel and Close', await pl.getByText('That is not right.').isVisible() && await el(`${ids.panel}@${ids.no}`).isVisible() && await el(`${ids.close}@${ids.no}`).isVisible());
check('the marker text is not shown to the learner', await pl.getByText('goes here').count() === 0);
const order = await pl.evaluate((x) => [...document.querySelectorAll('[data-block-id]')].map((n) => n.getAttribute('data-block-id')).filter((id) => id.endsWith(`@${x.no}`) || id === x.text), { no: ids.no, text: s1.layers[2].blocks[0].id });
eq('the layer\'s words are above the master\'s panel', order.indexOf(s1.layers[2].blocks[0].id) > order.indexOf(`${ids.panel}@${ids.no}`), true);
const fill = await el(`${ids.panel}@${ids.no}`).evaluate((n) => { const all = [n, ...n.querySelectorAll('*')]; return all.some((x) => { const cs = getComputedStyle(x); return cs.backgroundColor === 'rgb(240, 232, 208)' || cs.fill === 'rgb(240, 232, 208)'; }); });
check('a change made on the master shows on the layer', fill);
eq('the feedback layer has no axe violations', await axeViolations(pl, '.player-stage'), []);
await el(`${ids.close}@${ids.no}`).locator('button, [role="button"]').first().click().catch(async () => { await el(`${ids.close}@${ids.no}`).click(); });
await pl.waitForTimeout(400);
check('Close from the master closes the layer', !(await pl.getByText('That is not right.').isVisible()));
check('the heading counts two slides: the master is not one', /of 2/.test(await pl.locator('.player-main h1.sr-only').textContent()));
await pl.context().close();

await finish(browser);
