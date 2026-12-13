// The light editor theme: it follows the OS, the View tab switches it, the
// choice survives a reload, and every main surface passes axe in it. Also
// checks that Preview keeps the dark player chrome, like a published course.
import { check, eq, finish, launch, editorPage, axeViolations } from './harness.mjs';

const browser = await launch();
const page = await editorPage(browser, { width: 1500, height: 900 }, 'light');
const theme = () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
const bg = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundColor, sel);

eq('System follows a light OS', await theme(), 'light');
eq('panels are white', await bg('.sidebar-left'), 'rgb(255, 255, 255)');
// Whole-editor and Variables scans look at color contrast only: the
// structural findings there are the same in both themes and tracked apart.
const contrastOnly = async (ctx) => (await axeViolations(page, ctx)).filter((v) => v.includes('color-contrast'));
eq('contrast: whole editor, light', await contrastOnly(null), []);

// ---- accent text and filled buttons reach 4.5:1 on white
const ratio = await page.evaluate(() => {
  const lum = (c) => { const [r, g, b] = c.match(/\d+/g).map(Number).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const probe = document.createElement('span'); probe.style.color = 'var(--accent)'; document.body.appendChild(probe);
  const a = lum(getComputedStyle(probe).color); probe.remove();
  return (1 + 0.05) / (a + 0.05);
});
check('the accent reads on white (>= 4.5:1)', ratio >= 4.5, String(ratio.toFixed(2)));

// ---- dialogs and panels
await page.locator('.stage-block').first().click();
eq('axe: inspector with a block selected, light', await axeViolations(page, '.sidebar-right'), []);
// The theme color menu of the first color field in the inspector.
const tcBtn = page.locator('.sidebar-right .theme-menu-btn').first();
if (await tcBtn.count()) {
  await tcBtn.click();
  await page.locator('.theme-menu').first().waitFor();
  eq('axe: theme color menu, light', await axeViolations(page, '.theme-menu'), []);
  await page.keyboard.press('Escape');
}
await page.locator('.rtab', { hasText: 'Triggers' }).click();
await page.waitForTimeout(200);
eq('axe: Triggers panel, light', await axeViolations(page, '.sidebar-right'), []);
// Group by object and This object (0.2.2-alpha), light.
await page.locator('.tp-group-toggle input').check();
await page.locator('.tp-seg button', { hasText: 'This object' }).click();
await page.waitForTimeout(200);
eq('axe: Triggers grouped, This object, light', await axeViolations(page, '.sidebar-right'), []);
if (process.env.SHOT_TRIG) await page.locator('.sidebar-right').screenshot({ path: process.env.SHOT_TRIG });
await page.locator('.tp-seg button', { hasText: 'Whole slide' }).click();
await page.locator('.tp-group-toggle input').uncheck();
// The Inspect tab's Course cards (0.2.0-alpha), light.
await page.locator('.rtab', { hasText: 'Inspect' }).click();
await page.locator('.insp-scope-btn', { hasText: 'Course' }).click();
await page.waitForTimeout(200);
eq('axe: inspector course cards, light', await axeViolations(page, '.sidebar-right'), []);
if (process.env.SHOT_CARDS) await page.locator('.sidebar-right').screenshot({ path: process.env.SHOT_CARDS });
await page.locator('.insp-scope-btn', { hasText: 'Object' }).click();
await page.locator('.rtab', { hasText: 'Variables' }).click();
await page.waitForTimeout(200);
eq('contrast: Variables panel, light', await contrastOnly('.sidebar-right'), []);

// A bank with groups, so the Question banks scan sees the group rows too.
await page.evaluate(() => window.__forgeStore.getState().mutate((p) => {
  const ids = p.slides.slice(1, 4).map((s) => s.id);
  p.banks = [{ id: 'bk', name: 'Practice', slideIds: ids, draw: 0, shuffle: false, groups: [{ id: 'g1', name: 'Easy', slideIds: ids.slice(0, 2), draw: 1 }] }];
  // A timed quiz with its own pass mark, so the Quizzes scan sees every row.
  p.quizzes = [{ id: 'qz', name: 'Final exam', slideIds: ids, passingScore: 70, timeLimit: 600, resultSlideId: ids[0] }];
}));
// A slide master, so the Masters group in the slide list is scanned too.
await page.evaluate(() => window.__forgeStore.getState().mutate((p) => {
  p.slides.push({ id: 'mst', name: 'Brand', master: true, width: p.slides[0].width, height: p.slides[0].height, triggers: [], layers: [{ id: 'mst_base', name: 'Base layer', visibleByDefault: true, blocks: [] }] });
  p.slides[0].masterId = 'mst';
}));
await page.waitForTimeout(300);
eq('axe: slide list with a master, light', await axeViolations(page, '.slides-list'), []);
await page.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides = p.slides.filter((x) => !x.master); delete p.slides[0].masterId; }));
await page.getByRole('button', { name: 'Course', exact: true }).click();
await page.waitForSelector('.cs-root');
eq('axe: Course settings Theme, light', await axeViolations(page, '.cs-root'), []);
for (const sec of ['Player', 'Resources', 'Glossary', 'Question banks', 'Quizzes']) {
  await page.locator('.cs-nav-item', { hasText: sec }).click();
  await page.waitForTimeout(200);
  // axe reads the live-preview caption against the white dialog behind the
  // dark preview card (a false positive, checked by eye: light text on
  // #0d100e), so that one node is left out.
  eq(`axe: Course settings ${sec}, light`, (await axeViolations(page, '.cs-root')).filter((v) => !v.includes('.cs-pv-caption')), []);
}
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

await page.getByRole('button', { name: 'Publish', exact: true }).click();
await page.waitForSelector('.pd-root');
eq('axe: Publish dialog, light', await axeViolations(page, '.pd-root'), []);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.locator('.report-btn').click();
await page.waitForSelector('.cr-root');
eq('axe: Course report, light', await axeViolations(page, '.cr-root'), []);
if (process.env.SHOT) await page.locator('.modal-content').screenshot({ path: process.env.SHOT });
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.locator('.comments-btn').click();
await page.waitForSelector('.cm-root');
eq('axe: Review comments, light', await axeViolations(page, '.cm-root'), []);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.getByRole('tab', { name: 'AI Assistant' }).click();
await page.waitForSelector('.as-settings');
eq('axe: Assistant setup, light', await axeViolations(page, '.as-settings'), []);
await page.evaluate(() => { window.__midlineAssistant = async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] }); });
await page.locator('.as-settings select').first().selectOption('openai');
await page.locator('.as-settings select').first().selectOption('claude');
await page.getByRole('button', { name: 'Save and start' }).click();
await page.getByLabel('Message to the assistant').fill('Hello');
await page.keyboard.press('Enter');
await page.getByText('Done.').waitFor();
eq('axe: Assistant chat, light', await axeViolations(page, '.as-root'), []);
await page.getByRole('tab', { name: 'Inspect' }).click();
await page.evaluate(() => window.__uiStore.getState().setTool('shortcuts'));
await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).waitFor();
eq('axe: Keyboard shortcuts, light', await axeViolations(page, '[role="dialog"]'), []);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);

// ---- Spelling (F7) and the equation popover, light
await page.locator('body').press('F7');
await page.waitForSelector('.sp-list');
eq('axe: Spelling dialog, light', await axeViolations(page, '.modal-content'), []);
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
{
  const textId = await page.evaluate(() => {
    const st = window.__forgeStore.getState();
    const s = st.project.slides.find((sl) => sl.layers[0].blocks.some((b) => b.type === 'text'));
    st.selectSlide?.(s.id); st.select({ slideId: s.id, blockId: null });
    return s.layers[0].blocks.find((b) => b.type === 'text').id;
  });
  await page.waitForTimeout(300);
  await page.locator(`[data-block-id="${textId}"] .text-block`).dblclick();
  await page.getByRole('button', { name: 'Insert equation' }).click();
  await page.getByLabel('Equation in LaTeX').fill('x^2');
  eq('axe: equation popover, light', await axeViolations(page, '.rte-math'), []);
  await page.getByLabel('Equation in LaTeX').press('Escape');
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.waitForTimeout(200);
}

// ---- scene headers in the Slides panel
await page.getByRole('button', { name: 'New scene' }).click();
await page.waitForTimeout(200);
eq('axe: Slides panel with scenes, light', await axeViolations(page, '.slides-list'), []);
await page.evaluate(() => window.__forgeStore.getState().undo());
await page.waitForTimeout(150);

// ---- the switch on the View tab, and that the choice is remembered
await page.locator('.ribbon-tab, [role="tab"]', { hasText: 'View' }).first().click();
await page.waitForTimeout(150);
eq('axe: View tab, light', await axeViolations(page, '.ribbon-body'), []);
await page.locator('.theme-opt', { hasText: 'Dark' }).click();
eq('Dark switches the editor', await theme(), 'dark');
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1000);
await page.keyboard.press('Escape');
eq('the choice survives a reload', await theme(), 'dark');
await page.locator('.ribbon-tab, [role="tab"]', { hasText: 'View' }).first().click();
await page.locator('.theme-opt', { hasText: 'Light' }).click();
eq('Light switches it back', await theme(), 'light');

// ---- Preview keeps the published look: dark player chrome in a light editor
await page.getByRole('button', { name: /Preview/ }).first().click();
await page.waitForTimeout(500);
const fromStart = page.locator('.menu button, .menu-item').first();
if (await fromStart.count()) await fromStart.click();
await page.waitForSelector('.preview-overlay .player');
const pv = await page.evaluate(() => {
  const el = document.querySelector('.preview-overlay');
  const cs = getComputedStyle(el);
  return { bg: cs.getPropertyValue('--bg').trim(), panel: cs.getPropertyValue('--panel').trim(), accent: cs.getPropertyValue('--accent').trim() };
});
eq('Preview uses the dark surface tokens', [pv.bg, pv.panel], ['#111412', '#171b18']);
eq('Preview uses the course accent as published', pv.accent, '#3ddc97');

await browser.close();
finish();
