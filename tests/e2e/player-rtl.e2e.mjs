// More player languages and the right-to-left player: Arabic and Hebrew
// mirror the player chrome but keep each slide as laid out.
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, demoProject } from './harness.mjs';

const browser = await launch();

// ---- Course settings: the language and the direction ----------------------
const ed = await editorPage(browser, { width: 1500, height: 950 });
await ed.getByRole('button', { name: 'Course', exact: true }).click();
await ed.locator('.cs-nav button', { hasText: 'Player' }).click().catch(() => {});
await ed.waitForTimeout(300);
const lang = ed.getByLabel('Player language');
eq('16 languages to pick from', await lang.locator('option').count(), 16);
await lang.selectOption('ar');
const dir = ed.getByLabel('Player direction');
check('the direction follows the language', /right to left/.test(await dir.locator('option[value="auto"]').innerText()));
let pl = await ed.evaluate(() => window.__forgeStore.getState().project.player);
eq('Next and Back follow the language', [pl.language, pl.next.label, pl.back.label], ['ar', 'التالي', 'السابق']);
await dir.selectOption('ltr');
pl = await ed.evaluate(() => window.__forgeStore.getState().project.player);
eq('the author can force left to right', pl.rtl, false);
await dir.selectOption('auto');
pl = await ed.evaluate(() => window.__forgeStore.getState().project.player);
eq('and go back to following the language', pl.rtl, undefined);
eq('Course settings has no axe violations', await axeViolations(ed, '[role="dialog"]'), []);
await ed.context().close();

// ---- the player ---------------------------------------------------------
for (const code of ['ar', 'he']) {
  const project = await demoProject((p) => { p.player = { ...p.player, language: code, accessibilityMenu: true, menu: { ...(p.player.menu ?? {}), show: true } }; });
  const page = await playerPage(browser, project);
  await page.waitForTimeout(600);
  const d = await page.evaluate(() => ({ root: document.querySelector('.player').getAttribute('dir'), stage: document.querySelector('.player-stage').getAttribute('dir'), lang: document.querySelector('.player').getAttribute('lang') }));
  eq(`${code}: the player is right to left and the slide is not`, d, { root: 'rtl', stage: 'ltr', lang: code });
  const order = await page.evaluate(() => {
    const n = document.querySelector('.player-chrome-btn.next, [data-nav="next"]') ?? [...document.querySelectorAll('.player-chrome-btn')][0];
    const b = [...document.querySelectorAll('.player-chrome-btn')].find((x) => x !== n);
    return n && b ? n.getBoundingClientRect().left < b.getBoundingClientRect().left : null;
  });
  check(`${code}: Next sits to the left of Back`, order === true, String(order));
  eq(`${code}: the player has no axe violations`, await axeViolations(page, '.player'), []);
  await page.context().close();
}

await browser.close();
finish();
