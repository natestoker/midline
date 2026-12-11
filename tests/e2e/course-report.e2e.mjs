// The Report button: every check and the Test course results in three
// buckets, by issue or by slide, searchable, saved as Markdown.
import { check, eq, finish, launch, editorPage, factory, axeViolations } from './harness.mjs';

const f = await factory();
const p = f.createProject('Report test');
const pic = f.createBlock('button', 100, 100);
pic.props = { ...pic.props, label: 'Go', textColor: '#cccccc', fill: '#ffffff', variant: 'solid' };
p.slides = [f.createSlide('Intro'), f.createSlide('Dead end'), f.createSlide('Wrap up')];
p.slides[0].layers[0].blocks = [pic];
p.slides[1].nav = { next: 'hide' };

const browser = await launch();
const ed = await editorPage(browser);
await ed.evaluate((pr) => window.__forgeStore.getState().setProject(pr), p);
await ed.waitForTimeout(500);
await ed.locator('.report-btn').click();
await ed.waitForTimeout(400);
eq('the Report button opens the course report', await ed.locator('.cr-root').count(), 1);
const counts = await ed.locator('.cr-bucket-count').allInnerTexts();
check('the three buckets have counts', counts.length === 3 && /^\d+ /.test(counts[0]), JSON.stringify(counts));
const text = await ed.locator('.cr-list').innerText();
check('the stuck slide is listed', text.includes('Stuck on slide 2, Dead end'), text);
check('the low contrast button is listed', /hard to read/i.test(text), text);
eq('axe: course report', await axeViolations(ed, '.cr-root'), []);
if (process.env.SHOT) await ed.locator('.modal-content').screenshot({ path: process.env.SHOT });

await ed.locator('.cr-seg button', { hasText: 'By slide' }).click();
await ed.waitForTimeout(200);
const groups = await ed.locator('.cr-group-title').allInnerTexts();
check('by slide groups the findings in slide order', groups.findIndex((g) => g.startsWith('Slide 1')) < groups.findIndex((g) => g.startsWith('Slide 2')), JSON.stringify(groups));
if (process.env.SHOT2) await ed.locator('.modal-content').screenshot({ path: process.env.SHOT2 });

await ed.locator('.cr-search').fill('dead end');
await ed.waitForTimeout(200);
const afterSearch = await ed.locator('.cr-item').count();
check('search narrows the list', afterSearch > 0 && !(await ed.locator('.cr-list').innerText()).includes('hard to read'));
await ed.locator('.cr-search').fill('');

const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.cr-foot button', { hasText: 'Save report' }).click()]);
eq('Save report downloads Markdown', dl.suggestedFilename(), 'report-test-report.md');

await ed.locator('.cr-go', { hasText: 'Go to slide' }).first().click();
await ed.waitForTimeout(300);
eq('Go to slide closes the report', await ed.locator('.cr-root').count(), 0);

// Command search finds it too.
await ed.keyboard.press('Control+k');
await ed.waitForTimeout(200);
await ed.keyboard.type('course report');
await ed.keyboard.press('Enter');
await ed.waitForTimeout(300);
eq('Ctrl+K "course report" opens it', await ed.locator('.cr-root').count(), 1);

await browser.close();
finish();
