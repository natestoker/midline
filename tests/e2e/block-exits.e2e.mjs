// "When an object's timeline ends" (Storyline's OnEnd on an object): fires
// when the object's bar ends, or with the slide for one that stays to the
// end. Checked against Storyline's published player: 2 s and 5 s.
import { check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const browser = await launch();
const box = (id, name, x, timing) => ({ id, type: 'shape', name, x, y: 60, w: 200, h: 100, timing, props: { kind: 'rectangle', fill: '#336699' } });
const set = (v) => ({ type: 'setVariable', variableId: v, value: true });
const project = {
  id: 'p', title: 'Exits', variables: [{ id: 'x', name: 'Ax', type: 'boolean', defaultValue: false }, { id: 'y', name: 'By', type: 'boolean', defaultValue: false }],
  slides: [{ id: 's1', name: 'One', width: 960, height: 540, timeline: { duration: 5, autoAdvance: false },
    triggers: [
      { id: 't1', event: 'onBlockExits', sourceBlockId: 'a', conditions: [], actions: [set('x')] },
      { id: 't2', event: 'onBlockExits', sourceBlockId: 'b', conditions: [], actions: [set('y')] }
    ],
    layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
      box('a', 'Short', 40, { start: 0, end: 2.5 }), box('b', 'Long', 400, { start: 0 }),
      { id: 'tx', type: 'text', name: 'Shows', x: 40, y: 300, w: 600, h: 60, props: { html: '<p>Ax %Ax% By %By%</p>' } }] }] }]
};
const pg = await playerPage(browser, project);
const shows = async () => (await pg.locator('[data-block-id="tx"]').innerText()).trim();
await pg.waitForTimeout(100);
eq('nothing has ended at the start', await shows(), 'Ax false By false');
await pg.waitForTimeout(2600);
eq('the short object\'s trigger fires when its bar ends', await shows(), 'Ax true By false');
await pg.waitForTimeout(2800);
eq('the object that stays to the end fires with the slide\'s end', await shows(), 'Ax true By true');

// Save as Storyline and open it again: the trigger comes back.
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await dl.path();
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(file);
await ed.locator('.story-report').waitFor();
const rep = await ed.locator('.story-report').innerText();
check('the import reports no switched-off timeline trigger', !/timeline ends.*switched off/i.test(rep), rep.slice(0, 400));
await ed.locator('.story-report .btn-accent').click();
const trigs = await ed.evaluate(() => {
  const s = window.__forgeStore.getState().project.slides[0];
  const name = (id) => s.layers.flatMap((l) => l.blocks).find((b) => b.id === id)?.name;
  return s.triggers.filter((t) => t.event === 'onBlockExits').map((t) => name(t.sourceBlockId)).sort();
});
eq('both "timeline ends" triggers come back on their objects', trigs, ['Long', 'Short']);
await browser.close();
finish();
