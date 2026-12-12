// 3D model block: renders with WebGL in the player, hotspots are buttons that
// follow the model, keyboard turns it, triggers move the camera, the editor
// shows a still, and only courses with a model carry the 3D engine.
import { build } from 'esbuild';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, axeViolations, check, eq, finish, launch, demoProject, playerPage, editorPage } from './harness.mjs';
import { cubeDataUrl } from './glbCube.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const require = createRequire(import.meta.url);
const browser = await launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const src = cubeDataUrl();
const project = await demoProject((p, f) => {
  const s = f.createSlide('Pump');
  const m = f.createBlock('model3d', 80, 60);
  m.name = 'Cube';
  Object.assign(m.props, {
    src, format: 'glb', alt: 'A red cube', background: '#e9eef2',
    views: [{ id: 'vTop', name: 'Top', yaw: 0, pitch: 80, zoom: 1 }],
    hotspots: [
      { id: 'h1', title: 'Front face', body: 'This side faces you.', position: [0, 0, 0.58] },
      { id: 'h2', title: 'Back face', body: 'This side faces away.', position: [0, 0, -0.58] }
    ]
  });
  const btn = f.createBlock('button', 700, 60);
  btn.name = 'Show top';
  btn.props.label = 'Show top';
  s.layers[0].blocks.push(m, btn);
  s.triggers.push({ id: 'tv', event: 'onClick', sourceBlockId: btn.id, conditions: [], actions: [{ type: 'model3d', blockId: m.id, op: 'goToView', viewId: 'vTop' }] });
  p.variables.push({ id: 'vdone', name: f.model3dDoneVariableName(m.id), type: 'boolean', defaultValue: false });
  p.slides.unshift(s);
  p.__modelId = m.id;
});
const modelId = project.__modelId;

// Fraction of sampled pixels in a screenshot that differ from the
// background colour: the cube covers a good part of the block.
async function coverage(page, selector) {
  const png = await page.locator(selector).screenshot();
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let hit = 0; let n = 0;
    for (let i = 0; i < d.length; i += 4 * 37) {
      n++;
      if (Math.abs(d[i] - 0xe9) + Math.abs(d[i + 1] - 0xee) + Math.abs(d[i + 2] - 0xf2) > 40) hit++;
    }
    return hit / n;
  }, png.toString('base64'));
}

// ---- Player (the editor's handoff page fetches three-engine.js)
{
  const page = await playerPage(browser, project);
  await page.waitForSelector('.m3d-stage canvas', { timeout: 8000 });
  await page.waitForSelector('.m3d-pin', { timeout: 8000 });
  check('the model loads (no status message left)', (await page.locator('.m3d-status').count()) === 0);
  const cov = await coverage(page, '.m3d-block');
  check('the cube is drawn on the canvas', cov > 0.08, `coverage ${cov}`);
  eq('two hotspot buttons', await page.locator('.m3d-pin').count(), 2);
  eq('hotspots have names', await page.locator('.m3d-pin').first().getAttribute('aria-label'), 'Hotspot 1: Front face');
  const stageLabel = await page.locator('.m3d-stage').getAttribute('aria-label');
  check('the stage tells keyboard users what to do', stageLabel.startsWith('A red cube.') && /arrow keys/i.test(stageLabel), stageLabel);

  // The back hotspot sits behind the cube at the start view.
  await page.waitForTimeout(400);
  const behind = await page.locator('.m3d-pin[data-hotspot-id="h2"]').getAttribute('class');
  check('a hotspot behind the model is dimmed', behind.includes('behind'), behind);

  // Keyboard: turning 180 degrees brings the back hotspot round to the front.
  await page.locator('.m3d-stage').focus();
  const before = await page.locator('.m3d-pin[data-hotspot-id="h1"]').boundingBox();
  for (let i = 0; i < 4; i++) { await page.keyboard.press('Shift+ArrowRight'); await page.waitForTimeout(260); }
  await page.waitForTimeout(500);
  const after = await page.locator('.m3d-pin[data-hotspot-id="h1"]').boundingBox();
  check('arrow keys turn the model (hotspot moved)', Math.abs(after.x - before.x) + Math.abs(after.y - before.y) > 20, JSON.stringify({ before, after }));
  const nowBehind = await page.locator('.m3d-pin[data-hotspot-id="h1"]').getAttribute('class');
  check('after half a turn the front hotspot is behind', nowBehind.includes('behind'), nowBehind);
  await page.keyboard.press('Home'); await page.waitForTimeout(1000);
  const home = await page.locator('.m3d-pin[data-hotspot-id="h1"]').boundingBox();
  check('Home goes back to the start view', Math.abs(home.x - before.x) < 6 && Math.abs(home.y - before.y) < 6, JSON.stringify({ before, home }));

  // Hotspots open a card; opening both sets the done variable.
  await page.locator('.m3d-pin[data-hotspot-id="h1"]').click();
  eq('a hotspot opens its card', await page.locator('.m3d-popup b').innerText(), 'Front face');
  await page.locator('.m3d-popup-close').click();
  await page.locator('.m3d-pin[data-hotspot-id="h2"]').click({ force: true });
  await page.waitForTimeout(200);

  // A trigger moves the camera to the saved Top view: the front hotspot
  // ends up near the bottom of the block.
  const box = await page.locator('.m3d-block').boundingBox();
  await page.getByText('Show top', { exact: true }).click();
  await page.waitForTimeout(1200);
  const top = await page.locator('.m3d-pin[data-hotspot-id="h1"]').boundingBox();
  check('a trigger moves the camera to a saved view', top.y > box.y + box.height * 0.55 || Math.abs(top.y - home.y) > 30, JSON.stringify({ home, top }));

  // Reset and pause buttons are there and named.
  check('the player shows a reset view button', (await page.getByRole('button', { name: 'Reset view' }).count()) === 1);
  const axe = await axeViolations(page, '.m3d-block');
  check('axe finds nothing in the 3D model block', axe.length === 0, axe.join('\n   '));
  await page.context().close();
}

// ---- Reduced motion: nothing moves until the learner asks.
{
  const p2 = JSON.parse(JSON.stringify(project));
  Object.assign(p2.slides[0].layers[0].blocks[0].props, { autoRotate: true, animationAutoplay: true });
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 800 }, reducedMotion: 'reduce' });
  await ctx.addInitScript((pr) => localStorage.setItem('elearnforge.preview', JSON.stringify(pr)), p2);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/player.html`);
  await page.waitForSelector('.m3d-pin', { timeout: 8000 });
  await page.waitForTimeout(300);
  const a = await page.locator('.m3d-pin[data-hotspot-id="h1"]').boundingBox();
  await page.waitForTimeout(900);
  const b = await page.locator('.m3d-pin[data-hotspot-id="h1"]').boundingBox();
  check('reduced motion: the model holds still', Math.abs(a.x - b.x) < 2, JSON.stringify({ a, b }));
  check('reduced motion: a Play motion button is offered', (await page.getByRole('button', { name: 'Play motion' }).count()) === 1);
  await ctx.close();
}

// ---- OBJ and STL (no materials of their own: drawn in the block's colour).
{
  const v = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
  const quads = [[1,2,3,4],[5,8,7,6],[1,5,6,2],[2,6,7,3],[3,7,8,4],[5,1,4,8]];
  const obj = v.map((p) => `v ${p.join(' ')}`).join('\n') + '\n' + quads.map((q) => `f ${q.join(' ')}`).join('\n') + '\n';
  const tri = quads.flatMap((q) => [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]);
  const stl = 'solid cube\n' + tri.map((t) => `facet normal 0 0 0\nouter loop\n${t.map((i) => `vertex ${v[i - 1].join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n') + '\nendsolid cube\n';
  for (const [fmt, text] of [['obj', obj], ['stl', stl]]) {
    const p2 = JSON.parse(JSON.stringify(project));
    Object.assign(p2.slides[0].layers[0].blocks[0].props, { src: `data:application/octet-stream;base64,${Buffer.from(text).toString('base64')}`, format: undefined, color: '#2255cc', hotspots: [] });
    const page = await playerPage(browser, p2);
    await page.waitForSelector('.m3d-stage canvas', { timeout: 8000 });
    await page.waitForFunction(() => !document.querySelector('.m3d-status'), null, { timeout: 8000 });
    const cov = await coverage(page, '.m3d-block');
    check(`${fmt.toUpperCase()} file is recognised and drawn`, cov > 0.08, `coverage ${cov}`);
    await page.context().close();
  }
}

// ---- Published file: the engine rides along only when there is a model.
{
  const out = join(mkdtempSync(join(tmpdir(), 'm3d-')), 'packager.cjs');
  await build({
    entryPoints: [join(root, 'src/publish/packager.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'error',
    plugins: [{
      name: 'virtual', setup(b) {
        b.onResolve({ filter: /^virtual:/ }, (a) => ({ path: a.path, namespace: 'v' }));
        b.onLoad({ filter: /.*/, namespace: 'v' }, (a) => ({
          contents: `export default ${JSON.stringify(readFileSync(join(root, a.path === 'virtual:player-html' ? 'dist/player.html' : 'dist/three-engine.js'), 'utf8'))};`,
          loader: 'js'
        }));
      }
    }]
  });
  const { buildPublishedHtml } = require(out);
  const withModel = buildPublishedHtml(project, 'web');
  const without = buildPublishedHtml(await demoProject(), 'web');
  const engineSize = readFileSync(join(root, 'dist/three-engine.js')).length;
  check('a course without a model does not carry the 3D engine', !without.includes('MidlineThreeEngine'), '');
  check('a course with a model carries it', withModel.length - without.length > engineSize * 0.9, `${withModel.length - without.length} vs ${engineSize}`);

  const ctx = await browser.newContext({ viewport: { width: 1300, height: 800 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check('no page errors in the published course', false, e.message));
  // Served on its own, with three-engine.js unreachable, as in an LMS.
  await page.route('**/three-engine.js', (r) => r.abort());
  await page.route('**/course.html', (r) => r.fulfill({ contentType: 'text/html', body: withModel }));
  await page.goto(`${BASE}/course.html`);
  await page.waitForSelector('.m3d-pin', { timeout: 8000 });
  const cov = await coverage(page, '.m3d-block');
  check('the published course draws the model from its own copy of the engine', cov > 0.08, `coverage ${cov}`);
  await ctx.close();
}

// ---- Editor: insert from the store, the canvas shows a still, Format has a live view.
{
  const page = await editorPage(browser);
  const id = await page.evaluate((s) => {
    const st = window.__forgeStore.getState();
    return st.addBlock('model3d', (b) => { b.props.src = s; b.props.format = 'glb'; b.props.alt = 'Cube'; b.props.background = '#e9eef2'; });
  }, src);
  await page.waitForSelector('.editor-canvas img.m3d-poster, img.m3d-poster', { timeout: 8000 });
  const poster = await page.locator('img.m3d-poster').first().getAttribute('src');
  check('the editor canvas shows a still of the model', poster.startsWith('data:image/png') && poster.length > 2000, poster.slice(0, 40));
  const hasVar = await page.evaluate((bid) => window.__forgeStore.getState().project.variables.some((v) => v.name === `m3d_${bid}_done`), id);
  check('inserting a model registers its done variable', hasVar);
  const preview = page.locator('[data-testid="m3d-prop-preview"]');
  if (await preview.count()) {
    await page.waitForSelector('[data-testid="m3d-prop-preview"] canvas', { timeout: 8000 });
    await page.waitForTimeout(800);
    // Add mode from the inspector; the preview takes clicks too (it reaches the back of the model).
    await page.locator('.sidebar-right').getByRole('button', { name: '+ Add hotspot' }).click();
    await preview.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const pb = await preview.boundingBox();
    await page.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2);
    await page.waitForTimeout(300);
    const hs = await page.evaluate((bid) => {
      const st = window.__forgeStore.getState();
      for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === bid) return b.props.hotspots;
      return null;
    }, id);
    check('in add mode, clicking the model preview places a hotspot on its surface', hs && hs.length === 1 && Math.hypot(...hs[0].position) > 0.3, JSON.stringify(hs));
  } else {
    check('the Format panel shows a live model preview', false, 'no preview element (is the block selected and Format open?)');
  }
  await page.screenshot({ path: join(tmpdir(), 'm3d-editor.png') });
  await page.context().close();
}

await browser.close();
finish();
