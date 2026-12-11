// Format painter, copy / paste style, the keyboard shortcuts window, bank
// lock-in-place, the SCORM 2004 edition and the compress quality setting.
import { check, eq, finish, launch, editorPage, axeViolations, demoProject, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const blk = (type, id, x, y, w, h, props = {}) => { const b = f.createBlock(type, x, y); return { ...b, id, name: id, w, h, props: { ...b.props, ...props } }; };

const project = await demoProject((p) => {
  const s0 = p.slides[0];
  s0.layers[0].blocks.push(
    blk('shape', 'srcA', 60, 400, 160, 100, { fill: '#cc2200', borderColor: '#112233', borderWidth: 4 }),
    blk('shape', 'dstB', 300, 400, 160, 100, { fill: '#ffffff', borderWidth: 0 }),
    blk('shape', 'dstC', 540, 400, 160, 100, { fill: '#0000ff', borderWidth: 0 }),
    blk('image', 'pic', 800, 400, 200, 150, { src: '', alt: 'Noise' })
  );
  p.banks = [{ id: 'bk', name: 'Practice', slideIds: p.slides.slice(1, 4).map((s) => s.id), draw: 2, shuffle: true }];
});

const ed = await editorPage(browser, { width: 1900, height: 1000 });
await ed.evaluate(async (json) => {
  const p = JSON.parse(json);
  // A 2400 px noise picture so the Publish dialog offers compression.
  const c = document.createElement('canvas'); c.width = 2400; c.height = 1800;
  const x = c.getContext('2d'); const d = x.createImageData(2400, 1800);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = Math.random() * 255; d.data[i + 1] = Math.random() * 255; d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  p.slides[0].layers[0].blocks.find((b) => b.id === 'pic').props.src = c.toDataURL('image/png');
  window.__forgeStore.getState().setProject(p);
  window.__forgeStore.getState().select({ slideId: p.slides[0].id, blockId: 'srcA' });
}, JSON.stringify(project));
await ed.waitForTimeout(400);
const prop = (id, key) => ed.evaluate(([id, key]) => {
  const st = window.__forgeStore.getState();
  for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === id) return b.props[key];
  return null;
}, [id, key]);

// ---- format painter --------------------------------------------------------
await ed.locator('.ribbon-tab', { hasText: 'Arrange' }).click();
const painter = ed.getByRole('button', { name: 'Format painter' });
await painter.click();
eq('the painter shows as on', await painter.getAttribute('aria-pressed'), 'true');
check('the canvas shows the painting cursor', (await ed.locator('.canvas-wrap.painting').count()) === 1);
await ed.locator('[data-block-id="dstB"]').first().click();
await ed.waitForTimeout(300);
eq('clicking another object gives it the look', [await prop('dstB', 'fill'), await prop('dstB', 'borderColor'), await prop('dstB', 'borderWidth')], ['#cc2200', '#112233', 4]);
eq('the painter puts itself down after one use', await ed.evaluate(() => !!window.__uiStore?.getState?.().painterSourceId), false);
eq('Format painter is off again', await ed.getByRole('button', { name: 'Format painter' }).getAttribute('aria-pressed'), 'false');
await ed.evaluate(() => window.__forgeStore.getState().undo());
eq('undo takes the look back off', await prop('dstB', 'fill'), '#ffffff');

// Esc cancels an armed painter.
await ed.evaluate(() => window.__forgeStore.getState().select({ blockId: 'srcA' }));
await ed.getByRole('button', { name: 'Format painter' }).click();
await ed.keyboard.press('Escape');
await ed.waitForTimeout(100);
eq('Esc puts the painter down', await ed.getByRole('button', { name: 'Format painter' }).getAttribute('aria-pressed'), 'false');

// Copy style and paste style from the keyboard.
await ed.waitForTimeout(600);
await ed.evaluate(() => window.__forgeStore.getState().select({ blockId: 'srcA' }));
await ed.locator('[data-block-id="srcA"]').first().click();
await ed.keyboard.press('Control+Shift+C');
await ed.locator('[data-block-id="dstC"]').first().click();
await ed.keyboard.press('Control+Shift+V');
await ed.waitForTimeout(200);
eq('Ctrl+Shift+C then Ctrl+Shift+V copies the look', await prop('dstC', 'fill'), '#cc2200');
// Codex on #38: objects on a locked layer keep their look.
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides[0].layers[0].locked = true; }));
await ed.evaluate(() => window.__forgeStore.getState().select({ blockId: 'dstB', blockIds: [] }));
await ed.getByRole('button', { name: 'Paste style' }).click().catch(() => {});
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides[0].layers[0].locked = false; }));
eq('paste style leaves an object on a locked layer alone', await prop('dstB', 'fill'), '#ffffff');
check('Paste style is enabled once a look is copied', await ed.getByRole('button', { name: 'Paste style' }).isEnabled());

// ---- keyboard shortcuts window ---------------------------------------------
await ed.evaluate(() => window.__forgeStore.getState().select({ blockId: null }));
await ed.locator('body').press('Shift+?');
const ks = ed.getByRole('dialog', { name: 'Keyboard shortcuts' });
await ks.waitFor();
check('the shortcuts window lists the format painter keys', (await ks.innerText()).includes('Paste that look'));
eq('the shortcuts window has no axe violations', await axeViolations(ed, '[role="dialog"]'), []);
await ed.keyboard.press('Escape');
await ed.waitForTimeout(200);
eq('Esc closes it', await ks.count(), 0);

// ---- bank lock in place ----------------------------------------------------
await ed.evaluate(() => window.__uiStore?.getState?.().setCourseSettings?.('banks'));
if (!(await ed.locator('.cs-banks').count())) {
  await ed.locator('button', { hasText: 'Course' }).first().click().catch(() => {});
}
const lockName = await ed.evaluate(() => { const st = window.__forgeStore.getState(); return st.project.slides.find((s) => s.id === st.project.banks[0].slideIds[1]).name; });
const lock = ed.getByRole('button', { name: `Lock ${lockName} in place` });
await lock.click();
eq('the padlock locks the slide in the bank', await ed.evaluate(() => window.__forgeStore.getState().project.banks[0].locked), [project.slides[2].id]);
eq('and shows as pressed', await lock.getAttribute('aria-pressed'), 'true');
const checked = await ed.evaluate(() => window.__forgeStore.getState().project.banks[0].slideIds.length);
eq('clicking the padlock does not take the slide out of the bank', checked, 3);
eq('the banks section has no axe violations', await axeViolations(ed, '.cs-banks'), []);
await ed.keyboard.press('Escape');
await ed.waitForTimeout(300);

// ---- publish: SCORM 2004 edition and compress quality ----------------------
await ed.locator('button:has-text("Publish")').first().click();
await ed.waitForTimeout(800);
await ed.locator('button', { hasText: 'SCORM 2004' }).first().click();
await ed.locator('#pd-edition').selectOption('3');
eq('3rd edition is saved with the course', await ed.evaluate(() => window.__forgeStore.getState().project.completion?.scorm2004Edition), 3);
await ed.locator('#pd-edition').selectOption('2');
eq('2nd edition is saved with the course', await ed.evaluate(() => window.__forgeStore.getState().project.completion?.scorm2004Edition), 2);
await ed.locator('#pd-edition').selectOption('4');
eq('4th is the default again', await ed.evaluate(() => window.__forgeStore.getState().project.completion?.scorm2004Edition ?? null), null);

const quality = ed.locator('.pd-quality select');
eq('a quality choice shows when something can be compressed', await quality.count(), 1);
await quality.selectOption('small');
eq('the choice is saved with the course', await ed.evaluate(() => window.__forgeStore.getState().project.mediaQuality), 'small');
const warning = ed.locator('.pd-check-row', { hasText: 'Large media file' });
if (await warning.count()) {
  await warning.first().locator('button:has-text("Compress")').click();
  await ed.locator('.pd-check-row.pass', { hasText: 'Compressed' }).first().waitFor({ timeout: 90000 });
  const w = await ed.evaluate(async () => {
    const st = window.__forgeStore.getState();
    const b = st.project.slides[0].layers[0].blocks.find((x) => x.id === 'pic');
    const img = new Image(); img.src = b.props.src; await img.decode();
    return Math.max(img.naturalWidth, img.naturalHeight);
  });
  check('Small shrinks the picture to 1280 px or less', w <= 1280, String(w));
} else {
  check('the big picture is flagged for compression', false);
}
eq('the publish dialog has no axe violations', await axeViolations(ed, '.pd-overlay'), []);

await browser.close();
finish();
