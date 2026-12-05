// The Inspect tab (v6.57): Object / Slide / Course switcher that follows the
// selection, "Find a setting", sub-tab counts, course cards and the counts
// at the foot.
import { check, eq, finish, launch, editorPage, factory, axeViolations } from './harness.mjs';

const f = await factory();
const p = f.createProject('Inspector test');
const btn = f.createBlock('button', 100, 100);
btn.name = 'Start button';
btn.shadow = { color: '#000000', opacity: 0.4, blur: 8, distance: 4, angle: 45 };
btn.timing = { start: 0, animIn: { type: 'fade', duration: 0.5, ease: 'power2.out' } };
p.slides = [f.createSlide('Intro'), f.createSlide('Wrap up')];
p.slides[0].layers[0].blocks = [btn];

const browser = await launch();
const ed = await editorPage(browser);
await ed.evaluate((pr) => window.__forgeStore.getState().setProject(pr), p);
await ed.waitForTimeout(500);

check('the status bar shows the version', /^Midline Alpha 0\.2(\.\d+)?$/.test(await ed.locator('.status-version').innerText()), await ed.locator('.status-version').innerText());

const scope = () => ed.locator('.insp-scope-btn.on').innerText();
eq('nothing selected: the slide is shown', await scope(), 'Slide');
check('Object is off with nothing selected', await ed.locator('.insp-scope-btn', { hasText: 'Object' }).isDisabled());
eq('the slide header names it', await ed.locator('.insp-head-name').innerText(), 'Intro');

await ed.evaluate((id) => {
  const st = window.__forgeStore.getState();
  st.select({ slideId: st.project.slides[0].id, layerId: st.project.slides[0].layers[0].id, blockId: id, blockIds: [] });
}, btn.id);
await ed.waitForTimeout(300);
eq('selecting an object switches to Object', await scope(), 'Object');
eq('the header shows its name', await ed.locator('.insp-head-name').innerText(), 'Start button');
check('and its type and layer', /Button/.test(await ed.locator('.insp-head-sub').innerText()), await ed.locator('.insp-head-sub').innerText());
const tabs = await ed.locator('.inspect .tabs .tab').allInnerTexts();
check('Effects and Animate show counts', tabs.some((t) => /Effects\s*1/.test(t)) && tabs.some((t) => /Animate\s*1/.test(t)), JSON.stringify(tabs));

if (process.env.SHOT2) await ed.locator('.sidebar-right').screenshot({ path: process.env.SHOT2 });
await ed.locator('.insp-find-input').fill('rotation');
await ed.waitForTimeout(200);
const titles = await ed.locator('.insp-fold-title').allInnerTexts();
eq('Find a setting keeps only the matching section', titles, ['Layout']);
eq('and opens it', await ed.locator('.insp-fold.open').count(), 1);
await ed.locator('.insp-find-input').fill('');

await ed.locator('.insp-scope-btn', { hasText: 'Slide' }).click();
await ed.waitForTimeout(200);
eq('Slide can be picked with an object selected', await scope(), 'Slide');
await ed.locator('.insp-find-input').fill('auto-advance');
await ed.waitForTimeout(200);
eq('the slide settings fold and filter too', await ed.locator('.insp-fold-title').allInnerTexts(), ['Timeline']);
await ed.locator('.insp-find-input').fill('');

await ed.locator('.insp-scope-btn', { hasText: 'Course' }).click();
await ed.waitForTimeout(300);
const cards = await ed.locator('.insp-card-title').allInnerTexts();
check('course cards are listed', cards.includes('Completion and reporting') && cards.includes('Player'), JSON.stringify(cards));
check('unset completion is flagged', /Not set up/.test(await ed.locator('[data-card="completion"]').innerText()));
eq('the foot counts the course', await ed.locator('.insp-foot').innerText().then((t) => t.replace(/\s+/g, ' ')), '2 slides 1 objects 0 interactions 0 media');
eq('axe: inspector, course cards', await axeViolations(ed, '.sidebar-right'), []);
if (process.env.SHOT) await ed.locator('.sidebar-right').screenshot({ path: process.env.SHOT });

await ed.locator('[data-card="player"]').click();
await ed.waitForTimeout(300);
check('the Player card opens Course settings', (await ed.locator('.cs-root').count()) > 0);
await ed.keyboard.press('Escape');
await ed.waitForTimeout(200);

await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: window.__forgeStore.getState().project.slides[0].id, layerId: null, blockId: null, blockIds: [] }));
await ed.waitForTimeout(300);
eq('clearing the selection from Course stays on Course', await scope(), 'Course');

await browser.close();
finish();
