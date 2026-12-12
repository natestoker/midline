// 3D model hotspots, the author's way: select the model, press "+ Add
// hotspot" on it, click the model on the slide and the pin shows at once;
// name it, give it popup text and an action from its card in the inspector,
// drag the pin to move it, Delete removes it (with its trigger). The ribbon's
// Hotspot button with a model selected adds a pin, not a flat box. In the
// player, the hotspot's action runs and a hotspot with its popup off shows
// none. The inspector passes axe in both themes.
import { BASE, axeViolations, check, eq, finish, launch, demoProject, playerPage, editorPage } from './harness.mjs';
import { cubeDataUrl } from './glbCube.mjs';

const browser = await launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const src = cubeDataUrl();
void BASE;

const hotspotsOf = (page, id) => page.evaluate((bid) => {
  const st = window.__forgeStore.getState();
  for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === bid) return b.props.hotspots;
  return null;
}, id);
const triggersFor = (page, id) => page.evaluate((bid) => {
  const st = window.__forgeStore.getState();
  return st.project.slides.flatMap((s) => s.triggers).filter((t) => t.sourceBlockId === bid);
}, id);

async function modelOnSlide(page) {
  const id = await page.evaluate((s) => {
    const st = window.__forgeStore.getState();
    const bid = st.addBlock('model3d', (b) => { b.props.src = s; b.props.format = 'glb'; b.props.alt = 'Cube'; b.props.background = '#e9eef2'; });
    // A layer for a hotspot to show.
    st.mutate((p) => { p.slides.find((x) => x.id === st.selection.slideId).layers.push({ id: 'lyDetail', name: 'Valve detail', blocks: [], visible: false }); });
    return bid;
  }, src);
  await page.waitForSelector('.stage-block img.m3d-poster', { timeout: 8000 });
  await page.locator(`.stage-block[data-block-id="${id}"]`).click();
  await page.waitForTimeout(300);
  return id;
}

// ---- Editor (dark)
{
  const page = await editorPage(browser);
  const id = await modelOnSlide(page);
  const block = page.locator(`.stage-block[data-block-id="${id}"]`);

  // The tool sits on the selected model itself.
  const add = block.getByRole('button', { name: '+ Add hotspot' });
  check('the selected model shows an Add hotspot button on the slide', await add.isVisible());
  await add.click();
  check('add mode says what to do', await block.getByText('Click the model to add a hotspot').isVisible());
  eq('add mode is pressed', await block.getByRole('button', { name: 'Done' }).getAttribute('aria-pressed'), 'true');

  // Click the model: a pin shows straight away, then lands on the surface.
  const bb = await block.boundingBox();
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.waitForTimeout(60);
  check('a pin shows right away where the author clicked', (await block.locator('.m3d-pin').count()) >= 1);
  await page.waitForFunction((bid) => {
    const st = window.__forgeStore.getState();
    for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === bid) return b.props.hotspots.length === 1;
    return false;
  }, id, { timeout: 4000 });
  let hs = await hotspotsOf(page, id);
  check('the hotspot sits on the model surface', Math.hypot(...hs[0].position) > 0.3, JSON.stringify(hs[0].position));

  // Still in add mode: a second click adds a second pin.
  await page.mouse.click(bb.x + bb.width * 0.56, bb.y + bb.height * 0.6);
  await page.waitForTimeout(500);
  hs = await hotspotsOf(page, id);
  eq('add mode stays on for more pins', hs.length, 2);

  // A click off the model drops nothing and says why.
  await page.mouse.click(bb.x + 6, bb.y + bb.height - 6);
  await page.waitForTimeout(500);
  eq('a click beside the model adds nothing', (await hotspotsOf(page, id)).length, 2);
  check('and says to click the model itself', await block.getByRole('status').isVisible());

  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('Escape ends add mode', await block.getByRole('button', { name: '+ Add hotspot' }).isVisible());

  // The newest hotspot is open in the inspector: name, popup text, action.
  const card = page.locator(`[data-hotspot-card="${hs[1].id}"]`);
  check('the new hotspot opens in the inspector', await card.getByLabel('Hotspot name').isVisible());
  await card.getByLabel('Hotspot name').fill('Inlet valve');
  await card.locator('textarea').fill('Turn it to open the line.');
  await card.getByLabel('Add an action').selectOption('showLayer');
  await card.getByLabel('Action target').selectOption('lyDetail');
  await page.waitForTimeout(200);
  hs = await hotspotsOf(page, id);
  eq('the name is saved', hs[1].title, 'Inlet valve');
  eq('the popup text is saved', hs[1].body, 'Turn it to open the line.');
  let trigs = await triggersFor(page, id);
  eq('the action is a click trigger on that hotspot', trigs.map((t) => [t.event, t.hotspotId, t.actions[0]?.type, t.actions[0]?.layerId]), [['onClick', hs[1].id, 'showLayer', 'lyDetail']]);
  check('the card lists the action as a sentence', await card.getByText('Show layer Valve detail').isVisible());
  check('the canvas pin carries the new name', (await block.locator(`.m3d-pin[data-hotspot-id="${hs[1].id}"]`).getAttribute('title')).startsWith('Inlet valve'));

  // The Triggers tab shows it with the hotspot as the source.
  await page.locator('.rtab', { hasText: 'Triggers' }).click();
  await page.waitForTimeout(250);
  check('the Triggers tab names the hotspot', (await page.locator('.sidebar-right').innerText()).includes('Inlet valve'));
  await page.locator('.rtab', { hasText: 'Inspect' }).click();
  await page.waitForTimeout(200);

  // Drag pin 1 to a new spot on the model.
  const before = hs[0].position.join(',');
  const blockX = () => page.evaluate((bid) => window.__forgeStore.getState().project.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).find((b) => b.id === bid).x, id);
  const x0 = await blockX();
  const pin = block.locator(`.m3d-pin[data-hotspot-id="${hs[0].id}"]`);
  const pb = await pin.boundingBox();
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await page.mouse.down();
  await page.mouse.move(pb.x + pb.width / 2 + 30, pb.y + pb.height / 2 - 25, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  hs = await hotspotsOf(page, id);
  check('dragging a pin moves the hotspot', hs[0].position.join(',') !== before && Math.hypot(...hs[0].position) > 0.3, `${before} -> ${hs[0].position}`);
  eq('the model itself did not move', await blockX(), x0);

  // Delete removes the picked hotspot, not the model, and its trigger goes too.
  await block.locator(`.m3d-pin[data-hotspot-id="${hs[1].id}"]`).click();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Delete');
  await page.waitForTimeout(250);
  hs = await hotspotsOf(page, id);
  check('Delete removes the picked hotspot and keeps the model', hs !== null && hs.length === 1, JSON.stringify(hs));
  eq('its trigger goes with it', (await triggersFor(page, id)).length, 0);

  // The ribbon's Hotspot button with a model selected adds a pin instead.
  const blocksBefore = await page.evaluate(() => window.__forgeStore.getState().project.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).length);
  await page.getByRole('tab', { name: 'Insert' }).click().catch(() => {});
  await page.locator('.ribbon').getByRole('button', { name: 'Hotspot', exact: true }).click();
  await page.waitForTimeout(200);
  const blocksAfter = await page.evaluate(() => window.__forgeStore.getState().project.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).length);
  eq('the ribbon Hotspot button adds no flat box over a selected model', blocksAfter, blocksBefore);
  check('it starts add mode on the model', await block.getByText('Click the model to add a hotspot').isVisible());
  check('and offers a flat hotspot instead', await page.getByRole('button', { name: 'Add a flat hotspot instead' }).isVisible());
  await page.keyboard.press('Escape');

  // Turning the popup off is one checkbox.
  await page.locator(`[data-hotspot-card="${hs[0].id}"] .m3d-hs-head`).click();
  await page.locator(`[data-hotspot-card="${hs[0].id}"]`).getByLabel('Show a popup with the name and this text').uncheck();
  await page.waitForTimeout(150);
  eq('the popup can be switched off', (await hotspotsOf(page, id))[0].popup, false);

  eq('axe: 3D model inspector with a hotspot open, dark', await axeViolations(page, '.sidebar-right'), []);
  await page.context().close();
}

// ---- Editor (light): the same inspector passes axe.
{
  const page = await editorPage(browser, { width: 1500, height: 900 }, 'light');
  const id = await modelOnSlide(page);
  const block = page.locator(`.stage-block[data-block-id="${id}"]`);
  await block.getByRole('button', { name: '+ Add hotspot' }).click();
  const bb = await block.boundingBox();
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  eq('axe: 3D model inspector with a hotspot open, light', await axeViolations(page, '.sidebar-right'), []);
  await page.context().close();
}

// ---- Player: a hotspot's action runs; one with its popup off shows none.
{
  const project = await demoProject((p, f) => {
    const s = f.createSlide('Pump');
    const m = f.createBlock('model3d', 80, 60);
    Object.assign(m.props, {
      src, format: 'glb', alt: 'A red cube', background: '#e9eef2',
      hotspots: [
        { id: 'h1', title: 'Front face', body: 'This side faces you.', position: [0, 0, 0.58] },
        { id: 'h2', title: 'Top face', body: '', position: [0, 0.58, 0], popup: false }
      ]
    });
    s.layers[0].blocks.push(m);
    s.layers.push({ id: 'lyTop', name: 'Top detail', blocks: [Object.assign(f.createBlock('text', 700, 80), { id: 'topText' })], visible: false });
    s.triggers.push({ id: 'th', event: 'onClick', sourceBlockId: m.id, hotspotId: 'h2', conditions: [], actions: [{ type: 'showLayer', layerId: 'lyTop' }] });
    p.variables.push({ id: 'vdone', name: f.model3dDoneVariableName(m.id), type: 'boolean', defaultValue: false });
    p.slides.unshift(s);
  });
  const page = await playerPage(browser, project);
  await page.waitForSelector('.m3d-pin[data-hotspot-id="h2"]', { timeout: 8000 });
  await page.waitForTimeout(300);
  check('the layer is hidden before the click', (await page.locator('[data-block-id="topText"]').count()) === 0 || !(await page.locator('[data-block-id="topText"]').isVisible()));
  await page.locator('.m3d-pin[data-hotspot-id="h2"]').click();
  await page.waitForTimeout(300);
  check('clicking the hotspot runs its action (shows the layer)', await page.locator('[data-block-id="topText"]').isVisible());
  eq('a hotspot with its popup off opens no popup', await page.locator('.m3d-popup').count(), 0);
  await page.locator('.m3d-pin[data-hotspot-id="h1"]').click();
  await page.waitForTimeout(200);
  eq('a hotspot with its popup on still opens it', await page.locator('.m3d-popup').count(), 1);
  await page.context().close();
}

await browser.close();
finish();
