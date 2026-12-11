// The timeline in a browser window of its own: it opens styled like the
// editor, edits the same course, passes shortcuts on, and comes back.
import { axeViolations, check, eq, finish, launch, editorPage, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  const a = { ...f.createBlock('text', 60, 60), id: 'ta', name: 'Heading', timing: { start: 1, end: 4 } };
  const b = { ...f.createBlock('shape', 300, 200), id: 'sb', name: 'Badge', timing: { start: 2, end: 6 } };
  p.slides = [{ id: 's1', name: 'Timed', width: 960, height: 540, triggers: [], timeline: { duration: 8, autoAdvance: false }, layers: [{ id: 's1_base', name: 'Base layer', visibleByDefault: true, blocks: [a, b] }] }];
  return p;
};

const ed = await editorPage(browser, { width: 1280, height: 860 });
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: null, blockIds: [] }); }, make());
await ed.waitForTimeout(400);
const store = (fn) => ed.evaluate(fn);
const timing = (id) => ed.evaluate((x) => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.id === x)?.timing ?? null, id);
const ids = () => store(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.map((b) => b.id));

const headBefore = await ed.locator('.timeline-head').evaluate((el) => el.getBoundingClientRect().height);
check('the timeline header is still one row at 1280 px', headBefore < 40, headBefore);

const look = (page) => page.evaluate(() => {
  const el = document.querySelector('.timeline-panel');
  const cs = getComputedStyle(el);
  return { bg: cs.backgroundColor, font: cs.fontFamily, color: getComputedStyle(el.querySelector('.timeline-title')).color, theme: document.documentElement.getAttribute('data-theme'), accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() };
});
const docked = await look(ed);
eq('the docked timeline passes axe', await axeViolations(ed, '.timeline-panel'), []);

async function popOut(click) {
  const [page] = await Promise.all([ed.context().waitForEvent('page'), click()]);
  await page.waitForSelector('.popout-root .timeline-panel');
  await page.waitForTimeout(400);
  return page;
}

// ---- opening ---------------------------------------------------------------------
let pop = await popOut(() => ed.getByRole('button', { name: 'Open the timeline in its own window' }).click());
eq('the new window is named for what it holds', await pop.title(), 'Timeline - Midline');
eq('the editor no longer shows the timeline, and says where it went', [await ed.locator('.timeline-panel').count(), await ed.locator('.timeline-away').innerText()], [0, 'The timeline is in its own window.\nBring it back']);
eq('both objects have a row in the new window', await pop.locator('.timeline-bar').count(), 2);
const popped = await look(pop);
eq('it has the editor\'s colors, theme and accent', { ...popped, font: '' }, { ...docked, font: '' });
eq('and the editor\'s interface font', popped.font, await ed.evaluate(() => getComputedStyle(document.body).fontFamily));
check('which is loaded there', await pop.evaluate(() => document.fonts.check('13px "Midline UI"')));
const size = await pop.evaluate(() => { const r = document.querySelector('.timeline-panel').getBoundingClientRect(); return [Math.round(r.height), window.innerHeight]; });
check('the timeline fills its window', size[0] >= size[1] - 2, size);
eq('the new window passes axe', await axeViolations(pop, '.popout-root'), []);

// ---- editing from the new window ---------------------------------------------------
const names = await pop.locator('.tl-block-name').allInnerTexts();
const rowOf = (name) => names.findIndex((n) => n.includes(name));
const barFor = (name) => pop.locator('.timeline-bar').nth(rowOf(name));
const before = await timing('ta');
const box = await barFor('Heading').boundingBox();
const track = await pop.locator('.timeline-grid-scroll-content').first().boundingBox();
const pxPerSec = track.width / 8;
await pop.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await pop.mouse.down();
await pop.mouse.move(box.x + box.width / 2 + pxPerSec * 1, box.y + box.height / 2, { steps: 6 });
await pop.mouse.up();
await pop.waitForTimeout(300);
const after = await timing('ta');
check('dragging a bar in the new window retimes the object', Math.abs(after.start - (before.start + 1)) < 0.15 && Math.abs(after.end - (before.end + 1)) < 0.15, JSON.stringify({ before, after }));

const ruler = await pop.locator('.timeline-ruler').first().boundingBox();
await pop.mouse.click(track.x + pxPerSec * 4, ruler.y + ruler.height / 2);
await pop.waitForTimeout(200);
const scrub = await store(() => window.__uiStore?.getState().scrubT ?? null);
check('clicking the ruler there moves the playhead the editor previews', scrub === null ? await pop.locator('.timeline-playhead').count() > 0 : Math.abs(scrub - 4) < 0.2, scrub);

await pop.locator('.tl-block-name').nth(rowOf('Badge')).click();
await pop.waitForTimeout(200);
eq('clicking a row there selects the object in the editor', await store(() => window.__forgeStore.getState().selection.blockId), 'sb');
await pop.keyboard.press('Delete');
await pop.waitForTimeout(300);
eq('Delete pressed in the new window deletes it', await ids(), ['ta']);
eq('and its row goes', await pop.locator('.timeline-bar').count(), 1);
await pop.keyboard.press('Control+z');
await pop.waitForTimeout(300);
eq('Ctrl+Z pressed there brings it back', (await ids()).sort(), ['sb', 'ta']);
eq('and its row returns', await pop.locator('.timeline-bar').count(), 2);

// ---- the look stays in step ---------------------------------------------------------
await ed.evaluate(() => window.__uiStore.getState().setTheme('light'));
await pop.waitForTimeout(400);
const lit = await look(pop);
eq('a theme change in the editor reaches the new window', lit.theme, 'light');
check('and its colors follow', lit.bg !== docked.bg && lit.color !== docked.color && lit.accent === await ed.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), JSON.stringify(lit));
eq('light: the new window passes axe', await axeViolations(pop, '.popout-root'), []);
await ed.evaluate(() => window.__uiStore.getState().setTheme('dark'));
await pop.waitForTimeout(300);

// ---- coming back ---------------------------------------------------------------------
await pop.getByRole('button', { name: 'Bring back' }).click();
await ed.waitForTimeout(500);
eq('Bring back closes the window and docks the timeline', [pop.isClosed(), await ed.locator('.timeline-panel').count(), await ed.locator('.timeline-away').count()], [true, 1, 0]);
eq('the docked timeline still has both rows', await ed.locator('.timeline-bar').count(), 2);

pop = await popOut(() => ed.getByRole('button', { name: 'Open the timeline in its own window' }).click());
await pop.close();
await ed.waitForTimeout(1200);
eq('closing the window by hand docks the timeline again', [await ed.locator('.timeline-panel').count(), await ed.locator('.timeline-away').count()], [1, 0]);

pop = await popOut(() => ed.getByRole('button', { name: 'Open the timeline in its own window' }).click());
await ed.getByRole('button', { name: 'Bring it back' }).click();
await ed.waitForTimeout(500);
eq('Bring it back in the editor does the same', [pop.isClosed(), await ed.locator('.timeline-panel').count()], [true, 1]);

// ---- command search -------------------------------------------------------------------
pop = await popOut(async () => {
  await ed.keyboard.press('Control+k');
  await ed.waitForTimeout(300);
  await ed.keyboard.type('second monitor');
  await ed.waitForTimeout(300);
  await ed.keyboard.press('Enter');
});
check('Ctrl+K "second monitor" opens the timeline window', !pop.isClosed());
await ed.keyboard.press('Control+k');
await ed.waitForTimeout(300);
await ed.keyboard.type('bring the timeline back');
await ed.waitForTimeout(300);
await ed.keyboard.press('Enter');
await ed.waitForTimeout(500);
eq('and the same search brings it back', [pop.isClosed(), await ed.locator('.timeline-panel').count()], [true, 1]);

// ---- leaving the editor ----------------------------------------------------------------
pop = await popOut(() => ed.getByRole('button', { name: 'Open the timeline in its own window' }).click());
await ed.reload({ waitUntil: 'domcontentloaded' });
await ed.waitForTimeout(1500);
check('reloading the editor closes the timeline window', pop.isClosed());
await ed.keyboard.press('Escape');
await ed.waitForTimeout(300);
eq('and the editor starts with the timeline docked', await ed.locator('.timeline-away').count(), 0);

// ---- a blocked pop-up ------------------------------------------------------------------
await ed.evaluate(() => { window.open = () => null; });
await ed.getByRole('button', { name: 'Open the timeline in its own window' }).click();
await ed.waitForTimeout(500);
check('a blocked window says so', /blocked the new window/.test(await ed.locator('.toast').innerText()));
eq('and the timeline stays in the editor', [await ed.locator('.timeline-panel').count(), await ed.locator('.timeline-away').count()], [1, 0]);

await browser.close();
finish();
