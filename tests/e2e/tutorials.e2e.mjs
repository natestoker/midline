// The tutorials, taken for real: every step is done the way its words say, in
// the editor itself, so a step that no longer matches the editor fails here.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, editorPage, BASE, check, eq, finish, axeViolations } from './harness.mjs';

const browser = await launch();
const store = 'window.__forgeStore.getState()';
const text = (page) => page.locator('.tut-text').innerText();
const where = (page) => page.locator('.tut-where span').innerText();
const at = (page, n) => page.locator('.tut-where span', { hasText: `Step ${n} of` }).waitFor({ timeout: 4000 });
const tick = (page) => page.locator('.tut-where .ok').waitFor({ timeout: 4000 });
const next = (page) => page.locator('.tut-actions').getByRole('button', { name: 'Next', exact: true }).click();
const tut = (page, name) => page.locator(`[data-tut="${name}"]`);
// The ring sits on the named control.
async function ringed(page, name) {
  await page.waitForTimeout(350);
  const [ring, el] = [await page.locator('.tut-ring').boundingBox().catch(() => null), await tut(page, name).first().boundingBox()];
  check(`"${name}" is ringed`, !!ring && !!el && Math.abs(ring.x + 4 - el.x) < 3 && Math.abs(ring.y + 4 - el.y) < 3, JSON.stringify({ ring, el }));
}
async function previewSlide(page, during) {
  await tut(page, 'preview').click();
  await page.getByRole('button', { name: 'Preview this slide' }).click();
  await page.locator('.preview-overlay').waitFor();
  await during?.();
  await page.keyboard.press('Escape');
}
async function firstVisit(viewport = { width: 1366, height: 768 }, colorScheme = 'dark') {
  const ctx = await browser.newContext({ viewport, colorScheme });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.locator('.welcome').waitFor();
  await page.waitForTimeout(600);
  return page;
}

// ---- Build your first slide, with the mouse, from the Welcome window ----
async function part1() {
  const page = await firstVisit();
  eq('the Welcome window offers six tutorials', await page.locator('.welcome .tut-card').count(), 6);
  await page.locator('[data-tutorial="first-slide"]').click();
  await at(page, 1);
  eq('on a first visit it starts on an empty course', await page.evaluate(`${store}.project.slides.length`), 1);
  check('focus lands on the tutorial', await page.waitForFunction(() => document.activeElement?.id === 'tutorial-bar').then(() => true, () => false));
  await ringed(page, 'slides-ready');
  await tut(page, 'slides-ready').click();
  await page.getByRole('button', { name: 'Heading and text', exact: true }).click();
  await at(page, 2);
  const head = page.locator('.stage .stage-block', { hasText: 'Heading' }).first();
  await head.dblclick();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Lock your screen');
  const area = await page.locator('.canvas-area').boundingBox();
  await page.mouse.click(area.x + 8, area.y + 8);
  await tick(page);
  check('typing waits for Next', (await text(page)).startsWith('Double-click'));
  await next(page);
  await at(page, 3);
  await page.locator('.ribbon-tab', { hasText: 'Insert' }).click();
  await ringed(page, 'insert-shapes');
  await page.getByRole('button', { name: 'Rounded rectangle' }).click();
  await at(page, 4);
  const box = await page.locator('.stage-block.selected').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30, { steps: 5 });
  await page.mouse.up();
  await tick(page); await next(page); await at(page, 5);
  await page.locator('.ribbon-tab', { hasText: 'Format' }).click();
  await ringed(page, 'shape-fill');
  const fill = tut(page, 'shape-fill').locator('input[type="text"], input:not([type])').first();
  await fill.fill('#cc3366'); await fill.press('Enter');
  await tick(page); await next(page); await at(page, 6);
  await previewSlide(page);
  await at(page, 7);
  await next(page);
  eq('the end says so', await where(page), 'Finished');
  await page.getByRole('button', { name: 'Next: Show something on a click' }).click();
  await at(page, 1);
  await page.locator('.tut-actions').getByRole('button', { name: 'Stop the tutorial' }).click();
  await tut(page, 'help').click();
  await page.getByRole('button', { name: 'Tutorials', exact: true }).click();
  check('the finished one is marked done', (await page.locator('[data-tutorial="first-slide"]').innerText()).includes('Done'));
  await page.context().close();
}

// ---- Show something on a click, with the keyboard only ----
async function part2() {
  const page = await firstVisit();
  const press = (k) => page.keyboard.press(k);
  const focused = () => page.evaluate(() => { const e = document.activeElement; return (e?.getAttribute('aria-label') || e?.textContent || '').trim(); });
  const focusTo = async (name, key = 'Tab') => {
    for (let i = 0; i < 60; i++) { if (await focused() === name) return; await press(key); }
    check(`${key} reaches ${name}`, false);
  };
  // Focus is on the bar, on one of its buttons (after Next), or out in the editor.
  const showMe = async () => {
    await page.waitForTimeout(200);
    const spot = await page.evaluate(() => { const b = document.getElementById('tutorial-bar'), e = document.activeElement; return e === b ? 'bar' : b.contains(e) ? 'button' : 'out'; });
    if (spot === 'out') await press('F1');
    await focusTo('Show me', spot === 'button' ? 'Shift+Tab' : 'Tab');
    await press('Enter'); await page.waitForTimeout(350);
  };
  await page.locator('[data-tutorial="click-to-reveal"]').focus(); await press('Enter');
  await at(page, 1); await showMe(); await press('Enter');
  await at(page, 2); await showMe(); await press('Enter');
  await at(page, 3); await showMe(); await press('Enter');
  await at(page, 4); await showMe(); await press('Enter');
  await page.waitForTimeout(400);
  await page.keyboard.type('Here is the answer');
  await tick(page);
  await press('F1'); // from inside the text box
  await focusTo('Next'); await press('Enter');
  await at(page, 5); await showMe();
  await press('Enter'); await page.waitForTimeout(250);
  const layerOption = page.locator('.tp-tray button', { hasText: 'Layer 1' }).first();
  for (let i = 0; i < 40 && !await layerOption.evaluate((e) => e === document.activeElement); i++) await press('Tab');
  await press('Enter');
  await at(page, 6); await showMe(); await press('Enter');
  await focusTo('Preview this slide'); await press('Enter');
  await page.locator('.preview-overlay').waitFor(); await page.waitForTimeout(700);
  await page.locator('.preview-overlay [data-block-id][role="button"]').first().focus(); await press('Enter');
  check('and what was built works: the click shows the layer', await page.locator('.preview-overlay').getByText('Here is the answer').isVisible().catch(() => false) || await page.waitForTimeout(500).then(() => page.locator('.preview-overlay').getByText('Here is the answer').isVisible()));
  await press('Escape');
  await page.getByText('Finished', { exact: true }).waitFor();
  check('done by keyboard from start to end', true);
  await page.context().close();
}

// ---- Add a quiz question, in a course that already has slides ----
async function part3() {
  const page = await editorPage(browser, { width: 1366, height: 768 }, 'light');
  const before = await page.evaluate(`${store}.project.slides.length`);
  await page.keyboard.press('F1');
  await page.getByRole('dialog', { name: 'Tutorials' }).waitFor();
  eq('no accessibility problems in the Tutorials window', await axeViolations(page, '.modal-content'), []);
  await page.locator('[data-tutorial="quiz-question"]').click();
  await at(page, 1);
  eq('the open course stays', await page.evaluate(`${store}.project.slides.length`), before);
  eq('no accessibility problems in the tutorial bar', await axeViolations(page, '.tut-bar'), []);
  await page.locator('.tut-actions').getByRole('button', { name: 'Show me' }).click();
  await page.waitForTimeout(300);
  await ringed(page, 'slides-blank');
  await tut(page, 'slides-blank').click();
  await at(page, 2);
  await page.locator('.ribbon-tab', { hasText: 'Design' }).click();
  await ringed(page, 'tab-insert');
  await page.locator('.ribbon-tab', { hasText: 'Insert' }).click();
  await ringed(page, 'insert-quiz');
  await tut(page, 'insert-quiz').click();
  await at(page, 3); await ringed(page, 'quiz-question');
  await tut(page, 'quiz-question').locator('textarea').fill('What do you do when you leave your desk?');
  await tick(page); await next(page); await at(page, 4);
  await page.getByLabel('Choice 1', { exact: true }).fill('Lock the screen');
  await tick(page); await next(page); await at(page, 5);
  await page.locator('.tut-actions').getByRole('button', { name: 'Show me' }).click();
  await page.waitForTimeout(300);
  await ringed(page, 'quiz-feedback');
  await page.getByLabel('Feedback (incorrect)').fill('Anyone walking past could use it.');

  // Stop halfway, reload, and pick it up from Help.
  await page.locator('.tut-actions').getByRole('button', { name: 'Stop the tutorial' }).click();
  eq('stopping takes the bar away', await page.locator('.tut-bar').count(), 0);
  await page.waitForTimeout(1300);
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(1000);
  await tut(page, 'help').click();
  await page.getByRole('button', { name: 'Tutorials', exact: true }).click();
  check('the list offers to continue', (await page.locator('[data-tutorial="quiz-question"]').innerText()).includes('Continue at step 5 of 6'));
  await page.locator('[data-tutorial="quiz-question"]').click();
  await at(page, 5);
  await page.locator('.tut-actions').getByRole('button', { name: 'Skip' }).click();
  await at(page, 6);
  await previewSlide(page);
  await page.getByText('Finished', { exact: true }).waitFor();

  // ---- Check it and publish ----
  await page.getByRole('button', { name: 'Next: Check it and publish' }).click();
  await at(page, 1); await ringed(page, 'report');
  await tut(page, 'report').click();
  await page.getByRole('dialog', { name: 'Course report' }).waitFor(); await page.keyboard.press('Escape');
  await at(page, 2);
  await tut(page, 'preview').click(); await page.getByRole('button', { name: 'Preview project' }).click();
  await page.locator('.preview-overlay').waitFor(); await page.keyboard.press('Escape');
  await at(page, 3); await ringed(page, 'phone');
  await tut(page, 'phone').click(); await page.locator('.preview-overlay').waitFor(); await page.keyboard.press('Escape');
  await at(page, 4); await ringed(page, 'publish');
  await tut(page, 'publish').click(); await page.locator('.pd-root').waitFor();
  for (const name of ['SCORM 1.2', 'Web']) check(`the Publish window has the ${name} the step names`, await page.locator('.pd-target-name', { hasText: name }).first().isVisible());
  await page.locator('.pd-close').click();
  await page.getByText('Finished', { exact: true }).waitFor();
  await page.locator('.tut-actions').getByRole('button', { name: 'Close the tutorial' }).click();
  await page.context().close();
}

// ---- Open a Storyline file, then Coming from Storyline? ----
async function part4() {
  const page = await editorPage(browser, { width: 1280, height: 720 });
  await tut(page, 'file').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save as Storyline (.story)' }).click()]);
  const path = join(mkdtempSync(join(tmpdir(), 'tut-')), 'course.story');
  await dl.saveAs(path);
  await page.waitForTimeout(500); await page.keyboard.press('Escape');
  await page.keyboard.press('F1');
  await page.locator('[data-tutorial="open-storyline"]').click();
  await at(page, 1); await next(page); await at(page, 2);
  await tut(page, 'file').click();
  check('the File menu has the Open Storyline the step names', await page.getByRole('button', { name: /^Open Storyline/ }).isVisible());
  await page.keyboard.press('Escape');
  await page.locator('input[aria-label="Storyline file"]').setInputFiles(path);
  await at(page, 3);
  await page.waitForTimeout(400);
  await page.locator('.modal-content').getByRole('button', { name: /close/i }).first().click();
  await at(page, 4); await ringed(page, 'layers');
  await next(page); await at(page, 5); await next(page);

  await page.getByRole('button', { name: 'Next: Coming from Storyline?' }).click();
  await at(page, 1);
  const first = ['scene-add', 'story-view', 'layers', 'rtab-triggers', 'block-effects', 'timeline', 'masters', 'course', 'file', 'search'];
  // Hidden side panels are the worst case: Show me brings each one back.
  await page.evaluate(() => { document.querySelector('.panel-collapse-btn.right')?.click(); });
  for (let i = 0; i < first.length; i++) {
    await at(page, i + 1);
    await page.locator('.tut-actions').getByRole('button', { name: 'Show me' }).click();
    await page.waitForTimeout(300);
    await ringed(page, first[i]);
    await next(page);
  }
  await page.getByText('Finished', { exact: true }).waitFor();
  await page.context().close();
}

// ---- Welcome window: fits a small laptop, and passes axe in both themes ----
async function welcome(theme) {
  const page = await firstVisit({ width: 1280, height: 720 }, theme);
  const fits = await page.locator('.welcome').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  check(`the Welcome window fits 1280 by 720 (${theme})`, fits);
  eq(`no accessibility problems in the Welcome window (${theme})`, await axeViolations(page, '.welcome'), []);
  await page.context().close();
}
async function part5() {
  const page = await editorPage(browser, { width: 1100, height: 700 });
  const r = await tut(page, 'publish').boundingBox();
  check('Publish stays in view in a small window', r.x + r.width <= 1100, JSON.stringify(r));
  await page.context().close();
}

// Each part has a browser window of its own, so they run side by side.
await Promise.all([part1(), part2(), part3(), part4(), part5(), welcome('light'), welcome('dark')]);
await browser.close();
finish();
