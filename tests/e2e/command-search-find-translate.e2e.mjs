// Command search (Ctrl+K), find and replace (Ctrl+H) and the translation
// round trip, in the real editor.
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, axeViolations } from './harness.mjs';

const browser = await launch();
const page = await editorPage(browser);
const state = () => page.evaluate(() => window.__forgeStore.getState());
const blocksOnSlide = () => page.evaluate(() => { const s = window.__forgeStore.getState(); const sl = s.project.slides.find((x) => x.id === s.selection.slideId); return sl.layers.flatMap((l) => l.blocks).map((b) => b.type); });

// ---- command search
await page.keyboard.press('Control+k');
await page.waitForSelector('.cmdk');
eq('axe: command search', await axeViolations(page, '.cmdk'), []);
await page.keyboard.type('quiz');
await page.waitForTimeout(150);
check('"quiz" finds the multiple choice block', (await page.locator('.cmdk-item').first().innerText()).toLowerCase().includes('multiple choice'));
const before = (await blocksOnSlide()).filter((t) => t === 'multipleChoice').length;
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
eq('Enter runs it and closes the search', [await page.locator('.cmdk').count(), (await blocksOnSlide()).filter((t) => t === 'multipleChoice').length], [0, before + 1]);
await page.evaluate(() => window.__forgeStore.getState().undo());

await page.locator('.cmdk-open').click();
await page.keyboard.type('slide 3');
await page.waitForTimeout(150);
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
eq('"slide 3" goes to the third slide', await page.evaluate(() => { const s = window.__forgeStore.getState(); return s.project.slides.findIndex((x) => x.id === s.selection.slideId); }), 2);

await page.keyboard.press('Control+k');
await page.keyboard.type('theme light');
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
eq('a setting can be changed from the search', await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light');
await page.keyboard.press('Control+k');
await page.keyboard.type('zzzz');
await page.waitForTimeout(100);
check('no match says so', (await page.locator('.cmdk-empty').innerText()).includes('Nothing matches'));
await page.keyboard.press('Escape');
eq('Escape closes it', await page.locator('.cmdk').count(), 0);
await page.keyboard.press('Control+k'); await page.keyboard.type('publish'); await page.keyboard.press('Enter');
await page.waitForSelector('.pd-root');
check('Publish opens from the search', true);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.evaluate(() => window.__uiTheme = null);

// ---- find and replace
await page.keyboard.press('Control+h');
await page.waitForSelector('.fr');
await page.waitForTimeout(150);
await page.keyboard.type('phishing');
await page.waitForTimeout(250);
const countText = await page.locator('.fr-count').innerText();
check('typing goes straight into Find, and matches are counted', /^\d+ matches in \d+ places$/.test(countText.trim()), countText);
const n = Number(countText.match(/^(\d+)/)[1]);
eq('axe: find and replace (light)', await axeViolations(page, '.modal-content'), []);
await page.locator('.fr .input').nth(1).fill('Smishing');
const titleBefore = (await state()).project.title;
await page.locator('.fr-foot .btn-accent').click();
await page.waitForTimeout(300);
check('Replace all reports the count', (await page.locator('.fr-count').innerText()).includes(`Replaced ${n} matches`));
const after = JSON.stringify((await state()).project);
check('the text changed across the course', !/phishing/i.test(after.replace(/"id":"[^"]*"/g, '')) || after.split(/smishing/i).length - 1 >= n, 'still has the old word');
eq('the course title was part of it', (await state()).project.title, titleBefore.replace(/Phishing/g, 'Smishing'));
await page.locator('.fr-foot .btn').first().click();
await page.evaluate(() => window.__forgeStore.getState().undo());
await page.waitForTimeout(200);
eq('one undo puts every replacement back', (await state()).project.title, titleBefore);

// ---- translation round trip
await page.getByRole('button', { name: 'Change the whole course' }).click();
await page.locator('.menu-item', { hasText: 'Languages and translation' }).click();
await page.waitForSelector('.tr');
eq('axe: translate dialog (light)', await axeViolations(page, '.modal-content'), []);
const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
const csv = readFileSync(await dl.path(), 'utf8');
check('the CSV has a header and rows', csv.includes('"id","where","format","source","translation"') && csv.split('\r\n').length > 20);
const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export XLIFF' }).click()]);
check('the XLIFF is XLIFF 1.2', readFileSync(await dl2.path(), 'utf8').includes('<xliff version="1.2"'));
// Fill in the first slide's name and import it.
const slideId = (await state()).project.slides[0].id;
const translated = `id,translation\n"${slideId}||name","Bienvenue"\n"gone|x|y","perdu"\n`;
await page.locator('.tr input[type=file]').setInputFiles({ name: 'fr.csv', mimeType: 'text/csv', buffer: Buffer.from(translated) });
await page.waitForTimeout(400);
eq('the slide was renamed', (await state()).project.slides[0].name, 'Bienvenue');
const res = await page.locator('.tr-result').innerText();
check('the result says what was placed and what could not be', res.includes('Replaced 1 text') && res.includes('1 could not be placed'), res);
await page.locator('.tr input[type=file]').setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
await page.waitForTimeout(300);
check('a file without the right columns is refused with a reason', (await page.locator('.tr-result.err').innerText()).includes('"id" and "translation"'));

await browser.close();
finish();
