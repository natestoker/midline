// Marker block: Insert > Marker, the label in the player (click, hover,
// Escape, click outside, done variable, stacking), opening a Storyline
// marker as a marker block, and saving one as a button plus a layer.
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();

// ---- the player ---------------------------------------------------------------------
const mk = (id, x, y, extra = {}) => ({ ...f.createBlock('marker', x, y), id, name: id, x, y, w: 40, h: 40, props: { ...f.createBlock('marker', 0, 0).props, ...extra } });
const cover = { id: 'cover', type: 'shape', name: 'Cover', x: 0, y: 0, w: 960, h: 540, props: { kind: 'rectangle', fill: '#dde8e1', borderColor: 'transparent', borderWidth: 0, cornerRadius: 0 } };
const later = { id: 'later', type: 'shape', name: 'On top', x: 300, y: 60, w: 400, h: 400, props: { kind: 'rectangle', fill: '#336699', borderColor: 'transparent', borderWidth: 0, cornerRadius: 0 } };
const project = f.createDemoProject();
project.banks = [];
project.variables = [{ id: 'v1', name: 'mk_m1_done', type: 'boolean', defaultValue: false }];
project.slides = [{
  id: 's1', name: 'Markers', width: 960, height: 540, triggers: [],
  layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
    cover,
    mk('m1', 100, 80, { title: 'Valve', body: 'Turn it clockwise to close.' }),
    mk('m2', 860, 440, { title: 'Pump', body: 'Opens on hover.', openOn: 'hover', icon: 'info' }),
    later,
    { ...f.createBlock('varDisplay', 20, 480), id: 'readout', x: 20, y: 470, w: 200, h: 60, props: { ...f.createBlock('varDisplay', 0, 0).props, reference: 'mk_m1_done', label: '' } }
  ] }]
}];
const pl = await playerPage(browser, project);
const icon1 = pl.locator('[data-block-id="m1"] .mk-icon');
eq('the marker is a button named by its title', [await icon1.getAttribute('aria-label'), await icon1.getAttribute('aria-expanded')], ['Valve', 'false']);
await icon1.click();
await pl.waitForTimeout(150);
const label1 = pl.locator('[data-block-id="m1"] .mk-label');
check('a click opens the label with its title and text', await label1.isVisible() && (await label1.innerText()).includes('Turn it clockwise to close.'));
eq('aria-expanded follows', await icon1.getAttribute('aria-expanded'), 'true');
check('opening sets the done variable', /true/i.test(await pl.locator('[data-block-id="readout"]').innerText()), await pl.locator('[data-block-id="readout"]').innerText());
const lb = await label1.boundingBox(), ib = await icon1.boundingBox();
check('automatic position: top-left marker opens down and right', lb.x > ib.x && lb.y > ib.y, JSON.stringify([lb, ib]));
// The label sits over the shape added after the marker.
const hit = await pl.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.mk-label') !== null, { x: lb.x + lb.width - 12, y: lb.y + lb.height / 2 });
check('an open label is in front of later objects', hit);
eq('axe: open label', await axeViolations(pl, '.player-stage'), []);
await pl.keyboard.press('Escape');
await pl.waitForTimeout(100);
check('Escape closes it', !(await label1.isVisible()));
await icon1.click();
await pl.mouse.click(5, 5);
await pl.waitForTimeout(100);
check('a click outside closes it', !(await label1.isVisible()));
await pl.locator('[data-block-id="m2"] .mk-icon').hover();
await pl.waitForTimeout(150);
const label2 = pl.locator('[data-block-id="m2"] .mk-label');
check('a hover marker opens on hover', await label2.isVisible());
const l2 = await label2.boundingBox(), i2 = await pl.locator('[data-block-id="m2"] .mk-icon').boundingBox();
check('bottom-right marker opens up and left', l2.x + l2.width < i2.x + i2.width && l2.y + l2.height < i2.y + i2.height, JSON.stringify([l2, i2]));
await pl.mouse.move(5, 5);
await pl.waitForTimeout(150);
check('and closes when the pointer leaves', !(await label2.isVisible()));
await icon1.click();
await pl.waitForTimeout(150);
await pl.screenshot({ path: '/tmp/marker-player.png' });
await pl.context().close();

// ---- the editor: Insert > Marker ---------------------------------------------------
const ed = await editorPage(browser);
await ed.getByRole('button', { name: 'Insert', exact: true }).click().catch(() => {});
await ed.locator('button', { hasText: /^Marker/ }).first().click();
await ed.locator('.menu-item, [role="menuitem"]', { hasText: /^Marker$/ }).first().click();
await ed.waitForTimeout(200);
const added = await ed.evaluate(() => { const s = window.__forgeStore.getState(); return s.project.slides.flatMap((sl) => sl.layers.flatMap((l) => l.blocks)).filter((b) => b.type === 'marker').map((b) => [b.w, b.h, b.props.icon]); });
eq('Insert > Marker adds a 40 px marker', added, [[40, 40, 'plus']]);
await ed.getByLabel('Label title').fill('Gauge');
await ed.getByLabel('Icon', { exact: true }).selectOption('question');
await ed.getByLabel('Label position').selectOption('bl');
eq('the properties edit the marker', await ed.evaluate(() => { const b = window.__forgeStore.getState().project.slides.flatMap((sl) => sl.layers.flatMap((l) => l.blocks)).find((x) => x.type === 'marker'); return [b.props.title, b.props.icon, b.props.labelPos]; }), ['Gauge', 'question', 'bl']);
eq('axe: marker properties', await axeViolations(ed, '.inspector, .insp, [class*="insp"]'), []);

// ---- Save as Storyline: a button and a layer -----------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), { ...project, slides: [{ ...project.slides[0], layers: [{ ...project.slides[0].layers[0], blocks: [project.slides[0].layers[0].blocks[1]] }] }] });
await ed.waitForTimeout(200);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
check('the save report says how markers were saved', (await ed.locator('.story-report').innerText()).includes('markers were saved as a round button'));
await ed.locator('.story-report .btn-accent').click();
const out = await JSZip.loadAsync(readFileSync(await dl.path()));
const sx = await out.file('story/slides/slide.xml').async('string');
const lay = /<sldLayer g="([^"]+)"[^>]*name="Valve label"/.exec(sx);
check('the marker has a layer named for its label', !!lay);
check('the marker button shows that layer on click', !!lay && new RegExp(`name="m1"(?:(?!</roundRect>).)*event="OnClick" action="showSubSlide"(?:(?!</trig>).)*showG="${lay[1]}"`, 's').test(sx));
check('the label text is in the layer and clicking it hides the layer', sx.includes('Turn it clockwise to close.') && !!lay && sx.includes(`hideG="${lay[1]}"`));

// ---- Open Storyline: a marker object comes in as a marker block ----------------------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const doc = (text) => esc(`<Document><Content><Block><Span Text="${text}"><Style FontSize="14" ForegroundColor="#202020" /></Span></Block></Content></Document>`);
const tm = '<tmCtxLst version="2"><tmCtx start="0" dur="5000" untilEnd="true" /></tmCtxLst>';
const storyXml = `<?xml version="1.0" encoding="utf-8"?><story><varLst /><mediaLst><mediaLst /></mediaLst><sceneLst><scene g="sc1" name="Main" sceneType="scene"><sldIdLst><sldId>RA</sldId></sldIdLst></scene></sceneLst><propLst><prop id="1"><sz w="960" h="540" /></prop></propLst></story>`;
const slideXml = `<?xml version="1.0" encoding="utf-8"?><sld g="sld-1" name="With marker" layoutG="lay-1"><tmProps min="5000" /><bg />
<shapeLst><marker g="shp-mk" name="Help marker" rot="-1">${tm}<trigLst /><stateLst /><bG><solidFill><clr><srgbClr val="CC2255" /></clr></solidFill></bG><sldSz w="960" h="540" /><loc l="700" t="400" r="736" b="436" /><animEffect />
<markerProps pos="tl" lblW="300" lblH="140"><title>${doc('Safety first')}</title><desc>${doc('Wear gloves.')}</desc><contentBg><solidFill><clr><srgbClr val="FFFFEE" /></clr></solidFill><solidLine><clr><srgbClr val="444444" /></clr></solidLine></contentBg></markerProps></marker></shapeLst>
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
const path = join(mkdtempSync(join(tmpdir(), 'mk-')), 'marker.story');
writeFileSync(path, await zip.generateAsync({ type: 'nodebuffer' }));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(400);
const imported = await ed.evaluate(() => { const s = window.__forgeStore.getState().project.slides[0]; return { layers: s.layers.length, blocks: s.layers[0].blocks.map((b) => ({ type: b.type, box: [b.x, b.y, b.w, b.h], p: b.props })) }; });
const m = imported.blocks.find((b) => b.type === 'marker');
check('a Storyline marker opens as a marker block, with no extra layer', !!m && imported.layers === 1, JSON.stringify(imported).slice(0, 400));
eq('it keeps its box, text, position, size and colors', m && [m.box, m.p.title, m.p.body, m.p.labelPos, m.p.labelW, m.p.labelH, m.p.color.toUpperCase(), m.p.labelFill.toUpperCase(), m.p.labelBorder.toUpperCase()],
  [[700, 400, 36, 36], 'Safety first', 'Wear gloves.', 'tl', 300, 140, '#CC2255', '#FFFFEE', '#444444']);

await browser.close();
finish();
