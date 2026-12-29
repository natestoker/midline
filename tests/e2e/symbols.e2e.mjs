// Symbols: save objects as a symbol, place linked copies, give a copy its own
// words, edit the symbol once and see every copy change, detach a copy. The
// copies work in Preview and the published course, and Save as Storyline
// writes them as plain objects. axe in the dark and light editor themes.
import { createRequire } from 'node:module';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, publishedPage, axeViolations, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();

const btn = (id, label, x, y) => ({ id, type: 'button', name: label, x, y, w: 220, h: 56, props: { label, variant: 'solid', fontSize: 20, fill: '#1c5a41', textColor: '#ffffff' } });
const txt = (id, html, x, y) => ({ id, type: 'text', name: 'Tip text', x, y, w: 320, h: 60, props: { html, fontSize: 20, align: 'left', color: '#12281d' } });
const slide = (id, name, blocks, over = {}) => ({ id, name, width: 960, height: 540, triggers: [], background: { type: 'color', color: '#ffffff' }, layers: [{ id: `${id}_base`, name: 'Base layer', visibleByDefault: true, blocks }], ...over });
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  p.completion = { mode: 'allSlides' };
  p.slides = [
    slide('s1', 'Hazards', [btn('help', 'Show tip', 60, 60), txt('tip', '<p>Lift with your knees.</p>', 60, 130)], {
      triggers: [{ id: 'tOwn', event: 'onClick', sourceBlockId: 'help', conditions: [], actions: [{ type: 'setState', blockId: 'tip', state: 'hidden' }] }]
    }),
    slide('s2', 'Controls', [])
  ];
  return p;
};

const run = async (theme) => {
  const ed = await editorPage(browser, { width: 1500, height: 900 }, theme);
  const state = () => ed.evaluate(() => window.__forgeStore.getState());
  const proj = () => ed.evaluate(() => window.__forgeStore.getState().project);
  await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: 'tip', blockIds: ['help'] }); }, make());
  await ed.waitForTimeout(300);

  // ---- save as symbol from the Arrange tab
  await ed.locator('.ribbon-tab', { hasText: 'Arrange' }).click();
  await ed.getByRole('button', { name: 'Save as symbol' }).click();
  await ed.getByRole('dialog', { name: 'Save as a symbol' }).getByLabel('Name').fill('Safety tip');
  await ed.keyboard.press('Enter');
  await ed.waitForTimeout(300);
  let p = await proj();
  const sym = p.slides.find((s) => s.masterKind === 'symbol');
  eq(`${theme}: the two objects became one copy`, p.slides[0].layers[0].blocks.map((b) => b.type), ['symbol']);
  eq(`${theme}: the symbol holds them and their trigger`, [sym?.name, sym?.layers[0].blocks.map((b) => b.id), sym?.triggers.map((t) => t.id)], ['Safety tip', ['help', 'tip'], ['tOwn']]);
  const c1 = p.slides[0].layers[0].blocks[0].id;
  check(`${theme}: the copy draws the symbol's objects on the stage`, (await ed.locator(`[data-block-id="${c1}"]`).textContent()).includes('Lift with your knees'));

  // ---- the Symbols list
  await ed.getByRole('button', { name: 'Show the symbols' }).click();
  eq(`${theme}: the Slides panel lists the symbol`, await ed.locator('.symbols-run .slide-name').allTextContents(), ['Safety tip']);
  eq(`${theme}: and counts its copies`, await ed.locator('.symbols-run .template-usage').textContent(), '1 copy');

  // ---- place a copy on slide 2 from Insert
  await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's2', layerId: 's2_base', blockId: null, blockIds: [] }));
  await ed.locator('.ribbon-tab', { hasText: 'Insert' }).click();
  await ed.locator('.rbn-mbtn', { hasText: 'Symbol' }).click();
  await ed.getByRole('menuitem', { name: 'Safety tip' }).click();
  await ed.waitForTimeout(300);
  p = await proj();
  const c2 = p.slides[1].layers[0].blocks[0]?.id;
  eq(`${theme}: Insert, Symbol places a linked copy`, p.slides[1].layers[0].blocks.map((b) => [b.type, b.props.symbolId]), [['symbol', sym.id]]);

  // ---- this copy's own words
  const words = ed.locator('.symbol-word textarea');
  eq(`${theme}: the inspector offers the copy's words`, await words.count(), 2);
  await words.nth(1).fill('Keep the load close.');
  await ed.waitForTimeout(200);
  p = await proj();
  check(`${theme}: the copy keeps its own words, styled like the symbol's`, /<p>Keep the load close\.<\/p>/.test(p.slides[1].layers[0].blocks[0].props.overrides?.tip?.html ?? ''), JSON.stringify(p.slides[1].layers[0].blocks[0].props.overrides));
  check(`${theme}: and draws them`, (await ed.locator(`[data-block-id="${c2}"]`).textContent()).includes('Keep the load close'));
  eq(`axe: symbol copy inspector, ${theme}`, await axeViolations(ed, '.sidebar-right'), []);

  // ---- edit the symbol: double-click a copy
  await ed.locator(`[data-block-id="${c2}"]`).dblclick();
  await ed.waitForTimeout(300);
  eq(`${theme}: double-click opens the symbol`, (await state()).selection.slideId, sym.id);
  check(`${theme}: a banner says what is being edited`, (await ed.locator('.symbol-banner').textContent()).includes('Changes show in all 2 copies'));
  eq(`axe: symbol banner and Slides panel, ${theme}`, [...await axeViolations(ed, '.symbol-banner'), ...await axeViolations(ed, '.sidebar-left')], []);
  await ed.evaluate((id) => window.__forgeStore.getState().updateBlock('help', (b) => { b.props.label = 'Safety tip'; b.w = 320; }), sym.id);
  await ed.getByRole('button', { name: /^Back to Controls/ }).click();
  await ed.waitForTimeout(300);
  eq(`${theme}: Back returns to the slide`, (await state()).selection.slideId, 's2');
  check(`${theme}: the change shows in this copy`, (await ed.locator(`[data-block-id="${c2}"]`).textContent()).includes('Safety tip'));
  p = await proj();
  eq(`${theme}: both copies grew with the symbol`, [p.slides[0].layers[0].blocks[0].w, p.slides[1].layers[0].blocks[0].w], [320, 320]);
  check(`${theme}: and slide 1's copy shows it too`, await ed.evaluate((id) => { const s = window.__forgeStore.getState(); s.select({ slideId: 's1', layerId: 's1_base', blockId: null }); return true; }, c1) && (await ed.waitForTimeout(300), (await ed.locator(`[data-block-id="${c1}"]`).textContent()).includes('Safety tip')));
  await ed.context().close();
  return p;
};

const project = await run('dark');
await run('light');

// ---- Preview: each copy works on its own
const pl = await playerPage(browser, project);
const c1 = project.slides[0].layers[0].blocks[0].id;
const c2 = project.slides[1].layers[0].blocks[0].id;
check('Preview draws slide 1\'s copy', await pl.locator(`[data-child-id="${c1}__tip"]`).isVisible());
await pl.locator(`[data-child-id="${c1}__help"]`).click();
await pl.waitForTimeout(400);
eq('the symbol\'s trigger works in the copy', await pl.locator(`[data-child-id="${c1}__tip"]`).evaluate((n) => getComputedStyle(n).opacity), '0');
eq('Preview slide 1 has no axe violations', await axeViolations(pl, '.player-main'), []);
await pl.getByRole('button', { name: /^Next/ }).click();
await pl.waitForTimeout(500);
check('slide 2\'s copy has its own words and its own state', (await pl.locator(`[data-child-id="${c2}__tip"]`).textContent()).includes('Keep the load close') && (await pl.locator(`[data-child-id="${c2}__tip"]`).evaluate((n) => getComputedStyle(n).opacity)) === '1');
await pl.context().close();

// ---- the published course
const web = await publishedPage(browser, project, 'web');
check('the published course draws the copy', (await web.locator(`[data-block-id="${c1}"]`).textContent()).includes('Lift with your knees'));
await web.locator(`[data-child-id="${c1}__help"]`).click();
await web.waitForTimeout(400);
eq('and runs its trigger', await web.locator(`[data-child-id="${c1}__tip"]`).evaluate((n) => getComputedStyle(n).opacity), '0');
await web.context().close();

// ---- Save as Storyline, and detach
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: null }); }, project);
await ed.waitForTimeout(300);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').textContent();
check('the report has nothing about symbols', !/symbol/i.test(report), report.slice(0, 400));
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(file));
const slideFiles = Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n));
const xml = (await Promise.all(slideFiles.map((n) => zip.file(n).async('string')))).join('');
eq('two slides are written, not the symbol', slideFiles.length, 2);
check('each copy is written as its objects, with its own words', /Lift with your knees/.test(xml) && /Keep the load close/.test(xml) && (xml.match(/Safety tip/g) ?? []).length >= 2);
if (process.env.SYMBOL_STORY_OUT) {
  mkdirSync(process.env.SYMBOL_STORY_OUT, { recursive: true });
  copyFileSync(file, `${process.env.SYMBOL_STORY_OUT}/Symbols - two copies.story`);
}

await ed.locator(`[data-block-id="${c1}"]`).click();
await ed.getByRole('button', { name: 'Detach' }).click();
await ed.waitForTimeout(300);
const after = await ed.evaluate(() => window.__forgeStore.getState().project);
eq('Detach makes the copy a plain group', after.slides[0].layers[0].blocks.map((b) => b.type), ['group']);
eq('with its trigger moved onto the slide', after.slides[0].triggers.length, 1);
// A group made any way can be ungrouped from the Arrange tab (Ungroup used
// to look only at the old groupId flag and stayed greyed out).
await ed.locator('.ribbon-tab', { hasText: 'Arrange' }).click();
const ungroup = ed.locator('.ribbon-body').getByRole('button', { name: 'Ungroup', exact: true });
check('Ungroup is on for a selected group', await ungroup.isEnabled());
if (await ungroup.isEnabled()) {
  await ungroup.click();
  await ed.waitForTimeout(200);
  eq('Ungroup puts its objects back on the slide', (await ed.evaluate(() => window.__forgeStore.getState().project)).slides[0].layers[0].blocks.map((b) => b.type), ['button', 'text']);
  await ed.keyboard.press('Control+z');
  await ed.waitForTimeout(200);
}
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(200);
eq('undo links it again', (await ed.evaluate(() => window.__forgeStore.getState().project)).slides[0].layers[0].blocks.map((b) => b.type), ['symbol']);

await browser.close();
finish();
