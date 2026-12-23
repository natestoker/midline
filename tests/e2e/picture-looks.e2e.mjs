// A picture's crop, flip, colors and clip: set in the inspector, drawn on the
// canvas, read from a .story file and written back without touching the rest.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
const partsOf = async (bytes) => {
  const parts = {};
  for (const [name, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir) parts[name] = await f.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
  return parts;
};
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  return bytes;
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Pictures.story', mimeType: 'application/octet-stream', buffer: bytes });
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  return project();
}
const blockOf = (p, name) => p.slides[0].layers[0].blocks.find((x) => x.name === name);

// Left half black, right half white, 100 by 50.
const src = await ed.evaluate(() => {
  const c = document.createElement('canvas'); c.width = 100; c.height = 50;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 100, 50); x.fillStyle = '#000'; x.fillRect(0, 0, 50, 50);
  return c.toDataURL('image/png');
});
const pic = (id, x, y, extra = {}, more = {}) => ({ id, type: 'image', name: id, x, y, w: 200, h: 100, ...more, props: { src, fit: 'fill', alt: id, ...extra } });
await set({
  id: 'p', title: 'Pictures', variables: [],
  slides: [{ id: 's1', title: 'Pictures', name: 'Pictures', width: 960, height: 540, background: '#808080', triggers: [], layers: [{ id: 'base', name: 'Base', visible: true, blocks: [
    pic('Plain', 40, 40),
    pic('Red', 280, 40, { look: { recolor: { kind: 'color', color: '#EA0029' } } }),
    pic('Cropped', 520, 40, { look: { crop: { l: 0.5, t: 0, r: 0, b: 0, ar: 2 } } }),
    pic('Flipped', 40, 200, { look: { flipH: true } }),
    pic('Round', 280, 200, { look: { corners: [0.25, 0.25], brightness: 20 } }),
    { id: 'Filled', type: 'shape', name: 'Filled', x: 40, y: 360, w: 200, h: 100, props: { kind: 'ellipse', fill: '#112233', borderColor: 'transparent', borderWidth: 0 } },
    pic('Hover', 520, 200, { look: { recolor: { kind: 'grayscale' } } }, { stateStyles: { hover: { look: { brightness: 10 } } } })
  ] }] }]
});

// The color a picture shows at a fraction of its box, as drawn on the canvas.
async function colorAt(name, fx, fy = 0.5) {
  const box = await ed.locator(`[data-block-id="${name}"]`).first().boundingBox();
  const shot = await ed.screenshot({ clip: { x: Math.round(box.x + box.width * fx), y: Math.round(box.y + box.height * fy), width: 2, height: 2 } });
  return ed.evaluate(async (b64) => {
    const i = new Image(); i.src = `data:image/png;base64,${b64}`; await i.decode();
    const c = document.createElement('canvas'); c.width = 2; c.height = 2;
    const x = c.getContext('2d'); x.drawImage(i, 0, 0);
    return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, shot.toString('base64'));
}
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 4);
async function shows(label, name, fx, want, fy) { const got = await colorAt(name, fx, fy); check(label, near(got, want), got.join()); }
await ed.waitForTimeout(400);
await shows('one color turns white into the color', 'Red', 0.75, [234, 0, 41]);
await shows('and leaves black black', 'Red', 0.25, [0, 0, 0]);
await shows('a crop shows only the kept half', 'Cropped', 0.2, [255, 255, 255]);
await shows('a flip turns the picture over', 'Flipped', 0.75, [0, 0, 0]);
await shows('brightness lifts black', 'Round', 0.25, [51, 51, 51]);
await shows('a rounded corner is cut away', 'Round', 0.01, await colorAt('Round', -0.03), 0.02);

// To a file and back.
const made = await save();
const slidePath = Object.keys(await partsOf(made)).find((p) => /^story\/slides\/slide\w*\.xml$/.test(p));
const opened = await open(made);
const look = (p, n) => blockOf(p, n)?.props.look;
eq('one color comes back', [look(opened, 'Red')?.recolor?.kind, look(opened, 'Red')?.recolor?.color?.toUpperCase()], ['color', '#EA0029']);
check('the crop comes back', Math.abs((look(opened, 'Cropped')?.crop?.l ?? 0) - 0.5) < 0.011, JSON.stringify(look(opened, 'Cropped')));
eq('the flip comes back', look(opened, 'Flipped')?.flipH, true);
eq('rounded corners and brightness come back', [look(opened, 'Round')?.corners?.map((v) => Math.round(v * 100)), look(opened, 'Round')?.brightness], [[25, 25], 20]);
eq('a plain picture has no look', look(opened, 'Plain'), undefined);
eq('a state keeps its own look', blockOf(opened, 'Hover')?.stateStyles?.hover?.look, { brightness: 10 });
const before = await partsOf(made), same = await partsOf(await save());
eq('saved with no edits, every part is identical', Object.keys({ ...before, ...same }).filter((k) => before[k] !== same[k]), []);

// The inspector.
const id = blockOf(opened, 'Plain').id;
await ed.locator(`[data-block-id="${id}"]`).first().click();
const bright = ed.getByLabel('Brightness', { exact: true });
await bright.scrollIntoViewIfNeeded();
await bright.fill('30');
await ed.getByLabel('Crop left', { exact: true }).fill('50');
await ed.keyboard.press('Tab');
await ed.getByLabel('Flip top to bottom').check();
await ed.getByLabel('Recolor', { exact: true }).selectOption('grayscale');
await ed.waitForTimeout(300);
const now = look(await project(), 'Plain');
eq('the inspector sets the look', [now?.brightness, now?.crop?.l, now?.flipV, now?.recolor?.kind], [30, 0.5, true, 'grayscale']);
eq('the picture settings pass axe', await axeViolations(ed, '.sidebar-right'), []);

const edited = await partsOf(await save());
const tag = (xml, name) => new RegExp(`<pic [^>]*typeName="${name}"[\\s\\S]*?</pic>`).exec(xml)?.[0] ?? '';
check('the changed picture is written', /<brightness val="Custom" level="30"/.test(edited[slidePath]));
eq('the pictures beside it are untouched', ['Red', 'Cropped', 'Flipped', 'Round', 'Hover'].filter((n) => !tag(before[slidePath], n) || tag(before[slidePath], n) !== tag(edited[slidePath], n)), []);
eq('no other part changed', Object.keys({ ...before, ...edited }).filter((k) => before[k] !== edited[k]), [slidePath]);

// A new look on a picture with states: Normal follows, hover keeps its own.
const p2 = structuredClone(opened);
blockOf(p2, 'Hover').props.look = { ...blockOf(p2, 'Hover').props.look, contrast: 40 };
await set(p2);
const third = await open(await save());
eq('the new setting comes back', look(third, 'Hover')?.contrast, 40);
eq('and hover keeps its look', blockOf(third, 'Hover')?.stateStyles?.hover?.look, { brightness: 10 });
// A shape filled with a picture: its colors change inside the shape.
const zip = await JSZip.loadAsync(made);
const assetG = /assetG="([^"]+)"/.exec(tag(before[slidePath], 'Plain'))[1];
const oval = /<oval [^>]*typeName="Filled"[\s\S]*?<\/oval>/;
const fill = `<picFill tile="false" trans="0" assetG="${assetG}" rot="true"><offset l="0" t="0" r="0" b="0" /><tile x="0" y="0" scaleX="100" scaleY="100" align="1" mirror="Tile" /><sourceRect l="0" t="0" r="58" b="58" /><pic><brightness val="Normal" level="0" /><contrast val="Normal" level="0" /><recolor val="None"><clr /></recolor><blend mode="ovrly"><clr><srgbClr val="1888E7" /></clr></blend></pic></picFill>`;
zip.file(slidePath, before[slidePath].replace(oval, (o) => o.replace(/<solidFill>[\s\S]*?<\/solidFill>/, fill)), { createFolders: false });
const filledFile = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
const p4 = await open(filledFile);
const filled = blockOf(p4, 'Filled');
eq('a picture fill keeps the color laid over it', [filled?.type, filled?.props.look?.blend], ['image', { mode: 'overlay', color: '#1888E7' }]);
filled.props.look = { ...filled.props.look, brightness: 25 };
await set(p4);
const refilled = (await partsOf(await save()))[slidePath];
const want = (await partsOf(filledFile))[slidePath].replace(oval, (o) => o.replace('<brightness val="Normal" level="0" />', '<brightness val="Custom" level="25" />'));
check('and only its brightness changes in the file', refilled === want);
eq('nothing went wrong on the page', errors, []);
await finish(browser);
