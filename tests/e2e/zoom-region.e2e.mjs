// Zoom regions: Insert > Marker > Zoom region, the frame on the canvas, and
// the camera in the player (tied to the timeline, panning between regions,
// clicks still landing while zoomed, reduced motion).
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory, demoProject } from './harness.mjs';

const browser = await launch();
const f = await factory();

// ---- editor --------------------------------------------------------------
const ed = await editorPage(browser);
const zr = () => ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  const s = st.project.slides.find((x) => x.id === st.selection.slideId);
  const b = s.layers.flatMap((l) => l.blocks).find((x) => x.type === 'zoomRegion');
  return b && { id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, props: b.props, sw: s.width, sh: s.height };
});
await ed.locator('button', { hasText: /^Marker/ }).first().click();
await ed.locator('.menu-item, [role="menuitem"]', { hasText: 'Zoom region' }).first().click();
await ed.waitForTimeout(300);
let z = await zr();
eq('Insert > Marker > Zoom region adds a region half the slide, in its middle', [z.w, z.h, z.x, z.y], [z.sw / 2, z.sh / 2, z.sw / 4, z.sh / 4]);
check('the canvas shows it as a dashed frame with its start time', (await ed.locator(`[data-block-id="${z.id}"] .zoom-region`).count()) === 1 && (await ed.locator(`[data-block-id="${z.id}"] .zoom-region-tag`).innerText()).includes('Zoom at'));
check('it has a bar on the timeline', (await ed.locator('.timeline, [class*="timeline"]').first().innerText()).includes('Zoom region'));
await ed.getByLabel('Zoom speed in seconds').fill('0.5');
z = await zr();
eq('the zoom speed can be set', z.props.transition, 0.5);
eq('axe: zoom region properties', await axeViolations(ed, '.sidebar-right'), []);
eq('axe: the frame on the canvas', await axeViolations(ed, `[data-block-id="${z.id}"]`), []);

await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
check('Save as Storyline says zoom regions were left out', (await ed.locator('.story-report').innerText()).includes('zoom regions were left out'));
await dl.path();
await ed.context().close();

// ---- player ----------------------------------------------------------------
const zone = (id, x, y, w, h, start, end, transition = 1) => ({ ...f.createBlock('zoomRegion', x, y), id, name: id, x, y, w, h, timing: { start, end }, props: { transition } });
const text = (id, x, y, html) => ({ ...f.createBlock('text', x, y), id, name: id, x, y, w: 300, h: 60, props: { ...f.createBlock('text', 0, 0).props, html } });
const btn = { ...f.createBlock('button', 900, 400), id: 'go', name: 'Go', x: 900, y: 400, w: 160, h: 50 };
const project = await demoProject((p) => {
  p.player = { ...p.player, seekbar: 'drag' };
  p.variables = [];
  p.slides = [{
    id: 's1', name: 'Zoom', width: 1280, height: 720, timeline: { duration: 12, autoAdvance: false },
    triggers: [{ id: 't1', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'hideBlock', blockId: 'tl' }] }],
    layers: [{ id: 'base', name: 'Base', visibleByDefault: true, blocks: [
      text('tl', 40, 40, '<p>Top left</p>'),
      text('mid', 700, 200, '<p>In the region</p>'),
      btn,
      zone('z1', 640, 180, 640, 360, 2, 6),
      zone('z2', 0, 0, 640, 360, 6, 9)
    ] }]
  }];
});
const pg = await playerPage(browser, project);
await pg.waitForTimeout(400);
if (await pg.locator('button[aria-label="Pause"]').count()) await pg.locator('button[aria-label="Pause"]').first().click();
const seek = async (t) => {
  await pg.evaluate((v) => {
    const el = document.querySelector('.player-seek');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, t);
  await pg.waitForTimeout(150);
};
// A block's box in slide px, as the learner sees it inside the stage.
const boxOf = (id) => pg.evaluate((bid) => {
  const stage = document.querySelector('.player-stage').getBoundingClientRect();
  const k = stage.width / 1280;
  const r = document.querySelector(`[data-block-id="${bid}"]`).getBoundingClientRect();
  return [Math.round((r.x - stage.x) / k), Math.round((r.y - stage.y) / k), Math.round(r.width / k), Math.round(r.height / k)];
}, id);
const zoom = () => pg.evaluate(() => document.querySelector('.player-camera').getAttribute('data-zoom'));

await seek(1);
eq('before the region the slide is at full size', [await zoom(), await boxOf('mid')], [null, [700, 200, 300, 60]]);
check('the region itself is not drawn for the learner', (await pg.locator('[data-block-id="z1"]').count()) === 0);
await seek(4);
eq('inside the region the camera is at 2 times', await zoom(), '2.000');
eq('and the region fills the slide', await boxOf('mid'), [120, 40, 600, 120]);
await seek(2.5);
{
  const k = Number(await zoom());
  check('partway through zooming in it is partway there', k > 1.1 && k < 1.9, String(k));
}
await seek(6.5);
{
  const k = Number(await zoom());
  const b = await boxOf('tl');
  check('between two back-to-back regions it pans across, still zoomed', k > 1.95 && b[0] < 0 && b[0] > -1300, `${k} ${b}`);
}
await seek(8);
eq('then it rests on the second region', [await zoom(), await boxOf('tl')], ['2.000', [80, 80, 600, 120]]);
await seek(10);
eq('after the last region the slide is back to full size', [await zoom(), await boxOf('tl')], [null, [40, 40, 300, 60]]);
await seek(4);
{
  // The button is drawn at twice the size; a click where it now sits works.
  const b = await pg.locator('[data-block-id="go"]').boundingBox();
  await pg.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await pg.waitForTimeout(150);
  eq('a button still takes a click while zoomed', await pg.locator('[data-block-id="tl"]').count(), 0);
}
eq('the player has no axe violations while zoomed', await axeViolations(pg, '.player'), []);
await pg.screenshot({ path: process.env.ZOOM_SHOT || '/dev/null' }).catch(() => {});
await pg.context().close();

// ---- reduced motion: a cut, not a move -----------------------------------------
const rm = await playerPage(browser, project);
await rm.emulateMedia({ reducedMotion: 'reduce' });
await rm.reload();
await rm.waitForSelector('.player-seek');
await rm.waitForTimeout(400);
if (await rm.locator('button[aria-label="Pause"]').count()) await rm.locator('button[aria-label="Pause"]').first().click();
await rm.evaluate(() => {
  const el = document.querySelector('.player-seek');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '2.2');
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await rm.waitForTimeout(200);
eq('with reduced motion the zoom cuts straight in', await rm.evaluate(() => document.querySelector('.player-camera').getAttribute('data-zoom')), '2.000');
await rm.context().close();

await browser.close();
finish();
