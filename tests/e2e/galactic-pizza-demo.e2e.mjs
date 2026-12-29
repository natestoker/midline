// The Galactic Pizza demo: File > Sample courses opens it, Preview
// shows the typed call sign live, and Save as Storyline converts every
// object (the report lists only effects played by JavaScript and the timer
// as a web object, nothing left as an outlined box).
import { check, eq, finish, launch, editorPage } from './harness.mjs';
const browser = await launch();
const ed = await editorPage(browser);
ed.on('dialog', (d) => d.accept());
await ed.getByRole('button', { name: /^File/ }).click();
await ed.locator('.menu-item', { hasText: 'Sample courses' }).click();
await ed.locator('.samples-card', { hasText: 'Galactic Pizza' }).click();
await ed.waitForTimeout(400);
eq('the card opens the course', await ed.evaluate(() => window.__forgeStore.getState().project.title), 'Galactic Pizza Delivery Academy');

await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
check('a .story is saved', (await dl.suggestedFilename()).endsWith('.story'));
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').innerText();
check('report says 16 slides', /16 slides saved/.test(report));
check('nothing left as an outlined box', !/outlined box|not converted/i.test(report));
check('no slide-size note', !/different sizes/.test(report));
await browser.close();
finish();
