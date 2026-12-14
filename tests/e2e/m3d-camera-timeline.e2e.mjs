// 3D camera control without the Triggers tab. Each saved view has "Make a
// button": a button named after the view, wired to move the camera there.
// "+ Add camera move" puts a move on the slide timeline: a row in the
// inspector, a mark on the model's timeline row that drags to retime it, and
// the slide's still follows the playhead. In the player the camera follows
// the slide clock, and a made button moves it. The inspector passes axe.
import { axeViolations, check, eq, finish, launch, demoProject, playerPage, editorPage } from './harness.mjs';
import { cubeDataUrl } from './glbCube.mjs';

const browser = await launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const src = cubeDataUrl();
const side = { id: 'vSide', name: 'Side view', yaw: 90, pitch: 0, zoom: 1 };
const top = { id: 'vTop', name: 'Top view', yaw: 0, pitch: 80, zoom: 1 };

const propsOf = (page, id) => page.evaluate((bid) => {
  const st = window.__forgeStore.getState();
  for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === bid) return b.props;
  return null;
}, id);

// ---- Editor
{
  const page = await editorPage(browser);
  const id = await page.evaluate(([s, views]) => {
    const st = window.__forgeStore.getState();
    return st.addBlock('model3d', (b) => {
      Object.assign(b.props, { src: s, format: 'glb', alt: 'Cube', background: '#e9eef2', views,
        hotspots: [{ id: 'hf', title: 'Front', body: '', position: [0, 0, 0.58] }] });
    });
  }, [src, [side, top]]);
  await page.waitForSelector('.stage-block img.m3d-poster', { timeout: 8000 });
  await page.locator(`.stage-block[data-block-id="${id}"]`).click();
  await page.waitForTimeout(300);
  const panel = page.locator('.sidebar-right');

  // Make a button for a saved view.
  await panel.getByRole('button', { name: 'Make a button for Side view' }).click();
  await page.waitForTimeout(300);
  const made = await page.evaluate((mid) => {
    const st = window.__forgeStore.getState();
    const slide = st.project.slides.find((s) => s.id === st.selection.slideId);
    const btn = slide.layers.flatMap((l) => l.blocks).find((b) => b.id === st.selection.blockId);
    const trig = slide.triggers.find((t) => t.sourceBlockId === btn?.id);
    return { type: btn?.type, label: btn?.props.label, below: btn && btn.y > 0, action: trig && { event: trig.event, ...trig.actions[0] }, model: mid };
  }, id);
  eq('Make a button adds a button named after the view and selects it', [made.type, made.label], ['button', 'Side view']);
  eq('its click moves the model\'s camera to that view', made.action, { event: 'onClick', type: 'model3d', blockId: id, op: 'goToView', viewId: 'vSide' });

  // Back to the model: add a camera move.
  await page.locator(`.stage-block[data-block-id="${id}"]`).click();
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__uiStore.getState().setScrubT(null));
  await panel.getByRole('button', { name: '+ Add camera move' }).click();
  await page.waitForTimeout(200);
  let p = await propsOf(page, id);
  eq('+ Add camera move adds a move to the first saved view', p.cameraMoves?.map((m) => [m.at, m.viewId, m.duration]), [[1, 'vSide', 1.5]]);
  const moveId = p.cameraMoves[0].id;
  check('the move shows as a row in the inspector', await panel.locator(`[data-camera-move="${moveId}"]`).isVisible());
  await panel.getByRole('spinbutton', { name: 'Camera move 1 starts at (seconds)' }).fill('2');
  await panel.getByRole('spinbutton', { name: 'Camera move 1 starts at (seconds)' }).press('Tab');
  await page.waitForTimeout(200);
  p = await propsOf(page, id);
  eq('the start time is typed in the row', p.cameraMoves[0].at, 2);

  // Its mark on the timeline, dragged later by a second.
  const mark = page.locator(`.timeline-panel .tl-cam-move[data-camera-move="${moveId}"]`);
  check('the move shows as a mark on the model\'s timeline row', await mark.isVisible());
  const track = await page.locator('.timeline-grid-scroll-content').first().boundingBox();
  const dur = await page.evaluate(() => {
    const st = window.__forgeStore.getState();
    return st.project.slides.find((s) => s.id === st.selection.slideId).timeline?.duration ?? 0;
  });
  const mb = await mark.boundingBox();
  const pxPerSec = track.width / dur;
  check('the mark sits at its time', Math.abs(mb.x - (track.x + pxPerSec * 2)) < pxPerSec * 0.3 + 6, JSON.stringify({ mb, track, dur }));
  await page.mouse.move(mb.x + 3, mb.y + mb.height / 2);
  await page.mouse.down();
  await page.mouse.move(mb.x + 3 + pxPerSec, mb.y + mb.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  p = await propsOf(page, id);
  check('dragging the mark retimes the move', Math.abs(p.cameraMoves[0].at - 3) < 0.25, p.cameraMoves[0].at);

  // The still follows the playhead: past the move it shows the side view.
  const still = page.locator(`.stage-block[data-block-id="${id}"] img.m3d-poster`);
  const pinAt = async () => page.locator(`.stage-block[data-block-id="${id}"] .m3d-pin[data-hotspot-id="hf"]`).boundingBox();
  const before = await still.getAttribute('src');
  const pinBefore = await pinAt();
  await page.evaluate(() => window.__uiStore.getState().setScrubT(9));
  await page.waitForFunction(([bid, old]) => document.querySelector(`.stage-block[data-block-id="${bid}"] img.m3d-poster`)?.getAttribute('src') !== old, [id, before], { timeout: 5000 }).catch(() => {});
  check('with the playhead past the move, the still shows the new view', (await still.getAttribute('src')) !== before);
  const pinAfter = await pinAt();
  check('and the hotspot pin moves with the camera', !pinAfter || !pinBefore || Math.abs(pinAfter.x - pinBefore.x) > 10, JSON.stringify({ pinBefore, pinAfter }));
  await page.evaluate(() => window.__uiStore.getState().setScrubT(null));

  // The x on its row deletes the move and its mark.
  eq('axe: 3D model inspector with camera moves, dark', await axeViolations(page, '.sidebar-right'), []);
  await panel.getByRole('button', { name: 'Delete camera move 1' }).click();
  await page.waitForTimeout(200);
  p = await propsOf(page, id);
  eq('the x deletes the move', p.cameraMoves, undefined);
  eq('and its mark leaves the timeline', await page.locator('.timeline-panel .tl-cam-move').count(), 0);
  await page.context().close();
}

// ---- Player: the camera follows the slide clock; a made button moves it.
{
  const project = await demoProject((pr, f) => {
    const s = f.createSlide('Camera');
    s.timeline = { duration: 6, autoAdvance: false };
    const m = f.createBlock('model3d', 80, 60);
    Object.assign(m.props, {
      src, format: 'glb', alt: 'A red cube', background: '#e9eef2', views: [side, top], startView: { yaw: 0, pitch: 0, zoom: 1 },
      hotspots: [{ id: 'hf', title: 'Front face', body: '', position: [0, 0, 0.58] }],
      cameraMoves: [{ id: 'cm1', at: 3, viewId: 'vSide', duration: 0.6 }]
    });
    m.id = 'mdl';
    const b = Object.assign(f.createBlock('button', 700, 400), { id: 'btnTop' });
    b.props.label = 'Top view';
    s.layers[0].blocks.push(m, b);
    s.triggers.push({ id: 'tb', event: 'onClick', sourceBlockId: 'btnTop', conditions: [], actions: [{ type: 'model3d', blockId: 'mdl', op: 'goToView', viewId: 'vTop' }] });
    pr.slides.unshift(s);
  });
  // The start check times from before the page loads: the slide's timeline
  // starts while playerPage is still returning, so timing from after it lets a
  // late check through on a slow machine, when the move has already begun.
  const tLoad = Date.now();
  const page = await playerPage(browser, project);
  const t0 = Date.now();
  const pin = page.locator('.m3d-pin[data-hotspot-id="hf"]');
  await page.waitForSelector('.m3d-pin[data-hotspot-id="hf"]', { timeout: 15000 });
  await page.waitForTimeout(150);
  const stage = await page.locator('[data-block-id="mdl"]').boundingBox();
  const midX = stage.x + stage.width / 2;
  // On a slow machine the model can finish loading after the move (at 3 s)
  // has already played; the camera then goes straight to the side view, so
  // the start can only be checked when the model was ready in time.
  if (Date.now() - tLoad < 2500) {
    const at0 = await pin.boundingBox();
    check('at the start the front face looks at the learner', at0 && Math.abs(at0.x + at0.width / 2 - midX) < stage.width * 0.1, JSON.stringify({ at0, stage }));
  } else {
    console.log('note: the model loaded after the camera move, so the start view was not checked');
  }
  await page.waitForTimeout(Math.max(0, 4500 - (Date.now() - t0)));
  const at1 = await pin.boundingBox();
  check('after the camera move on the timeline the front face has turned to one side', !at1 || Math.abs(at1.x + at1.width / 2 - midX) > 40, JSON.stringify({ at1, stage }));

  await page.locator('[data-block-id="btnTop"]').click();
  await page.waitForTimeout(1400);
  const at2 = await pin.boundingBox();
  check('the button moves the camera to its view (from above, the front face sits low)', at2 && at2.y + at2.height / 2 > stage.y + stage.height * 0.55, JSON.stringify({ at2, stage }));
  await page.context().close();
}

await browser.close();
finish();
