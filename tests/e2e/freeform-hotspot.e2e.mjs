// Freeform hotspots: drawn with the pen tool over the slide, and only the
// inside of the outline takes a click.
import { check, eq, finish, launch, editorPage, axeViolations, playerPage, demoProject, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const blk = (type, id, x, y, w, h, props = {}) => { const b = f.createBlock(type, x, y); return { ...b, id, name: id, w, h, props: { ...b.props, ...props } }; };

// ---- editor --------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate(() => window.__forgeStore.getState().addBlock('hotspot'));
await ed.waitForTimeout(600);
const hot = () => ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  const s = st.project.slides.find((x) => x.id === st.selection.slideId);
  return s.layers.flatMap((l) => l.blocks).find((b) => b.type === 'hotspot');
});
const id = (await hot()).id;
await ed.evaluate((i) => window.__forgeStore.getState().select({ blockId: i }), id);
await ed.locator('.rtab', { hasText: 'Inspect' }).click().catch(() => {});
const shape = ed.locator('.sidebar-right select').filter({ has: ed.locator('option[value="freeform"]') });
await shape.selectOption('freeform');
let h = await hot();
eq('Freeform starts as a hexagon, so it works before anything is drawn', [h.props.shape, h.props.nodes.length], ['freeform', 6]);
check('the canvas draws the outline', (await ed.locator(`[data-block-id="${id}"] .hotspot-canvas.freeform path`).count()) === 1);

await ed.getByRole('button', { name: 'Draw the click area (pen)' }).click();
await ed.waitForSelector('.pen-dialog');
eq('the pen tool opens on the click area', await ed.locator('.pen-dialog h2').innerText(), 'Hotspot click area');
check('with the slide behind the drawing', (await ed.locator('.pen-backdrop .slide-preview').count()) === 1);
{
  const wrap = await ed.locator('.pen-wrap').boundingBox();
  const prev = await ed.locator('.pen-backdrop .slide-preview').boundingBox();
  check('zoomed to the hotspot, not squeezed into it', prev.width > wrap.width * 1.5, `${prev.width} vs ${wrap.width}`);
}
eq('and the hexagon to start from', (await ed.locator('.pen-count').innerText()).trim(), '6 points');
await ed.locator('input[aria-label="Number of sides or points"]').fill('3');
await ed.locator('.pen-dialog button', { hasText: 'Polygon' }).click();
eq('the pen dialog has no axe violations', await axeViolations(ed, '.pen-dialog'), []);
await ed.locator('.pen-dialog button', { hasText: 'Apply' }).click();
h = await hot();
eq('Apply saves the new outline on the hotspot', [h.props.shape, h.props.nodes.length], ['freeform', 3]);

await shape.selectOption('rect');
h = await hot();
eq('Rectangle switches the shape off but keeps the outline for later', [h.props.shape ?? null, h.props.nodes.length], [null, 3]);
check('the pen button goes with it', (await ed.getByRole('button', { name: 'Draw the click area (pen)' }).count()) === 0);
await ed.context().close();

// ---- player ----------------------------------------------------------------
// A triangle with its point at the top middle of a 300 by 200 box.
const project = await demoProject((p) => {
  p.slides = [{
    id: 's1', name: 'Hotspot', width: 1280, height: 720, triggers: [
      { id: 'th', event: 'onClick', sourceBlockId: 'tri', conditions: [], actions: [{ type: 'toggleBlock', blockId: 'flag' }] },
      { id: 't0', event: 'onSlideLoad', conditions: [], actions: [{ type: 'hideBlock', blockId: 'flag' }] }
    ],
    layers: [{ id: 'base', name: 'Base', visibleByDefault: true, blocks: [
      blk('text', 'flag', 60, 60, 300, 60, { html: '<p>Found it</p>' }),
      blk('hotspot', 'tri', 500, 300, 300, 200, { shape: 'freeform', showHint: true, tooltip: 'The roof', nodes: [{ x: 50, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] })
    ] }]
  }];
});
const pg = await playerPage(browser, project);
await pg.waitForTimeout(600);
const flag = () => pg.locator('[data-block-id="flag"]').isVisible();
const box = await pg.locator('[data-block-id="tri"]').boundingBox();
await pg.mouse.click(box.x + 8, box.y + 8);
await pg.waitForTimeout(150);
eq('a click in the corner of the box, outside the triangle, does nothing', await flag(), false);
await pg.mouse.click(box.x + box.width - 8, box.y + 8);
await pg.waitForTimeout(150);
eq('nor does the other top corner', await flag(), false);
await pg.mouse.click(box.x + box.width / 2, box.y + box.height * 0.7);
await pg.waitForTimeout(150);
eq('a click inside the triangle runs its trigger', await flag(), true);
await pg.locator('[data-block-id="tri"]').focus();
await pg.keyboard.press('Enter');
await pg.waitForTimeout(150);
eq('Enter on the hotspot works from the keyboard', await flag(), false);
eq('the player has no axe violations', await axeViolations(pg, '.player'), []);
await pg.context().close();

await browser.close();
finish();
