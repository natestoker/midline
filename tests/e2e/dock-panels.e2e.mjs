// Moving the Inspect, Triggers, Variables and AI panels: below the tabs, into
// a window of their own, and to the other side of the editor.
import { axeViolations, check, eq, finish, launch, editorPage, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const p = f.createDemoProject();
p.banks = [];
p.variables = [{ id: 'v1', name: 'Points', type: 'number', defaultValue: 0 }];
p.slides = [{ id: 's1', name: 'One', width: 960, height: 540, triggers: [], layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [{ ...f.createBlock('button', 60, 60), id: 'go', name: 'Go' }] }] }];
const ed = await editorPage(browser, { width: 1400, height: 900 });
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));
await ed.evaluate((x) => { const s = window.__forgeStore.getState(); s.setProject(x); s.select({ slideId: 's1', layerId: 'b1', blockId: 'go', blockIds: ['go'] }); }, p);
const right = ed.locator('.sidebar-right');
const tabs = () => right.getByRole('tab').evaluateAll((all) => all.filter((t) => t.classList.contains('rtab')).map((t) => t.textContent.replace(/\d+$/, '')));
const move = async (panel, item) => { await right.getByRole('button', { name: `Move the ${panel} panel` }).click(); await ed.getByRole('menuitem', { name: item }).click(); };

// ---- below the tabs ----
eq('four tabs to start with', await tabs(), ['Inspect', 'Triggers', 'Variables', 'AI']);
await right.getByRole('tab', { name: /^Triggers/ }).click();
await move('Triggers', 'Show Triggers below the tabs');
eq('the panel leaves the tabs', await tabs(), ['Inspect', 'Variables', 'AI']);
const below = right.locator('.panel-part.below');
check('and shows below them, with Inspect above', await below.locator('.panel-part-head').innerText().then((t) => t.includes('Triggers')) && await right.getByText('Find a setting').or(right.getByPlaceholder('Find a setting')).first().isVisible());
const above = await right.locator('.panel-part').first().boundingBox(), under = await below.boundingBox();
check('each has half the height', Math.abs(above.height - under.height) < 30 && under.y >= above.y + above.height - 1, JSON.stringify([above, under]));
eq('axe: two panels', await axeViolations(ed, '.sidebar-right'), []);
await ed.reload();
await ed.locator('.sidebar-right .panel-part.below').waitFor();
check('it is remembered', true);
await move('Triggers', 'Put Triggers back in the tabs');
eq('and goes back', [await tabs(), await below.count()], [['Inspect', 'Triggers', 'Variables', 'AI'], 0]);

// ---- in a window ----
await ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
await right.getByRole('tab', { name: /^Variables/ }).click();
const [win] = await Promise.all([ed.context().waitForEvent('page'), move('Variables', 'Open Variables in its own window')]);
await win.locator('.popped-panel').waitFor();
eq('the window is named for the panel', await win.title(), 'Variables - Midline');
check('it shows the course\'s variables', await win.evaluate(() => [...document.querySelectorAll('input')].some((i) => i.value === 'Points') || document.body.innerText.includes('Points')));
eq('the editor shows the other tabs', await tabs(), ['Inspect', 'Triggers', 'AI']);
await ed.evaluate(() => window.__forgeStore.getState().mutate((x) => { x.variables.push({ id: 'v2', name: 'Lives', type: 'number', defaultValue: 3 }); }));
await win.waitForTimeout(200);
check('and follows the course', await win.evaluate(() => [...document.querySelectorAll('input')].some((i) => i.value === 'Lives') || document.body.innerText.includes('Lives')));
await win.getByRole('button', { name: 'Put it back in the editor' }).click().catch(() => {});
await ed.waitForTimeout(300);
eq('the button in it brings it back', [await tabs(), win.isClosed()], [['Inspect', 'Triggers', 'Variables', 'AI'], true]);
await right.getByRole('tab', { name: /^Inspect/ }).click();
const [again] = await Promise.all([ed.context().waitForEvent('page'), move('Inspect', 'Open Inspect in its own window')]);
await again.locator('.popped-panel').waitFor();
await again.close();
await ed.waitForTimeout(1000);
eq('closing the window brings it back too', await tabs(), ['Inspect', 'Triggers', 'Variables', 'AI']);

// ---- the other side ----
await ed.getByRole('button', { name: 'View', exact: true }).click();
await ed.getByRole('button', { name: 'Swap sides' }).click();
const slides = await ed.locator('.sidebar-left').boundingBox(), settings = await right.boundingBox();
check('swapping puts the slides on the right', slides.x > settings.x, JSON.stringify([slides, settings]));
const grip = await ed.locator('.splitter-v').last().boundingBox();
await ed.mouse.move(grip.x + 3, 500);
await ed.mouse.down();
await ed.mouse.move(grip.x + 63, 500, { steps: 4 });
await ed.mouse.up();
check('and dragging its edge outward widens it', (await right.boundingBox()).width > settings.width + 40, String((await right.boundingBox()).width));
await ed.getByRole('button', { name: 'Reset layout' }).click();
check('reset puts everything back', (await ed.locator('.sidebar-left').boundingBox()).x < (await right.boundingBox()).x);
eq('no page errors', errors, []);
await browser.close();
finish();
