// 3D hotspot pin look: the model's "Hotspot look" settings change every pin
// on the slide (colour, size, shape, and what the pin shows, including the
// hotspot's name beside it), and learners see the same pins. axe passes on
// the settings and on the player's named pins.
import { axeViolations, check, eq, finish, launch, demoProject, playerPage, editorPage } from './harness.mjs';
import { cubeDataUrl } from './glbCube.mjs';

const browser = await launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const src = cubeDataUrl();
const hotspots = [
  { id: 'h1', title: 'Inlet valve', body: '', position: [0, 0, 0.58] },
  { id: 'h2', title: 'Gauge', body: '', position: [0.58, 0, 0] }
];

// ---- Editor
{
  const page = await editorPage(browser);
  const id = await page.evaluate(([s, hs]) => window.__forgeStore.getState().addBlock('model3d', (b) => {
    Object.assign(b.props, { src: s, format: 'glb', alt: 'Cube', background: '#e9eef2', hotspots: hs, startView: { yaw: 20, pitch: 15, zoom: 1 } });
  }), [src, hotspots]);
  await page.waitForSelector(`.stage-block[data-block-id="${id}"] .m3d-pin[data-hotspot-id="h1"]`, { timeout: 8000 });
  await page.locator(`.stage-block[data-block-id="${id}"]`).click();
  await page.waitForTimeout(300);
  const panel = page.locator('.sidebar-right');
  const pin = page.locator(`.stage-block[data-block-id="${id}"] .m3d-pin[data-hotspot-id="h1"]`);
  eq('by default the pin shows its number', await pin.innerText(), '1');

  check('the Hotspot look settings are in the inspector', await panel.getByText('Hotspot look').isVisible());
  await panel.getByRole('combobox', { name: 'The pin shows' }).selectOption('name');
  await panel.getByRole('combobox', { name: 'The pin shows' }).selectOption('numberName');
  await page.waitForTimeout(200);
  eq('Number and name: the number in the pin and the name beside it', [await pin.locator('.m3d-pin-text').innerText(), await pin.locator('.m3d-pin-name').innerText()], ['1', 'Inlet valve']);
  await panel.getByRole('combobox', { name: 'The pin shows' }).selectOption('name');
  await panel.getByRole('combobox', { name: 'Pin shape' }).selectOption('diamond');
  await panel.getByRole('combobox', { name: 'Pin size' }).selectOption('large');
  await page.waitForTimeout(300);
  eq('Name beside it: the pin carries the hotspot\'s name', await pin.locator('.m3d-pin-name').innerText(), 'Inlet valve');
  check('the pin takes the shape class', (await pin.getAttribute('class')).includes('shape-diamond'));
  await page.evaluate((bid) => {
    const st = window.__forgeStore.getState();
    st.updateBlockProps ? st.updateBlockProps(bid, (p) => { p.pinStyle.color = '#e5484d'; })
      : st.mutate((pr) => { for (const s of pr.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === bid) b.props.pinStyle.color = '#e5484d'; });
  }, id);
  await page.waitForTimeout(300);
  const bg = await page.locator(`.stage-block[data-block-id="${id}"] .m3d-block`).evaluate((el) => getComputedStyle(el).getPropertyValue('--pin-bg').trim());
  eq('the colour reaches the pins', bg, '#e5484d');
  const props = await page.evaluate((bid) => {
    const st = window.__forgeStore.getState();
    for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === bid) return b.props.pinStyle;
  }, id);
  eq('the look is saved with the model, defaults left out', props, { label: 'name', shape: 'diamond', size: 'large', color: '#e5484d' });
  eq('axe: Hotspot look settings, dark', await axeViolations(page, '.sidebar-right'), []);
  await page.context().close();
}

// ---- Player: learners see the same pins.
{
  const project = await demoProject((pr, f) => {
    const s = f.createSlide('Pins');
    const m = f.createBlock('model3d', 80, 60);
    Object.assign(m.props, { src, format: 'glb', alt: 'A red cube', background: '#e9eef2', hotspots,
      startView: { yaw: 20, pitch: 15, zoom: 1 }, pinStyle: { color: '#1e3a8a', shape: 'square', label: 'name' } });
    s.layers[0].blocks.push(m);
    pr.slides.unshift(s);
  });
  const page = await playerPage(browser, project);
  const pin = page.locator('.m3d-pin[data-hotspot-id="h1"]');
  await page.waitForSelector('.m3d-pin[data-hotspot-id="h1"]', { timeout: 8000 });
  eq('the player pin shows the name beside it', await pin.locator('.m3d-pin-name').innerText(), 'Inlet valve');
  eq('and keeps its accessible name', await pin.getAttribute('aria-label'), 'Hotspot 1: Inlet valve');
  const look = await pin.evaluate((el) => { const cs = getComputedStyle(el); return [cs.backgroundColor, cs.color, cs.borderTopLeftRadius !== '50%']; });
  eq('in the chosen colour, with readable text, square', look, ['rgb(30, 58, 138)', 'rgb(255, 255, 255)', true]);
  await pin.click();
  await page.waitForTimeout(300);
  const pb = await pin.boundingBox();
  const qb = await page.locator('.m3d-popup').boundingBox();
  const cy = (b) => b.y + b.height / 2;
  check('the popup opens beside its pin, not in the corner', qb && (Math.abs(qb.x - (pb.x + pb.width)) < 30 || Math.abs(qb.x + qb.width - pb.x) < 30) && Math.abs(cy(qb) - cy(pb)) < qb.height, JSON.stringify({ pb, qb }));
  eq('axe: player with named pins, one opened', await axeViolations(page, '.m3d-block'), []);
  await page.context().close();
}

await browser.close();
finish();
