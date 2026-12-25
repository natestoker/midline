// A slider's looks for its own states, and dials made from a shape: in the
// player, in the editor, and saved to a .story file and back.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, editorPage, eq, finish, launch, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const look = { thumb: '#2255AA', track: '#CCCCCC', hover: { thumb: '#3366BB' }, states: { selected: { thumb: '#AA2222' }, down: { thumb: '#112244' }, 'custom:Too high': { thumb: '#FF8800', track: '#FFE0B0' } } };
const slider = { id: 'sl', type: 'slider', name: 'Level', x: 40, y: 40, w: 400, h: 40, customStates: { 'Too high': {} }, props: { label: '', min: 0, max: 10, step: 1, defaultValue: 2, showValue: false, bare: true, variableId: 'v', look } };
const shape = { id: 'sh', type: 'shape', name: 'Fan', x: 500, y: 200, w: 200, h: 200, props: { kind: 'ellipse', fill: '#2F9E44', borderColor: '#114422', borderWidth: 2, cornerRadius: 0, text: { html: '<p>Fan</p>', fontSize: 20, color: '#FFFFFF', align: 'center', valign: 'center' } } };
const project = (blocks) => ({
  id: 'p', title: 'Looks', variables: [{ id: 'v', name: 'Level', type: 'number', defaultValue: 2 }, { id: 'f', name: 'FanSpeed', type: 'number', defaultValue: 0 }],
  player: { next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, submit: { show: false, label: 'Submit' }, menu: { show: false } },
  slides: [{ id: 's1', name: 'One', title: 'One', width: 960, height: 540, layers: [{ id: 'b', name: 'base', visible: true, visibleByDefault: true, blocks }],
    triggers: [{ id: 't', event: 'onVariableChange', watchVariableId: 'v', conditions: [{ variableId: 'v', operator: 'gt', value: 7 }], actions: [{ type: 'setState', blockId: 'sl', state: 'custom:Too high' }] }] }]
});
const browser = await launch();

// ---- making a dial in the editor --------------------------------------------------
const ed = await editorPage(browser);
const store = (fn, arg) => ed.evaluate(`(${fn})(window.__forgeStore.getState(), ${JSON.stringify(arg ?? null)})`);
await ed.evaluate((x) => window.__forgeStore.getState().setProject(x), project([slider, shape]));
await ed.waitForTimeout(250);
const pick = async (id) => { await store((s, x) => s.select({ blockId: x, blockIds: [x] }), id); await ed.waitForTimeout(200); };
await pick('sh');
await ed.getByRole('button', { name: 'Convert to dial' }).click();
const fan = () => store((s) => { const b = s.project.slides[0].layers[0].blocks[1]; return [b.type, b.props.kind, b.props.knobShape?.kind, b.props.knobTurn ?? 0, b.rotation ?? 0]; });
eq('a shape becomes a dial', await fan(), ['slider', 'dial', 'ellipse', 135, 0]);
const turnOf = (page, sel) => page.locator(`${sel} .dial-shape`).evaluate((e) => e.style.transform);
eq('standing as it was placed', await turnOf(ed, '[data-block-id="sh"]'), 'rotate(0deg)');
await ed.getByRole('button', { name: 'Turn back into a shape' }).click();
eq('and back again', await store((s) => { const b = s.project.slides[0].layers[0].blocks[1]; return [b.type, b.props.text.html, b.rotation ?? 0]; }), ['shape', '<p>Fan</p>', 0]);
await ed.getByRole('button', { name: 'Convert to dial' }).click();
await store((s) => s.updateBlock('sh', (b) => { b.props.variableId = 'f'; }));
await pick('sl');
await ed.getByLabel('Colors in state').selectOption('custom:Too high');
eq('axe: slider colors by state', await axeViolations(ed, '.sidebar-right'), []);
const made = await store((s) => s.project);

// ---- in the player ------------------------------------------------------------------
const pl = await playerPage(browser, made);
const thumb = () => pl.locator('[data-block-id="sl"] input').evaluate((e) => ['--thumb', '--thumb-hover', '--thumb-down', '--track'].map((k) => getComputedStyle(e).getPropertyValue(k).trim()));
eq('the slider starts in its normal look', await thumb(), ['#2255AA', '#3366BB', '#112244', '#CCCCCC']);
await pl.locator('[data-block-id="sl"] input').focus();
for (let i = 0; i < 6; i++) await pl.keyboard.press('ArrowRight');
eq('a trigger puts it in its own state', await thumb(), ['#FF8800', '#FF8800', '#FF8800', '#FFE0B0']);
const dial = pl.locator('[data-block-id="sh"] [role="slider"]');
eq('the shape dial starts as placed', await turnOf(pl, '[data-block-id="sh"]'), 'rotate(0deg)');
await dial.focus();
await pl.keyboard.press('End');
eq('and turns with its value', await turnOf(pl, '[data-block-id="sh"]'), 'rotate(270deg)');
check('its words turn with it', (await pl.locator('[data-block-id="sh"] .dial-shape').innerText()).trim() === 'Fan');
eq('axe: the shape dial', await axeViolations(pl), []);

// ---- saved and opened -----------------------------------------------------------------
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').innerText();
await ed.locator('.story-report .btn-accent').click();
const path = await dl.path();
const zip = await JSZip.loadAsync(readFileSync(path));
const xml = await zip.file('story/slides/slide.xml').async('string');
const states = /<slider [^>]*typeName="Level".*?<\/stateLst><bG/s.exec(xml)?.[0] ?? '';
eq('the slider has its states in the file', [...xml.slice(xml.indexOf('typeName="Level"')).matchAll(/<state [^>]* name="([^"]+)"/g)].slice(0, 5).map((m) => m[1]).sort(), ['Down', 'Hover', 'Normal', 'Selected', 'Too high'], states.slice(0, 200));
check('the shape carries the dial', /<oval [^>]*typeName="Fan"/.test(xml) && /<dialData dialType="Dial"[^>]*><values start="0" end="10"/.test(xml), report.slice(0, 200));
eq('every id in the slider is its own', (() => { const g = [...xml.matchAll(/<slider g="([^"]+)"/g)].map((m) => m[1]); return new Set(g).size === g.length; })(), true);
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report');
const opened = await ed.locator('.story-report').innerText();
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(300);
const back = await store((s) => s.project.slides[0].layers[0].blocks.map((b) => (b.props.knobShape ? [b.props.knobShape.kind, b.props.knobShape.fill.toUpperCase(), /Fan/.test(b.props.knobShape.text?.html ?? ''), b.props.sweep, b.props.knobTurn] : b.props.look)));
eq('the looks open as they were', back[0]?.states && Object.fromEntries(Object.entries(back[0].states).sort()), Object.fromEntries(Object.entries(look.states).sort()));
eq('and so does the dial, with its words', back.slice(1), [['ellipse', '#2F9E44', true, 270, 135]]);
check('nothing is reported as lost', !/state|dial/i.test(opened), opened.slice(0, 400));

await browser.close();
finish();
