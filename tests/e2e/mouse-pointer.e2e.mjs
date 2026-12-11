// Mouse pointer block: Insert > Marker > Mouse pointer, the start handle on
// the canvas, the trip and click ring in the player (tied to the timeline,
// so the seekbar moves it both ways), reduced motion, and Save as Storyline.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory, demoProject } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();

// ---- editor --------------------------------------------------------------
const ed = await editorPage(browser);
const cur = () => ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  return st.project.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).find((b) => b.type === 'cursor');
});
await ed.locator('button', { hasText: /^Marker/ }).first().click();
await ed.locator('.menu-item, [role="menuitem"]', { hasText: 'Mouse pointer' }).first().click();
await ed.waitForTimeout(300);
let c = await cur();
eq('Insert > Marker > Mouse pointer adds a 32 px arrow', [c.w, c.h, c.props.style], [32, 32, 'arrow']);
const sel = `[data-block-id="${c.id}"]`;
check('selected, it shows its path and a start handle', (await ed.locator(`${sel} .cur-guide path`).count()) === 1 && (await ed.locator(`${sel} .cur-start`).count()) === 1);
{
  // The handle sits at the start point: fromX, fromY slide px from the block.
  const blk = await ed.locator(`${sel} .cur-block`).boundingBox();
  const h = await ed.locator(`${sel} .cur-start`).boundingBox();
  const k = blk.width / c.w;
  const dx = (h.x + h.width / 2 - blk.x) / k, dy = (h.y + h.height / 2 - blk.y) / k;
  check('the handle is at the start point', Math.abs(dx - c.props.fromX) < 3 && Math.abs(dy - c.props.fromY) < 3, `${dx},${dy}`);
  // Drag it 60 screen px right and 30 up. (Edits within 400 ms of the last
  // one share an undo step, so let the insert settle first.)
  await ed.waitForTimeout(500);
  await ed.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await ed.mouse.down();
  await ed.mouse.move(h.x + h.width / 2 + 30, h.y + h.height / 2 - 10, { steps: 3 });
  await ed.mouse.move(h.x + h.width / 2 + 60, h.y + h.height / 2 - 30, { steps: 3 });
  await ed.mouse.up();
  const after = await cur();
  check('dragging the handle moves the start point, not the block', Math.abs(after.props.fromX - (c.props.fromX + 60 / k)) < 3 && Math.abs(after.props.fromY - (c.props.fromY - 30 / k)) < 3 && after.x === c.x && after.y === c.y, JSON.stringify([after.props.fromX, after.props.fromY, k]));
  await ed.evaluate(() => window.__forgeStore.getState().undo());
  const back = await cur();
  eq('one undo takes the whole drag back', [back.props.fromX, back.props.fromY], [c.props.fromX, c.props.fromY]);
}
await ed.locator(`${sel} .cur-start`).focus();
await ed.keyboard.press('ArrowRight');
await ed.keyboard.press('Shift+ArrowUp');
let c2 = await cur();
eq('arrow keys on the handle nudge the start point', [c2.props.fromX - c.props.fromX, c2.props.fromY - c.props.fromY, c2.x], [1, -10, c.x]);

await ed.getByLabel('Pointer', { exact: true }).selectOption('hand');
await ed.getByLabel('Travel time in seconds').fill('2');
await ed.getByLabel('Click at the end').selectOption('double');
await ed.locator('label', { hasText: 'Play a click sound' }).click();
c2 = await cur();
eq('the properties set the style, time and click', [c2.props.style, c2.props.duration, c2.props.click, c2.props.clickSound], ['hand', 2, 'double', true]);
await ed.getByLabel('Click at the end').selectOption('none');
check('with no click, the ring and sound options go away', (await ed.getByLabel('Click ring color').count()) === 0);
eq('axe: pointer properties', await axeViolations(ed, '.sidebar-right'), []);
eq('axe: the pointer on the canvas', await axeViolations(ed, sel), []);

// ---- Save as Storyline: a picture on a motion path ---------------------------
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
check('the save report says how pointers were saved', (await ed.locator('.story-report').innerText()).includes('mouse pointers were saved as a picture on a straight motion path'));
await ed.locator('.story-report .btn-accent').click();
const out = await JSZip.loadAsync(readFileSync(await dl.path()));
let pic = false, path = false;
for (const n of Object.keys(out.files).filter((x) => /^story\/slides\/[^/]+\.xml$/.test(x))) {
  const sx = await out.file(n).async('string');
  pic = pic || /<pic [^>]*name="Mouse pointer"/.test(sx);
  path = path || /<linePath [^>]*name="Line Motion Path"/.test(sx);
}
check('the pointer is a picture', pic);
check('on a line motion path', path);
await ed.context().close();

// ---- player ----------------------------------------------------------------
const base = f.createBlock('cursor', 0, 0);
const ptr = (id, x, y, props, timing) => ({ ...base, id, name: id, x, y, props: { ...base.props, ...props }, ...(timing ? { timing } : {}) });
const txt = { ...f.createBlock('text', 60, 40), id: 'cap', w: 600, h: 60, props: { ...f.createBlock('text', 0, 0).props, html: '<p>Choose Save from the File menu.</p>' } };
const project = await demoProject((p) => {
  p.player = { ...p.player, seekbar: 'drag' };
  p.slides = [
    { id: 's1', name: 'Timed', width: 1280, height: 720, triggers: [], timeline: { duration: 6, autoAdvance: false },
      layers: [{ id: 'base', name: 'Base', visibleByDefault: true, blocks: [
        txt,
        ptr('m1', 800, 400, { fromX: -400, fromY: 200, duration: 2, bend: 0, click: 'double', clickColor: '#ff0000', clickSound: true }, { start: 1 })
      ] }] },
    { id: 's2', name: 'No timeline', width: 1280, height: 720, triggers: [],
      layers: [{ id: 'base', name: 'Base', visibleByDefault: true, blocks: [
        { ...txt, id: 'cap2' },
        ptr('m2', 600, 300, { fromX: 300, fromY: 0, duration: 0.6, bend: 0, click: 'none' })
      ] }] }
  ];
});
const pg = await playerPage(browser, project);
await pg.waitForTimeout(400);
// Hold the clock and move it by hand.
const seek = async (t) => {
  await pg.evaluate((v) => {
    const el = document.querySelector('.player-seek');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, t);
  await pg.waitForTimeout(120);
};
if (await pg.locator('button[aria-label="Pause"]').count()) await pg.locator('button[aria-label="Pause"]').first().click();
const scale = await pg.evaluate(() => { const b = document.querySelector('[data-block-id="cap"]').getBoundingClientRect(); return b.width / 600; });
// Where the pointer picture is, in slide px from the block's own corner.
const where = () => pg.evaluate((k) => {
  const host = document.querySelector('[data-block-id="m1"]').getBoundingClientRect();
  const g = document.querySelector('[data-block-id="m1"] .cur-glyph').getBoundingClientRect();
  return [Math.round((g.x - host.x) / k), Math.round((g.y - host.y) / k)];
}, scale);
await seek(0.5);
eq('before its start the pointer waits at its start point', await where(), [-400, 200]);
await seek(2);
eq('halfway through its trip it is halfway there', await where(), [-200, 100]);
await seek(3.5);
eq('after the trip it rests on the block', await where(), [0, 0]);
await seek(1.5);
{
  const [x, y] = await where();
  check('dragging the seekbar back moves it back', x < -300 && y > 150, `${x},${y}`);
}
await seek(3.1);
eq('just after it arrives the first click ring shows, in its color', await pg.evaluate(() => { const r = document.querySelectorAll('[data-block-id="m1"] .cur-ring'); return [r.length, r[0] && getComputedStyle(r[0]).borderTopColor]; }), [1, 'rgb(255, 0, 0)']);
await seek(3.4);
eq('a double click shows a second ring a moment later', await pg.evaluate(() => document.querySelectorAll('[data-block-id="m1"] .cur-ring').length), 2);
await seek(4.5);
eq('and the rings are gone afterward', await pg.evaluate(() => document.querySelectorAll('[data-block-id="m1"] .cur-ring').length), 0);
eq('seeking across the arrival does not play the click sound', await pg.evaluate(() => window.__midlineCursorClicks ?? 0), 0);
eq('a screen reader skips the pointer', await pg.evaluate(() => !!document.querySelector('[data-block-id="m1"]').closest('[aria-hidden="true"]') || !!document.querySelector('[data-block-id="m1"] [aria-hidden="true"]')), true);
check('the pointer takes no clicks or focus', await pg.evaluate(() => { const el = document.querySelector('[data-block-id="m1"]'); return el.tabIndex < 0 && !el.querySelector('button, [tabindex="0"]'); }));
eq('the player has no axe violations', await axeViolations(pg, '.player'), []);

// Played, not seeked: the sound fires as the clock passes the arrival.
await seek(2.7);
await pg.locator('button[aria-label="Play"]').first().click();
await pg.waitForTimeout(900);
eq('playing through the arrival clicks twice for a double click', await pg.evaluate(() => window.__midlineCursorClicks ?? 0), 2);
await pg.screenshot({ path: process.env.PTR_SHOT || '/dev/null' }).catch(() => {});

// A slide with no timeline: the pointer runs on its own clock.
await pg.getByRole('button', { name: /next/i }).first().click();
await pg.waitForSelector('[data-block-id="m2"]');
const at2 = () => pg.evaluate((k) => {
  const host = document.querySelector('[data-block-id="m2"]').getBoundingClientRect();
  const g = document.querySelector('[data-block-id="m2"] .cur-glyph').getBoundingClientRect();
  return Math.round((g.x - host.x) / k);
}, scale);
await pg.waitForTimeout(1200);
eq('with no timeline it still makes its trip', await at2(), 0);
await pg.context().close();

// ---- reduced motion: no trip, no ring ---------------------------------------
const rm = await playerPage(browser, project);
await rm.emulateMedia({ reducedMotion: 'reduce' });
await rm.reload();
await rm.waitForSelector('[data-block-id="m1"]');
await rm.waitForTimeout(500);
eq('with reduced motion the pointer is already on the block', await rm.evaluate(() => {
  const host = document.querySelector('[data-block-id="m1"]').getBoundingClientRect();
  const g = document.querySelector('[data-block-id="m1"] .cur-glyph').getBoundingClientRect();
  return [Math.round(g.x - host.x), Math.round(g.y - host.y)];
}), [0, 0]);
await rm.context().close();

await browser.close();
finish();
