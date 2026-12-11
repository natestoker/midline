// Presenter card: a photo, name, job title, bio and email in the course menu.
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, demoProject } from './harness.mjs';

const browser = await launch();
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

// ---- Course settings ------------------------------------------------------
const ed = await editorPage(browser, { width: 1500, height: 950 });
await ed.getByRole('button', { name: 'Course', exact: true }).click();
await ed.locator('.cs-nav button', { hasText: 'Player' }).click().catch(() => {});
await ed.waitForTimeout(300);
eq('the other presenter fields wait for a name', await ed.getByLabel('Presenter job title').count(), 0);
await ed.getByLabel('Presenter name').fill('Dana Reyes');
await ed.getByLabel('Presenter job title').fill('Safety lead');
await ed.getByLabel('Presenter bio').fill('Twenty years on site.');
await ed.getByLabel('Presenter email').fill('dana@example.com');
let pr = await ed.evaluate(() => window.__forgeStore.getState().project.player.presenter);
eq('the presenter is saved with the player settings', pr, { name: 'Dana Reyes', title: 'Safety lead', bio: 'Twenty years on site.', email: 'dana@example.com' });
eq('Course settings has no axe violations', await axeViolations(ed, '[role="dialog"]'), []);
for (const label of ['Presenter email', 'Presenter bio', 'Presenter job title', 'Presenter name']) await ed.getByLabel(label).fill('');
pr = await ed.evaluate(() => window.__forgeStore.getState().project.player.presenter ?? null);
eq('emptying every field removes the card', pr, null);
await ed.context().close();

// ---- the player -----------------------------------------------------------
for (const chrome of ['dark', 'light']) {
  const project = await demoProject((p) => {
    p.player = { ...p.player, chrome, menu: { ...(p.player.menu ?? {}), show: true }, presenter: { name: 'Dana Reyes', title: 'Safety lead', bio: 'Twenty years on site.\n\nAsk me anything.', email: 'dana@example.com', photo: PHOTO } };
  });
  const page = await playerPage(browser, project, { viewport: { width: 1400, height: 900 } });
  await page.waitForTimeout(600);
  if (!(await page.locator('.player.nav-open').count())) await page.locator('.player-hamburger').click();
  await page.waitForTimeout(400);
  const card = page.locator('.player-presenter');
  eq(`${chrome}: the menu shows the presenter's name and title`, [await card.locator('.player-presenter-name').innerText(), await card.locator('.player-presenter-title').innerText()], ['Dana Reyes', 'Safety lead']);
  check(`${chrome}: and the photo`, await card.locator('img').isVisible());
  check(`${chrome}: the bio is closed to start`, !(await card.locator('.player-presenter-more').isVisible()));
  await card.locator('summary').focus();
  await page.keyboard.press('Enter');
  eq(`${chrome}: Enter on the name opens the bio, one paragraph per blank line`, await card.locator('.player-presenter-more p').allInnerTexts(), ['Twenty years on site.', 'Ask me anything.']);
  eq(`${chrome}: the email is a mail link`, await card.locator('a').getAttribute('href'), 'mailto:dana@example.com');
  eq(`${chrome}: the player has no axe violations`, await axeViolations(page, '.player'), []);
  await page.context().close();
}

// A name alone is a plain card with nothing to open.
const bare = await playerPage(browser, await demoProject((p) => { p.player = { ...p.player, menu: { ...(p.player.menu ?? {}), show: true }, presenter: { name: 'Dana Reyes' } }; }), { viewport: { width: 1400, height: 900 } });
await bare.waitForTimeout(500);
if (!(await bare.locator('.player.nav-open').count())) await bare.locator('.player-hamburger').click();
eq('a name alone has nothing to open', await bare.locator('.player-presenter summary').count(), 0);
await bare.context().close();

await browser.close();
finish();
