// Storyline writes an internal placeholder trigger ("fakeTrigger",
// type="internal", OnStart jump to the next slide) on result slides and
// others. It is not an author's trigger and does not fire in Storyline;
// opening the file must not turn it into "go to the next slide on load".
import { launch, editorPage, playerPage, finish, check, eq, factory } from './harness.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const JSZip = createRequire(import.meta.url)('jszip');
// Copied from a Storyline-made slide (Arcade quiz template, Results slide).
const FAKE = '<trig g="c913f6f9-fd26-48c2-9096-83a3e079c23b" verG="fd339f7b-36ac-40e9-aa16-d912a26841d4" name="fakeTrigger" type="internal" edit="all" group="none" copiedG="3fce8807-1713-4557-9caa-557e924307db"><data enabled="true" event="OnStart" action="jumpToSlide" actSubType="next" NavigationIntent="Unspecified" NavigationState="None"><keyPress keys="None" case="false" /><slide showNav="false" /><scene /><shape setStateName="" setstateop="ass" stateInclude="all" statesNot="are" stateName=""><stateLst /><dropLst /><intersectLst /><stopIntersectLst /><hoverLst /></shape><clickLst /><sldLayer /><video /><audio /><other open="" email="" js="" op="ass" varVal1="" useVar="false" dblVal="0" boolVal="True" positiveCompletion="true" time="PT0S" cuePoint="0" useRandom="false" randomMin="0" randomMax="0" /><interaction /><SeekTimeline target="00000000-0000-0000-0000-000000000000" timeSeconds="0" cuePoint="-1" variableReference="false" useRelativeTime="false" relativeTime="NaN" modifyPlaybackState="false" playbackState="Play" /><frame restore="true" /></data><condLst /></trig>';
const browser = await launch();
const f = await factory();
const text = (id, t) => ({ id, type: 'text', name: t, x: 100, y: 100, w: 600, h: 60, props: { html: `<p>${t}</p>`, fontSize: 24, align: 'left', color: '#1c211d' } });
const project = f.createDemoProject(); project.banks = [];
project.slides = [
  { id: 's1', name: 'First', width: 960, height: 540, triggers: [], layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [text('t1', 'First slide stays')] }] },
  { id: 's2', name: 'Second', width: 960, height: 540, triggers: [], layers: [{ id: 'b2', name: 'Base layer', visibleByDefault: true, blocks: [text('t2', 'Second slide')] }] }];
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
// The first slide's own trigger list (the slide's, after its layers).
const names = Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n));
let patched = false;
for (const n of names) {
  const x = await zip.file(n).async('string');
  if (!x.includes('First slide stays')) continue;
  // The slide's own trigLst sits right before its localizedName.
  const k = x.lastIndexOf('<localizedName');
  const head = x.slice(0, k);
  const y = head.endsWith('<trigLst />') ? head.slice(0, -'<trigLst />'.length) + `<trigLst>${FAKE}</trigLst>` + x.slice(k)
    : head.endsWith('</trigLst>') ? head.slice(0, -'</trigLst>'.length) + FAKE + '</trigLst>' + x.slice(k) : null;
  if (!y) continue;
  zip.file(n, y); patched = true;
}
check('the placeholder trigger was put in the saved file', patched);
const path = join(tmpdir(), `fake-${Date.now()}.story`);
writeFileSync(path, await zip.generateAsync({ type: 'nodebuffer' }));
// Close the save report first, so the next report is the open's.
await ed.locator('.story-report .btn-accent').click();
await ed.waitForSelector('.story-report', { state: 'detached' });
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report', { timeout: 60000 }); await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => window.__forgeStore.getState().project);
check('the opened file replaced the course', back.slides.length === 2 && back.slides[0].id !== 's1');
eq('no "go to the next slide on load" trigger comes in', back.slides[0].triggers.filter((t) => t.event === 'onSlideLoad' && t.actions.some((a) => a.type === 'nextSlide')).length, 0);
const pl = await playerPage(browser, back);
await pl.waitForTimeout(800);
check('the first slide stays on screen in the player', await pl.getByText('First slide stays').isVisible());
await browser.close(); finish();
