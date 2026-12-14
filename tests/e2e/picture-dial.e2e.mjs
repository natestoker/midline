// Picture dials: a dial whose knob is a picture that turns (Storyline's
// Convert to Dial on a picture). The player turns the picture with the value,
// Save as Storyline writes a <pic> with a "Dial" dialData turned to its
// starting value, and Open Storyline brings it back as the same dial.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage, playerPage, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();

// A 4x4 PNG: enough for the picture to be a real file.
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==';
const dial = { ...f.createBlock('slider', 100, 100), id: 'pd', name: 'Volume knob', x: 200, y: 100, w: 240, h: 240,
  props: { ...f.createBlock('slider', 0, 0).props, kind: 'dial', label: '', min: 0, max: 10, step: 1, defaultValue: 0, showValue: false, sweep: 180, knobImage: png, knobTurn: 90, variableId: 'vVol' } };
const project = f.createDemoProject();
project.banks = [];
project.variables = [{ id: 'vVol', name: 'Volume', type: 'number', defaultValue: 5 }];
project.slides = [{ id: 's1', name: 'Knob', width: 960, height: 540, triggers: [], layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [dial] }] }];

// ---- the player: the picture turns with the value ----------------------------------
const pl = await playerPage(browser, project);
const turnOf = async () => pl.locator('[data-block-id="pd"] .dial-picture').evaluate((el) => el.style.transform);
// Volume 5 on a 180 degree sweep is 12 o'clock (0), plus the picture's 90.
eq('the picture starts turned to the starting value', await turnOf(), 'rotate(90deg)');
await pl.locator('[data-block-id="pd"] [role="slider"]').focus();
await pl.keyboard.press('End');
eq('at the top of the range it has turned a quarter more', await turnOf(), 'rotate(180deg)');
check('it draws no knob of its own', (await pl.locator('[data-block-id="pd"] svg.dial-face').count()) === 0);

// ---- Save as Storyline ------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.waitForTimeout(200);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').innerText();
await ed.locator('.story-report .btn-accent').click();
const savedPath = await dl.path();
const out = await JSZip.loadAsync(readFileSync(savedPath));
const sx = (await Promise.all(Object.keys(out.files).filter((k) => /^story\/slides\/slide\w*\.xml$/.test(k)).map((k) => out.file(k).async('string')))).join('');
const story = await out.file('story/story.xml').async('string');
const volG = /<var g="([^"]+)"[^>]*name="Volume"/.exec(story)?.[1];
const picHead = /<pic g="[^"]+"[^>]*typeName="Volume knob"[^>]*>/.exec(sx)?.[0] ?? '';
const data = /<dialData dialType="Dial"[^>]*>(<values[^>]*>)/.exec(sx);
check('it is saved as a picture', !!picHead, sx.slice(0, 300));
check('turned to its starting value', picHead.includes('rot="90"'), picHead);
check('with a Dial on the picture that writes Volume', !!volG && !!data && data[0].includes(`varG="${volG}"`) && /rotation="180"/.test(data[0]) && data[1] === '<values start="0" end="10" />', data?.[0]);
check('no web object or placeholder stands in for it', !report.includes('web object') && !sx.includes('@@'), report.slice(0, 300));

// ---- and back -------------------------------------------------------------------
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(savedPath);
await ed.waitForSelector('.story-report');
const openReport = await ed.locator('.story-report').innerText();
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(300);
const back = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; const b = p.slides[0].layers[0].blocks.find((x) => x.type === 'slider'); return b && [b.name, b.props.kind, b.props.min, b.props.max, b.props.sweep, b.props.knobTurn ?? 0, !!b.props.knobImage, p.variables.find((v) => v.id === b.props.variableId)?.name, b.rotation ?? null]; });
eq('it opens again as the same picture dial', back, ['Volume knob', 'dial', 0, 10, 180, 90, true, 'Volume', null]);
check('the open report does not call it a still picture', !openReport.includes('turned into a dial'), openReport.slice(0, 300));

await browser.close();
finish();
