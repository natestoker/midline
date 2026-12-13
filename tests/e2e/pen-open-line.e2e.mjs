// The pen editor keeps an open line (Storyline's open freeform) open: no
// closing segment, no fill, and Apply keeps it open.
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const browser = await launch();
const line = {
  id: 'ln', type: 'shape', name: 'Squiggle', x: 100, y: 100, w: 300, h: 150,
  props: { kind: 'rectangle', fill: 'none', stroke: '#336699', strokeWidth: 3, openPath: true,
    nodes: [{ x: 0, y: 100 }, { x: 50, y: 0 }, { x: 100, y: 100 }] }
};
const closed = { ...line, id: 'cl', name: 'Tri', x: 500, props: { ...line.props, openPath: undefined, fill: '#336699' } };
const project = {
  id: 'p', title: 'Pen', variables: [],
  slides: [{ id: 's1', name: 'One', width: 960, height: 540, timeline: { duration: 5, autoAdvance: false }, triggers: [],
    layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [line, closed] }] }]
};
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);

const pathOf = async () => ed.locator('.pen-canvas path').first().evaluate((el) => ({ d: el.getAttribute('d'), fill: getComputedStyle(el).fill }));
await ed.evaluate(() => window.__uiStore.getState().openPenEditor('ln', 'shape'));
await ed.locator('.pen-dialog').waitFor();
let p = await pathOf();
check('an open line is drawn without a closing segment', !/z/i.test(p.d), p.d);
eq('an open line has no fill in the pen editor', p.fill, 'none');
await ed.locator('.pen-dialog .btn-accent', { hasText: 'Apply' }).click();
const after = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props);
eq('Apply keeps it an open line with its three points', [after.openPath, after.nodes.length], [true, 3]);

await ed.evaluate(() => window.__uiStore.getState().openPenEditor('cl', 'shape'));
await ed.locator('.pen-dialog').waitFor();
p = await pathOf();
check('a closed shape is still drawn closed', /z/i.test(p.d), p.d);
await ed.locator('.pen-dialog .btn', { hasText: 'Cancel' }).click();

await browser.close();
finish();
