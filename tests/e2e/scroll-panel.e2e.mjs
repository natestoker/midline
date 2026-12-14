// Scrolling panel: a group with scroll on. The player scrolls it with the
// wheel and the keyboard, a trigger on an item below the fold still fires,
// Insert > Panels > Scrolling panel makes one, and Save as Storyline writes
// Storyline's own scrolling panel (dragDropPnl), which opens back as one.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();

const text = { ...f.createBlock('text', 10, 10), id: 'txt', name: 'Long text', x: 10, y: 10, w: 380, h: 420,
  props: { ...f.createBlock('text', 0, 0).props, html: '<p>' + 'Scroll me. '.repeat(60) + '</p>', fontSize: 20 } };
const btn = { ...f.createBlock('button', 10, 460), id: 'deep', name: 'Deep button', x: 10, y: 460, w: 200, h: 50 };
const panel = { id: 'panel', type: 'group', name: 'Reading panel', x: 100, y: 80, w: 400, h: 240,
  props: { blocks: [text, btn], scroll: true, panelFill: '#ffffff', panelBorder: '#999999' } };
const readout = { ...f.createBlock('varDisplay', 600, 80), id: 'readout', x: 600, y: 80, w: 240, h: 60, props: { ...f.createBlock('varDisplay', 0, 0).props, reference: 'clicked', label: '' } };
const project = f.createDemoProject();
project.banks = [];
project.variables = [{ id: 'v1', name: 'clicked', type: 'boolean', defaultValue: false }];
project.slides = [{
  id: 's1', name: 'Panel', width: 960, height: 540,
  triggers: [{ id: 't1', event: 'onClick', sourceBlockId: 'deep', conditions: [], actions: [{ type: 'setVariable', variableId: 'v1', value: true }] }],
  layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [panel, readout] }]
}];

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, project);
const sp = pl.locator('[data-block-id="panel"] .scroll-panel');
const dims = await sp.evaluate((el) => [el.scrollHeight, el.clientHeight, el.getAttribute('role'), el.getAttribute('aria-label'), el.tabIndex]);
check('the panel scrolls: its content is taller than the box', dims[0] > dims[1] + 200, JSON.stringify(dims));
eq('it is a focusable region named for the panel', dims.slice(2), ['region', 'Reading panel', 0]);
const hidden = await pl.evaluate(() => { const b = document.getElementById('b-deep').getBoundingClientRect(); const p = document.querySelector('.scroll-panel').getBoundingClientRect(); return b.top >= p.bottom; });
check('the button below the fold starts out of view', hidden);
const box = await sp.boundingBox();
await pl.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await pl.mouse.wheel(0, 200);
await pl.waitForTimeout(300);
const afterWheel = await sp.evaluate((el) => el.scrollTop);
check('the mouse wheel scrolls it', afterWheel > 50, String(afterWheel));
await sp.evaluate((el) => { el.scrollTop = 0; });
await sp.focus();
await pl.keyboard.press('End');
await pl.waitForTimeout(300);
const afterKey = await sp.evaluate((el) => [el.scrollTop, el.scrollHeight - el.clientHeight]);
check('the End key scrolls it to the bottom once focused', afterKey[0] > 0 && Math.abs(afterKey[0] - afterKey[1]) < 4, JSON.stringify(afterKey));
await pl.locator('[data-block-id="deep"], #b-deep').first().click();
await pl.waitForTimeout(200);
check('a click trigger on the scrolled-in button still fires', /true/i.test(await pl.locator('[data-block-id="readout"]').innerText()));
eq('axe: scrolling panel', await axeViolations(pl, '.player-stage'), []);
await pl.screenshot({ path: '/tmp/scroll-panel-player.png' });
await pl.context().close();

// ---- the editor: Insert > Panels > Scrolling panel ------------------------------------------------
const ed = await editorPage(browser);
await ed.getByRole('button', { name: 'Insert', exact: true }).click().catch(() => {});
await ed.locator('.rbn-mbtn', { hasText: 'Panels' }).click();
await ed.getByRole('menuitem', { name: 'Scrolling panel' }).click();
await ed.waitForTimeout(200);
const added = await ed.evaluate(() => { const s = window.__forgeStore.getState(); return s.project.slides.flatMap((sl) => sl.layers.flatMap((l) => l.blocks)).filter((b) => b.type === 'group').map((b) => [b.name, b.props.scroll, b.props.blocks.length, b.props.blocks[0].type, b.props.blocks[0].h > b.h]); });
eq('Insert > Panels > Scrolling panel adds a scrolling group whose text runs past the box', added, [['Scrolling panel', true, 1, 'text', true]]);
const bar = ed.locator('.scroll-panel-bar');
check('the editor shows a scroll bar hint', await bar.count() > 0);
const cb = ed.getByLabel('Scrolling panel', { exact: true });
check('the group properties show the Scrolling panel switch, on', await cb.isChecked());
eq('axe: scrolling panel properties', await axeViolations(ed, '.inspector, .insp, [class*="insp"]'), []);
await cb.uncheck();
eq('unticking makes it a plain group', await ed.evaluate(() => window.__forgeStore.getState().project.slides.flatMap((sl) => sl.layers.flatMap((l) => l.blocks)).find((b) => b.type === 'group').props.scroll), undefined);
await ed.screenshot({ path: '/tmp/scroll-panel-editor.png' });

// ---- Save as Storyline: Storyline's own scrolling panel ---------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.waitForTimeout(200);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
check('the save report has no note about the panel', !(await ed.locator('.story-report').innerText()).includes('Reading panel'));
await ed.locator('.story-report .btn-accent').click();
const savedPath = await dl.path();
const out = await JSZip.loadAsync(readFileSync(savedPath));
const sx = await out.file('story/slides/slide.xml').async('string');
const pnl = /<dragDropPnl g="([^"]+)"[^>]*typeName="Reading panel"[^>]*>[\s\S]*?<childLst>([\s\S]*?)<\/childLst>[\s\S]*?<loc l="([^"]+)" t="([^"]+)" r="([^"]+)" b="([^"]+)"/.exec(sx);
check('it is saved as a Storyline scrolling panel', !!pnl, sx.slice(0, 400));
eq('its window is the panel box', pnl && pnl.slice(3, 7).map(Number), [100, 80, 500, 320]);
check('it lists both items', (pnl?.[2].match(/<g>/g) ?? []).length === 2);
check('each item names it as its parent', (sx.match(new RegExp(`parentG="${pnl?.[1]}"`, 'g')) ?? []).length === 2);
check('its fill and border are kept', /<dragDropPnl[^>]*typeName="Reading panel"[\s\S]*?<bG><solidFill><clr><srgbClr val="FFFFFF" \/><\/clr><\/solidFill><solidLine><clr><srgbClr val="999999" \/>/.test(sx));
// And back: it opens as the same scrolling panel.
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(savedPath);
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(300);
const back = await ed.evaluate(() => { const g = window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.type === 'group'); return g && [g.name, g.props.scroll, g.x, g.y, g.w, g.h, g.props.blocks.filter((b) => b.name === 'Long text' || b.name === 'Deep button').map((b) => [b.name, b.y])]; });
// (A plain button comes back as its shape and its words, as it does anywhere.)
eq('it opens again as the same scrolling panel, its items inside', back, ['Reading panel', true, 100, 80, 400, 240, [['Long text', 10], ['Deep button', 460]]]);

await browser.close();
finish();
