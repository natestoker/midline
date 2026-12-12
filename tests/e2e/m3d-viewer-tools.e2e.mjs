// 3D model viewer tools: Turn the model live on the slide (look round it,
// keep the start view, save views), a view cube with zoom buttons there, in
// the inspector preview and, when the author turns it on, for learners, and
// audio that plays when a learner clicks a hotspot.
import { axeViolations, check, eq, finish, launch, demoProject, playerPage, editorPage } from './harness.mjs';
import { cubeDataUrl } from './glbCube.mjs';

const browser = await launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const src = cubeDataUrl();
const WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
const hotspots = [
  { id: 'h1', title: 'Inlet valve', body: 'Turn it to stop the flow.', position: [0, 0, 0.58], audio: WAV },
  { id: 'h2', title: 'Gauge', body: '', position: [0.58, 0, 0], popup: false, audio: WAV }
];
const propsOf = (page, bid) => page.evaluate((id) => {
  const st = window.__forgeStore.getState();
  for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === id) return b.props;
}, bid);

// ---- Editor: Turn on the slide.
{
  const page = await editorPage(browser);
  const id = await page.evaluate(([s, hs]) => window.__forgeStore.getState().addBlock('model3d', (b) => {
    Object.assign(b.props, { src: s, format: 'glb', alt: 'Cube', background: '#e9eef2', hotspots: hs, startView: { yaw: 20, pitch: 15, zoom: 1 } });
  }), [src, hotspots]);
  const blk = page.locator(`.stage-block[data-block-id="${id}"]`);
  await page.waitForSelector(`.stage-block[data-block-id="${id}"] .m3d-pin[data-hotspot-id="h1"]`, { timeout: 8000 });
  await blk.click();
  await page.waitForTimeout(300);
  await blk.getByRole('button', { name: 'Turn', exact: true }).click();
  await page.waitForSelector(`.stage-block[data-block-id="${id}"] .m3d-live-host.ready`, { timeout: 8000 });
  check('Turn shows the model live on the slide, with a view cube', await blk.locator('.m3d-navcube').isVisible());
  check('and the hint says how', await blk.getByText('Drag to turn, scroll to zoom').isVisible());
  const apart = async (b) => {
    const nav = await b.locator('.m3d-nav').boundingBox();
    const bar = await b.locator('.m3d-edit-bar').boundingBox();
    const blkBox = await b.boundingBox();
    const clear = nav && bar && (nav.y >= bar.y + bar.height || bar.y >= nav.y + nav.height || nav.x >= bar.x + bar.width || bar.x >= nav.x + nav.width);
    return { clear, inside: bar && bar.width <= Math.max(240, blkBox.width) + 1 && Math.abs(bar.x + bar.width - (blkBox.x + blkBox.width)) < 3, nav, bar };
  };
  {
    const a = await apart(blk);
    check('the view cube and the edit bar do not overlap', a.clear, JSON.stringify(a));
  }
  await blk.getByRole('button', { name: 'Look from the right' }).click();
  await page.waitForTimeout(900);
  await blk.getByRole('button', { name: 'Use as start view' }).click();
  const sv = (await propsOf(page, id)).startView;
  check('a cube face turns the model, and Use as start view keeps it', Math.abs(sv.yaw - 90) < 2 && Math.abs(sv.pitch) < 2, JSON.stringify(sv));
  await blk.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(500);
  await blk.getByRole('button', { name: 'Save view' }).click();
  const views = (await propsOf(page, id)).views;
  check('the zoom buttons zoom, and Save view saves what is shown', views.length === 1 && views[0].zoom < 0.95 && views[0].name === 'View 1', JSON.stringify(views));
  eq('axe: the model while turning it', await axeViolations(page, `.stage-block[data-block-id="${id}"]`), []);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  eq('Escape stops turning', await page.evaluate(() => window.__uiStore.getState().m3dTurning), null);
  check('and the slide shows the still again', (await blk.locator('.m3d-live-host').count()) === 0);

  {
    // A small model: the bar wraps to the model's width and still clears the cube.
    const sid = await page.evaluate((s) => window.__forgeStore.getState().addBlock('model3d', (b) => {
      Object.assign(b.props, { src: s, format: 'glb', alt: 'Small cube', hotspots: [] });
      b.w = 260; b.h = 200; b.x = 560; b.y = 40;
    }), src);
    const sb = page.locator(`.stage-block[data-block-id="${sid}"]`);
    await page.waitForSelector(`.stage-block[data-block-id="${sid}"] img.m3d-poster`, { timeout: 8000 });
    await sb.click();
    await page.waitForTimeout(300);
    await sb.getByRole('button', { name: 'Turn', exact: true }).click();
    await page.waitForSelector(`.stage-block[data-block-id="${sid}"] .m3d-navcube`, { timeout: 8000 });
    const a = await apart(sb);
    check('on a small model too, and the bar wraps to the model\'s width (240 px at least)', a.clear && a.inside, JSON.stringify(a));
    await sb.getByRole('button', { name: '+ Add hotspot' }).click();
    await page.waitForTimeout(300);
    const b2 = await apart(sb);
    check('also while adding hotspots', b2.clear, JSON.stringify(b2));
    await page.keyboard.press('Escape');
    await page.evaluate((x) => window.__forgeStore.getState().deleteBlock(x), sid);
    await blk.click();
    await page.waitForTimeout(200);
  }
  const panel = page.locator('.sidebar-right');
  await page.waitForSelector('.model-prop-preview .m3d-navcube', { timeout: 8000 });
  check('the inspector preview has the view cube too', await panel.locator('.model-prop-preview .m3d-navcube').isVisible());
  await panel.getByText('Show a view cube and zoom buttons').click();
  eq('the learner view cube is a setting', (await propsOf(page, id)).showNavCube, true);
  await panel.locator('[data-hotspot-card="h1"] .m3d-hs-head').click();
  await page.waitForTimeout(200);
  check('a hotspot card has an audio setting, and its summary says so',
    await panel.locator('[data-hotspot-card="h1"]').getByText('Audio when clicked').isVisible()
    && /audio/.test(await panel.locator('[data-hotspot-card="h1"] .m3d-hs-sum').innerText()));
  await panel.locator('[data-hotspot-card="h1"]').getByRole('button', { name: 'Remove audio' }).click();
  eq('Remove audio takes it off', (await propsOf(page, id)).hotspots[0].audio, undefined);
  eq('axe: model settings with the preview cube', await axeViolations(page, '.sidebar-right'), []);
  await page.context().close();
}

// ---- Player: the cube, zoom, and hotspot audio.
{
  const project = await demoProject((pr, f) => {
    const s = f.createSlide('Tools');
    const m = f.createBlock('model3d', 80, 60);
    Object.assign(m.props, { src, format: 'glb', alt: 'A red cube', background: '#e9eef2', hotspots,
      startView: { yaw: 20, pitch: 15, zoom: 1 }, allowOrbit: true, allowZoom: true, showNavCube: true });
    s.layers[0].blocks.push(m);
    pr.slides.unshift(s);
  });
  const page = await playerPage(browser, project);
  await page.waitForSelector('.m3d-pin[data-hotspot-id="h1"]', { timeout: 8000 });
  await page.waitForTimeout(400);
  check('learners get the view cube and zoom buttons', await page.locator('.m3d-navcube').isVisible() && await page.getByRole('button', { name: 'Zoom in' }).isVisible());
  const gap = async () => {
    const a = await page.locator('.m3d-pin[data-hotspot-id="h1"]').boundingBox();
    const b = await page.locator('.m3d-pin[data-hotspot-id="h2"]').boundingBox();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const before = await gap();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(700);
  check('Zoom in brings the model closer', (await gap()) > before * 1.15, `${before} -> ${await gap()}`);
  await page.getByRole('button', { name: 'Look from the top' }).click();
  await page.waitForTimeout(1200);
  const t = await page.locator('.m3d-navcube-box').evaluate((el) => el.style.transform);
  check('a face turns the model, and the cube turns with the camera', /rotateX\(-8[0-9]/.test(t), t);

  await page.evaluate(() => {
    window.__snd = [];
    window.Audio = function () { window.__snd.push('new'); this.play = () => { window.__snd.push('play'); return Promise.resolve(); }; this.pause = () => { window.__snd.push('pause'); }; };
  });
  // Seen from the top, the front face is edge-on: reach it by keyboard.
  await page.getByRole('button', { name: 'Look from the front' }).focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  await page.locator('.m3d-pin[data-hotspot-id="h1"]').click();
  await page.waitForTimeout(150);
  eq('clicking a hotspot plays its audio', await page.evaluate(() => window.__snd), ['new', 'play']);
  await page.locator('.m3d-popup-close').click();
  await page.waitForTimeout(150);
  eq('closing its popup stops it', await page.evaluate(() => window.__snd), ['new', 'play', 'pause']);
  await page.getByRole('button', { name: 'Look from the right' }).focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);
  await page.locator('.m3d-pin[data-hotspot-id="h2"]').click();
  await page.waitForTimeout(300);
  eq('a hotspot with no popup plays its audio to the end', await page.evaluate(() => window.__snd), ['new', 'play', 'pause', 'new', 'play']);
  eq('axe: player with the view cube', await axeViolations(page, '.m3d-block'), []);
  await page.context().close();
}

await browser.close();
finish();
