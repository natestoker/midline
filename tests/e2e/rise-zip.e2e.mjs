// The Rise target publishes a ZIP that Rise's Code block accepts: Rise
// refuses a ZIP with no index.html at its root.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage } from './harness.mjs';
const JSZip = createRequire(import.meta.url)('jszip');

const browser = await launch();
const page = await editorPage(browser);
await page.getByRole('button', { name: 'Publish', exact: true }).click();
await page.waitForSelector('.pd-root');
await page.locator('.pd-target', { hasText: 'Rise' }).click();
check('the dialog says to upload the ZIP as it is', (await page.locator('.pd-root').innerText()).includes('Upload the ZIP to a Code block'));
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.pd-publish').click()]);
check('the file is a rise-code-block zip', /rise-code-block\.zip$/.test(dl.suggestedFilename()), dl.suggestedFilename());
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir).sort();
eq('index.html is at the root of the ZIP', names, ['README.txt', 'hosted-option/rise-code-block.html', 'index.html']);
const html = await zip.file('index.html').async('string');
check('index.html is the whole course', html.includes('id="forge-project"') && html.includes('FORGE_PUBLISH') && html.length > 100000, String(html.length));
check('nothing in it loads from a relative path the ZIP lacks', !/(src|href)="(?!https?:|data:|#|blob:)[^"]+\.(js|css)"/.test(html));
const readme = await zip.file('README.txt').async('string');
check('the README leads with the ZIP upload and has no em dashes', readme.indexOf('UPLOAD THE ZIP') < readme.indexOf('HOSTED ROUTE') && !readme.includes('—'));
check('the snippet names index.html, not course.html', !(await zip.file('hosted-option/rise-code-block.html').async('string')).includes('course.html'));

// The published file plays on its own, the way Rise will load it.
const play = await browser.newPage();
const errors = [];
play.on('pageerror', (e) => errors.push(e.message));
await play.setContent(html, { waitUntil: 'load' });
await play.waitForSelector('.player', { timeout: 20000 });
eq('index.html boots the player with no errors', errors, []);

await browser.close();
finish();
