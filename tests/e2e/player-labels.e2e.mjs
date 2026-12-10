// Course settings > Player > Text labels: the player's own words in another
// language, with the author's wording on top.
import { check, eq, finish, launch, editorPage, playerPage, demoProject, axeViolations } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);
await ed.getByRole('button', { name: 'Course', exact: true }).click();
await ed.waitForSelector('.cs-root');
await ed.locator('.cs-nav-item', { hasText: 'Player' }).click();
const lang = ed.getByLabel('Player language');
check('the Player section has a language picker', await lang.isVisible());
await lang.selectOption('es');
let pl = await ed.evaluate(() => window.__forgeStore.getState().project.player);
eq('the language is saved', pl.language, 'es');
eq('Next, Back and Submit follow the language', [pl.next.label, pl.back.label, pl.submit.label], ['Siguiente', 'Atrás', 'Enviar']);
// Author wording stays when the language changes again.
await ed.getByLabel('Label for the next button').fill('Adelante');
await lang.selectOption('fr');
pl = await ed.evaluate(() => window.__forgeStore.getState().project.player);
eq('a label the author typed is kept', [pl.next.label, pl.back.label], ['Adelante', 'Précédent']);
await ed.locator('.cs-labels summary').click();
const contents = ed.getByLabel('Wording for "Contents"');
eq('the wording box shows the language word as a hint', await contents.getAttribute('placeholder'), 'Sommaire');
await contents.fill('Chapitres');
pl = await ed.evaluate(() => window.__forgeStore.getState().project.player);
eq('the override is saved by key', pl.labels, { contents: 'Chapitres' });
check('the summary counts the changes', (await ed.locator('.cs-labels summary').innerText()).includes('1 changed'));
eq('axe: Player section with text labels', await axeViolations(ed, '.cs-root'), []);
await contents.fill('');
pl = await ed.evaluate(() => window.__forgeStore.getState().project.player);
eq('clearing the box removes the override', pl.labels, undefined);

// The player in German, with one override.
const project = await demoProject((p) => { p.player = { ...p.player, language: 'de', labels: { contents: 'Kapitel' }, menu: { show: true, search: true }, volume: true }; });
const page = await playerPage(browser, project);
eq('the player says which language it is in', await page.locator('[lang="de"]').count() > 0, true);
const hamburger = page.locator('.player-hamburger');
eq('the menu button speaks German', await hamburger.getAttribute('aria-label'), 'Navigation einblenden');
await hamburger.click(); await page.waitForTimeout(400);
eq('the menu heading uses the author wording', (await page.locator('.player-menu-head').textContent()).trim(), 'Kapitel');
eq('the search box speaks German', await page.locator('.player-menu-search-input').getAttribute('aria-label'), 'Im Kurs suchen');
eq('the controls region is named in German', await page.locator('.player-chrome-bar').first().getAttribute('aria-label'), 'Kurssteuerung');
check('the slide heading is in German', (await page.locator('.player-main h1').innerText()).includes('Folie 1 von'), await page.locator('.player-main h1').innerText());
eq('axe: German player', await axeViolations(page), []);

await browser.close();
finish();
