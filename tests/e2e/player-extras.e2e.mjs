// Player extras: Transcript tab, menu search, custom tabs, a logo in the
// menu, "optimal" player size and the resume prompt. Plus the settings that
// turn them on in Course settings.
import { check, eq, finish, launch, editorPage, axeViolations, playerPage, publishedPage, demoProject, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const LOGO = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="20"><rect width="80" height="20" fill="#3ddc97"/></svg>').toString('base64');

// ---- editor settings ---------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides.push({ id: 'lbx', name: 'Help sheet', width: 1280, height: 720, lightbox: true, triggers: [], layers: [{ id: 'lbx0', name: 'Base', visibleByDefault: true, blocks: [] }] }); }));
await ed.evaluate(() => window.__uiStore?.getState?.().setCourseSettings?.('player'));
if (!(await ed.locator('.cs-overlay').count())) {
  await ed.getByRole('button', { name: /^File/ }).click();
  await ed.locator('.menu-item', { hasText: /Course settings|Player/ }).first().click();
  await ed.locator('.cs-nav-item', { hasText: 'Player' }).click();
}
await ed.waitForSelector('.cs-overlay');
await ed.locator('.cs-toggle', { hasText: 'Search in the menu' }).locator('input').check();
await ed.locator('.cs-toggle', { hasText: 'Transcript tab' }).locator('input').check();
await ed.getByLabel(/When a learner comes back/).selectOption('prompt');
await ed.getByLabel(/Player size/).selectOption('optimal');
await ed.getByRole('button', { name: 'Add a tab' }).click();
await ed.getByLabel('Tab 1 label').fill('Policy');
await ed.getByLabel('Tab 1 address').fill('https://example.com/policy');
await ed.getByRole('button', { name: 'Add a tab' }).click();
await ed.getByLabel('Tab 2 label').fill('Help');
await ed.getByLabel('Tab 2 opens').selectOption('slide');
await ed.locator('input[aria-label="Logo image"]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>') });
await ed.waitForSelector('.cs-logo-img');
check('a logo can be added', (await ed.evaluate(() => window.__forgeStore.getState().project.player.logo)).startsWith('data:image/svg+xml'));
eq('axe: player settings with custom tabs', await axeViolations(ed, '.cs-overlay'), []);
const pl = await ed.evaluate(() => window.__forgeStore.getState().project.player);
eq('settings are saved', [pl.menu.search, pl.transcript, pl.resume, pl.size, pl.tabs.map((t) => [t.label, t.url ?? t.slideId])],
  [true, true, 'prompt', 'optimal', [['Policy', 'https://example.com/policy'], ['Help', 'lbx']]]);

// ---- player ----------------------------------------------------------------
const text = (html, x = 60) => ({ ...f.createBlock('text', x, 60), props: { ...f.createBlock('text', 0, 0).props, html } });
const project = await demoProject((p) => {
  p.title = 'Extras ' + Date.now();
  p.player = { ...p.player, menu: { show: true, search: true }, transcript: true, logo: LOGO, size: 'optimal', resume: 'prompt',
    tabs: [{ id: 'tb1', label: 'Policy', url: 'https://example.com/policy' }, { id: 'tb2', label: 'Help', slideId: 'lbx' }] };
  p.slides = [
    { id: 's1', name: 'Welcome', width: 640, height: 360, triggers: [],
      timeline: { duration: 6, autoAdvance: false, captionsVtt: 'WEBVTT\n\n00:00.000 --> 00:02.000\nHello and welcome.\n\n00:02.000 --> 00:05.000\n<v Host>Let us begin.' },
      layers: [{ id: 'l1', name: 'Base', visibleByDefault: true, blocks: [text('<p>Start here</p>')] }] },
    { id: 's2', name: 'Passwords', width: 640, height: 360, triggers: [], layers: [{ id: 'l2', name: 'Base', visibleByDefault: true, blocks: [text('<p>Use a long passphrase</p>')] }] },
    { id: 's3', name: 'Wrap up', width: 640, height: 360, triggers: [], layers: [{ id: 'l3', name: 'Base', visibleByDefault: true, blocks: [] }] },
    { id: 'lbx', name: 'Help sheet', width: 640, height: 360, lightbox: true, triggers: [], layers: [{ id: 'l4', name: 'Base', visibleByDefault: true, blocks: [text('<p>Help text</p>')] }] }
  ];
});
const pg = await playerPage(browser, project);

const stageW = await pg.locator('.player-stage').evaluate((el) => el.getBoundingClientRect().width);
check('optimal size keeps the slide at its own size in a big window', Math.abs(stageW - 640) < 2, `width ${stageW}`);

await pg.getByRole('button', { name: 'Transcript' }).click();
const tr = await pg.locator('.player-transcript').innerText();
check('the transcript lists the captions without voice tags', tr.includes('Hello and welcome.') && tr.includes('Let us begin.') && !tr.includes('<v'), tr);
eq('axe: transcript panel', await axeViolations(pg, '.player-info-panel'), []);
await pg.keyboard.press('Escape');

await pg.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
await pg.getByRole('button', { name: 'Policy' }).click();
eq('a web page tab opens its address', await pg.evaluate(() => window.__opened), ['https://example.com/policy']);
await pg.getByRole('button', { name: 'Help', exact: true }).click();
await pg.waitForSelector('.player-lightbox');
check('a lightbox tab opens the lightbox slide', (await pg.locator('.player-lightbox').innerText()).includes('Help text'));
await pg.keyboard.press('Escape');
await pg.waitForTimeout(300);
if (await pg.locator('.player-lightbox').count()) await pg.locator('.player-lightbox button[aria-label*="Close" i]').first().click().catch(() => {});

await pg.getByRole('button', { name: 'Show navigation' }).click();
check('the logo sits at the top of the menu', await pg.locator('.player-sidenav .player-menu-logo').isVisible());
await pg.getByLabel('Search the course').fill('passphrase');
eq('search finds the slide by its text', await pg.locator('.player-menu-item .player-menu-label').allInnerTexts(), ['Passwords']);
check('and says how many match', (await pg.locator('.player-menu-search-count').innerText()) === '1 slide matches');
eq('axe: menu with search', await axeViolations(pg, '.player-sidenav'), []);
await pg.getByLabel('Search the course').fill('nothing here');
check('no match says so', (await pg.locator('.player-menu-search-count').innerText()) === 'No slides match');

// ---- resume prompt (web target keeps progress in localStorage) ----------
const web = await publishedPage(browser, project, 'web');
check('no prompt on the first visit', !(await web.locator('.player-resume').count()));
await web.locator('[data-nav="next"]').click();
await web.waitForTimeout(300);
await web.reload({ waitUntil: 'domcontentloaded' });
await web.waitForTimeout(900);
check('a returning learner is asked', await web.locator('.player-resume').isVisible());
eq('axe: resume prompt', await axeViolations(web, '.player-resume'), []);
check('focus starts on Resume', await web.evaluate(() => document.activeElement?.textContent === 'Resume'));
// Codex on #36: leaving before answering must not overwrite the progress.
await web.reload({ waitUntil: 'domcontentloaded' });
await web.waitForTimeout(900);
check('leaving without answering asks again', await web.locator('.player-resume').isVisible());
await web.getByRole('button', { name: 'Resume' }).click();
await web.waitForTimeout(300);
check('Resume goes back to the saved slide', (await web.locator('main.player-main').getAttribute('aria-label')).startsWith('Passwords'));
await web.reload({ waitUntil: 'domcontentloaded' });
await web.waitForTimeout(900);
await web.getByRole('button', { name: 'Start over' }).click();
await web.waitForTimeout(300);
check('Start over stays on the first slide', (await web.locator('main.player-main').getAttribute('aria-label')).startsWith('Welcome'));

await browser.close();
finish();
