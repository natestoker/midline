// Table block: Insert > Table, the cell editor (typing, add and delete,
// paste from a spreadsheet), a real <table> in the player, and one text box
// per cell when saved as Storyline.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory, demoProject } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();

// ---- editor --------------------------------------------------------------
const ed = await editorPage(browser);
const table = () => ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  return st.project.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).find((b) => b.type === 'table');
});
await ed.locator('button', { hasText: /^Table$/ }).first().click();
await ed.waitForTimeout(300);
let t = await table();
eq('Insert > Table adds a 3 by 3 table with a header row', [t.props.rows.length, t.props.cols.length, t.props.headerRow], [3, 3, true]);
check('the canvas draws it as a table', (await ed.locator(`[data-block-id="${t.id}"] table th`).count()) === 3);
{
  const btn = await ed.locator('button', { hasText: /^Table$/ }).first().boundingBox();
  const ribbon = await ed.locator('.ribbon').first().boundingBox();
  check('the Table button sits inside the ribbon', btn.y + btn.height <= ribbon.y + ribbon.height + 1, `${btn.y + btn.height} vs ${ribbon.y + ribbon.height}`);
}

// Text Entry moved into the Fill Blank menu to make room for Table.
await ed.locator('button', { hasText: /^Fill Blank/ }).first().click();
await ed.locator('.menu-item, [role="menuitem"]', { hasText: 'Text entry field' }).first().click();
await ed.waitForTimeout(200);
eq('Fill Blank > Text entry field still adds a text entry', await ed.evaluate(() => { const st = window.__forgeStore.getState(); return st.project.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).filter((b) => b.type === 'textEntry').length; }), 1);
await ed.evaluate((i) => window.__forgeStore.getState().select({ blockId: i }), t.id);
await ed.waitForTimeout(150);
await ed.getByRole('textbox', { name: 'Caption' }).fill('Team sizes');
await ed.getByRole('button', { name: 'Edit cells' }).click();
await ed.waitForSelector('[role="dialog"]');
await ed.getByLabel('Row 2, column 1').fill('North');
await ed.getByLabel('Row 2, column 2').fill('12');
t = await table();
eq('typing in a cell saves it', [t.props.rows[1][0].text, t.props.rows[1][1].text, t.props.caption], ['North', '12', 'Team sizes']);

await ed.getByLabel('Row 2, column 2').focus();
await ed.getByRole('button', { name: 'Add row below' }).click();
await ed.getByRole('button', { name: 'Add column to the right' }).click();
t = await table();
eq('add row and column go in next to the current cell', [t.props.rows.length, t.props.cols.length, t.props.rows[2][0].text, t.props.rows[1][2].text, t.props.rows[1][1].text], [4, 4, '', '', '12']);
await ed.getByLabel('Row 3, column 3').focus();
await ed.getByRole('button', { name: 'Delete row 3' }).click();
await ed.getByRole('button', { name: 'Delete column 3' }).click();
t = await table();
eq('delete takes the current row and column out', [t.props.rows.length, t.props.cols.length, t.props.rows[1][1].text], [3, 3, '12']);

// Paste a 3 by 4 block from a spreadsheet into row 2, column 1.
await ed.getByLabel('Row 2, column 1').focus();
await ed.evaluate(() => {
  const el = document.activeElement;
  const dt = new DataTransfer();
  dt.setData('text/plain', 'North\t12\t14\t"two\nlines"\r\nSouth\t8\t9\tok\r\nWest\t5\t7\tok\r\n');
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
});
await ed.waitForTimeout(200);
t = await table();
eq('a spreadsheet paste fills the cells and grows the table', [t.props.rows.length, t.props.cols.length, t.props.rows[3][0].text, t.props.rows[2][2].text, t.props.rows[1][3].text], [4, 4, 'West', '9', 'two\nlines']);
check('and says so', (await ed.locator('[role="dialog"] [role="status"]').innerText()).includes('Pasted 3 rows'));

await ed.getByLabel('Row 3, column 2').focus();
await ed.locator('[role="dialog"] label', { hasText: /^Bold$/ }).click();
await ed.getByLabel('Cell alignment').selectOption('right');
await ed.getByLabel('Column 1 relative width').fill('2');
t = await table();
eq('one cell can be bold and right aligned, and a column wider', [t.props.rows[2][1].bold, t.props.rows[2][1].align, t.props.cols[0]], [true, 'right', 2]);
eq('axe: the cell editor', await axeViolations(ed, '[role="dialog"]'), []);
await ed.getByRole('button', { name: 'Done' }).click();
check('Done closes the editor', (await ed.locator('[role="dialog"]').count()) === 0);

await ed.locator('label', { hasText: 'First column is a header' }).click();
t = await table();
eq('the header column can be switched on', t.props.headerCol, true);
eq('axe: table properties', await axeViolations(ed, '.sidebar-right'), []);

// One undo step per edit: undo takes the header column back off.
await ed.keyboard.press('Escape');
await ed.evaluate(() => window.__forgeStore.getState().undo?.());
t = await table();
eq('undo reverses the last table change', t.props.headerCol, false);

// ---- Save as Storyline: a Storyline table, and back -----------------------
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
check('the save report has no note about tables', !(await ed.locator('.story-report').innerText()).includes('table'));
await ed.locator('.story-report .btn-accent').click();
const saved = readFileSync(await dl.path());
const out = await JSZip.loadAsync(saved);
const slideFiles = Object.keys(out.files).filter((n) => /^story\/slides\/[^/]+\.xml$/.test(n));
let cells = 0, tables = 0, ids = true;
for (const n of slideFiles) {
  const sx = await out.file(n).async('string');
  tables += (sx.match(/<tableShapeRenderer /g) ?? []).length;
  cells += (sx.match(/<tableCell /g) ?? []).length;
  // Storyline calls a table corrupt when its columns, rows or cells lack ids.
  ids = ids && !/<(tableCell|tableRow|tableColumn) (?!g=")/.test(sx);
}
eq('the table is written as one Storyline table with every cell', [tables, cells], [1, 16]);
check('every column, row and cell has its ids', ids);
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Tables.story', mimeType: 'application/octet-stream', buffer: saved });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const backT = await ed.evaluate(() => window.__forgeStore.getState().project.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).find((b) => b.type === 'table'));
eq('it opens again as a table with the same words', backT?.props.rows.map((r) => r.map((c) => c.text)), t.props.rows.map((r) => r.map((c) => c.text)));
await ed.context().close();

// ---- light theme: the cell editor ------------------------------------------
const lt = await editorPage(browser, { width: 1500, height: 900 }, 'light');
await lt.locator('button', { hasText: /^Table$/ }).first().click();
await lt.waitForTimeout(300);
await lt.getByRole('button', { name: 'Edit cells' }).click();
await lt.waitForSelector('[role="dialog"]');
await lt.getByLabel('Row 1, column 2').focus();
eq('axe: the cell editor, light', await axeViolations(lt, '[role="dialog"]'), []);
await lt.context().close();

// ---- player ----------------------------------------------------------------
const cell = (text, extra = {}) => ({ text, ...extra });
const base = f.createBlock('table', 0, 0);
const tbl = (id, x, y, w, h, props) => ({ ...base, id, name: id, x, y, w, h, props: { ...base.props, ...props } });
const project = await demoProject((p) => {
  p.slides = [{
    id: 's1', name: 'Tables', width: 1280, height: 720, triggers: [],
    layers: [{ id: 'base', name: 'Base', visibleByDefault: true, blocks: [
      tbl('t1', 60, 60, 700, 240, {
        caption: 'Team sizes', showCaption: false, headerRow: true, headerCol: true, banded: true,
        cols: [2, 1, 1],
        rows: [
          [cell('Region'), cell('2025'), cell('2026')],
          [cell('North'), cell('12'), cell('14', { bold: true, align: 'right', fill: '#fff4c2' })],
          [cell('South'), cell('8'), cell('9')]
        ]
      }),
      tbl('t2', 60, 360, 500, 120, {
        caption: 'Long list', showCaption: true, headerRow: true, headerCol: false,
        cols: [1, 1],
        rows: Array.from({ length: 14 }, (_, i) => [cell(i ? `Item ${i}` : 'Item'), cell(i ? String(i * 3) : 'Count')])
      })
    ] }]
  }];
});
const pg = await playerPage(browser, project);
await pg.waitForTimeout(600);
const info = await pg.evaluate(() => {
  const t = document.querySelector('[data-block-id="t1"] table');
  const ths = [...t.querySelectorAll('th')].map((th) => [th.textContent, th.getAttribute('scope')]);
  const cap = t.querySelector('caption');
  const hot = [...t.querySelectorAll('td')].find((td) => td.textContent === '14');
  const cs = getComputedStyle(hot);
  const cols = [...t.querySelectorAll('tr:first-child th')].map((th) => th.getBoundingClientRect().width);
  return { ths, caption: cap?.textContent, capW: cap?.getBoundingClientRect().width, bold: cs.fontWeight, align: cs.textAlign, bg: cs.backgroundColor, ratio: cols[0] / cols[1], tds: t.querySelectorAll('td').length };
});
eq('the player draws a real table: column headers, then a row header per row', info.ths, [['Region', 'col'], ['2025', 'col'], ['2026', 'col'], ['North', 'row'], ['South', 'row']]);
eq('the other cells are plain cells', info.tds, 4);
eq('a hidden caption is still there for screen readers', [info.caption, info.capW <= 1], ['Team sizes', true]);
eq('a cell keeps its own bold, alignment and fill', [info.bold, info.align, info.bg], ['700', 'right', 'rgb(255, 244, 194)']);
check('column widths follow their weights', Math.abs(info.ratio - 2) < 0.15, String(info.ratio));
const t2 = await pg.evaluate(() => {
  const host = document.querySelector('[data-block-id="t2"] .table-block');
  return { tab: host.getAttribute('tabindex'), role: host.getAttribute('role'), name: host.getAttribute('aria-label'), scrolls: host.scrollHeight > host.clientHeight, cap: getComputedStyle(host.querySelector('caption')).position };
});
eq('a table taller than its box scrolls and can be reached from the keyboard', [t2.scrolls, t2.tab, t2.role, t2.name], [true, '0', 'group', 'Long list']);
check('a shown caption is on screen', t2.cap !== 'absolute');
eq('the short table is not a tab stop', await pg.evaluate(() => document.querySelector('[data-block-id="t1"] .table-block').getAttribute('tabindex')), null);
await pg.locator('[data-block-id="t2"] .table-block').focus();
await pg.keyboard.press('PageDown');
await pg.waitForTimeout(200);
check('and the keyboard scrolls it', (await pg.evaluate(() => document.querySelector('[data-block-id="t2"] .table-block').scrollTop)) > 0);
eq('the player has no axe violations', await axeViolations(pg, '.player'), []);
await pg.context().close();

await browser.close();
finish();
