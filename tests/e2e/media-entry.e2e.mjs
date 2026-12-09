// YouTube / Vimeo video, click-to-pause video, numeric entry, oval hotspots
// and the new slide transitions.
import { check, eq, finish, launch, editorPage, axeViolations, playerPage, demoProject, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const blk = (type, id, x, y, w, h, props = {}) => { const b = f.createBlock(type, x, y); return { ...b, id, name: id, w, h, props: { ...b.props, ...props } }; };

// ---- editor --------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  st.addBlock?.('textEntry');
});
// Edits within 400 ms share one undo step; keep the add and the switch apart.
await ed.waitForTimeout(600);
const te = await ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  const s = st.project.slides.find((x) => x.id === st.selection.slideId);
  const all = s.layers.flatMap((l) => l.blocks);
  return all.find((b) => b.type === 'textEntry')?.id ?? null;
});
if (te) {
  await ed.evaluate((id) => window.__forgeStore.getState().select({ blockId: id }), te);
  await ed.locator('.rtab', { hasText: 'Inspect' }).click().catch(() => {});
  await ed.locator('label', { hasText: 'Numbers only' }).locator('input').check();
  const v = await ed.evaluate((id) => window.__forgeStore.getState().project.variables.find((x) => x.name === `txt_${id}_value`), te);
  eq('numbers only turns the field variable into a number', [v.type, v.defaultValue], ['number', 0]);
  check('and hides Multiline', !(await ed.locator('label', { hasText: 'Multiline' }).count()));
  await ed.evaluate(() => window.__forgeStore.getState().undo());
  const v2 = await ed.evaluate((id) => window.__forgeStore.getState().project.variables.find((x) => x.name === `txt_${id}_value`), te);
  eq('undo puts the text variable back', v2.type, 'string');
} else {
  check('a text entry block can be added', false, 'addBlock not found');
}

// ---- player ----------------------------------------------------------------
const project = await demoProject((p) => {
  p.variables = [{ id: 'num', name: 'Amount', type: 'number', defaultValue: 0 }];
  p.slideTransition = 'circle';
  p.slides = [{
    id: 's1', name: 'Media', width: 1280, height: 720, triggers: [
      { id: 'th', event: 'onClick', sourceBlockId: 'oval', conditions: [], actions: [{ type: 'showBlock', blockId: 'flag' }] },
      { id: 't0', event: 'onSlideLoad', conditions: [], actions: [{ type: 'hideBlock', blockId: 'flag' }] }
    ],
    layers: [{ id: 'l1', name: 'Base', visibleByDefault: true, blocks: [
      blk('video', 'yt', 40, 40, 400, 225, { src: 'https://youtu.be/dQw4w9WgXcQ', controls: false, autoplay: false, loop: true }),
      blk('video', 'clip', 480, 40, 320, 180, { src: 'about:blank', controls: false, autoplay: false, loop: false, pauseOnClick: true }),
      blk('textEntry', 'amount', 40, 320, 240, 48, { placeholder: 'Amount', numeric: true, variableId: 'num' }),
      blk('varDisplay', 'show', 300, 300, 240, 100, { reference: 'Amount', label: '', suffix: '', fontSize: 30 }),
      blk('hotspot', 'oval', 600, 300, 300, 200, { shape: 'oval', showHint: false, tooltip: '' }),
      blk('shape', 'flag', 1000, 600, 80, 60)
    ] }]
  }, { id: 's2', name: 'Other', width: 1280, height: 720, triggers: [], layers: [{ id: 'l2', name: 'Base', visibleByDefault: true, blocks: [] }] }];
});
const pg = await playerPage(browser, project);
await pg.waitForTimeout(800);

eq('a YouTube link plays in the privacy-enhanced embed with loop and no controls',
  await pg.locator('[data-block-id="yt"] iframe').getAttribute('src'),
  'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&controls=0&loop=1&playlist=dQw4w9WgXcQ');
check('the frame has a title', (await pg.locator('[data-block-id="yt"] iframe').getAttribute('title')) === 'yt');

// Click to play / pause, with a short generated clip.
await pg.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d');
  const rec = new MediaRecorder(c.captureStream(15), { mimeType: 'video/webm' }); const chunks = [];
  rec.ondataavailable = (e) => chunks.push(e.data); const done = new Promise((r) => { rec.onstop = r; }); rec.start(200);
  const t0 = performance.now(); await new Promise((r) => { const d = () => { x.fillStyle = `hsl(${performance.now() % 360},70%,50%)`; x.fillRect(0, 0, 64, 36); if (performance.now() - t0 < 1500) requestAnimationFrame(d); else r(); }; d(); });
  rec.stop(); await done;
  const v = document.querySelector('[data-block-id="clip"] video'); v.src = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' })); v.muted = true;
  await new Promise((r) => { v.onloadeddata = r; setTimeout(r, 2000); });
});
const clip = pg.locator('[data-block-id="clip"] video');
await clip.click();
await pg.waitForTimeout(250);
eq('clicking the video plays it', await clip.evaluate((v) => v.paused), false);
await clip.click();
await pg.waitForTimeout(100);
eq('clicking again pauses it', await clip.evaluate((v) => v.paused), true);

// Numeric entry.
const field = pg.locator('[data-block-id="amount"] input');
eq('the numeric field asks for a number keypad', await field.getAttribute('inputmode'), 'decimal');
await field.pressSequentially('4a2.5x');
eq('letters are refused', await field.inputValue(), '42.5');
const amount = () => pg.evaluate(() => document.querySelector('[data-block-id="show"]')?.textContent ?? '');
await field.fill('');
await field.pressSequentially('-7');
await pg.waitForTimeout(100);
check('the variable holds the number', (await amount()).includes('-7'), await amount());
eq('axe: numeric field', await axeViolations(pg, '[data-block-id="amount"]'), []);
// Codex on #37: a typed 0 is still there after leaving the slide and coming back.
await field.fill('');
await field.pressSequentially('0');
await pg.locator('[data-nav="next"]').click();
await pg.waitForTimeout(1500);
await pg.locator('[data-nav="back"]').click();
await pg.waitForTimeout(1500);
eq('a typed 0 comes back', await pg.locator('[data-block-id="amount"] input').inputValue(), '0');

// Oval hotspot: a click in the box corner misses, the middle hits.
const box = await pg.locator('[data-block-id="oval"]').boundingBox();
await pg.mouse.click(box.x + 6, box.y + 6);
await pg.waitForTimeout(100);
eq('a click in the corner, outside the oval, does nothing', await pg.locator('[data-block-id="flag"]').isVisible(), false);
await pg.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await pg.waitForTimeout(100);
eq('a click inside the oval runs its trigger', await pg.locator('[data-block-id="flag"]').isVisible(), true);

check('the circle transition finishes and clears its clip', await pg.locator('.player-stage').evaluate((el) => !el.style.clipPath));

await browser.close();
finish();
