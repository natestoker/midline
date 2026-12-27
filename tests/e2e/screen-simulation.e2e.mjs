// Insert > Video > Screen simulation: screens in, slides that show, try and
// test out, and those slides played by a learner. A canvas stands in for the
// shared screen; the browser's share picker can't be driven here.
import { axeViolations, check, eq, finish, launch, editorPage, playerPage, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const p = f.createDemoProject();
p.banks = [];
p.variables = [];
p.slides = [{ ...f.createSlide('One'), id: 's1', width: 1280, height: 720 }];
const ed = await editorPage(browser, { width: 1400, height: 950 });
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));
await ed.evaluate((x) => { const s = window.__forgeStore.getState(); s.setProject(x); s.select({ slideId: 's1', layerId: x.slides[0].layers[0].id, blockId: null }); }, p);
await ed.evaluate(() => {
  navigator.mediaDevices.getDisplayMedia = async () => {
    const c = document.createElement('canvas');
    c.width = 1280; c.height = 720;
    const g = c.getContext('2d');
    window.__screen = (n) => { g.fillStyle = '#dfe6ee'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#246'; g.fillRect(100 + n * 300, 200, 260, 160); };
    window.__screen(0);
    // A canvas only sends a frame when it is drawn on.
    const timer = setInterval(() => { g.fillStyle = `rgba(0,0,0,0.00${Math.floor(Math.random() * 9)})`; g.fillRect(0, 0, 1, 1); }, 100);
    const stream = c.captureStream(10);
    window.__stopScreen = () => clearInterval(timer);
    return stream;
  };
});
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const dialog = ed.getByRole('dialog');

await ed.locator('.ribbon-tab', { hasText: 'Insert' }).click();
await ed.locator('.ribbon').getByRole('button', { name: /^Video/ }).first().click();
await ed.getByRole('menuitem', { name: 'Screen simulation' }).click();
await dialog.waitFor();
eq('axe: at the start', await axeViolations(ed, '[role=dialog]'), []);

// ---- taking screens ----
await dialog.getByRole('button', { name: 'Take screens while I work' }).click();
const count = (n) => dialog.getByText(`${n} screen${n === 1 ? '' : 's'} so far`).waitFor();
await count(1);
await ed.evaluate(() => window.__screen(1));
await count(2);
await ed.waitForTimeout(1500);
await count(2);
check('a screen that holds still is kept once', true);
await ed.evaluate(() => window.__screen(2));
await count(3);
await dialog.getByRole('button', { name: 'Done', exact: true }).click();
await ed.evaluate(() => window.__stopScreen());
eq('three steps', await dialog.locator('.sim-thumb').count(), 3);

// ---- marking them ----
const makeBtn = dialog.getByRole('button', { name: 'Make the slides' });
check('not until each click has its spot', await makeBtn.isDisabled());
const screen = dialog.locator('.sim-screen');
const r = await screen.boundingBox();
await ed.mouse.move(r.x + r.width * 0.1, r.y + r.height * 0.3);
await ed.mouse.down();
await ed.mouse.move(r.x + r.width * 0.2, r.y + r.height * 0.4, { steps: 4 });
await ed.mouse.move(r.x + r.width * 0.3, r.y + r.height * 0.5, { steps: 4 });
await ed.mouse.up();
await dialog.getByLabel('What is there').fill('the Save button');
await dialog.locator('.sim-thumb').nth(1).click();
await dialog.getByLabel('What happens here').selectOption('type');
await dialog.getByLabel('What to type').fill('Ann');
await dialog.getByText('Drag over the spot').click();
for (const [label, v] of [['Left %', '35'], ['Top %', '30'], ['Width %', '20'], ['Height %', '8']]) await dialog.getByLabel(label).fill(v);
await dialog.locator('.sim-thumb').nth(2).click();
await dialog.getByLabel('What happens here').selectOption('key');
eq('axe: with steps', await axeViolations(ed, '[role=dialog]'), []);
await dialog.locator('.sim-thumb').nth(0).click();
if (process.env.SHOTS) await ed.screenshot({ path: `${process.env.SHOTS}/sim-dialog.png` });
await dialog.getByLabel(/^Test it/).click();
await makeBtn.click();
await dialog.waitFor({ state: 'hidden' });
const made = await project();
eq('nine slides after the first, and one to end on', made.slides.map((s) => s.name), ['One', ...['Show it', 'Try it', 'Test it'].flatMap((m) => [1, 2, 3].map((n) => `${m}: step ${n}`)), 'Simulation finished']);
const box = made.slides[1].layers[0].blocks.find((b) => b.name === 'Highlight' || b.name === 'Pointer');
check('the pointer is there', !!box);
await ed.evaluate(() => window.__forgeStore.getState().undo());
eq('one undo takes them back', (await project()).slides.length, 1);

// ---- as a learner ----
const part = (mode) => ({ ...made, slides: made.slides.filter((s) => s.name.startsWith(mode)) });
const id = (s, name) => s.layers.flatMap((l) => l.blocks).find((b) => b.name === name).id;
const at = (page, bid) => page.locator(`[data-block-id="${bid}"]`);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

const view = part('Show it');
const v = await playerPage(browser, view);
await v.waitForTimeout(700);
await shot(v, 'sim-view');
await at(v, id(view.slides[1], 'Typed words')).waitFor({ timeout: 12000 });
check('Show it moves on by itself and types', true);

const tr = part('Try it');
const t = await playerPage(browser, tr);
await shot(t, 'sim-try');
const [t1, t2, t3] = tr.slides;
await at(t, id(t1, 'Anywhere else')).click({ position: { x: 20, y: 20 } });
await at(t, id(t1, 'Highlight')).waitFor();
await shot(t, 'sim-try-help');
eq('axe: a try slide', await axeViolations(t), []);
await t.getByRole('button', { name: 'the Save button' }).click();
await at(t, id(t2, 'Text box')).waitFor();
check('the right spot moves on, even under the help', true);
await at(t, id(t2, 'Text box')).locator('input, textarea').fill('Bob');
await at(t, id(t2, 'Done')).click();
await at(t, id(t2, 'Highlight')).waitFor();
check('the wrong words get help', true);
await at(t, id(t2, 'Text box')).locator('input, textarea').fill('ann');
await shot(t, 'sim-try-type');
await at(t, id(t2, 'Done')).click();
await at(t, id(t3, "I can't press it")).waitFor();
await t.keyboard.press('Enter');
await t.waitForTimeout(400);

const te = part('Test it');
const x = await playerPage(browser, te);
const [x1, x2] = te.slides;
check('a test does not say what to do', !(await x.locator('.player-stage, main').first().innerText()).includes('Save button'));
await at(x, id(x1, 'Anywhere else')).click({ position: { x: 20, y: 20 } });
await at(x, id(x1, 'Continue')).waitFor();
await shot(x, 'sim-test-wrong');
await at(x, id(x1, 'Continue')).click();
await at(x, id(x2, 'Text box')).waitFor();
check('a miss is told, then the test goes on', true);
eq('no page errors', errors, []);
await browser.close();
finish();
