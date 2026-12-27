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
  const hotspotsOf = () => page.evaluate((bid) => {
    const st = window.__forgeStore.getState();
    for (const s of st.project.slides) for (const l of s.layers) for (const b of l.blocks) if (b.id === bid) return b.props.hotspots;
    return null;
  }, id);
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

// ---- Save as Storyline: the model goes in a web object that runs on its own.
{
  const JSZip = require('jszip');
  const page = await editorPage(browser);
  // With the view cube on and audio on the first hotspot.
  const withTools = JSON.parse(JSON.stringify(project));
  const wm = withTools.slides[0].layers[0].blocks.find((b) => b.type === 'model3d');
  wm.props.showNavCube = true;
  // A camera move to the Top view, two seconds into the slide.
  wm.props.cameraMoves = [{ id: 'cm1', at: 2, viewId: 'vTop', duration: 1.5 }];
  // A second model on a layer, with a camera move 6 s into the layer.
  const lm = JSON.parse(JSON.stringify(wm));
  Object.assign(lm, { id: 'layerModel', name: 'Layer model' });
  lm.props.cameraMoves = [{ id: 'cm2', at: 6, viewId: 'vTop', duration: 2 }];
  withTools.slides[0].layers.push({ id: 'lcam', name: 'Close look', visibleByDefault: false, blocks: [lm] });
  // A click on the second hotspot turns on a variable.
  withTools.variables.push({ id: 'vback', name: 'SawBack', type: 'boolean', defaultValue: false });
  withTools.slides[0].triggers.push({ id: 'thb', event: 'onClick', sourceBlockId: wm.id, hotspotId: 'h2', conditions: [], actions: [{ type: 'setVariable', variableId: 'vback', value: true }] });
  wm.props.hotspots[0].audio = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
  // The second hotspot has its popup off and audio of its own.
  Object.assign(wm.props.hotspots[1], { popup: false, audio: wm.props.hotspots[0].audio });
  await page.evaluate((p) => window.__forgeStore.getState().setProject(p), withTools);
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
  await page.waitForSelector('.story-report');
  const report = await page.locator('.story-report').innerText();
  check('the report says the model became a web object', /3D models were saved as web objects/.test(report) && !/not converted|outlined box/.test(report), report);
  const story = await zip.file('story/story.xml').async('string');
  const slideFiles = Object.keys(zip.files).filter((n) => /^story\/slides\/slide\d*\.xml$/.test(n));
  const slides = (await Promise.all(slideFiles.map((n) => zip.file(n).async('string')))).join('');
  check('the slide holds a web object, not a box', /<web g=/.test(slides) && !slides.includes('not converted'));
  const bins = Object.keys(zip.files).filter((n) => n.endsWith('.bin'));
  check('a web object zip for each 3D model (one on the slide, one on the layer)', bins.length === 2, bins.join());
  const inner = await JSZip.loadAsync(await zip.file(bins[0]).async('uint8array'));
  const names = Object.keys(inner.files).sort();
  eq('the zip holds the page with the model in it, and the 3D engine', names, ['index.html', 'three-engine.js']);
  const cmdVar = `m3d_${modelId}_cmd`;
  check('the done and command variables exist in the file', new RegExp(`name="m3d_${modelId}_done" dataType="bool"`).test(story) && new RegExp(`name="${cmdVar}" dataType="text"`).test(story));
  const hsVar = `m3d_${modelId}_hotspot`;
  const hsG = new RegExp(`<var g="([^"]+)"[^>]*name="${hsVar}" dataType="text"`).exec(story)?.[1];
  check('a hotspot trigger adds the hotspot variable', !!hsG);
  const hsTrig = /<trig [^>]*>(?:(?!<\/trig>).)*event="OnVariableValueChange"(?:(?!<\/trig>).)*<\/trig>/s.exec(slides)?.[0] ?? '';
  check('the hotspot trigger runs when that variable changes to the hotspot', hsTrig.includes(`varChangeG="${hsG}"`) && hsTrig.includes(`strVal1="h2"`) && hsTrig.includes(`varG="${hsG}"`), hsTrig.slice(0, 400));
  check('and no warning says it was left out', !/hotspot was left out/.test(report), report);
  const cmdG = new RegExp(`<var g="([^"]+)"[^>]*name="${cmdVar}"`).exec(story)?.[1];
  check('the Show top button\'s trigger sets the command to view:Top', !!cmdG && new RegExp(`varG="${cmdG}" op="ass" varVal1="view:Top"`).test(slides));
  const camTrig = /<trig [^>]*>(?:(?!<\/trig>).)*event="OnTimelineEvent"(?:(?!<\/trig>).)*varVal1="move:1500:Top"(?:(?!<\/trig>).)*<\/trig>/s.exec(slides)?.[0] ?? '';
  const startTrig = /<trig [^>]*>(?:(?!<\/trig>).)*event="OnStart"(?:(?!<\/trig>).)*varVal1="reset"(?:(?!<\/trig>).)*<\/trig>/s.exec(slides)?.[0] ?? '';
  check('a "timeline starts" trigger resets the camera, so Replay starts from the start view', startTrig.includes(`varG="${cmdG}"`), startTrig.slice(0, 300));
  check('a camera move becomes a "timeline reaches" trigger that sends move:1500:Top (its 1.5 s length)', camTrig.includes(`varG="${cmdG}"`) && /time="PT2S"/.test(camTrig), camTrig.slice(0, 500));
  check('and the report no longer says camera moves were left out', !/camera moves/.test(report), report);
  const layerXmlTxt = /<sldLayer [^>]*name="Close look"[\s\S]*?<\/sldLayer>/.exec(slides)?.[0] ?? '';
  const layerCam = /<trig [^>]*>(?:(?!<\/trig>).)*event="OnTimelineEvent"(?:(?!<\/trig>).)*m3d_layerModel_cmd|varVal1="move:2000:Top"(?:(?!<\/trig>).)*<\/trig>/s.exec(layerXmlTxt)?.[0] ?? '';
  check('a camera move on a layer becomes a trigger on the layer at 6 s, with no cue point', /varVal1="move:2000:Top"/.test(layerXmlTxt) && /time="PT6S" cuePoint="-2147483648"/.test(layerXmlTxt), layerCam.slice(0, 400) || layerXmlTxt.slice(0, 300));
  check('and the layer\'s timeline is long enough to reach it', Number(/<tmProps [^>]*min="(\d+)"/.exec(layerXmlTxt)?.[1] ?? 0) >= 8000, /<tmProps [^>]*>/.exec(layerXmlTxt)?.[0]);
  const relId = /<embedRefThumb>([^<]+)<\/embedRefThumb>/.exec(slides)?.[1];
  let thumbs = [];
  for (const n of Object.keys(zip.files).filter((f) => /story\/slides\/_rels\/.*\.rels$/.test(f))) {
    const m = new RegExp(`Target="/(story/media/[^"]+)" Id="${relId}"`).exec(await zip.file(n).async('string'));
    if (m) thumbs = [m[1]];
  }
  const thumb64 = thumbs.length ? await zip.file(thumbs[0]).async('base64') : '';

  const red = await page.evaluate(async (b64) => {
    if (!b64) return 0;
    const img = new Image(); img.src = 'data:image/jpeg;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const d = c.getContext('2d'); d.drawImage(img, 0, 0);
    const px = d.getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] - px[i + 2] > 60) n++;
    return n / (px.length / 4);
  }, thumb64);
  check('the web object thumbnail is a picture of the model', red > 0.05, String(red));
  await page.context().close();

  // Run the page as Storyline would: in a frame, with a player in the parent.
  const dir = mkdtempSync(join(tmpdir(), 'm3d-web-'));
  const { writeFileSync } = await import('node:fs');
  for (const n of names) writeFileSync(join(dir, n), await inner.file(n).async('uint8array'));
  writeFileSync(join(dir, 'host.html'), `<!doctype html><body style="margin:0"><script>
    window.vars = { ${JSON.stringify(cmdVar)}: '' }; window.sets = [];
    window.GetPlayer = function () { return { GetVar: function (n) { return window.vars[n]; }, SetVar: function (n, v) { window.vars[n] = v; window.sets.push([n, v]); } }; };
  </script><iframe id="f" src="index.html" style="width:560px;height:400px;border:0"></iframe></body>`);
  const http = await import('node:http');
  const server = http.createServer((req, res) => {
    const f = join(dir, decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '') || 'host.html');
    try { const body = readFileSync(f); res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const host = await (await browser.newContext({ viewport: { width: 700, height: 500 } })).newPage();
  const errors = [];
  host.on('pageerror', (e) => errors.push(e.message));
  await host.goto(`http://127.0.0.1:${server.address().port}/host.html`);
  const frame = host.frameLocator('#f');
  await frame.locator('#stage canvas').waitFor({ timeout: 10000 });
  await host.waitForFunction(() => !document.getElementById('f').contentDocument.getElementById('msg'), null, { timeout: 10000 });
  await host.waitForTimeout(600);
  const pinA = frame.locator('.pin').first();
  check('the web object draws the model and its pins', (await frame.locator('.pin').count()) === 2 && await pinA.isVisible());
  const shotA = await frame.locator('.pin').first().boundingBox();
  await frame.locator('.pin').nth(0).click({ force: true });
  check('a pin opens its card', (await frame.locator('#popTitle').innerText()) === 'Front face');
  await frame.locator('.pin').nth(1).click({ force: true });
  await host.waitForTimeout(100);
  const sets = await host.evaluate(() => window.sets);
  check('a pin click blanks, then sets, the hotspot variable', JSON.stringify(sets.filter(([n]) => n === `m3d_${modelId}_hotspot`)) === JSON.stringify([[`m3d_${modelId}_hotspot`, ''], [`m3d_${modelId}_hotspot`, 'h1'], [`m3d_${modelId}_hotspot`, ''], [`m3d_${modelId}_hotspot`, 'h2']]), JSON.stringify(sets));
  check('opening every pin sets the done variable in Storyline', sets.some(([n, v]) => n === `m3d_${modelId}_done` && v === true), JSON.stringify(sets));
  eq('the web object counts opened hotspots too', await frame.locator('#count').innerText(), 'All 2 viewed');
  check('and marks each opened pin with a check that a screen reader hears', await frame.locator('.pin').nth(0).evaluate((el) => el.classList.contains('seen') && el.classList.contains('marks-viewed') && /, viewed$/.test(el.getAttribute('aria-label'))));
  await host.evaluate((n) => { window.vars[n] = 'view:Top'; }, cmdVar);
  await host.waitForTimeout(1300);
  const shotB = await frame.locator('.pin').first().boundingBox();
  check('setting the command variable moves the camera', Math.abs(shotB.y - shotA.y) > 25, JSON.stringify({ shotA, shotB }));
  check('and the page empties it again', (await host.evaluate((n) => window.vars[n], cmdVar)) === '');
  // move:<ms>:<view> turns over that many milliseconds, not the default 0.8 s.
  await host.evaluate((n) => { window.vars[n] = 'reset'; }, cmdVar);
  await host.waitForTimeout(1300);
  const shotR = await frame.locator('.pin').first().boundingBox();
  await host.evaluate((n) => { window.vars[n] = 'move:2400:Top'; }, cmdVar);
  await host.waitForTimeout(1000);
  const shotM = await frame.locator('.pin').first().boundingBox();
  await host.waitForTimeout(2000);
  const shotE = await frame.locator('.pin').first().boundingBox();
  check('move:2400:Top is still turning after a second, and ends at the Top view', Math.abs(shotM.y - shotR.y) > 3 && Math.abs(shotE.y - shotM.y) > 3 && Math.abs(shotE.y - shotB.y) < 3, JSON.stringify({ shotR, shotM, shotE, shotB }));
  check('the reset button is there', (await frame.getByRole('button', { name: 'Reset view' }).count()) === 1);
  check('the view cube and zoom buttons are there', (await frame.getByRole('button', { name: 'Look from the right' }).count()) === 1 && (await frame.getByRole('button', { name: 'Zoom in' }).count()) === 1);
  await frame.getByRole('button', { name: 'Look from the right' }).evaluate((el) => el.click()); // edge-on here: as the keyboard would
  await host.waitForTimeout(1200);
  const cubeT = await frame.locator('#cubeBox').evaluate((el) => el.style.transform);
  check('clicking a face turns the model, and the cube turns with it', /rotateY\(-90/.test(cubeT), cubeT);
  await frame.locator('body').evaluate(() => { window.__snd = []; window.Audio = function (src) { window.__snd.push('new'); this.play = function () { window.__snd.push('play'); return Promise.resolve(); }; this.pause = function () { window.__snd.push('pause'); }; }; });
  await frame.locator('#popClose').click({ force: true }).catch(() => {});
  await frame.locator('.pin').nth(0).click({ force: true });
  await frame.locator('#popClose').click({ force: true });
  eq('a hotspot with audio plays it, and closing its card stops it', await frame.locator('body').evaluate(() => window.__snd), ['new', 'play', 'pause']);
  await frame.locator('.pin').nth(1).click({ force: true });
  check('a hotspot with its popup off opens no card', await frame.locator('#pop').evaluate((el) => el.hidden));
  eq('but plays its audio', await frame.locator('body').evaluate(() => window.__snd), ['new', 'play', 'pause', 'new', 'play']);
  await frame.locator('.pin').nth(0).click({ force: true });
  await frame.locator('.pin').nth(0).click({ force: true });
  check('clicking an open pin again closes its card, as in Midline', await frame.locator('#pop').evaluate((el) => el.hidden));
  // Opened from a folder: the page can't reach the player, so the slide's trigger passes values on.
  const js = await host.evaluate((t) => new DOMParser().parseFromString(`<a js="${t}"/>`, 'text/xml').documentElement.getAttribute('js'), /js="(\/\/ Midline web object: [^"]*)"/.exec(slides)?.[1] ?? '');
  const { pathToFileURL } = await import('node:url');
  await host.goto(pathToFileURL(join(dir, 'host.html')).href);
  await host.evaluate(js);
  await frame.locator('.pin').first().waitFor({ timeout: 10000 });
  await host.waitForTimeout(600);
  check('from a folder the model shows', (await frame.locator('#msg').count()) === 0);
  await frame.locator('.pin').nth(0).click({ force: true });
  await frame.locator('.pin').nth(1).click({ force: true });
  await host.waitForFunction((n) => window.vars[n] === true, `m3d_${modelId}_done`);
  eq('and every value arrives once, in order', (await host.evaluate(() => window.sets)).filter(([n]) => n.endsWith('_hotspot')).map(([, v]) => v), ['', 'h1', '', 'h2']);
  const before = await frame.locator('.pin').first().boundingBox();
  await host.evaluate((n) => { window.vars[n] = 'view:Top'; window.sets = []; }, cmdVar);
  await host.waitForTimeout(1500);
  const moved = await frame.locator('.pin').first().boundingBox();
  check('a command reaches the model', Math.abs(moved.y - before.y) > 25, JSON.stringify({ before, moved }));
  eq('and is run and emptied once', await host.evaluate(() => window.sets.map(([, v]) => v)), ['']);
  check('no errors in the web object page', errors.length === 0, errors.join('; '));
  await host.screenshot({ path: join(tmpdir(), 'm3d-webobject.png') });
  await host.context().close();
  server.close();
}

await browser.close();
finish();
