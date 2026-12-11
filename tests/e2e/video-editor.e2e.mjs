// The video editor: trim, crop, volume, brightness and contrast, kept
// beside the file and honored by the canvas and the player.
import { axeViolations, check, eq, finish, launch, editorPage, playerPage, factory } from './harness.mjs';

// 4 seconds, 160 by 90, left half red and right half blue, with a tone.
const CLIP = 'data:video/webm;base64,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';

const browser = await launch();
const f = await factory();
const video = (id, props, extra = {}) => {
  const b = { ...f.createBlock('video', 100, 100), id, name: id, w: 320, h: 180, ...extra };
  b.props = { ...b.props, src: CLIP, controls: true, autoplay: false, loop: false, ...props };
  return b;
};
const slide = (id, blocks, timeline) => ({ id, name: id, width: 960, height: 540, triggers: [], ...(timeline ? { timeline } : {}), layers: [{ id: `${id}_base`, name: 'Base layer', visibleByDefault: true, blocks }] });
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  p.slides = [slide('s1', [video('clip', {})]), slide('s2', [video('tube', { src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })])];
  return p;
};
const near = (a, b, tol = 0.3) => Math.abs(a - b) <= tol;

// ---- the editor ------------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: 'clip', blockIds: [] }); }, make());
await ed.waitForTimeout(500);
const block = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0]);
const past = () => ed.evaluate(() => window.__forgeStore.getState().past.length);
const dialog = ed.getByRole('dialog');
const status = () => dialog.locator('.ai-status').innerText();
const openBtn = ed.locator('.sidebar-right').getByRole('button', { name: 'Edit video' });
await openBtn.scrollIntoViewIfNeeded();
await openBtn.click();
await dialog.getByRole('button', { name: 'Save' }).waitFor();
check('the editor opens on the selected video and says how long it is', (await status()).startsWith('The file is 4.0 s long. All of it plays, as filmed.'), await status());
check('Reset waits for a change', await dialog.getByRole('button', { name: 'Reset' }).isDisabled());
eq('the video editor passes axe', await axeViolations(ed, '[role="dialog"]'), []);

await dialog.getByLabel('Start (s)').fill('1');
await dialog.getByLabel('End (s)').fill('3');
check('trimming says how much learners see', (await status()).includes('Learners see 2.0 s of it'), await status());
await dialog.getByLabel('Position in the video').fill('2.5');
await ed.waitForTimeout(300);
await dialog.getByRole('button', { name: 'End here' }).click();
eq('End here takes the frame on screen', await dialog.getByLabel('End (s)').inputValue(), '2.5');
await dialog.getByLabel('Start (s)').fill('9');
eq('the start can never pass the end', await dialog.getByLabel('Start (s)').inputValue(), '2.4');
await dialog.getByLabel('Start (s)').fill('1');

await dialog.getByLabel('Left').fill('50');
check('a crop says how much of the picture goes', (await status()).includes('50% of the picture cropped away') && (await status()).includes('Saving fits the height'), await status());
eq('the kept part is outlined on the preview', await dialog.locator('.video-edit-keep').evaluate((e) => [e.style.left, e.style.right]), ['50%', '0%']);
await dialog.getByLabel('Right', { exact: true }).fill('80');
eq('two sides together can never cut everything', await dialog.getByLabel('Right', { exact: true }).inputValue(), '40');
await dialog.getByLabel('Right', { exact: true }).fill('0');
await dialog.getByLabel('Volume').fill('40');
await dialog.getByLabel('Brightness').fill('120');
await dialog.getByLabel('Contrast').fill('90');
const preview = dialog.locator('video');
eq('the preview shows the look and plays at the chosen volume', await preview.evaluate((v) => [v.style.filter, v.volume]), ['brightness(120%) contrast(90%)', 0.4]);
await dialog.getByRole('button', { name: 'Play' }).click();
await ed.waitForTimeout(400);
check('Play starts at the trim start', await preview.evaluate((v) => !v.paused && v.currentTime >= 1 && v.currentTime < 2));
await ed.waitForTimeout(1700);
check('and stops at the trim end', await preview.evaluate((v) => v.paused && Math.abs(v.currentTime - 2.5) < 0.3), String(await preview.evaluate((v) => v.currentTime)));
eq('the edited editor passes axe', await axeViolations(ed, '[role="dialog"]'), []);
await dialog.getByRole('button', { name: 'Save' }).click();
await dialog.waitFor({ state: 'detached' });
const saved = await block();
eq('Save keeps the edits beside the file', [saved.props.src === CLIP, saved.props.trimStart, saved.props.trimEnd, saved.props.volume, saved.props.brightness, saved.props.contrast, saved.props.crop.l, saved.props.crop.r],
  [true, 1, 2.5, 0.4, 120, 90, 0.5, 0]);
check('the file shape is remembered with the crop', near(saved.props.crop.ar, 160 / 90, 0.01), String(saved.props.crop.ar));
eq('the video takes the cropped shape on the slide: same width, new height', [saved.w, saved.h], [320, 360]);
eq('one undo step', await past(), 1);
await ed.waitForTimeout(500);
const onCanvas = await ed.evaluate(() => {
  const v = document.querySelector('.canvas-stage [data-block-id="clip"] video, [data-block-id="clip"] video');
  const win = v.parentElement.getBoundingClientRect(), r = v.getBoundingClientRect(), box = v.parentElement.parentElement.getBoundingClientRect();
  return { t: v.currentTime, filter: v.style.filter, wide: r.width / win.width, right: r.right - win.right, fills: [win.width / box.width, win.height / box.height] };
});
check('the canvas shows the frame the video starts on', near(onCanvas.t, 1, 0.1), JSON.stringify(onCanvas));
check('the canvas shows the look', onCanvas.filter === 'brightness(120%) contrast(90%)');
check('the canvas shows only the kept half, filling the block', near(onCanvas.wide, 2, 0.02) && near(onCanvas.right, 0, 1) && near(onCanvas.fills[0], 1, 0.02) && near(onCanvas.fills[1], 1, 0.02), JSON.stringify(onCanvas));
check('the panel says the video has edits', (await ed.locator('.sidebar-right').innerText()).includes('This video has edits'));

await openBtn.scrollIntoViewIfNeeded();
await openBtn.click();
await dialog.getByRole('button', { name: 'Save' }).waitFor();
eq('opening it again shows the saved edits', [await dialog.getByLabel('Start (s)').inputValue(), await dialog.getByLabel('End (s)').inputValue(), await dialog.getByLabel('Left').inputValue(), await dialog.getByLabel('Volume').inputValue()], ['1', '2.5', '50', '40']);
await dialog.getByRole('button', { name: 'Reset' }).click();
check('Reset goes back to the whole video', (await status()).includes('All of it plays, as filmed.'));
await dialog.getByRole('button', { name: 'Save' }).click();
await dialog.waitFor({ state: 'detached' });
const reset = await block();
eq('saving after Reset clears every edit and the shape goes back', [reset.props.trimStart, reset.props.trimEnd, reset.props.volume, reset.props.brightness, reset.props.contrast, reset.props.crop, reset.h].map((x) => x ?? null), [null, null, null, null, null, null, 180]);
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(200);
eq('Undo brings the edits back', [(await block()).props.trimStart, (await block()).h], [1, 360]);

// A YouTube video can't be edited here.
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's2', layerId: 's2_base', blockId: 'tube', blockIds: [] }));
await ed.waitForTimeout(300);
eq('a YouTube video has no Edit video button', await ed.locator('.sidebar-right').getByRole('button', { name: 'Edit video' }).count(), 0);
await ed.keyboard.press('Control+k'); await ed.keyboard.type('edit the selected video'); await ed.waitForTimeout(200); await ed.keyboard.press('Enter');
await dialog.waitFor();
check('command search opens it, and a YouTube video says why it cannot be edited', (await dialog.innerText()).includes("can't be trimmed or cropped here"));
await dialog.getByRole('button', { name: 'Close' }).last().click();
await ed.context().close();

// ---- light theme ----------------------------------------------------------------
const light = await editorPage(browser, undefined, 'light');
await light.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: 'clip', blockIds: [] }); }, make());
await light.waitForTimeout(400);
await light.keyboard.press('Control+k'); await light.keyboard.type('edit the selected video'); await light.waitForTimeout(200); await light.keyboard.press('Enter');
await light.getByRole('dialog').getByRole('button', { name: 'Save' }).waitFor();
await light.getByRole('dialog').getByLabel('Top').fill('20');
eq('light: the video editor passes axe', await axeViolations(light, '[role="dialog"]'), []);
await light.context().close();

// ---- the player -------------------------------------------------------------------
const edits = { trimStart: 1, trimEnd: 2.5, volume: 0.4, brightness: 120, contrast: 90, crop: { l: 0.5, t: 0, r: 0, b: 0, ar: 160 / 90 } };
const course = f.createDemoProject();
course.banks = [];
course.variables = [];
course.slides = [
  slide('p1', [video('clip', edits, { h: 360 }), video('plain', {}, { x: 500, w: 320, h: 180 })]),
  slide('p2', [video('looped', { trimStart: 1, trimEnd: 1.6, loop: true, controls: false })]),
  slide('p3', [video('timed', { trimStart: 2, controls: false }, { timing: { start: 0.5 } })], { duration: 4, autoAdvance: false })
];
const pg = await playerPage(browser, course);
await pg.waitForTimeout(600);
await pg.evaluate(() => { window.__ended = []; document.addEventListener('ended', (e) => window.__ended.push(e.target.closest('[data-block-id]')?.dataset.blockId), true); });
const clip = pg.locator('[data-block-id="clip"] video');
const state = (loc) => loc.evaluate((v) => ({ t: v.currentTime, paused: v.paused, volume: v.volume, filter: v.style.filter }));
const first = await state(clip);
check('the player waits on the frame the video starts on', near(first.t, 1, 0.1), JSON.stringify(first));
check('the player plays it at its own volume, with its look', near(first.volume, 0.4, 0.001) && first.filter === 'brightness(120%) contrast(90%)', JSON.stringify(first));
eq('an unedited video beside it is untouched', await state(pg.locator('[data-block-id="plain"] video')), { t: 0, paused: true, volume: 1, filter: '' });
const shown = await clip.evaluate((v) => { const win = v.parentElement.getBoundingClientRect(), r = v.getBoundingClientRect(); return { wide: r.width / win.width, right: r.right - win.right, shape: win.width / win.height }; });
check('the player shows only the kept half', near(shown.wide, 2, 0.02) && near(shown.right, 0, 1) && near(shown.shape, 80 / 90, 0.02), JSON.stringify(shown));
await clip.evaluate((v) => v.play());
await pg.waitForTimeout(500);
check('it plays from the trim start', await clip.evaluate((v) => !v.paused && v.currentTime > 1 && v.currentTime < 2));
await pg.waitForTimeout(1500);
const stopped = await state(clip);
check('it stops at the trim end', stopped.paused && near(stopped.t, 2.5, 0.35), JSON.stringify(stopped));
eq('and the course hears that it finished, once', await pg.evaluate(() => window.__ended), ['clip']);
await clip.evaluate((v) => v.play());
await pg.waitForTimeout(400);
check('playing again starts over from the trim start', await clip.evaluate((v) => !v.paused && v.currentTime >= 1 && v.currentTime < 1.9), String(await clip.evaluate((v) => v.currentTime)));
await clip.evaluate((v) => { v.pause(); v.currentTime = 0.2; });
await pg.waitForTimeout(400);
check('dragging the bar before the trim start snaps back to it', near(await clip.evaluate((v) => v.currentTime), 1, 0.15), String(await clip.evaluate((v) => v.currentTime)));

// A trimmed loop repeats only the kept part.
await pg.locator('button:has-text("Next")').first().click();
await pg.waitForTimeout(600);
const looped = pg.locator('[data-block-id="looped"] video');
await looped.evaluate((v) => { v.muted = true; return v.play(); });
const seen = [];
for (let i = 0; i < 8; i++) { await pg.waitForTimeout(250); seen.push(await looped.evaluate((v) => v.currentTime)); }
check('a trimmed loop keeps playing inside its trim', seen.every((t) => t >= 0.95 && t <= 2) && await looped.evaluate((v) => !v.paused) && seen.some((t, i) => i > 0 && t < seen[i - 1]), JSON.stringify(seen));

// On the timeline, the slide's clock starts it at the trim start.
await pg.locator('button:has-text("Next")').first().click();
await pg.waitForTimeout(1500);
const timed = await state(pg.locator('[data-block-id="timed"] video'));
check('a timed video starts from its trim start when its bar begins', !timed.paused && timed.t > 2.4 && timed.t < 3.6, JSON.stringify(timed));
await pg.context().close();

await finish(browser);
