// Show/hide toggles: Storyline has no toggle action, so Save as Storyline
// writes five triggers in a row on the same event, using a number variable
// MidlineToggle: 1 when the trigger runs, 2 if the object is hidden, then
// hide on 1 or show on 2, then 0 again.
import { launch, editorPage, finish, check, eq, factory } from './harness.mjs';
import { readFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();
const sh = (id, x, y, name) => ({ id, type: 'shape', name, x, y, w: 160, h: 50, props: { kind: 'rectangle', fill: '#336699', text: name } });
const project = f.createDemoProject(); project.banks = [];
project.variables = [{ id: 'vOn', name: 'Armed', type: 'boolean', defaultValue: true }];
project.slides = [{ id: 's1', name: 'Toggle', width: 960, height: 540, timeline: { duration: 3, autoAdvance: false }, triggers: [
  { id: 't1', event: 'onClick', sourceBlockId: 'btn', conditions: [{ variableId: 'vOn', operator: 'eq', value: true }], actions: [{ type: 'toggleBlock', blockId: 'box' }] },
  { id: 't2', event: 'onClick', sourceBlockId: 'self2', conditions: [], actions: [{ type: 'toggleBlock', blockId: 'self' }] }],
  layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [sh('btn', 20, 20, 'Toggle box'), sh('box', 300, 20, 'Box'), sh('self2', 20, 120, 'Toggle me')] }] }];
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const report = await ed.locator('.story-report').innerText();
const path = await dl.path();
if (process.env.STORY_OUT) copyFileSync(path, process.env.STORY_OUT);
const zip = await JSZip.loadAsync(readFileSync(path));
const slides = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).join('');
const story = await zip.file('story/story.xml').async('string');
check('the report says the toggle became five triggers', /show\/hide toggle was saved as five Storyline triggers/.test(report), report.slice(0, 300));
check('no trigger was left out or kept as a note', !/trigger was left out|has no Storyline action/.test(report), report);
const tg = /<var [^>]*name="MidlineToggle"[^>]*/.exec(story)?.[0] ?? '';
check('a number variable MidlineToggle is declared once', !!tg && /dataType="num"/.test(tg) && story.split('name="MidlineToggle"').length === 2, tg);
const tgG = /\bg="([^"]+)"/.exec(tg)?.[1];
const boxG = /<rect [^>]*name="Box"[^>]*\bg="([^"]+)"|<rect [^>]*\bg="([^"]+)"[^>]*name="Box"/.exec(slides);
const boxId = boxG?.[1] ?? boxG?.[2];
const own = (name) => /<rect [^>]*name="NAME"[\s\S]*?<trigLst>([\s\S]*?)<\/trigLst>/.source.replace('NAME', name);
const trigs = new RegExp(own('Toggle box')).exec(slides)?.[1] ?? '';
const each = [...trigs.matchAll(/<trig [\s\S]*?<\/trig>/g)].map((m) => m[0]).filter((x) => /\(toggle: /.test(x));
eq('five steps in order', each.map((x) => /\(toggle: ([^)]+)\)/.exec(x)[1]), ['start', 'it is hidden', 'hide', 'show', 'done']);
const setTo = (x) => /action="adjustVar"/.test(x) && x.includes(`varG="${tgG}"`) ? /dblVal="(\d+)"/.exec(x)[1] : null;
eq('the variable goes 1, 2, -, -, 0', each.map(setTo), ['1', '2', null, null, '0']);
const cond0 = /<condLst>[\s\S]*<\/condLst>/.exec(each[0])?.[0] ?? '';
check('step 1 keeps the trigger\'s own condition (Armed is true)', /<trigCond [^>]*boolVal="True"/.test(cond0) && !cond0.includes(`varG="${tgG}"`), cond0.slice(0, 200));
check('step 2 runs when the variable is 1 and the box is hidden', each[1].includes(`floatVal1="1"`) && each[1].includes(`varG="${tgG}"`) && each[1].includes(`<shapeState shapeG="${boxId}" op="eq" name="Hidden" />`));
check('step 3 hides the box when the variable is 1', /action="changeShapeState"/.test(each[2]) && each[2].includes(`setStateG="${boxId}" setStateName="Hidden"`) && each[2].includes('floatVal1="1"'));
check('step 4 shows the box when the variable is 2', /action="changeShapeState"/.test(each[3]) && each[3].includes(`setStateG="${boxId}" setStateName="Normal"`) && each[3].includes('floatVal1="2"'));
check('step 5 has no conditions', /<condLst \/>/.test(each[4]));
const selfT = new RegExp(own('Toggle me')).exec(slides)?.[1] ?? '';
const selfG = /<rect [^>]*name="Toggle me"[^>]*\bg="([^"]+)"|<rect [^>]*\bg="([^"]+)"[^>]*name="Toggle me"/.exec(slides);
check('a toggle of "this object" targets the clicked object', selfT.includes(`setStateG="${selfG?.[1] ?? selfG?.[2]}" setStateName="Hidden"`));
// Opening the saved file folds the five triggers back into one toggle.
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report', { timeout: 60000 }); await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; const s = p.slides[0]; const all = s.layers.flatMap((l) => l.blocks); const nm = (id) => all.find((b) => b.id === id)?.name; return { vars: p.variables.map((v) => v.name), trigs: s.triggers.map((t) => [nm(t.sourceBlockId), t.actions.map((a) => a.type + ':' + (a.blockId === 'self' ? 'self' : nm(a.blockId))).join(','), (t.conditions ?? []).length]) }; });
eq('the toggles come back as one trigger each', back.trigs.sort(), [['Toggle box', 'toggleBlock:Box', 1], ['Toggle me', 'toggleBlock:self', 0]]);
check('the MidlineToggle helper variable is gone', !back.vars.includes('MidlineToggle'), back.vars.join(','));
await browser.close(); finish();
