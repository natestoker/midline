// "When an object enters the slide" (Storyline's OnEntersSlide): fires when
// a block moves onto the slide's visible area. One already on the slide when
// it starts enters it then, as in Storyline's published player (checked: the
// object on the slide fired at the start, the one moving in as it crossed
// the edge). Saves to Storyline and back.
import { check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';
import { readFileSync } from 'node:fs';

const browser = await launch();
const box = (id, name, x, more = {}) => ({ id, type: 'shape', name, x, y: 60, w: 160, h: 100, props: { kind: 'rectangle', fill: '#336699' }, ...more });
const add = (v) => ({ type: 'adjustVariable', variableId: v, delta: 1 });
const project = {
  id: 'p', title: 'Enters', variables: [{ id: 'a', name: 'OnA', type: 'number', defaultValue: 0 }, { id: 'b', name: 'InB', type: 'number', defaultValue: 0 }],
  slides: [{ id: 's1', name: 'One', width: 960, height: 540, timeline: { duration: 5, autoAdvance: false },
    triggers: [
      { id: 't1', event: 'onEntersSlide', sourceBlockId: 'a', conditions: [], actions: [add('a')] },
      { id: 't2', event: 'onEntersSlide', sourceBlockId: 'b', conditions: [], actions: [add('b')] }
    ],
    layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
      box('a', 'OnStage', 100),
      box('b', 'Mover', -400, { y: 260, motion: { preset: 'line', vector: { x: 900, y: 0 }, start: 2, duration: 1, ease: 'none' } }),
      { id: 'tx', type: 'text', name: 'Shows', x: 400, y: 420, w: 500, h: 60, props: { html: '<p>OnA %OnA% InB %InB%</p>' } }] }] }]
};
const pg = await playerPage(browser, project);
const shows = async () => (await pg.locator('[data-block-id="tx"]').innerText()).trim();
await pg.waitForTimeout(250);
eq('an object already on the slide enters it when the slide starts', await shows(), 'OnA 1 InB 0');
await pg.waitForTimeout(2600);
eq('the object that moves in from off the slide entered it once', await shows(), 'OnA 1 InB 1');

const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const saved = readFileSync(await dl.path());
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Enters.story', mimeType: 'application/octet-stream', buffer: saved });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].triggers.filter((t) => t.event === 'onEntersSlide').length);
eq('both "enters the slide" triggers come back from Storyline', back, 2);
check('ran', true);
await browser.close();
finish();
