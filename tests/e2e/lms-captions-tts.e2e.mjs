// Batch 4 from the Storyline gap map: caption placement and colors in the
// player, the SCORM 1.2 status pair and "number of slides viewed" in the
// Publish dialog, caption settings in Course settings, and the text-to-speech
// speed picker. Baking speech itself needs the 86MB voice model and is not
// run here.
import { check, eq, finish, launch, demoProject, playerPage, editorPage, axeViolations } from './harness.mjs';

const browser = await launch();
const project = await demoProject((p) => {
  p.player.captionStyle = { position: 'top', size: 28, color: '#ffeb3b', background: '#102030', opacity: 1 };
  p.slides[0].timeline = { duration: 10, autoAdvance: false, captionsVtt: 'WEBVTT\n\n00:00:00.000 --> 00:00:09.000\nHello from the captions\n' };
});
const page = await playerPage(browser, project);
await page.waitForSelector('.player-captions');
const st = await page.locator('.player-captions').evaluate((el) => {
  const cs = getComputedStyle(el); const stage = el.parentElement.getBoundingClientRect(); const r = el.getBoundingClientRect();
  return { color: cs.color, bg: cs.backgroundColor, size: cs.fontSize, nearTop: r.top - stage.top < stage.height / 3 };
});
eq('caption text color', st.color, 'rgb(255, 235, 59)');
eq('caption box color and opacity', st.bg, 'rgb(16, 32, 48)');
eq('caption size', st.size, '28px');
check('captions sit at the top', st.nearTop);
await page.context().close();

const ed = await editorPage(browser);
// Course settings > Player > Captions.
await ed.getByRole('button', { name: 'Course', exact: true }).click();
await ed.waitForSelector('.cs-root');
await ed.locator('.cs-nav-item', { hasText: 'Player' }).click();
await ed.getByLabel('Caption position').selectOption('top');
await ed.getByLabel('Caption size').selectOption('22');
await ed.getByLabel('Caption box opacity').selectOption('1');
const cap = await ed.evaluate(() => window.__forgeStore.getState().project.player.captionStyle);
eq('caption settings are saved', cap, { position: 'top', size: 22, opacity: 1 });
await ed.getByLabel('Caption position').selectOption('bottom');
await ed.getByLabel('Caption size').selectOption('17');
await ed.getByLabel('Caption box opacity').selectOption('0.78');
eq('back to defaults leaves no caption style', await ed.evaluate(() => window.__forgeStore.getState().project.player.captionStyle ?? null), null);
eq('axe: Course settings Player with captions', await axeViolations(ed, '.cs-root'), []);
await ed.keyboard.press('Escape');
await ed.waitForTimeout(300);

// Low-contrast caption colors show up as an issue.
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.player.captionStyle = { color: '#777777', background: '#666666', opacity: 1 }; }));
await ed.locator('button:has-text("Publish")').first().click();
await ed.waitForTimeout(500);
check('the Publish checks flag hard-to-read captions', (await ed.locator('.pd-root, [role="dialog"]').first().innerText()).includes('Caption text is hard to read'));

// Publish: SCORM 1.2 status pair and number of slides viewed.
await ed.locator('.pd-radio', { hasText: 'Number of slides viewed' }).click();
await ed.getByLabel('Slides to view').fill('2');
await ed.getByLabel('LMS status').selectOption('passed-incomplete');
const comp = await ed.evaluate(() => window.__forgeStore.getState().project.completion);
eq('completion settings are saved', [comp.mode, comp.slidesToView, comp.scorm12Status], ['slideCount', 2, 'passed-incomplete']);
eq('axe: Publish dialog with the new settings', await axeViolations(ed, '[role="dialog"]'), []);
await ed.keyboard.press('Escape');
await ed.waitForTimeout(300);

// Narration dialog: the speed picker is there and remembered.
await ed.locator('button[title^="Bake speaker notes"]').click();
await ed.getByLabel('Speed').selectOption('1.25');
eq('the speed is remembered', await ed.evaluate(() => localStorage.getItem('midline:ttsSpeed')), '1.25');
eq('axe: narration dialog', await axeViolations(ed, '[role="dialog"]'), []);

await browser.close();
finish();
