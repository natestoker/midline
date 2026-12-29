// Course-wide tools: import questions from a CSV, replace fonts, remove
// unused variables, and the slide size presets (9:16 portrait).
import { check, eq, finish, launch, editorPage, axeViolations, playerPage } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);
const state = () => ed.evaluate(() => window.__forgeStore.getState().project);
const before = (await state()).slides.length;

// Import questions.
const csv = 'Type,Question,Choices,Answer\nMC,Which is red?,Apple|Sky,Apple\nTF,Ice is cold,,True\nNUM,Pick 1 to 3,,1..3\n';
await ed.locator('input[aria-label="Questions file"]').setInputFiles({ name: 'quiz.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
await ed.waitForTimeout(600);
const after = await state();
eq('three question slides are added', after.slides.length - before, 3);
eq('they are a multiple choice, a true/false and a numeric blank', after.slides.slice(-3).map((s) => s.layers[0].blocks[0].type), ['multipleChoice', 'multipleChoice', 'fillBlank']);
check('the editor moved to the first new slide', await ed.evaluate((id) => window.__forgeStore.getState().selection.slideId === id, after.slides[before].id));

// Slide size presets.
await ed.locator('.rtab', { hasText: 'Inspect' }).click().catch(() => {});
await ed.locator('.field', { has: ed.locator('.field-label', { hasText: /^Size$/ }) }).locator('select').selectOption('9x16');
const sl = (await state()).slides[before];
eq('9:16 makes the slide portrait', [sl.width, sl.height], [720, 1280]);
await ed.getByRole('button', { name: 'Use this size on every slide' }).click();
eq('and it can go to every slide', [...new Set((await state()).slides.map((s) => `${s.width}x${s.height}`))], ['720x1280']);

// Remove unused variables.
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.variables.push({ id: 'v_spare', name: 'Spare', type: 'boolean', defaultValue: false }); }));
await ed.locator('.rtab', { hasText: 'Variables' }).click();
await ed.getByRole('button', { name: /Remove unused \(\d+\)/ }).click();
eq('the unused variable is gone', (await state()).variables.some((v) => v.name === 'Spare'), false);
check('block variables stay', (await state()).variables.some((v) => /^mc_/.test(v.name)));

// Replace fonts.
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides[0].layers[0].blocks[0].props.html = '<p style="font-family: Lato, sans-serif">Hello</p>'; }));
await ed.getByRole('button', { name: 'Change the whole course' }).click();
await ed.locator('.menu-item', { hasText: 'Replace fonts' }).click();
await ed.waitForSelector('.rf-item');
eq('axe: Replace fonts', await axeViolations(ed, '[role="dialog"]'), []);
await ed.getByLabel('Replace Lato with').selectOption('Merriweather');
await ed.getByRole('button', { name: 'Replace Lato', exact: true }).click();
check('the dialog says what changed', (await ed.locator('.fr-count').innerText()).includes('Replaced Lato with Merriweather'));
check('the text uses the new font', (await state()).slides[0].layers[0].blocks[0].props.html.includes('Merriweather'));
check('the new Google font is loaded on publish', (await state()).fonts.includes('Merriweather'));
await ed.keyboard.press('Escape');

// The imported numeric question plays.
const project = await state();
const pg = await playerPage(browser, { ...project, slides: [project.slides[before + 2]] });
await pg.locator('.fb-input').fill('2');
await pg.locator('.fb-check').click();
check('an imported numeric question grades', await pg.locator('.fb-feedback.correct').isVisible());

await browser.close();
finish();
