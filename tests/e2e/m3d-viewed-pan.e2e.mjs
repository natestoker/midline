// 3D model, the learner's side: opened hotspots show it (a check on the pin,
// "viewed" for a screen reader, and a count that reads "All 2 viewed" at the
// end), the author picks which (Pin look > Opened hotspots), and the model
// slides side to side when the author allows it (Ctrl and arrows here; right-
// drag, Shift-drag and two fingers too), without turning or zooming.
import { axeViolations, check, eq, finish, launch, playerPage, editorPage } from './harness.mjs';
import { cubeDataUrl } from './glbCube.mjs';

const browser = await launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const src = cubeDataUrl();
const page = await editorPage(browser);
const bid = await page.evaluate((s) => window.__forgeStore.getState().addBlock('model3d', (b) => {
  b.props.src = s; b.props.format = 'glb'; b.props.alt = 'Cube'; b.props.background = '#e9eef2';
  b.props.hotspots = [
    { id: 'hA', title: 'Front', body: 'The front face.', position: [0, 0, 0.58] },
    { id: 'hB', title: 'Side', body: 'The side face.', position: [0.58, 0, 0] }
  ];
}), src);
await page.waitForSelector('.stage-block img.m3d-poster', { timeout: 8000 });
const props = () => page.evaluate((id) => {
  for (const s of window.__forgeStore.getState().project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === id) return b.props;
  return null;
}, bid);
eq('a new model lets learners move it side to side', (await props()).allowPan, true);

// The author's settings.
await page.locator(`.stage-block[data-block-id="${bid}"]`).click();
await page.waitForTimeout(300);
const opened = page.getByLabel('Opened hotspots', { exact: true });
eq('opened hotspots show a check and a count unless the author says otherwise', await opened.inputValue(), 'both');
check('the setting to move it side to side is there', await page.getByLabel('Learner can move it side to side').isChecked());
const a11y = await axeViolations(page, '.inspector, .props, aside');
eq('the inspector passes axe', a11y, []);

async function inPlayer(fn) {
  const pl = await playerPage(browser, await page.evaluate(() => window.__forgeStore.getState().project));
  await pl.waitForSelector('.m3d-pin[data-hotspot-id="hA"]', { timeout: 15000 });
  await pl.waitForTimeout(400);
  await fn(pl);
  await pl.context().close();
}

await inPlayer(async (pl) => {
  const count = pl.locator('.m3d-progress');
  eq('the count starts at none', await count.innerText(), '0 of 2 viewed');
  const a = pl.locator('.m3d-pin[data-hotspot-id="hA"]');
  await a.click();
  await pl.waitForTimeout(200);
  await pl.keyboard.press('Escape');
  check('the opened pin is marked with a check', await a.evaluate((el) => el.classList.contains('seen') && el.classList.contains('marks-viewed') && getComputedStyle(el, '::after').content !== 'none'));
  eq('and a screen reader hears it was viewed', await a.getAttribute('aria-label'), 'Hotspot 1: Front, viewed');
  eq('the count moves on', await count.innerText(), '1 of 2 viewed');
  await pl.locator('.m3d-pin[data-hotspot-id="hB"]').click();
  await pl.waitForTimeout(200);
  await pl.keyboard.press('Escape');
  eq('and says when all are viewed', await count.innerText(), 'All 2 viewed');
  eq('the count is a status a screen reader announces', await count.getAttribute('role'), 'status');

  // Panning: Ctrl and Right slides the model right; it does not turn.
  const stage = pl.locator('.m3d-stage').first();
  const box = await stage.boundingBox();
  const pinX = async () => { const b = await a.boundingBox(); return b.x + b.width / 2; };
  const bPin = pl.locator('.m3d-pin[data-hotspot-id="hB"]');
  const bX = async () => { const b = await bPin.boundingBox(); return b.x + b.width / 2; };
  const x0 = await pinX();
  const b0 = await bX();
  await stage.focus();
  for (let i = 0; i < 3; i++) await pl.keyboard.press('Control+ArrowRight');
  await pl.waitForTimeout(500);
  const x1 = await pinX();
  const b1 = await bX();
  check('Ctrl and Right slides the model right', x1 - x0 > box.width * 0.15, JSON.stringify({ x0, x1, w: box.width }));
  // (A turn moves the front pin and the side pin very differently; a slide
  // moves them alike, the farther one a little less on screen.)
  check('without turning it: both pins move right by about the same', b1 - b0 > 0 && (b1 - b0) / (x1 - x0) > 0.8 && (b1 - b0) / (x1 - x0) < 1.25, JSON.stringify({ a: x1 - x0, b: b1 - b0 }));
  check('and the keyboard help says so', (await stage.getAttribute('aria-label')).includes('Ctrl and arrow keys move it'));
  // Right-drag slides it too.
  const y0 = (await a.boundingBox()).y;
  await pl.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await pl.mouse.down({ button: 'right' });
  await pl.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 60, { steps: 8 });
  await pl.mouse.up({ button: 'right' });
  await pl.waitForTimeout(500);
  check('right-drag slides it down', (await a.boundingBox()).y - y0 > 25, JSON.stringify({ y0, y1: (await a.boundingBox()).y }));
  // Home brings it back.
  await stage.focus();
  await pl.keyboard.press('Home');
  await pl.waitForTimeout(900);
  check('Home puts it back where it started', Math.abs((await pinX()) - x0) < 4);
});

// The author turns the marks and panning off.
await page.evaluate((id) => window.__forgeStore.getState().mutate((p) => {
  for (const s of p.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === id) { b.props.pinStyle = { viewed: 'off' }; delete b.props.allowPan; }
}), bid);
await inPlayer(async (pl) => {
  const a = pl.locator('.m3d-pin[data-hotspot-id="hA"]');
  eq('with marks off there is no count', await pl.locator('.m3d-progress').count(), 0);
  await a.click();
  await pl.waitForTimeout(200);
  await pl.keyboard.press('Escape');
  check('and no check, only the pin color', await a.evaluate((el) => el.classList.contains('seen') && !el.classList.contains('marks-viewed')));
  const x0 = (await a.boundingBox()).x;
  await pl.locator('.m3d-stage').first().focus();
  await pl.keyboard.press('Control+ArrowRight');
  await pl.waitForTimeout(500);
  const x1 = (await a.boundingBox()).x;
  check('with panning off, Ctrl and Right turns it as before instead of sliding it', Math.abs(x1 - x0) > 2, JSON.stringify({ x0, x1 }));
});

await browser.close();
finish();
