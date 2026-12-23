// A trigger whose target is gone says why, and an explosion opens as an
// explosion. Storyline leaves a trigger behind when the clip, layer or path it
// names is deleted; that is not the same as one Midline failed to bring in.
import { launch, editorPage, finish, check, factory } from './harness.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const JSZip = createRequire(import.meta.url)('jszip');
const BASE = '<trig g="c913f6f9-fd26-48c2-9096-83a3e079c23b" verG="fd339f7b-36ac-40e9-aa16-d912a26841d4" name="fakeTrigger" type="internal" edit="all" group="none" copiedG="3fce8807-1713-4557-9caa-557e924307db"><data enabled="true" event="OnStart" action="jumpToSlide" actSubType="next" NavigationIntent="Unspecified" NavigationState="None"><keyPress keys="None" case="false" /><slide showNav="false" /><scene /><shape setStateName="" setstateop="ass" stateInclude="all" statesNot="are" stateName=""><stateLst /><dropLst /><intersectLst /><stopIntersectLst /><hoverLst /></shape><clickLst /><sldLayer /><video /><audio /><other open="" email="" js="" op="ass" varVal1="" useVar="false" dblVal="0" boolVal="True" positiveCompletion="true" time="PT0S" cuePoint="0" useRandom="false" randomMin="0" randomMax="0" /><interaction /><SeekTimeline target="00000000-0000-0000-0000-000000000000" timeSeconds="0" cuePoint="-1" variableReference="false" useRelativeTime="false" relativeTime="NaN" modifyPlaybackState="false" playbackState="Play" /><frame restore="true" /></data><condLst /></trig>';
const GONE = '11111111-2222-4333-8444-555555555555';
const NONE = '00000000-0000-0000-0000-000000000000';
let n = 0;
const trig = (action, sub, from, to) => BASE.replace('type="internal"', 'type="normal"').replace(/ g="[^"]*"/, ` g="c913f6f9-fd26-48c2-9096-83a3e079c2${10 + n++}"`)
  .replace('action="jumpToSlide" actSubType="next"', `action="${action}" actSubType="${sub}"`).replace(from, to);
const browser = await launch();
const f = await factory();
const project = f.createDemoProject(); project.banks = [];
project.slides = [{ id: 's1', name: 'First', width: 960, height: 540, triggers: [], layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [
  { id: 'r1', type: 'shape', name: 'Boom', x: 100, y: 100, w: 300, h: 200, props: { kind: 'rectangle', fill: '#c2410c', borderColor: '#000000', borderWidth: 0, cornerRadius: 0 } }] }] }];
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
const save = async () => {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  await ed.waitForSelector('.story-report', { timeout: 60000 });
  await ed.locator('.story-report .btn-accent').click();
  await ed.waitForSelector('.story-report', { state: 'detached' });
  return JSZip.loadAsync(readFileSync(await dl.path()));
};
const zip = await save();
let part = '', made = '';
for (const name of Object.keys(zip.files).filter((x) => /^story\/slides\/slide\w*\.xml$/.test(x))) {
  const x = await zip.file(name).async('string');
  if (!x.includes('Boom')) continue;
  const boom = x.replace(/<rect (?=g=)/g, '<explosion2 ').replace(/<\/rect>/g, '<prstGeom><explosion2 /></prstGeom></explosion2>');
  const k = boom.lastIndexOf('<localizedName');
  const trigs = trig('playMedia', 'audio', '<audio />', `<audio playG="${GONE}" />`) + trig('playMedia', 'audio', '<audio />', `<audio playG="${NONE}" />`)
    + trig('showSubSlide', 'spec', '<sldLayer />', `<sldLayer showG="${GONE}" />`) + trig('Move', '', '<other ', `<other moveG="${GONE}" motionPathG="${GONE}" `);
  const head = boom.slice(0, k);
  made = head.endsWith('<trigLst />') ? head.slice(0, -11) + `<trigLst>${trigs}</trigLst>` + boom.slice(k) : head.slice(0, -10) + trigs + '</trigLst>' + boom.slice(k);
  part = name; zip.file(name, made);
}
check('the test file has an explosion', made.includes('<explosion2 '));
const path = join(tmpdir(), `gone-${Date.now()}.story`);
writeFileSync(path, await zip.generateAsync({ type: 'nodebuffer' }));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const report = await ed.locator('.story-report').innerText();
check('no "imported as a rectangle" note', !/imported as a rectangle/.test(report), report);
check('a deleted clip is named as not on the slide', /the audio or video it names is not on this slide/.test(report), report);
check('a trigger with no clip picked says so', /it names no audio or video, so it does nothing in Storyline either/.test(report), report);
check('a deleted layer is named', /the layer it names is not on this slide/.test(report), report);
check('a deleted motion path is named', /the motion path it names is not on this slide/.test(report), report);
await ed.locator('.story-report .btn-accent').click();
await ed.waitForSelector('.story-report', { state: 'detached' });
const shape = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.type === 'shape').props);
check('the explosion has its 28 points', shape.nodes?.length === 28, JSON.stringify(shape).slice(0, 300));
check('they fill the box', Math.max(...shape.nodes.map((p) => p.x)) === 100 && Math.min(...shape.nodes.map((p) => p.y)) === 0);
// Untouched, the slide goes back exactly as it was, triggers and all.
const again = await save();
check('saved with no edits, the slide is identical', (await again.file(part).async('string')) === made);
// Moved, it is still Storyline's own explosion.
await ed.evaluate(() => { const s = window.__forgeStore.getState(); const p = structuredClone(s.project); p.slides[0].layers[0].blocks.find((b) => b.type === 'shape').x += 40; s.setProject(p); });
const movedXml = await (await save()).file(part).async('string');
check('moved, it is saved as an explosion', movedXml !== made && movedXml.includes('<explosion2 '));
check('and the leftover triggers are kept', movedXml.split(GONE).length === made.split(GONE).length);
await browser.close(); finish();
