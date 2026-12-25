// A glow that only one state has, and a glow around the letters of plain text:
// drawn in the player, saved to a .story file, read back, and changed there
// without touching the rest.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(e.message));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
const partsOf = async (bytes) => {
  const parts = {};
  for (const [name, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir) parts[name] = await f.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
  return parts;
};
let report = '';
const closeReport = async () => { await ed.waitForSelector('.story-report'); report = await ed.locator('.story-report').innerText(); await ed.locator('.story-report .btn-accent').click(); };
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await closeReport();
  return bytes;
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'States.story', mimeType: 'application/octet-stream', buffer: bytes });
  await closeReport();
  return project();
}
const blockOf = (p, name, slide = 0) => p.slides[slide].layers.flatMap((l) => l.blocks).find((x) => x.name === name);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const BLUE = { color: '#0066ff', opacity: 0.4, size: 15 };
const RED = { color: '#ff0000', opacity: 1, size: 11 };
const block = (id, type, x, y, extra, props) => ({ id, type, name: id, x, y, w: 200, h: 60, ...extra, props });
const text = (id, y, extra = {}) => block(id, 'text', 40, y, extra, { fontSize: 20, color: '#112233', align: 'left', valign: 'top', html: `<p>${id}</p>` });
const shape = (id, y, extra = {}) => block(id, 'shape', 300, y, extra, { kind: 'rectangle', fill: '#3366cc', borderColor: 'transparent', borderWidth: 0 });
const course = {
  id: 'p', title: 'States', variables: [],
  slides: [{
    id: 'One', title: 'One', name: 'One', width: 960, height: 540, triggers: [],
    layers: [{ id: 'base', name: 'base', visible: true, visibleByDefault: true, blocks: [
      text('Answer', 40, { stateStyles: { selected: { glow: BLUE } } }),
      text('Lit', 120, { glow: RED }),
      text('Quiet', 200),
      shape('Box', 40, { glow: RED, stateStyles: { selected: { glow: null }, hover: { fill: '#112233' } } }),
      shape('Own', 120, { customStates: { Done: { fill: '#00aa00', glow: BLUE } }, initialState: 'custom:Done' }),
      shape('Named', 200, { stateStyles: { hover: { fill: '#112233' }, selected: { fill: '#445566' } } }),
      block('Pic', 'image', 560, 40, { stateStyles: { selected: { glow: BLUE } } }, { src: PNG, fit: 'fill', alt: '' }),
      block('Set', 'group', 560, 200, {}, { blocks: [{ ...shape('Member', 0, { stateStyles: { selected: { glow: BLUE } } }), x: 0 }] })
    ] }]
  }]
};

// ---- in the player ----
const pl = await playerPage(browser, course);
const glowOf = (id) => pl.locator(`[data-block-id="${id}"]`).first().evaluate((el) => [el, ...el.querySelectorAll('*')].map((x) => getComputedStyle(x).filter).find((f) => f !== 'none') ?? '');
await pl.waitForSelector('[data-block-id="Answer"]');
const blue = /drop-shadow\(rgba\(0, 102, 255, 0\.4/, red = /drop-shadow\(rgb\(255, 0, 0/;
eq('an answer starts with no glow', await glowOf('Answer'), '');
await pl.locator('[data-block-id="Answer"]').click();
check('and glows once selected', blue.test(await glowOf('Answer')), await glowOf('Answer'));
check('plain text can glow', red.test(await glowOf('Lit')), await glowOf('Lit'));
check('a shape has its own glow', red.test(await glowOf('Box')), await glowOf('Box'));
await pl.locator('[data-block-id="Box"]').click();
await pl.mouse.move(5, 5);
eq('which a state can take off', await glowOf('Box'), '');
check('a state the author named can glow', blue.test(await glowOf('Own')), await glowOf('Own'));
await pl.locator('[data-block-id="Pic"]').click();
check('so can a picture', blue.test(await glowOf('Pic')), await glowOf('Pic'));

// ---- to a file and back ----
await set(course);
const made = await save();
check('no glow is reported as left out', !/left out/.test(report), report);
const before = await partsOf(made);
const slide = Object.keys(before).find((p) => /^story\/slides\/slide\w*\.xml$/.test(p) && / name="One"/.test(before[p]));
// The whole object, with the copies of itself its states hold.
const tag = (xml, name) => {
  const m = new RegExp(`<(\\w+) [^>]*typeName="${name}"`).exec(xml);
  if (!m) return '';
  let depth = 0;
  for (const t of xml.slice(m.index).matchAll(new RegExp(`<(/?)${m[1]}(?=[ >/])[^>]*?(/?)>`, 'g'))) {
    if (!t[2]) depth += t[1] ? -1 : 1;
    if (!depth) return xml.slice(m.index, m.index + t.index + t[0].length);
  }
  return '';
};
// The glow each state's copy names, then the object's own.
const glows = (xml, name) => {
  const all = tag(xml, name);
  const kind = (part) => { const m = /<glow type="(\w+)" spread="([\d.]+)"/.exec(part); return m ? `${m[1]} ${m[2]}` : '-'; };
  const states = Object.fromEntries([...all.matchAll(/<state [^>]*? name="(\w+)"[\s\S]*?<\/state>/g)].map((m) => [m[1], kind(m[0])]));
  return { ...states, own: kind(all.replace(/<stateLst>[\s\S]*<\/stateLst>/, '')) };
};
eq('only the Selected copy glows', glows(before[slide], 'Answer'), { Normal: '-', Selected: 'cstm 15', own: '-' });
eq('text keeps its glow', glows(before[slide], 'Lit'), { own: 'cstm 11' });
eq('a state without the glow says so', glows(before[slide], 'Box'), { Normal: 'cstm 11', Selected: 'none 0', Hover: 'cstm 11', own: 'cstm 11' });
eq('a named state has it', glows(before[slide], 'Own'), { Normal: '-', Done: 'cstm 15', own: '-' });

const opened = await open(made);
const low = (g) => (g ? { ...g, color: g.color.toLowerCase() } : g);
const inState = (p, n, s) => { const b = blockOf(p, n); return low((b.stateStyles?.[s] ?? b.customStates?.[s])?.glow); };
eq('they all come back', [inState(opened, 'Answer', 'selected'), low(blockOf(opened, 'Answer').glow), low(blockOf(opened, 'Lit').glow), low(blockOf(opened, 'Box').glow), inState(opened, 'Box', 'selected'), inState(opened, 'Box', 'hover'), inState(opened, 'Own', 'Done'), inState(opened, 'Pic', 'selected')],
  [BLUE, undefined, RED, RED, null, undefined, BLUE, BLUE]);
const again = await partsOf(await save());
eq('saved with no edits, every part is identical', Object.keys({ ...before, ...again }).filter((k) => before[k] !== again[k]), []);

// ---- a changed state ----
const p2 = structuredClone(opened);
delete blockOf(p2, 'Answer').stateStyles.selected.glow;
blockOf(p2, 'Quiet').glow = BLUE;
delete blockOf(p2, 'Box').stateStyles.selected.glow;
blockOf(p2, 'Own').customStates.Done.glow = RED;
blockOf(p2, 'Named').stateStyles.selected.glow = BLUE;
await set(p2);
const edited = await partsOf(await save());
eq('only the slide is written', Object.keys({ ...before, ...edited }).filter((k) => before[k] !== edited[k]), [slide]);
const strip = (xml) => xml.replace(/<glow\b[^>]*?(\/>|>[\s\S]*?<\/glow>)/g, '');
eq('and only its glows', strip(edited[slide]) === strip(before[slide]), true);
eq('each on its own state', [glows(edited[slide], 'Answer'), glows(edited[slide], 'Quiet').own, glows(edited[slide], 'Box').Selected, glows(edited[slide], 'Own'), glows(edited[slide], 'Named')], [
  { Normal: '-', Selected: 'none 0', own: '-' }, 'cstm 15', 'cstm 11', { Normal: '-', Done: 'cstm 11', own: '-' }, { Normal: '-', Hover: '-', Selected: 'cstm 15', own: '-' }]);
eq('the picture is untouched', tag(edited[slide], 'Pic') === tag(before[slide], 'Pic'), true);

// The object's own glow and a state's changed together.
const p3 = structuredClone(opened);
blockOf(p3, 'Box').glow = BLUE;
blockOf(p3, 'Answer').glow = RED;
await set(p3);
const both = await partsOf(await save());
eq('a new glow reaches the states that had the old one', glows(both[slide], 'Box'), { Normal: 'cstm 15', Selected: 'none 0', Hover: 'cstm 15', own: 'cstm 15' });
eq('and leaves a state with its own alone', glows(both[slide], 'Answer'), { Normal: 'cstm 11', Selected: 'cstm 15', own: 'cstm 11' });

// ---- a state copy that leaves the glow out, as Storyline writes them ----
const zip = await JSZip.loadAsync(made);
const lean = tag(before[slide], 'Box').replace(/(<state [^>]*? name="Hover"[\s\S]*?)<glow type="cstm"[\s\S]*?<\/glow>/, '$1');
zip.file(slide, before[slide].replace(tag(before[slide], 'Box'), lean));
const sparse = await open(await zip.generateAsync({ type: 'nodebuffer' }));
eq('it glows like the object', [inState(sparse, 'Box', 'hover'), inState(sparse, 'Box', 'selected')], [undefined, null]);

// ---- the editor ----
await set(structuredClone(opened));
await ed.locator(`[data-block-id="${blockOf(opened, 'Answer').id}"]`).first().click();
await ed.getByRole('tab', { name: /Effects/ }).or(ed.getByRole('button', { name: /^Effects/ })).first().click();
const box = ed.getByLabel('Glow when selected', { exact: true });
if (!(await box.isVisible())) await ed.getByText('States', { exact: false }).first().click();
eq('the panel shows the glow', await box.isChecked(), true);
eq('the panel passes axe', await axeViolations(ed, '.sidebar-right'), []);
await box.uncheck();
eq('and takes it off', inState(await project(), 'Answer', 'selected'), undefined);
await box.check();
eq('or puts one on', inState(await project(), 'Answer', 'selected')?.size, 11);
eq('nothing went wrong on the page', errors, []);
await finish(browser);
