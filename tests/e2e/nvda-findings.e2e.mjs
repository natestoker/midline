// Two problems an NVDA pass found: focus fell to the page body when the
// first-run welcome dialog closed, and every answer of a pick-one question
// was its own Tab stop. A radio group is one Tab stop; arrows move and select.
import { check, eq, finish, launch, demoProject, playerPage, goToSlideWith, BASE } from './harness.mjs';

const browser = await launch();

// First run: nothing had focus before the dialog, so focus goes to the ribbon.
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, colorScheme: 'dark' });
const ed = await ctx.newPage();
await ed.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
await ed.waitForSelector('.welcome');
await ed.keyboard.press('Escape');
await ed.waitForTimeout(300);
const after = await ed.evaluate(() => ({ tag: document.activeElement?.tagName, cls: document.activeElement?.className ?? '' }));
check('closing the welcome dialog leaves focus in the editor, not the body', after.tag !== 'BODY' && /ribbon-tab/.test(after.cls), JSON.stringify(after));
await ctx.close();

// Pick-one question in the player.
const page = await playerPage(browser, await demoProject());
check('demo has a pick-one question', (await goToSlideWith(page, '.mc-choice.live')) > 0);
const info = () => page.evaluate(() => {
  const b = [...document.querySelectorAll('.mc-choice.live')];
  return { n: b.length, tabbable: b.filter((x) => x.tabIndex === 0).length, checked: b.findIndex((x) => x.getAttribute('aria-checked') === 'true'),
    focused: b.indexOf(document.activeElement), group: !!document.querySelector('.mc-choices[role="radiogroup"]') };
});
let s = await info();
check('answers sit in a radiogroup', s.group);
eq('one answer in the Tab order', s.tabbable, 1);
await page.locator('.mc-choice.live').first().focus();
await page.keyboard.press('ArrowDown');
s = await info();
eq('ArrowDown selects and focuses the second answer', [s.checked, s.focused], [1, 1]);
await page.keyboard.press('ArrowUp');
await page.keyboard.press('ArrowUp');
s = await info();
eq('ArrowUp wraps to the last answer', [s.checked, s.focused], [s.n - 1, s.n - 1]);
eq('still one Tab stop, the selected answer', s.tabbable, 1);
await page.keyboard.press('Tab');
check('Tab leaves the group for Submit', await page.evaluate(() => document.activeElement?.classList.contains('mc-submit')));
finish();
