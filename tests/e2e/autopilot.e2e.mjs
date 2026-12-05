// Publish dialog: Test course plays the course itself and reports where a
// learner would get stuck, with a button back to that slide.
import { check, eq, finish, launch, editorPage, factory, axeViolations } from './harness.mjs';

const f = await factory();
const p = f.createProject('Autopilot test');
p.slides = [f.createSlide('Intro'), f.createSlide('Dead end'), f.createSlide('Wrap up')];
p.slides[1].nav = { next: 'hide' };

const browser = await launch();
const ed = await editorPage(browser);
await ed.evaluate((pr) => window.__forgeStore.getState().setProject(pr), p);
await ed.waitForTimeout(500);
await ed.locator('button:has-text("Publish")').first().click();
await ed.waitForTimeout(400);
const run = ed.locator('.pd-autopilot button', { hasText: 'Run the autopilot' });
eq('the Publish dialog has Test course', await run.count(), 1);
await run.click();
await ed.waitForTimeout(300);
const text = await ed.locator('.pd-autopilot').innerText();
check('it reports the run', text.includes('Every answer right') && text.includes('2 slides visited'), text);
check('it names the slide where a learner gets stuck', text.includes('Stuck on slide 2, Dead end'), text);
eq('axe: Test course results', await axeViolations(ed, '.pd-autopilot'), []);
if (process.env.SHOT) await ed.locator('.pd-root').screenshot({ path: process.env.SHOT });
await ed.locator('.pd-autopilot .pd-fix', { hasText: 'Go to slide' }).first().click();
await ed.waitForTimeout(400);
eq('Go to slide closes the dialog on that slide', [await ed.locator('.pd-root').count(), await ed.evaluate(() => {
  const s = window.__forgeStore.getState();
  return s.project.slides.findIndex((x) => x.id === s.selection.slideId);
})], [0, 1]);

await browser.close();
finish();
