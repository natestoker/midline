// File > Word storyboard downloads a .docx of the course.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Word storyboard' }).click()]);
check('the file is named after the course', /-storyboard\.docx$/.test(download.suggestedFilename()), download.suggestedFilename());
const zip = await JSZip.loadAsync(readFileSync(await download.path()));
const xml = await zip.file('word/document.xml').async('string');
const title = await ed.evaluate(() => window.__forgeStore.getState().project.title);
const slides = await ed.evaluate(() => window.__forgeStore.getState().project.slides.length);
check('it holds the course title', xml.includes(title));
eq('a heading per slide', (xml.match(/Heading2/g) ?? []).length, slides);
await ed.keyboard.press('Control+k');
await ed.keyboard.type('storyboard');
check('command search finds it', await ed.getByText('Word storyboard').first().isVisible());
await browser.close();
finish();
