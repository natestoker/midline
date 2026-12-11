// Exit animations through the Storyline round trip: each object's entrance
// and exit are written as <entr> and <exit> and read back the same.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const fx = (type, direction, duration = 0.5) => ({ type, duration, ease: 'power2.out', ...(direction ? { direction } : {}) });
const shape = (id, x, timing) => ({ id, type: 'shape', name: id, x, y: 40, w: 80, h: 80, timing: { start: 0, end: 3, ...timing }, props: { kind: 'rectangle', fill: '#336699', borderColor: 'transparent', borderWidth: 0 } });
const cases = {
  FadeOut: { animOut: fx('fade') },
  FlyOutDown: { animOut: fx('slide', 'up') },
  FlyOutLeft: { animIn: fx('slide', 'up'), animOut: fx('slide', 'right') },
  WipeOut: { animOut: fx('wipe', 'left') },
  FloatOut: { animOut: fx('rise', 'down') },
  ZoomOut: { animOut: fx('zoom') },
  SpinOut: { animIn: fx('fade'), animOut: fx('spin') },
  GrowOut: { animOut: fx('grow', undefined, 1.25) },
  BlurOut: { animOut: fx('blur') },
  Stacked: { animOut: fx('fade'), animOutStack: [fx('zoom')] }
};
const project = f.createDemoProject();
project.banks = [];
project.slides = [{ id: 's1', name: 'Exits', width: 960, height: 540, triggers: [], timeline: { duration: 5, autoAdvance: false },
  layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: Object.entries(cases).map(([id, t], i) => shape(id, 20 + i * 90, t)) }] }];

const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').textContent();
check('the report says the blur and the stacked exit became JavaScript triggers', report.includes('Kept as JavaScript triggers') && report.includes('stacked entrance and exit effects') && !report.includes('no Storyline match') && !report.includes('kept only the first'), report.slice(0, 400));
await ed.locator('.story-report .btn-accent').click();

const zip = await JSZip.loadAsync(readFileSync(file));
const xml = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).join('');
const animOf = (name) => {
  const at = xml.indexOf(`name="${name}"`);
  const from = xml.indexOf('<animEffect', at);
  return xml.slice(from, xml.indexOf('</animEffect>', from) + 13);
};
eq('a fade out is written as <exit>', animOf('FadeOut'), '<animEffect><exit><fade dur="PT0.5S" lvl="none" easingDir="none" easingType="lin" dir="none" /></exit></animEffect>');
check('fly out keeps its side', animOf('FlyOutDown').includes('<exit><fly') && animOf('FlyOutDown').includes('dir="b"') && animOf('FlyOutLeft').includes('<exit><fly dur="PT0.5S" lvl="none" easingDir="out" easingType="cubic" dir="l" />'));
check('an entrance and an exit sit side by side', /<animEffect><entr><fly [^>]*\/><\/entr><exit><fly [^>]*\/><\/exit><\/animEffect>/.test(animOf('FlyOutLeft')));
check('the blur and the stack leave no native exit behind (the script plays them)', !animOf('BlurOut').includes('<exit>') && !animOf('Stacked').includes('<exit>'), [animOf('BlurOut'), animOf('Stacked')]);
check('wipe, float, zoom, spin and grow are written as themselves', animOf('WipeOut').includes('<exit><wipe') && animOf('FloatOut').includes('<float') && animOf('FloatOut').includes('dir="desc"') && animOf('ZoomOut').includes('<exit><zoom') && animOf('SpinOut').includes('<exit><spin') && animOf('GrowOut').includes('<exit><growShrink dur="PT1.25S"'));

check('grow, spin and swivel carry dir="none" (Storyline calls the slide invalid without it)', ['growShrink', 'spin', 'swivel'].every((tag) => (xml.match(new RegExp('<' + tag + ' [^>]*>', 'g')) ?? []).every((t) => t.includes('dir="none"'))), (xml.match(/<(growShrink|spin|swivel) [^>]*>/g) ?? []));

await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Exits.story', mimeType: 'application/octet-stream', buffer: readFileSync(file) });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => Object.fromEntries(window.__forgeStore.getState().project.slides[0].layers[0].blocks.map((b) => [b.name, [b.timing?.animIn?.type ?? null, b.timing?.animOut?.type ?? null, b.timing?.animOut?.direction ?? null, b.timing?.animOut?.duration ?? null, ...(b.timing?.animOutStack ? [b.timing.animOutStack.map((a) => a.type)] : [])]])));
eq('every exit comes back with its type, side and length (blur and the stack through the script)', back, {
  FadeOut: [null, 'fade', null, 0.5],
  FlyOutDown: [null, 'slide', 'up', 0.5],
  FlyOutLeft: ['slide', 'slide', 'right', 0.5],
  WipeOut: [null, 'wipe', 'left', 0.5],
  FloatOut: [null, 'rise', 'down', 0.5],
  ZoomOut: [null, 'zoom', null, 0.5],
  SpinOut: ['fade', 'spin', null, 0.5],
  GrowOut: [null, 'grow', null, 1.25],
  BlurOut: [null, 'blur', null, 0.5],
  Stacked: [null, 'fade', null, 0.5, ['zoom']]
});
eq('and the objects still leave at 3 seconds', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.map((b) => b.timing?.end)), Array(10).fill(3));

await browser.close();
finish();
