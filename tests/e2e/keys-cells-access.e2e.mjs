// Triggers on Ctrl, Alt and Shift, merged table cells, the switch that hides
// an object from screen readers, and a player language from the longer list:
// in the editor, in the player, and saved to a .story file, opened and saved
// over again.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, editorPage, eq, finish, launch, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const text = (id, name, y, html) => ({ id, type: 'text', name, x: 40, y, w: 400, h: 50, props: { html, fontSize: 20, color: '#222222', align: 'left' } });
const cells = (rows) => rows.map((r) => r.map((t) => ({ text: t })));
const table = { id: 'tb', type: 'table', name: 'Shifts', x: 40, y: 200, w: 600, h: 240, props: { rows: cells([['Team', 'Hours', ''], ['North', '8', '9'], ['', '7', '6']]), cols: [1, 1, 1], headerRow: true, headerCol: false, caption: 'Shifts', fontSize: 16, headerFill: '#1F3A5F', headerText: '#FFFFFF', textColor: '#1A1A1A', fill: '#FFFFFF', bandFill: '#EEEEEE', banded: false, cellPad: 8, borderColor: '#888888', borderWidth: 1 } };
const project = {
  id: 'p', title: 'Keys', variables: [{ id: 'v', name: 'Pressed', type: 'text', defaultValue: 'none' }],
  player: { next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, submit: { show: false, label: 'Submit' }, menu: { show: false } },
  slides: [{ id: 's1', name: 'One', title: 'One', width: 960, height: 540, layers: [{ id: 'b', name: 'base', visible: true, visibleByDefault: true, blocks: [text('t1', 'Readout', 40, '<p>Key: %Pressed%</p>'), text('t2', 'Aside', 100, '<p>Only to look at</p>'), table] }],
    triggers: [
      { id: 'k1', event: 'onKeyPress', key: 'k', conditions: [], actions: [{ type: 'setVariable', variableId: 'v', value: 'plain' }] },
      { id: 'k2', event: 'onKeyPress', key: 'j', conditions: [], actions: [{ type: 'setVariable', variableId: 'v', value: 'combo' }] }
    ] }]
};
const browser = await launch();
const ed = await editorPage(browser);
const store = (fn, arg) => ed.evaluate(`(${fn})(window.__forgeStore.getState(), ${JSON.stringify(arg ?? null)})`);
await ed.evaluate((x) => window.__forgeStore.getState().setProject(x), project);
await ed.waitForTimeout(250);

// ---- merging cells in the editor -----------------------------------------------------
await store((s) => s.select({ slideId: 's1', blockId: 'tb', blockIds: ['tb'] }));
await ed.waitForTimeout(200);
await ed.getByRole('button', { name: 'Edit cells' }).click();
await ed.waitForSelector('[role="dialog"]');
await ed.getByLabel('Row 1, column 2').focus();
await ed.getByRole('button', { name: 'Merge right' }).click();
await ed.getByLabel('Row 2, column 1').focus();
await ed.getByRole('button', { name: 'Merge down' }).click();
eq('covered cells leave the editor grid', [await ed.getByLabel('Row 1, column 3').count(), await ed.getByLabel('Row 3, column 1').count()], [0, 0]);
eq('axe: the cell editor', await axeViolations(ed, '[role="dialog"]'), []);
eq('the merges are in the project', await store((s) => { const r = s.project.slides[0].layers[0].blocks[2].props.rows; return [r[0][1].colSpan, r[1][0].rowSpan]; }), [2, 2]);
await ed.getByLabel('Row 2, column 1').focus();
await ed.getByRole('button', { name: 'Split cell' }).click();
eq('split undoes one', await ed.getByLabel('Row 3, column 1').count(), 1);
await ed.getByLabel('Row 2, column 1').focus();
await ed.getByRole('button', { name: 'Merge down' }).click();
await ed.keyboard.press('Escape');

// ---- a key with Ctrl and Shift, set in the Triggers tab ----------------------------------
await ed.locator('.rtab', { hasText: 'Triggers' }).click();
await ed.locator('.tp-summary').nth(1).click();
await ed.locator('.tp-card').nth(1).getByRole('button', { name: /J key|key.*J|^J$/i }).first().click();
const hold = ed.getByRole('group', { name: 'Held together with' });
await hold.getByLabel('Ctrl').check();
await hold.getByLabel('Shift').check();
eq('Ctrl and Shift are ticked in the tray', await store((s) => s.project.slides[0].triggers[1].key), 'Ctrl+Shift+j');
check('the trigger reads as people say it', /Ctrl \+ Shift \+ J/.test(await ed.locator('.tp-card').nth(1).innerText()));
eq('axe: the key tray', await axeViolations(ed, '.sidebar-right'), []);
await hold.getByLabel('Shift').uncheck();
const setKey = (k) => ed.evaluate((v) => window.__forgeStore.getState().mutate((p) => { p.slides[0].triggers[1].key = v; }), k);
await setKey('Ctrl+w');
eq('a combination browsers keep is pointed out', await ed.getByText('Browsers keep Ctrl + W').count(), 1);
await setKey('Alt+c');
eq('and so is the one Storyline keeps', [await ed.getByText('Storyline opens its AI Assistant on Alt + C').count(), await ed.getByText('Browsers keep').count()], [1, 0]);
await setKey('Ctrl+Shift+j');
eq('others say nothing', await ed.locator('.tp-tray-note').count(), 0);

// ---- hiding an object from screen readers ---------------------------------------------------
await store((s) => s.updateBlock('t2', (b) => { b.aria = 'exclude'; }));
const made = await store((s) => s.project);

// ---- in the player ------------------------------------------------------------------------------
const pl = await playerPage(browser, { ...made, player: { ...made.player, language: 'vi' } });
const said = () => pl.locator('[data-block-id="t1"]').innerText();
await pl.keyboard.press('j');
check('the key alone does nothing', /none/.test(await said()));
await pl.keyboard.press('Control+Shift+J');
check('with Ctrl and Shift it runs', /combo/.test(await said()), await said());
await pl.keyboard.press('Control+k');
check('a plain key trigger does not take Ctrl and the key', /combo/.test(await said()));
await pl.keyboard.press('k');
check('and still runs on its own', /plain/.test(await said()));
eq('the table has its merged cells', await pl.locator('[data-block-id="tb"] table').evaluate((t) => [...t.querySelectorAll('th,td')].map((c) => [c.textContent.trim(), c.rowSpan, c.colSpan])), [['Team', 1, 1], ['Hours', 1, 2], ['North', 2, 1], ['8', 1, 1], ['9', 1, 1], ['7', 1, 1], ['6', 1, 1]]);
eq('a header over two columns says so', await pl.locator('[data-block-id="tb"] th').nth(1).getAttribute('scope'), 'colgroup');
eq('the hidden text is hidden, the other is read', [await pl.locator('[data-block-id="t2"]').getAttribute('aria-hidden'), await pl.locator('[data-block-id="t1"]').getAttribute('aria-hidden')], ['true', null]);
check('the player speaks Vietnamese', (await pl.getByRole('button', { name: 'Hoàn tất' }).count()) > 0);
eq('axe: the player', await axeViolations(pl), []);

// ---- saved and opened --------------------------------------------------------------------------------
const save = async () => {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  await ed.waitForSelector('.story-report');
  const report = await ed.locator('.story-report').innerText();
  await ed.locator('.story-report .btn-accent').click();
  const path = await dl.path();
  return { path, report, xml: await (await JSZip.loadAsync(readFileSync(path))).file('story/slides/slide.xml').async('string') };
};
const accOf = (xml, name) => new RegExp(`<\\w+ [^>]*typeName="${name}"[^>]*`).exec(xml)?.[0].match(/ acc="(\w+)"/)?.[1];
const merges = (xml) => [...xml.matchAll(/<tableCell [^>]*rowSpan="(\d+)" columnSpan="(\d+)" verticalMerge="(\w+)" horizontalMerge="(\w+)"/g)].map((m) => m.slice(1).join(' '));
const one = await save();
eq('merged cells in the file', merges(one.xml), ['1 1 false false', '1 2 false false', '1 1 false true', '2 1 false false', '1 1 false false', '1 1 false false', '1 1 true false', '1 1 false false', '1 1 false false']);
check('the key goes out as Storyline writes it', /keys="J, Shift, Control"/.test(one.xml), /keys="[^"]*"/g.exec(one.xml)?.[0]);
eq('and the switch', [accOf(one.xml, 'Readout'), accOf(one.xml, 'Aside')], ['true', 'false']);

await ed.locator('input[aria-label="Storyline file"]').setInputFiles(one.path);
await ed.waitForSelector('.story-report');
check('opening it says nothing about merged cells or keys', !/merged cells|key combination/i.test(await ed.locator('.story-report').innerText()));
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(300);
const back = await store((s) => { const sl = s.project.slides[0], bs = sl.layers[0].blocks, t = bs.find((b) => b.type === 'table'); return { spans: t.props.rows.map((r) => r.map((c) => `${c.rowSpan ?? 1}${c.colSpan ?? 1}`)), keys: sl.triggers.filter((x) => x.event === 'onKeyPress').map((x) => x.key), aria: Object.fromEntries(bs.map((b) => [b.name, b.aria ?? null])), ids: Object.fromEntries(bs.map((b) => [b.name, b.id])) }; });
eq('merged cells open merged', back.spans, [['11', '12', '11'], ['21', '11', '11'], ['11', '11', '11']]);
eq('keys open with what is held', back.keys, ['k', 'Ctrl+Shift+j']);
eq('hidden objects open hidden', [back.aria.Aside, back.aria.Readout], ['exclude', null]);

// Saved over the file: turning the switch changes that value and nothing else.
await store((s, id) => s.updateBlock(id, (b) => { b.aria = 'exclude'; }), back.ids.Readout);
await store((s, id) => s.updateBlock(id, (b) => { b.aria = 'include'; }), back.ids.Aside);
const two = await save();
eq('the switch is saved over the original', [accOf(two.xml, 'Readout'), accOf(two.xml, 'Aside')], ['false', 'true']);
const plain = (x) => x.replace(/ acc="\w+"/g, '').replace(/ verG="[^"]*"/g, '');
eq('with everything else on the slide as it was', plain(two.xml) === plain(one.xml), true);

await browser.close();
finish();
