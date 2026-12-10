// Storyline built-in variables (Project.Progress and friends): picked in a
// trigger condition, tested by the player, shown in text, and kept through
// the Storyline round trip.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const text = (id, html, x = 40, y = 40) => { const b = f.createBlock('text', x, y); return { ...b, id, name: id, w: 500, h: 80, props: { ...b.props, html } }; };
const slide = (id, extra = {}) => ({
  id, name: id, width: 960, height: 540, triggers: [],
  layers: [
    { id: `base-${id}`, name: 'Base layer', visibleByDefault: true, blocks: [text(`t-${id}`, `<p>On ${id}: %Project.Progress% percent, scene slide %Scene.SlideNumber%</p>`)] },
    { id: `half-${id}`, name: 'Halfway', visibleByDefault: false, blocks: [text(`h-${id}`, `<p>Halfway on ${id}</p>`, 40, 300)] }
  ],
  ...extra
});
const halfway = (id, at) => ({ id: `tg-${id}`, event: 'onSlideLoad', conditions: [{ variableId: '', builtIn: 'Project.Progress', operator: 'gte', value: at }], actions: [{ type: 'showLayer', layerId: `half-${id}` }] });

// ---- the player ---------------------------------------------------------------
const project = f.createDemoProject();
project.banks = [];
project.slides = [slide('one'), slide('two', { triggers: [halfway('two', 75)] }), slide('three', { triggers: [halfway('three', 75)] }), slide('four')];
const pl = await playerPage(browser, project);
const next = () => pl.locator('button:has-text("Next")').first().click().then(() => pl.waitForTimeout(500));
check('%Project.Progress% shows in text', await pl.getByText('On one: 25 percent, scene slide 1').isVisible());
await next();
check('the condition holds the layer back at 50 percent', !(await pl.getByText('Halfway on two').isVisible()));
await next();
check('and shows it at 75 percent', await pl.getByText('Halfway on three').isVisible());
check('the text follows along', await pl.getByText('On three: 75 percent').isVisible());
await pl.context().close();

// ---- the editor -----------------------------------------------------------------
const ed = await editorPage(browser);
const edited = structuredClone(project);
edited.slides[0].triggers = [{ id: 'tg-ed', event: 'onSlideLoad', conditions: [{ variableId: '' }], actions: [{ type: 'showLayer', layerId: 'half-one' }] }];
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 'one', blockId: null }); }, edited);
await ed.waitForTimeout(300);
await ed.locator('.rtab', { hasText: 'Triggers' }).click();
await ed.waitForTimeout(300);
await ed.locator('.tp-summary').first().click();
await ed.waitForTimeout(200);
await ed.locator('.tp-chip', { hasText: 'choose variable' }).first().click();
await ed.getByLabel('What to test').selectOption('bi:Scene.Progress');
await ed.getByLabel('Comparison').selectOption('gt');
await ed.getByLabel('Value').fill('40');
await ed.waitForTimeout(200);
eq('the condition saves the built-in', await ed.evaluate(() => {
  const c = window.__forgeStore.getState().project.slides[0].triggers[0].conditions[0];
  return [c.builtIn, c.variableId, c.operator, c.value];
}), ['Scene.Progress', '', 'gt', 40]);
check('the chip reads with the Storyline name', (await ed.locator('.tp-chip', { hasText: 'Scene.Progress' }).count()) > 0);
eq('the condition tray has no axe violations', await axeViolations(ed, '.sidebar-right'), []);

// ---- Storyline round trip ---------------------------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
const report = (await ed.locator('.story-report').innerText()).toLowerCase();
check('no condition is reported as dropped', !/condition/.test(report), report.slice(0, 400));
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(file));
const read = async (p) => (await zip.file(p).async('string')).replace(/^﻿/, '');
const story = await read('story/story.xml');
const progressG = /<var g="([^"]+)"[^>]* name="Project.Progress"/.exec(story)?.[1];
const slides = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map(read))).join('');
check('the condition points at Storyline\'s own Project.Progress', !!progressG && slides.includes(`varG="${progressG}"`) && /op="gte"[^>]*floatVal1="75"/.test(slides), progressG);

await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Builtins.story', mimeType: 'application/octet-stream', buffer: readFileSync(file) });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
eq('the condition comes back on import', await ed.evaluate(() => {
  const s = window.__forgeStore.getState().project.slides.find((x) => x.name === 'two');
  const c = s?.triggers.find((t) => t.event === 'onSlideLoad')?.conditions[0];
  return c ? [c.builtIn, c.operator, c.value] : null;
}), ['Project.Progress', 'gte', 75]);

await browser.close();
finish();
