// Player font: the author's typeface for the player's own words. The slide
// keeps its fonts.
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, demoProject } from './harness.mjs';

const browser = await launch();

// ---- Course settings ------------------------------------------------------
const ed = await editorPage(browser, { width: 1500, height: 950 });
await ed.getByRole('button', { name: 'Course', exact: true }).click();
await ed.locator('.cs-nav button', { hasText: 'Player' }).click().catch(() => {});
await ed.waitForTimeout(300);
const font = ed.getByLabel('Player font');
await font.selectOption('Georgia');
let p = await ed.evaluate(() => window.__forgeStore.getState().project);
eq('the font is saved with the player settings', p.player.font, 'Georgia');
check('the settings preview shows it', /Georgia/.test(await ed.locator('.cs-pv').evaluate((el) => getComputedStyle(el).fontFamily)));
await font.selectOption('Lora');
p = await ed.evaluate(() => window.__forgeStore.getState().project);
check('a web font is listed with the course fonts so a published course loads it', (p.fonts ?? []).includes('Lora'), JSON.stringify(p.fonts));
await font.selectOption('');
p = await ed.evaluate(() => window.__forgeStore.getState().project);
eq('Default removes the setting', p.player.font, undefined);
eq('Course settings has no axe violations', await axeViolations(ed, '[role="dialog"]'), []);
await ed.context().close();

// ---- the player -----------------------------------------------------------
const fonts = (page) => page.evaluate(() => {
  const f = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).fontFamily : null; };
  return { button: f('.player-chrome-btn'), root: f('.player'), text: f('.player-stage .text-block') };
});
const plain = await playerPage(browser, await demoProject((pr) => { pr.player = { ...pr.player, menu: { ...(pr.player.menu ?? {}), show: true } }; }));
await plain.waitForTimeout(500);
const before = await fonts(plain);
await plain.context().close();

const page = await playerPage(browser, await demoProject((pr) => { pr.player = { ...pr.player, font: 'Georgia', menu: { ...(pr.player.menu ?? {}), show: true } }; }));
await page.waitForTimeout(500);
const after = await fonts(page);
check('the player buttons use the font', /^"?Georgia/.test(after.button ?? ''), after.button);
check('they did not before', !/Georgia/.test(before.button ?? ''), before.button);
eq('slide text keeps the font it had', after.text, before.text);
eq('the player has no axe violations', await axeViolations(page, '.player'), []);
await page.context().close();

await browser.close();
finish();
