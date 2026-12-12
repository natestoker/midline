// 3D model large view: authors open a selected model in a big window to turn
// it, add and pick hotspots and save views; learners can open one too when
// the author allows it, and a hotspot's camera move happens in the window
// they are looking at.
import { axeViolations, check, eq, finish, launch, demoProject, playerPage, editorPage } from './harness.mjs';
import { cubeDataUrl } from './glbCube.mjs';

const browser = await launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const src = cubeDataUrl();
const hotspots = [
  { id: 'h1', title: 'Front face', body: 'The front.', position: [0, 0, 0.58] },
  { id: 'h2', title: 'Right face', body: '', position: [0.58, 0, 0] }
];
const side = { id: 'vSide', name: 'Side', yaw: 90, pitch: 0, zoom: 1 };
const propsOf = (page, bid) => page.evaluate((id) => {
  const st = window.__forgeStore.getState();
  for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === id) return b.props;
}, bid);
const center = (b) => b && { x: b.x + b.width / 2, y: b.y + b.height / 2 };

// ---- Editor
for (const theme of ['dark', 'light']) {
  const page = await editorPage(browser, undefined, theme);
  const id = await page.evaluate(([s, hs, v]) => window.__forgeStore.getState().addBlock('model3d', (b) => {
    Object.assign(b.props, { src: s, format: 'glb', alt: 'Cube', background: '#e9eef2', hotspots: hs, views: [v], startView: { yaw: 20, pitch: 15, zoom: 1 } });
    b.name = 'Pump';
  }), [src, hotspots, side]);
  const blk = page.locator(`.stage-block[data-block-id="${id}"]`);
  await page.waitForSelector(`.stage-block[data-block-id="${id}"] .m3d-pin[data-hotspot-id="h1"]`, { timeout: 10000 });
  await blk.click();
  await page.waitForTimeout(300);
  await blk.getByRole('button', { name: 'Large view', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Large view: Pump' });
  await page.waitForSelector('.m3d-big .m3d-live-host.ready', { timeout: 10000 });
  if (theme === 'light') {
    eq('axe: the large view in the light theme', await axeViolations(page, '.m3d-big'), []);
    await page.context().close();
    continue;
  }
  const big = await dlg.locator('.m3d-big-stage').boundingBox();
  const small = await blk.boundingBox();
  check('Large view opens the selected model in a big window', big && big.width > small.width * 1.4, JSON.stringify({ big, small }));
  check('with a view cube and the hotspot pins', await dlg.locator('.m3d-navcube').isVisible() && (await dlg.locator('.m3d-pin').count()) === 2);
  eq('axe: the large view', await axeViolations(page, '.m3d-big'), []);

  await dlg.getByRole('button', { name: 'Look from the right' }).click();
  await page.waitForTimeout(900);
  await dlg.getByRole('button', { name: 'Use as start view' }).click();
  const sv = (await propsOf(page, id)).startView;
  check('turning it there and pressing Use as start view keeps that view', Math.abs(sv.yaw - 90) < 2 && Math.abs(sv.pitch) < 2, JSON.stringify(sv));
  await dlg.getByRole('button', { name: 'Save view' }).click();
  eq('Save view adds a named view', (await propsOf(page, id)).views.map((v) => v.name), ['Side', 'View 2']);

  await dlg.getByRole('combobox', { name: 'Go to a view' }).selectOption({ label: 'Start view' });
  await page.waitForTimeout(900);
  const h2 = center(await dlg.locator('[data-hotspot-id="h2"]').boundingBox());
  const mid = center(big);
  check('Go to a view turns the model there (the right face now faces us)', h2 && Math.abs(h2.x - mid.x) < 30, JSON.stringify({ h2, mid }));

  await dlg.getByRole('button', { name: '+ Add hotspot' }).click();
  await page.mouse.click(mid.x - 40, mid.y + 30);
  await page.waitForTimeout(300);
  const after = (await propsOf(page, id)).hotspots;
  check('in add mode a click on the model adds a hotspot on its surface', after.length === 3 && Math.abs(after[2].position[0] - 0.5) < 0.12, JSON.stringify(after[2]));
  eq('and picks it for the inspector', await page.evaluate(() => window.__uiStore.getState().m3dHotspotId), after[2].id);
  check('the new pin shows in the big window', (await dlg.locator('.m3d-pin').count()) === 3);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('Escape leaves add mode first', await dlg.isVisible() && (await dlg.getByRole('button', { name: '+ Add hotspot' }).getAttribute('aria-pressed')) === 'false');

  await dlg.getByRole('button', { name: /Edit hotspot 1: Front face/ }).evaluate((el) => el.click());
  eq('clicking a pin picks that hotspot', await page.evaluate(() => window.__uiStore.getState().m3dHotspotId), 'h1');
  await page.keyboard.press('Delete');
  await page.waitForTimeout(150);
  eq('Delete there removes the picked hotspot, not the model', (await propsOf(page, id)).hotspots.map((h) => h.id), ['h2', after[2].id]);
  const xOf = () => page.evaluate((bid) => {
    const st = window.__forgeStore.getState();
    for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === bid) return [b.x, b.y];
  }, id);
  const xy0 = await xOf();
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(100);
  eq('arrow keys in the window do not move the model on the slide', await xOf(), xy0);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape then closes the window', (await page.locator('.m3d-big').count()) === 0);
  check('and the model is still on the slide', (await blk.count()) === 1);
  await page.context().close();
}

// ---- Player
{
  const project = await demoProject((pr, f) => {
    const s = f.createSlide('Large');
    const m = f.createBlock('model3d', 80, 60);
    Object.assign(m.props, {
      src, format: 'glb', alt: 'A red cube', background: '#e9eef2', hotspots, views: [side],
      startView: { yaw: 0, pitch: 0, zoom: 1 }, allowLargeView: true
    });
    m.id = 'mdl';
    s.layers[0].blocks.push(m);
    s.triggers.push({ id: 'th', event: 'onClick', sourceBlockId: 'mdl', hotspotId: 'h1', conditions: [], actions: [{ type: 'model3d', blockId: 'mdl', op: 'goToView', viewId: 'vSide' }] });
    pr.slides.unshift(s);
  });
  const page = await playerPage(browser, project);
  const block = page.locator('[data-block-id="mdl"]');
  await page.waitForSelector('[data-block-id="mdl"] .m3d-pin[data-hotspot-id="h1"]', { timeout: 15000 });
  const inline0 = center(await block.locator('.m3d-pin[data-hotspot-id="h1"]').boundingBox());
  const open = block.getByRole('button', { name: 'Open large view' });
  check('the learner gets an Open large view button', await open.isVisible());
  await open.click();
  const dlg = page.getByRole('dialog', { name: 'A red cube, large view' });
  await page.waitForSelector('.m3d-big [data-hotspot-id="h1"]', { timeout: 15000 });
  await page.waitForTimeout(200);
  const bigBox = await dlg.boundingBox();
  const stage = await block.boundingBox();
  check('it opens the model in a large window', bigBox && bigBox.width > stage.width * 1.3, JSON.stringify({ bigBox, stage }));
  check('focus moves into the window', await page.evaluate(() => Boolean(document.activeElement?.closest('.m3d-big'))));
  eq('axe: the learner large view', await axeViolations(page, '.m3d-big'), []);

  const pin = dlg.locator('[data-hotspot-id="h1"]');
  const before = center(await pin.boundingBox());
  await pin.click();
  check('a hotspot there opens its popup in the large window', await dlg.getByRole('dialog', { name: 'Front face' }).isVisible());
  await page.waitForTimeout(1500);
  const moved = center(await pin.boundingBox());
  check('and its trigger moves the camera of the large view', !moved || Math.abs(moved.x - before.x) > 60, JSON.stringify({ before, moved }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('Escape closes the popup first', (await dlg.getByRole('dialog', { name: 'Front face' }).count()) === 0 && await dlg.isVisible());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('then the large window', (await page.locator('.m3d-big').count()) === 0);
  check('focus goes back to the button', await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Open large view'));
  await page.waitForTimeout(300);
  const inline1 = center(await block.locator('.m3d-pin[data-hotspot-id="h1"]').boundingBox());
  check('the small view now looks where the large one did', !inline1 || Math.abs(inline1.x - inline0.x) > 40, JSON.stringify({ inline0, inline1 }));

  await open.click();
  await page.waitForSelector('.m3d-big', { timeout: 5000 });
  await page.getByRole('button', { name: 'Close large view' }).click();
  check('the close button closes it too', (await page.locator('.m3d-big').count()) === 0);
  await page.context().close();
}

// ---- Off by default
{
  const project = await demoProject((pr, f) => {
    const s = f.createSlide('Small');
    const m = f.createBlock('model3d', 80, 60);
    Object.assign(m.props, { src, format: 'glb', alt: 'Cube', hotspots, showControls: true });
    m.id = 'mdl2';
    s.layers[0].blocks.push(m);
    pr.slides.unshift(s);
  });
  const page = await playerPage(browser, project);
  await page.waitForSelector('[data-block-id="mdl2"] .m3d-pin', { timeout: 15000 });
  check('without the setting there is no large view button', (await page.getByRole('button', { name: 'Open large view' }).count()) === 0
    && await page.getByRole('button', { name: 'Reset view' }).isVisible());
  await page.context().close();
}

await browser.close();
finish();
