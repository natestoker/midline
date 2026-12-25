// Dials: the slider block's knob form. Turning it with the pointer and the
// keys, binding it to a course variable, Insert > Slider > Dial, Save as
// Storyline (Storyline's own dial, bound to the variable), and Open Storyline
// reading <dial> and <slider> objects.
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();

const dial = { ...f.createBlock('slider', 100, 100), id: 'd1', name: 'Speed dial', x: 100, y: 100, w: 220, h: 260,
  props: { ...f.createBlock('slider', 0, 0).props, kind: 'dial', label: 'Speed', min: 0, max: 100, step: 5, defaultValue: 0, showValue: true, variableId: 'vSpeed' } };
const readout = { ...f.createBlock('varDisplay', 500, 100), id: 'readout', x: 500, y: 100, w: 240, h: 60, props: { ...f.createBlock('varDisplay', 0, 0).props, reference: 'Speed', label: '' } };
const project = f.createDemoProject();
project.banks = [];
project.variables = [{ id: 'vSpeed', name: 'Speed', type: 'number', defaultValue: 20 }];
project.slides = [{ id: 's1', name: 'Dial', width: 960, height: 540, triggers: [], layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [dial, readout] }] }];

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, project);
const knob = pl.locator('[data-block-id="d1"] [role="slider"]');
const aria = async () => knob.evaluate((el) => [el.getAttribute('aria-label'), el.getAttribute('aria-valuemin'), el.getAttribute('aria-valuemax'), el.getAttribute('aria-valuenow')]);
const shown = async () => (await pl.locator('[data-block-id="readout"]').innerText()).replace(/\D+/g, '');
eq('a bound dial starts from its variable, and says so to screen readers', await aria(), ['Speed', '0', '100', '20']);
await knob.focus();
await pl.keyboard.press('ArrowUp');
await pl.waitForTimeout(100);
eq('an arrow key turns it one step and writes the variable', [(await aria())[3], await shown()], ['25', '25']);
await pl.keyboard.press('End');
await pl.waitForTimeout(100);
eq('End goes to the top of the range', (await aria())[3], '100');
await pl.keyboard.press('PageDown');
await pl.waitForTimeout(100);
eq('Page Down goes a tenth of the range', (await aria())[3], '90');
await pl.keyboard.press('Home');
const box = await pl.locator('[data-block-id="d1"] .dial-face').boundingBox();
const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
// 3 o'clock is 225 of 270 degrees into the turn: 83.3, snapped to 85.
await pl.mouse.move(cx + box.width * 0.4, cy);
await pl.mouse.down();
await pl.waitForTimeout(80);
eq('pressing at 3 o\'clock sets the matching value', (await aria())[3], '85');
// Drag round to 12 o'clock: the middle of the turn.
await pl.mouse.move(cx + box.width * 0.3, cy - box.width * 0.3, { steps: 4 });
await pl.mouse.move(cx, cy - box.width * 0.4, { steps: 4 });
await pl.mouse.up();
await pl.waitForTimeout(100);
eq('dragging turns it to 12 o\'clock (the middle)', [(await aria())[3], await shown()], ['50', '50']);
// Past the end of the turn (6 o'clock, a bit left of center): the nearer end.
await pl.mouse.click(cx - 4, cy + box.width * 0.4);
await pl.waitForTimeout(100);
eq('a press in the gap at the bottom goes to the nearer end', (await aria())[3], '0');
eq('axe: dial', await axeViolations(pl, '.player-stage'), []);
await pl.screenshot({ path: '/tmp/dial-player.png' });
await pl.context().close();

// ---- the editor: Insert > Slider > Dial ------------------------------------------------
const ed = await editorPage(browser);
await ed.locator('.rbn-mbtn', { hasText: 'Slider' }).click();
await ed.getByRole('menuitem', { name: 'Dial' }).click();
await ed.waitForTimeout(200);
const added = await ed.evaluate(() => window.__forgeStore.getState().project.slides.flatMap((sl) => sl.layers.flatMap((l) => l.blocks)).filter((b) => b.type === 'slider').map((b) => [b.name, b.props.kind, b.props.min, b.props.max, b.props.step]));
eq('Insert > Slider > Dial adds a dial', added, [['Dial', 'dial', 0, 100, 5]]);
eq('its Style field reads Dial', await ed.getByLabel('Style', { exact: true }).inputValue(), 'dial');
await ed.getByLabel('Turn (degrees)').fill('180');
await ed.getByLabel('Turn (degrees)').blur();
eq('Turn sets the sweep', await ed.evaluate(() => window.__forgeStore.getState().project.slides.flatMap((sl) => sl.layers.flatMap((l) => l.blocks)).find((b) => b.type === 'slider').props.sweep), 180);
eq('axe: dial properties', await axeViolations(ed, '.inspector, .insp, [class*="insp"]'), []);
await ed.screenshot({ path: '/tmp/dial-editor.png' });

// ---- Save as Storyline ---------------------------------------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.waitForTimeout(200);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
const saveReport = await ed.locator('.story-report').innerText();
check('the save report no longer says dials became web objects', !saveReport.includes('web object'), saveReport.slice(0, 300));
check('the report says the dial label and value readout were left out', saveReport.includes('dial labels and value readouts were left out'));
await ed.locator('.story-report .btn-accent').click();
const savedPath = await dl.path();
const out = await JSZip.loadAsync(readFileSync(savedPath));
const sx = (await Promise.all(Object.keys(out.files).filter((k) => /^story\/slides\/slide\w*\.xml$/.test(k)).map((k) => out.file(k).async('string')))).join('');
const story = await out.file('story/story.xml').async('string');
const speedG = /<var g="([^"]+)"[^>]*name="Speed"/.exec(story)?.[1];
const dialHead = /<dial g="[^"]+"[^>]*>/.exec(sx)?.[0] ?? '';
const dialData = /<dialData dialType="BuiltInDial"[^>]*>(<values[^>]*>)/.exec(sx);
check('the dial is a Storyline dial', dialHead.includes('typeName="Speed dial"'), dialHead.slice(0, 200));
check('it writes the Speed variable', !!speedG && dialData?.[0].includes(`varG="${speedG}"`), dialData?.[0]);
check('its range, step and turn come from the block', /increment="5"/.test(dialData?.[0] ?? '') && /rotation="270"/.test(dialData?.[0] ?? '') && dialData?.[1] === '<values start="0" end="100" />', dialData?.[0]);
// Storyline takes the pointer as drawn to be at the variable's start (Speed
// starts at 20): -135 + 20% of 270 = -81 degrees, so the dial turns to 279.
check('it is turned to where its starting value sits on a sweep centered on 12 o\'clock', dialHead.includes('rot="279"'), dialHead);
check('its states carry its range and name for screen readers', !/<values start="0" end="12"\/>/.test(sx) && /<dial g="[^"]+"[^>]*name="Speed dial"[^>]*state="40967"/.test(sx));
check('no web object stands in for it', !Object.keys(out.files).some((k) => /^story\/media\/.*\.bin$/i.test(k)));
check('no placeholders are left', !sx.includes('@@'));
// And back: it opens as the same dial, upright.
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(savedPath);
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(300);
const back = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; const b = p.slides[0].layers[0].blocks.find((x) => x.type === 'slider'); return [b.name, b.props.kind, b.props.min, b.props.max, b.props.step, b.props.sweep, p.variables.find((v) => v.id === b.props.variableId)?.name, b.rotation ?? null]; });
eq('it opens again as the same dial, upright', back, ['Speed dial', 'dial', 0, 100, 5, 270, 'Speed', null]);

// ---- Open Storyline: <dial> and <slider> -------------------------------------------------------
const tm = '<tmCtxLst version="2"><tmCtx start="0" dur="5000" untilEnd="true" /></tmCtxLst>';
const storyXml = `<?xml version="1.0" encoding="utf-8"?><story><varLst><var g="vg1" name="Volume" dataType="num" val="30" type="user" /><var g="vg2" name="Pressure" dataType="num" val="4" type="user" /></varLst><mediaLst><mediaLst /></mediaLst><sceneLst><scene g="sc1" name="Main" sceneType="scene"><sldIdLst><sldId>RA</sldId></sldIdLst></scene></sceneLst><propLst><prop id="1"><sz w="960" h="540" /></prop></propLst></story>`;
const slideXml = `<?xml version="1.0" encoding="utf-8"?><sld g="sld-1" name="Controls" layoutG="lay-1"><tmProps min="5000" /><bg />
<shapeLst>
<dial g="shp-dial" name="Volume knob" rot="-1">${tm}<trigLst /><stateLst /><sldSz w="960" h="540" /><loc l="100" t="100" r="300" b="300" /><animEffect /><dialData varG="vg1" increment="10" rotation="300" dialType="def"><values start="0" end="200" /></dialData><face /></dial>
<roundRect g="shp-sd" typeName="Fan knob" name="Rounded Rectangle" rot="-1">${tm}<trigLst /><stateLst /><bG><solidFill><clr><srgbClr val="2F9E44" /></clr></solidFill></bG><sldSz w="960" h="540" /><loc l="600" t="300" r="700" b="400" /><animEffect /><prstGeom><roundRect vertexSet="true" radius="0.2" /></prstGeom><dialData dialType="Dial" varG="vg2" increment="1" rotation="180"><values start="0" end="8" /></dialData></roundRect>
<slider g="shp-sld" name="Pressure slider" rot="-1" varG="vg2">${tm}<trigLst /><stateLst /><sldSz w="960" h="540" /><loc l="400" t="200" r="800" b="260" /><animEffect /><track start="1" end="10" /><ticks step="1" style="def" /></slider>
</shapeLst>
<trigLst /><navData prev="true" next="true" /></sld>`;
const master = `<?xml version="1.0" encoding="utf-8"?><master g="m1" name="Clean"><bg /><shapeLst /><clrLst name="Office"><dk1><srgbClr val="000000" /></dk1><lt1><srgbClr val="FFFFFF" /></lt1><accent1><srgbClr val="123ABC" /></accent1></clrLst><fonts name="x" major="Lato" minor="Lato" /></master>`;
const layout = `<?xml version="1.0" encoding="utf-8"?><layout g="lay-file" internalG="lay-1" showMasterSp="false"><bg /><shapeLst /></layout>`;
const rels = (items) => `<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) => `<Relationship Type="${type}" Target="${target}" Id="${id}" />`).join('')}</Relationships>`;
const zip = new JSZip();
zip.file('story/story.xml', storyXml);
zip.file('story/_rels/story.xml.rels', rels([['RA', 'slide', '/story/slides/slide.xml']]));
zip.file('story/slides/slide.xml', slideXml);
zip.file('story/slideMasters/slideMaster.xml', master);
zip.file('story/slideMasters/_rels/slideMaster.xml.rels', rels([['RL', 'slideLayout', '/story/slideLayouts/slideLayout.xml']]));
zip.file('story/slideLayouts/slideLayout.xml', layout);
const path = join(mkdtempSync(join(tmpdir(), 'dial-')), 'controls.story');
writeFileSync(path, await zip.generateAsync({ type: 'nodebuffer' }));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(400);
const got = await ed.evaluate(() => {
  const p = window.__forgeStore.getState().project;
  const name = (id) => p.variables.find((v) => v.id === id)?.name;
  return p.slides[0].layers[0].blocks.filter((b) => b.type === 'slider').map((b) => [b.name, b.props.kind ?? 'bar', b.props.min, b.props.max, b.props.step, b.props.sweep ?? null, name(b.props.variableId), b.props.defaultValue]);
});
eq('Storyline dials and sliders open as slider blocks bound to their variables', got, [
  ['Volume knob', 'dial', 0, 200, 10, 300, 'Volume', 30],
  ['Fan knob', 'dial', 0, 8, 1, 180, 'Pressure', 4],
  ['Pressure slider', 'bar', 1, 10, 1, null, 'Pressure', 4]
]);
// A shape turned into a dial turns that shape, in its color.
const kept = await ed.evaluate(() => { const b = window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((x) => x.name === 'Fan knob'); return b.props.knobShape && [b.props.knobShape.kind, b.props.knobShape.fill.toUpperCase(), b.props.knobImage ?? null]; });
eq('the shape dial keeps its rounded green shape', kept, ['roundedRectangle', '#2F9E44', null]);

await browser.close();
finish();
