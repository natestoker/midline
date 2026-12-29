// The layout changes from the December 2026 persona test: a blank course from
// the Welcome window, themes on the Design tab, labeled slide buttons, Story
// View and Phone in the status bar, and no empty timeline panel.
import { launch, editorPage, BASE, check, eq, finish, axeViolations } from './harness.mjs';
const browser = await launch();
const state = (page, f) => page.evaluate(f);
const store = 'window.__forgeStore.getState()';

// First visit: one click to a blank course, with nothing asked.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  const asked = [];
  let answer = false;
  page.on('dialog', (d) => { asked.push(d.message()); return answer ? d.accept() : d.dismiss(); });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Start a blank course' }).click();
  await page.waitForTimeout(300);
  const slides = () => state(page, `${store}.project.slides.length`);
  eq('the first visit opens a blank course and asks nothing', [await slides(), asked.length], [1, 0]);

  // Later on it would replace real work, so it asks first.
  await page.getByRole('button', { name: 'Blank', exact: true }).click();
  eq('Blank adds a slide', await slides(), 2);
  await page.locator('[data-tut="help"]').click();
  await page.getByRole('button', { name: 'Welcome window', exact: true }).click();
  check('with a course open, Welcome offers the way back to it', await page.getByRole('button', { name: 'Back to my course' }).isVisible());
  await page.getByRole('button', { name: 'Start a blank course' }).click();
  eq('and a blank course asks first, and No keeps the course', [asked.length, await slides()], [1, 2]);
  answer = true;
  await page.getByRole('button', { name: 'Start a blank course' }).click();
  await page.waitForTimeout(200);
  eq('Yes replaces it', await slides(), 1);
  await ctx.close();
}

// A saved course is asked about even if the Welcome flag is gone.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(6000);
  await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.keyboard.press('Escape');
  await state(page, `${store}.mutate((p) => { p.title = 'Kept'; })`);
  await page.waitForTimeout(1600);
  await state(page, 'localStorage.removeItem("elearnforge.welcomed")');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  let asked = 0;
  page.on('dialog', (d) => { asked++; return d.dismiss(); });
  await page.getByRole('button', { name: 'Start a blank course' }).click();
  eq('a saved course is never replaced without asking', [asked, await state(page, `${store}.project.title`)], [1, 'Kept']);
  await ctx.close();
}

for (const theme of ['light', 'dark']) {
  const ed = await editorPage(browser, { width: 1440, height: 900 }, theme);
  await ed.locator('.ribbon-tab', { hasText: 'Design' }).click();
  const before = await state(ed, `JSON.stringify(${store}.project.theme ?? null)`);
  await ed.getByRole('button', { name: 'Warm sunset' }).click();
  eq(`${theme}: a theme applies in one click`, await state(ed, `${store}.project.theme.name`), 'Warm sunset');
  eq(`${theme}: and is marked as the one in use`, await ed.locator('.rbn-theme[aria-pressed="true"]').allInnerTexts(), ['Warm sunset']);
  eq(`${theme}: axe on the Design tab`, await axeViolations(ed, '.ribbon'), []);
  await ed.getByRole('button', { name: 'Edit theme' }).click();
  eq(`${theme}: Course settings shows the same theme`, await ed.locator('.cs-section select').first().inputValue(), 'warm');
  await ed.locator('.cs-done').click();
  await state(ed, `${store}.undo()`);
  eq(`${theme}: one undo puts the old theme back`, await state(ed, `JSON.stringify(${store}.project.theme ?? null)`), before);

  await ed.locator('.ribbon-body').getByRole('button', { name: 'Change design' }).click();
  check(`${theme}: Change design opens from the ribbon`, await ed.getByRole('dialog', { name: /Change design/ }).isVisible());
  await ed.keyboard.press('Escape');
  await ed.locator('.statusbar').getByRole('button', { name: 'Story View' }).click();
  check(`${theme}: Story View opens from the status bar`, await ed.locator('.storyview').isVisible());
  await ed.keyboard.press('Escape');
  await ed.locator('.statusbar').getByRole('button', { name: 'Phone' }).click();
  check(`${theme}: Phone shows the slide at phone size`, await ed.locator('.preview-phone-frame.phone').isVisible());
  await ed.keyboard.press('Escape');
  eq(`${theme}: axe on the status bar and the slide buttons`, [await axeViolations(ed, '.statusbar'), await axeViolations(ed, '.slides-add')], [[], []]);
  await ed.getByRole('button', { name: 'Ready-made', exact: true }).click();
  check(`${theme}: Ready-made opens the slide gallery`, await ed.getByRole('dialog', { name: /ready-made/i }).isVisible());
  await ed.keyboard.press('Escape');

  // The timeline panel: full height while any slide has a timeline, one row when none does.
  const height = () => ed.locator('.timeline-panel').evaluate((e) => e.getBoundingClientRect().height);
  await state(ed, `(() => { const s = ${store}; s.mutate((p) => { p.slides.forEach((sl, i) => { if (i) sl.timeline = undefined; sl.layers.forEach((l) => { l.timeline = undefined; }); }); }); const sl = ${store}.project.slides[1]; s.select({ slideId: sl.id, layerId: sl.layers[0].id, blockId: null }); })()`);
  await ed.waitForTimeout(300);
  const full = await height();
  await state(ed, `${store}.mutate((p) => { p.slides.forEach((sl) => { sl.timeline = undefined; }); })`);
  await ed.waitForTimeout(300);
  const row = await height();
  check(`${theme}: no timeline in the course leaves one row (${Math.round(full)} to ${Math.round(row)})`, full >= 150 && row < 80);
  await ed.getByRole('button', { name: 'Add a timeline' }).click();
  await ed.waitForTimeout(300);
  check(`${theme}: adding one brings the panel back`, (await height()) >= 150);
  await ed.context().close();
}

await browser.close();
finish();
