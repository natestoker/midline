// A script written for a published Storyline course finds its objects in
// Midline's player: by data-model-id (worked out from the object's GUID), by
// object('id'), through the seekbar's data-ref hooks, and as SVG text.
import { launch, editorPage, playerPage, finish, check, eq, factory } from './harness.mjs';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const JSZip = createRequire(import.meta.url)('jszip');
const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const idOf = (g) => {
  const [a, b, c] = g.split('-');
  let v = BigInt(`0x${c}${b}${a}`), out = '';
  while (v > 0n) { out = B62[Number(v % 62n)] + out; v /= 62n; }
  return out;
};
const browser = await launch();
const f = await factory();
const box = (id, name, x, y, extra = {}) => ({ id, type: 'shape', name, x, y, w: 160, h: 80, props: { kind: 'rectangle', fill: '#1f6f54', borderColor: '#000000', borderWidth: 0, cornerRadius: 0, ...extra } });
const project = f.createDemoProject(); project.banks = [];
project.variables = [{ id: 'v1', name: 'picked', type: 'text', defaultValue: '' }];
const words = { html: '<p>+</p>', fontSize: 28, align: 'center', color: '#ffffff' };
project.slides = [{ id: 's1', name: 'Tabs', width: 960, height: 540, triggers: [{ id: 'j0', event: 'onSlideLoad', conditions: [], actions: [{ type: 'executeJs', code: '// reads progressBarFill' }] }], timeline: { duration: 10, autoAdvance: false }, layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [
  box('tab', 'Tab', 600, 200), box('place', 'Place', 60, 200), box('plus', 'Plus', 400, 60, { text: words }),
  { id: 'grp', type: 'group', name: 'Pair', x: 60, y: 380, w: 400, h: 80, props: { blocks: [box('in1', 'Inside one', 0, 0), box('in2', 'Inside two', 200, 0)] } }] }] }];
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const path = await dl.path();
const zip = await JSZip.loadAsync(readFileSync(path));
await ed.locator('.story-report .btn-accent').click();
await ed.waitForSelector('.story-report', { state: 'detached' });
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'tabs.story', mimeType: 'application/octet-stream', buffer: readFileSync(path) });
await ed.waitForSelector('.story-report', { timeout: 60000 });
await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => window.__forgeStore.getState().project);

let xml = '';
for (const n of Object.keys(zip.files)) if (/^story\/slides\/slide\w*\.xml$/.test(n)) xml += await zip.file(n).async('string');
const gOf = (name) => new RegExp(`<\\w+ g="([^"]+)"[^>]*typeName="${name}"`).exec(xml)?.[1] ?? '';
const all = (bs) => bs.flatMap((b) => [b, ...(b.type === 'group' ? all(b.props.blocks) : [])]);
const got = Object.fromEntries(all(back.slides[0].layers[0].blocks).map((b) => [b.name, b.storyId]));
for (const n of ['Tab', 'Place', 'Plus', 'Pair', 'Inside one']) { check(`${n} is in the file`, !!gOf(n)); eq(`${n} has the id Storyline publishes`, got[n], idOf(gOf(n))); }

const script = `(function () {
  function $(id) { return document.querySelector('[data-model-id="' + id + '"]'); }
  var tab = $('${got.Tab}'), place = $('${got.Place}'), plus = $('${got.Plus}'), inside = $('${got['Inside one']}');
  window.__found = [!!tab, !!place, !!plus, !!inside, object('${got.Tab}').name];
  window.__drawn = [tab.style.transform, getComputedStyle(tab).left, (tab.querySelector('path') || { getAttribute: function () {} }).getAttribute('fill'), !!document.querySelector('.slide-content')];
  var from = tab.offsetParent.getBoundingClientRect(), r = tab.getBoundingClientRect();
  tab.style.cssText += 'position:absolute !important;left:0 !important;top:0 !important;';
  gsap.set(tab, { x: r.left - from.left, y: r.top - from.top });
  tab.addEventListener('mouseenter', function () { window.__hovered = true; });
  tab.addEventListener('click', function () {
    var p = place.getBoundingClientRect(), from = tab.offsetParent.getBoundingClientRect();
    gsap.to(tab, { x: p.left - from.left, y: p.top - from.top, duration: 0.2 });
    plus.querySelector('text tspan').textContent = '-';
    GetPlayer().SetVar('picked', 'tab');
  });
  var bar = document.querySelector('input[type="range"][data-ref="progressBar"]'), fill = document.querySelector('div[data-ref="progressBarFill"]');
  window.__bar = function () { return [Number(bar.getAttribute('max')), parseFloat(/width:\\s*([\\d.]+)%/.exec(fill.getAttribute('style'))[1])]; };
})();`;
back.slides[0].triggers.push({ id: 'js', event: 'onSlideLoad', conditions: [], actions: [{ type: 'executeJs', code: script }] });
// A script that is turned off changes nothing about how the others run.
back.slides[0].triggers.push({ id: 'js-off', enabled: false, event: 'onSlideLoad', conditions: [], actions: [{ type: 'executeJs', code: 'window.__off = true; document.onclick = function (e) { return e.clientX; };' }] });
const pl = await playerPage(browser, back);
await pl.waitForFunction(() => window.__found, null, { timeout: 5000 });
eq('the script finds every object', await pl.evaluate(() => window.__found.join()), 'true,true,true,true,Tab');
eq('objects are drawn the way Storyline publishes them: placed by transform, shapes as a path', (await pl.evaluate(() => window.__drawn)).map((v) => String(v).toLowerCase().replace(/(px\)) .*/, '$1')), ['translate(600px, 200px)', '0px', '#1f6f54', 'true']);
check('a script that is turned off does not run', await pl.evaluate(() => window.__off !== true));
const at = (name) => pl.locator(`[data-model-id="${got[name]}"]`).boundingBox();
await at('Tab');
await pl.waitForTimeout(300);
const [max, w1] = await pl.evaluate(() => window.__bar());
eq('the slide keeps its length for the script', back.slides[0].timeline?.duration, 10);
eq('the seekbar length is in milliseconds', max, 10000);
await pl.waitForTimeout(500);
const w2 = (await pl.evaluate(() => window.__bar()))[1];
check('its fill follows the timeline', w2 > w1, `${w1} then ${w2}`);
await pl.locator(`[data-model-id="${got.Tab}"]`).click();
await pl.waitForTimeout(500);
check('an object with no trigger takes the pointer once a script listens', await pl.evaluate(() => window.__hovered === true));
const tab = await at('Tab'), place = await at('Place');
check('the click moved the tab onto its place', Math.abs(tab.x - place.x) < 1.5 && Math.abs(tab.y - place.y) < 1.5, JSON.stringify({ tab, place }));
check('the words changed on screen', (await pl.locator(`[data-model-id="${got.Plus}"]`).innerText()).trim() === '-');

// A copy on the same slide must not answer to the original's id.
await ed.evaluate(() => { const s = window.__forgeStore.getState(); const sl = s.project.slides[0]; s.select({ slideId: sl.id, layerId: sl.layers[0].id, blockId: sl.layers[0].blocks.find((b) => b.name === 'Tab').id, blockIds: [] }); window.__forgeStore.getState().duplicateBlocks(); });
eq('a duplicate loses the id', await ed.evaluate((id) => window.__forgeStore.getState().project.slides[0].layers[0].blocks.filter((b) => b.storyId === id).length, got.Tab), 1);
await browser.close(); finish();
