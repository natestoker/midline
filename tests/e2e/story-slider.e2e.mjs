// Sliders round trip with Storyline. A Midline slider bar is saved as
// Storyline's own slider (not a web object): it writes its number variable,
// keeps its range, step and thumb and track colors, and comes back as a
// Midline slider bound to the same variable. A picture on the thumb or
// track is saved as Storyline's picture fill, and a hover color on the Hover
// state's slider; both come back.
import { launch, editorPage, finish, check, eq } from './harness.mjs';
import { readFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const JSZip = createRequire(import.meta.url)('jszip');
const KEEP = process.env.KEEP_STORY;
const browser = await launch();
// A 1x1 red PNG, standing in for a thumb or track picture.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const project = {
  id: 'sld', title: 'Sliders', variables: [{ id: 'v1', name: 'Level', type: 'number', defaultValue: 20 }],
  completion: { mode: 'allSlides' },
  player: { next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, menu: { show: false } },
  slides: [{ id: 's1', name: 'Pick a level', width: 960, height: 540, layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [
    { id: 'sl', type: 'slider', name: 'Level slider', x: 120, y: 240, w: 600, h: 40, props: { label: '', min: 0, max: 100, step: 5, defaultValue: 20, showValue: false, bare: true, variableId: 'v1', look: { thumb: '#ff6a00', thumbLine: '#1c211d', thumbLineWidth: 2, track: '#cfe8ff' } } },
    { id: 'sp', type: 'slider', name: 'Picture slider', x: 120, y: 360, w: 600, h: 40, props: { label: '', min: 0, max: 10, step: 1, defaultValue: 0, showValue: false, bare: true, look: { thumb: '#ffffff', thumbImage: PNG, trackImage: PNG, hover: { thumb: '#2f9e44' }, disabled: { thumb: '#adb5bd', track: '#e9ecef' } } } },
    { id: 'so', type: 'slider', name: 'Locked slider', initialState: 'disabled', x: 120, y: 450, w: 600, h: 40, props: { label: '', min: 0, max: 10, step: 1, defaultValue: 0, showValue: false, bare: true } },
    { id: 't', type: 'text', name: 'Readout', x: 120, y: 160, w: 400, h: 50, props: { html: '<p>Level: %Level%</p>', fontSize: 28, align: 'left', color: '#1c211d' } }
  ] }], triggers: [] }]
};

const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const report = await ed.locator('.story-report').innerText();
check('no web object note for the slider', !/web objects/.test(report), report);
if (KEEP) copyFileSync(await dl.path(), KEEP);
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
const story = await zip.file('story/story.xml').async('string');
const slide = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).find((x) => x.includes('Level slider'));
const vg = /<slider [^>]*typeName="Level slider"[^>]*varG="([^"]+)"/.exec(slide)?.[1];
check('the slider writes the Level variable', !!vg && new RegExp(`<var g="${vg}"[^>]*name="Level" dataType="num"`).test(story));
check('it is not a web object', !/<web g=/.test(slide));
check('its range and step', /<track start="0" end="100">/.test(slide) && /<ticks step="5" style="none" \/><\/slider>/.test(slide));
check('its thumb colors', slide.includes('<srgbClr val="FF6A00" /></clr></solidFill><solidLine><clr><srgbClr val="1C211D" /></clr></solidLine><lineStyle w="2"'));
check('its track color', /<track start="0" end="100"><bg clrSchmOvr="lt"><solidFill><clr><srgbClr val="CFE8FF" \/>/.test(slide));
check('no note says slider pictures or hover looks were dropped', !/slider pictures|hover or disabled looks/.test(report), report);
const pic = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).join('');
const picSl = pic.slice(pic.indexOf('typeName="Picture slider"'), pic.indexOf('typeName="Locked slider"'));
const offSl = pic.slice(pic.indexOf('typeName="Locked slider"'), pic.indexOf('typeName="Readout"'));
check('a slider that starts disabled starts in its Disabled state', /initState="Disabled"/.test(offSl.slice(0, 600)) && /<state [^>]*name="Disabled"/.test(offSl));
const fills = [...picSl.matchAll(/<picFill tile="false" assetG="([^"]+)"/g)].map((m) => m[1]);
check('the thumb and track pictures are picture fills', fills.length >= 2, fills);
check('they point at pictures in the story', fills.every((g) => story.includes(g)), fills);
check('a Disabled state carries the disabled colors', /name="Disabled"[\s\S]*?<slider g="[^"]+"[^>]*state="40967"[\s\S]*?<bG><solidFill><clr><srgbClr val="ADB5BD" \/>[\s\S]*?<bg clrSchmOvr="lt"><solidFill><clr><srgbClr val="E9ECEF" \/>/.test(picSl));
check('the Hover and Disabled states do not share ids', (() => { const d = [...picSl.matchAll(/<state g="([^"]+)"[^>]*name="(Hover|Disabled)"[^>]*defG="([^"]+)"/g)]; return d.length === 2 && d[0][1] !== d[1][1] && d[0][3] !== d[1][3]; })());
check('the hover color is on the Hover state\'s slider', /name="Hover"[\s\S]*?<slider g="[^"]+"[\s\S]*?<bG><solidFill><clr><srgbClr val="2F9E44" \/>/.test(picSl));
check('the slider in its Normal state is the slide-sized box at 0,0', /<loc l="0" t="0" r="600" b="40" \/>/.test(slide));

await ed.locator('.story-report .btn-accent').click();
await ed.waitForSelector('.story-report', { state: 'detached' });
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(await dl.path());
await ed.waitForSelector('.story-report', { timeout: 60000 }); await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => window.__forgeStore.getState().project);
const sl = back.slides[0].layers[0].blocks.find((b) => b.type === 'slider');
const lv = back.variables.find((v) => v.name === 'Level');
eq('it comes back as a slider on the Level variable', [sl?.props.variableId === lv?.id, sl?.props.min, sl?.props.max, sl?.props.step, sl?.props.defaultValue], [true, 0, 100, 5, 20]);
eq('with its colors', [sl?.props.look?.thumb, sl?.props.look?.thumbLine, sl?.props.look?.track].map((c) => (c ?? '').toLowerCase()), ['#ff6a00', '#1c211d', '#cfe8ff']);
const sp = back.slides[0].layers[0].blocks.find((b) => b.type === 'slider' && b.name === 'Picture slider');
check('the picture slider comes back with both pictures', /^data:image\//.test(sp?.props.look?.thumbImage ?? '') && /^data:image\//.test(sp?.props.look?.trackImage ?? ''), Object.keys(sp?.props.look ?? {}));
eq('and its hover color', (sp?.props.look?.hover?.thumb ?? '').toLowerCase(), '#2f9e44');
eq('the locked slider comes back starting disabled', back.slides[0].layers[0].blocks.find((b) => b.name === 'Locked slider')?.initialState, 'disabled');
eq('and its disabled colors', [sp?.props.look?.disabled?.thumb, sp?.props.look?.disabled?.track].map((c) => (c ?? '').toLowerCase()), ['#adb5bd', '#e9ecef']);
await browser.close(); finish();
