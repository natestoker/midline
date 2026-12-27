// 360-degree picture: Insert > Image, the viewer in the player (drag, arrow
// keys, zoom, pins, popup, done variable, a pin that goes to a slide),
// placing a pin in the Inspect tab, and the web object in a Storyline file.
import { pathToFileURL } from 'node:url';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();

// A 2 to 1 picture with a color for each quarter turn: yaw -180..-90 red,
// -90..0 green, 0..90 blue, 90..180 yellow; the top and bottom are white and black.
const maker = await browser.newPage();
const picture = await maker.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const x = c.getContext('2d');
  ['#d02020', '#20a040', '#2050d0', '#e0c020'].forEach((color, i) => { x.fillStyle = color; x.fillRect(i * 256, 0, 256, 512); });
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 1024, 60); x.fillStyle = '#000000'; x.fillRect(0, 452, 1024, 60);
  return c.toDataURL('image/png');
});
await maker.close();

const pano = (extra = {}) => ({ ...f.createBlock('panorama', 0, 0), id: 'p1', x: 40, y: 40, w: 800, h: 400, props: { ...f.createBlock('panorama', 0, 0).props, src: picture, alt: 'A test room', startView: { yaw: 45, pitch: 0, fov: 50 }, ...extra } });
const pins = [
  { id: 'a', yaw: 45, pitch: 0, title: 'Door', body: 'The way out.' },
  { id: 'b', yaw: -135, pitch: 10, title: 'Window', body: 'Behind you.' }
];
const course = (block) => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [{ id: 'v1', name: 'pano_p1_done', type: 'boolean', defaultValue: false }];
  p.slides = ['s1', 's2'].map((id, i) => ({ id, name: id, width: 960, height: 540, triggers: [], layers: [{ id: `base${i}`, name: 'Base layer', visibleByDefault: true, blocks: i ? [] : [block,
    { ...f.createBlock('varDisplay', 20, 480), id: 'readout', x: 20, y: 470, w: 200, h: 60, props: { ...f.createBlock('varDisplay', 0, 0).props, reference: 'pano_p1_done', label: '' } }] }] }));
  return p;
};
// The color in the middle of what is drawn, as r,g,b rounded to tell the quarters apart.
const colorAt = (page, fx = 0.5, fy = 0.5, sel = '.pano-stage canvas') => page.locator(sel).evaluate((c, at) => {
  const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
  const x = t.getContext('2d'); x.drawImage(c, 0, 0);
  const [r, g, b] = x.getImageData(Math.floor(c.width * at.fx), Math.floor(c.height * at.fy), 1, 1).data;
  if (r > 200 && g > 200 && b > 200) return 'white';
  if (r < 30 && g < 30 && b < 30) return 'black';
  if (r > 180 && g > 150) return 'yellow';
  return r > 150 ? 'red' : g > 130 ? 'green' : b > 150 ? 'blue' : `${r},${g},${b}`;
}, { fx, fy });

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, course(pano({ pins })));
await pl.locator('.pano-stage canvas').waitFor();
await pl.waitForTimeout(200);
eq('it opens at the start view', await colorAt(pl), 'blue');
const stage = pl.locator('.pano-stage');
const box = await stage.boundingBox();
const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
const pinA = pl.locator('[data-pin-id="a"]'), pinB = pl.locator('[data-pin-id="b"]');
const pa = await pinA.boundingBox();
check('a pin sits where it was placed', Math.abs(pa.x + pa.width / 2 - middle.x) < 2 && Math.abs(pa.y + pa.height / 2 - middle.y) < 2, JSON.stringify([pa, middle]));
check('a pin behind the learner is out of sight', await pinB.evaluate((e) => e.classList.contains('away')));
await stage.focus();
for (let i = 0; i < 9; i++) await pl.keyboard.press('ArrowRight');
eq('the arrow keys look around', await colorAt(pl), 'yellow');
eq('and do not leave the slide', await pl.locator('[data-block-id="p1"]').count(), 1);
await pl.keyboard.press('Home');
await pl.waitForTimeout(650);
eq('Home goes back to the start', await colorAt(pl), 'blue');
for (let i = 0; i < 9; i++) await pl.keyboard.press('ArrowUp');
eq('up looks at the ceiling', await colorAt(pl), 'white');
await pl.keyboard.press('Home');
await pl.waitForTimeout(650);
// Drag right: the view turns left, as if the picture were pulled along.
await pl.mouse.move(box.x + 100, box.y + 100);
await pl.mouse.down();
await pl.mouse.move(box.x + 700, box.y + 100, { steps: 8 });
await pl.mouse.up();
eq('dragging turns the view', await colorAt(pl), 'green');
await pl.keyboard.press('Home');
await pl.waitForTimeout(650);
const pin2 = async () => { const b = await pl.locator('[data-pin-id="a"]').boundingBox(); return b.x; };
const before = await colorAt(pl, 0.02);
for (let i = 0; i < 4; i++) await pl.getByRole('button', { name: 'Zoom out' }).click();
check('zooming out shows more', before === 'blue' && (await colorAt(pl, 0.02)) === 'green', `${before} then ${await colorAt(pl, 0.02)}`);
check('a pin in the middle stays there', Math.abs((await pin2()) - pa.x) < 2);
await pinA.click();
check('a pin opens its popup', (await pl.locator('.pano-pop').innerText()).includes('The way out.'));
eq('axe: open popup', await axeViolations(pl, '.player-stage'), []);
await pl.keyboard.press('Escape');
check('Escape closes it and goes back to the pin', !(await pl.locator('.pano-pop').isVisible()) && await pinA.evaluate((e) => e === document.activeElement));
check('not done after one of two pins', /false/i.test(await pl.locator('[data-block-id="readout"]').innerText()));
await pl.keyboard.press('Tab');
await pl.waitForTimeout(650);
check('Tab reaches the hidden pin and turns to it', await pinB.evaluate((e) => e === document.activeElement && !e.classList.contains('away')));
eq('facing it', await colorAt(pl), 'red');
await pl.keyboard.press('Enter');
check('Enter opens it', (await pl.locator('.pano-pop').innerText()).includes('Behind you.'));
check('every pin opened sets the done variable', /true/i.test(await pl.locator('[data-block-id="readout"]').innerText()));
await pl.close();

const go = await playerPage(browser, course(pano({ pins: [{ ...pins[0], slideId: 's2' }] })));
await go.locator('[data-pin-id="a"]').click();
await go.waitForTimeout(400);
eq('a pin can go to another slide', await go.locator('[data-block-id="p1"]').count(), 0);
await go.close();

// ---- the editor -----------------------------------------------------------------------
const errors = [];
const page = await editorPage(browser);
page.on('pageerror', (e) => errors.push(String(e)));
const plain = course(pano());
plain.slides[0].layers[0].blocks = [];
await page.evaluate((p) => window.__forgeStore.getState().setProject(p), plain);
await page.getByRole('button', { name: 'Insert', exact: true }).click();
const entry = page.locator('.menu-item, [role="menuitem"]', { hasText: /^360-degree picture$/ }).first();
for (const b of await page.locator('button', { hasText: /^Image/ }).all()) { await b.click(); if (await entry.isVisible()) break; }
await entry.click();
const blocks = () => page.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks);
eq('Insert > Image adds one', (await blocks()).map((b) => b.type), ['panorama']);
const id = (await blocks())[0].id;
await page.evaluate(({ id, src }) => window.__forgeStore.getState().updateBlock(id, (b) => { b.props.src = src; }), { id, src: picture });
await page.locator('.pano-edit canvas').waitFor();
await page.locator(`.pano-canvas img`).first().waitFor();
check('the canvas shows a still of the start view', true);
await page.getByRole('button', { name: 'Add a pin' }).click();
const edit = page.locator('.pano-edit .pano-stage');
await edit.scrollIntoViewIfNeeded();
const eb = await edit.boundingBox();
await page.mouse.click(eb.x + eb.width / 2, eb.y + eb.height / 2);
await page.waitForTimeout(200);
const pin = (await blocks())[0].props.pins[0];
check('a click in the picture places a pin there', pin && Math.abs(pin.yaw) < 1 && Math.abs(pin.pitch) < 1, JSON.stringify(pin));
await edit.focus();
for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
await page.getByRole('button', { name: 'Start from this view' }).click();
check('the start view is the view shown', (await blocks())[0].props.startView.yaw > 30, JSON.stringify((await blocks())[0].props.startView));
await page.screenshot({ path: process.env.SHOT || '/tmp/pano.png' });
eq('axe: the settings', await axeViolations(page, '.sidebar-right'), []);

// ---- a Storyline file -------------------------------------------------------------------
await page.evaluate((p) => window.__forgeStore.getState().setProject(p), course(pano({ pins: [...pins, { id: 'c', yaw: 0, pitch: 0, title: 'Next room', body: '', slideId: 's2' }] })));
await page.waitForTimeout(200);
await page.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const dir = mkdtempSync(join(tmpdir(), 'pano-'));
await page.waitForSelector('.story-report');
await download.saveAs(join(dir, 'out.story'));
const zip = await JSZip.loadAsync(readFileSync(join(dir, 'out.story')));
const slide = await zip.file('story/slides/slide.xml').async('string');
check('saved as a web object', /<web /.test(slide));
const report = await page.locator('.story-report').innerText();
check('the report names the pin that was left out', /pin that goes to another slide/.test(report));
let web = null;
for (const e of Object.values(zip.files)) if (/\.bin$/.test(e.name)) { try { const z = await JSZip.loadAsync(await e.async('uint8array')); if (z.file('index.html')) web = z; } catch { /* another kind of file */ } }
eq('one page with its picture inside', web ? Object.keys(web.files) : [], ['index.html']);
const answers = /js="(\/\/ Midline web object: [^"]*)"/.exec(slide)?.[1];
check('a trigger answers it when the course is opened from a folder', !!answers);
for (const e of Object.values(web.files)) if (!e.dir) { const to = join(dir, 'web', e.name); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, await e.async('uint8array')); }
// Run the page the way Storyline does: in a frame of a page with GetPlayer.
const host = await browser.newPage({ viewport: { width: 900, height: 500 } });
await host.route('http://course.test/**', (r) => {
  const path = new URL(r.request().url()).pathname;
  if (path === '/') return r.fulfill({ contentType: 'text/html', body: '<script>var vars={};function GetPlayer(){return{SetVar:function(k,v){vars[k]=v},GetVar:function(k){return vars[k]}}}</script><iframe src="/web/index.html" style="width:800px;height:400px;border:0"></iframe>' });
  return r.fulfill({ body: readFileSync(join(dir, path)), contentType: /html$/.test(path) ? 'text/html' : 'image/png' });
});
host.on('pageerror', (e) => errors.push(`web object: ${e}`));
await host.goto('http://course.test/');
const inner = host.frameLocator('iframe');
await inner.locator('.pano-stage canvas').waitFor();
await host.waitForTimeout(200);
eq('the web object shows the same view', await inner.locator('.pano-stage canvas').evaluate((c) => { const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const x = t.getContext('2d'); x.drawImage(c, 0, 0); return [...x.getImageData(c.width >> 1, c.height >> 1, 1, 1).data.slice(0, 3)]; }), [32, 80, 208]);
eq('without the pin that cannot work there', await inner.locator('.pano-pin').count(), 2);
await inner.locator('[data-pin-id="a"]').click();
await inner.locator('.pano-close').click();
await inner.locator('[data-pin-id="b"]').focus();
await host.waitForTimeout(650);
await host.keyboard.press('Enter');
eq('opening every pin tells Storyline', await host.evaluate(() => Object.values(vars)), [true]);
// From a folder the browser cuts the page off from its files and the player.
writeFileSync(join(dir, 'course.html'), `<script>var log=[];function GetPlayer(){return{SetVar:function(k,v){log.push([k,v])},GetVar:function(){}}}</script><iframe src="web/index.html" style="width:800px;height:400px;border:0"></iframe>`);
const js = await page.evaluate((t) => new DOMParser().parseFromString(`<a js="${t}"/>`, 'text/xml').documentElement.getAttribute('js'), answers);
const folder = await browser.newPage({ viewport: { width: 900, height: 500 } });
folder.on('pageerror', (e) => errors.push(`from a folder: ${e}`));
await folder.goto(pathToFileURL(join(dir, 'course.html')).href);
const cut = folder.frameLocator('iframe');
await cut.locator('.pano-stage canvas').waitFor();
eq('from a folder the picture shows', await cut.locator('.pano-msg').count(), 0);
await cut.locator('[data-pin-id="a"]').click();
await cut.locator('.pano-close').click();
await cut.locator('[data-pin-id="b"]').focus();
await folder.waitForTimeout(650);
await folder.keyboard.press('Enter');
eq('a slide whose trigger has not run yet hears nothing', await folder.evaluate(() => log), []);
await folder.evaluate(js);
await folder.waitForFunction(() => log.length > 0);
await folder.waitForTimeout(700);
eq('then the trigger tells Storyline, once', (await folder.evaluate(() => log)).map((x) => x[1]), [true]);

// A picture that can't be read leaves its pins where they belong, and working.
writeFileSync(join(dir, 'web', 'index.html'), readFileSync(join(dir, 'web', 'index.html'), 'utf8').replace(/data:image\/png;base64,[^"]*/, 'missing.png'));
await folder.reload();
await cut.locator('.pano-msg', { hasText: 'could not be shown' }).waitFor();
check('a pin is not left in the corner', (await cut.locator('[data-pin-id="a"]').evaluate((b) => b.offsetLeft)) > 40);
await cut.locator('[data-pin-id="a"]').click();
check('and it still opens', await cut.locator('.pano-pop').isVisible());

// A second picture put on the opened file's slide shares the one trigger.
await page.locator('.story-report .btn-accent').click();
await page.locator('input[aria-label="Storyline file"]').setInputFiles(join(dir, 'out.story'));
await page.waitForSelector('.story-report');
await page.locator('.story-report .btn-accent').click();
await page.evaluate((b) => { const st = window.__forgeStore.getState(), p = structuredClone(st.project); p.slides[0].layers[0].blocks.push({ ...b, id: 'second' }); st.setProject(p); }, pano({ pins }));
await page.waitForTimeout(200);
await page.getByRole('button', { name: /^File/ }).click();
const [over] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await page.waitForSelector('.story-report');
await over.saveAs(join(dir, 'over.story'));
const both = await (await JSZip.loadAsync(readFileSync(join(dir, 'over.story')))).file('story/slides/slide.xml').async('string');
const serves = [...both.matchAll(/js="\/\/ Midline web object: [^"]*"/g)].map((m) => m[0]);
check('saved over the file: one trigger for both pictures', serves.length === 1 && /pano_second_done/.test(serves[0]) && serves[0].match(/pano_\w+_done/g).length === 2, `${serves.length} ${serves.join().slice(0, 400)}`);

eq('no page errors', errors, []);
await browser.close();
finish();
