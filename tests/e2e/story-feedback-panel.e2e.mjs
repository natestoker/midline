// A question's feedback layers show the panel, the icon and the tint that
// Storyline takes from the feedback master, with the words where the layout
// puts them. None of it is written onto the slide when the course is saved.
// The file is made up: Midline saves a small quiz, and its Correct layer is
// then put on each of the stock feedback masters a new Storyline project has.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const get = () => ed.evaluate(() => window.__forgeStore.getState().project);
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
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Quiz.story', mimeType: 'application/octet-stream', buffer: bytes });
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  return get();
}

const answer = (id, y) => ({ id, type: 'shape', name: id, x: 80, y, w: 300, h: 60, props: { kind: 'rectangle', fill: '#117788', borderColor: 'transparent', borderWidth: 0 } });
await set({
  id: 'p', title: 'Quiz', variables: [],
  slides: [{
    id: 's1', title: 'Pick', name: 'Pick', width: 960, height: 540, background: '#ffffff', triggers: [],
    question: { kind: 'pickOne', choices: [{ blockId: 'Yes', correct: true }, { blockId: 'No', correct: false }], correctLayerId: 'ok', incorrectLayerId: 'no', points: 10, maxAttempts: 1 },
    layers: [
      { id: 'base', name: 'Base', visible: true, blocks: [answer('Yes', 100), answer('No', 200)] },
      { id: 'ok', name: 'Correct', visible: false, blocks: [answer('ok-box', 300)] },
      { id: 'no', name: 'Incorrect', visible: false, blocks: [answer('no-box', 300)] }
    ]
  }]
});
const made = await save();
const madeParts = await partsOf(made);
const slidePath = Object.keys(madeParts).find((p) => /^story\/slides\/slide\w*\.xml$/.test(p));

const Z = '00000000-0000-0000-0000-000000000000';
const id = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
const rest = '<animEffect /><hLink enabled="false" trigG="' + Z + '" />';
const said = (n, words, type, ph, state) => `<feedbackTextBox g="${id(n)}" verG="${id(n + 50)}" typeName="" id="-1" name="Said ${type}" state="${state}" zOrder="${n}" rot="-1" autoFit="def" defHorzAlign="l" horzAlign="not" vertAlign="not" textDir="not" textSet="true"><tmProps /><tmCtxLst version="2"><txtTmCtx start="0" dur="5000" untilEnd="true" /></tmCtxLst><trigLst /><stateLst /><bG /><sldSz w="960" h="540" /><loc l="20" t="${n * 10}" r="220" b="${n * 10 + 30}" />${rest}<ph g="${ph}" type="${type}" /><propBag /><textMargin l="-1" t="-1" r="-1" b="-1" /><bounds l="0" t="0" r="0" b="0" /><parLst /><text>${`<Document><Content><Block><Span Text="${words}" /></Block></Content></Document>`.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</text><plain>${words}</plain><hLinkLst /></feedbackTextBox>`;
async function onMaster(layoutPath, state = 0x18007) {
  const layout = madeParts[layoutPath];
  const layoutG = /<\w+ [^>]*?internalG="([^"]+)"/.exec(layout)[1];
  const holder = (type) => new RegExp(`<ph g="([^"]+)"(?:(?!<ph g=)[\\s\\S])*?<ph type="${type}"`).exec(layout)[1];
  const zip = await JSZip.loadAsync(made);
  let n = 0;
  const xml = madeParts[slidePath].replace(/<feedBackLayer [\s\S]*?<\/feedBackLayer>/, (l) => {
    n++;
    return l.replace(/layoutG="[^"]*"/, `layoutG="${layoutG}"`).replace(/<shapeLst>[\s\S]*<\/shapeLst>/, `<shapeLst>${said(1, 'Well done', 'title', holder('title'), state)}${said(2, 'That is it', 'body', holder('body'), state)}</shapeLst>`);
  });
  if (!n) throw new Error('the saved quiz has no feedback layer');
  zip.file(slidePath, xml, { createFolders: false });
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
const correct = (p) => p.slides[0].layers.find((l) => l.blocks.some((b) => b.name === 'Said title'));
const byName = (p, name) => correct(p).blocks.find((b) => b.name === name);
const inside = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;

// ---------- the stock masters ----------
const correctLayouts = Object.keys(madeParts).filter((p) => /slideLayouts\/[^/]+\.xml$/.test(p) && /name="Correct Feedback"/.test(madeParts[p].slice(0, 1500)));
eq('a new project has three feedback masters', correctLayouts.length, 3);
for (const path of correctLayouts) {
  const p = await open(await onMaster(path));
  const l = correct(p);
  const art = l.blocks.filter((b) => b.locked);
  const panel = art.filter((b) => b.name !== 'Feedback background').sort((a, b) => b.w * b.h - a.w * a.h)[0];
  check(`${path}: a panel comes in behind the words`, !!panel && panel.x > 0 && Math.abs(panel.x * 2 + panel.w - 960) < 4 && l.blocks.indexOf(panel) < l.blocks.indexOf(byName(p, 'Said title')), JSON.stringify(l.blocks.map((b) => [b.type, b.name, b.x, b.y, b.w, b.h])));
  check(`${path}: the words sit on it`, !!panel && inside(byName(p, 'Said title'), panel) && inside(byName(p, 'Said body'), panel), JSON.stringify([panel, byName(p, 'Said title'), byName(p, 'Said body')].map((b) => b && [b.x, b.y, b.w, b.h])));
  const icon = art.find((b) => b.type === 'group');
  if (icon) check(`${path}: the icon keeps its shape on a wider slide`, Math.abs(icon.w - icon.h) <= 1 && Math.abs(icon.x * 2 + icon.w - 960) < 4, JSON.stringify([icon.x, icon.y, icon.w, icon.h]));
}

// ---------- saved again ----------
const accessible = correctLayouts.find((p) => /slideLayout\.xml$/.test(p));
const file = await onMaster(accessible);
const src = await partsOf(file);
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
const opened = await open(file);
eq('words with no alignment of their own are centered on the stock master', [byName(opened, 'Said title').props.align, byName(opened, 'Said body').props.align], ['center', 'center']);
eq('saved with no edits, every part is identical', differ(src, await partsOf(await save())), []);

let p = structuredClone(opened);
byName(p, 'Said title').x += 30;
await set(p);
const moved = await save();
const xml = (await partsOf(moved))[slidePath];
const shapes = (t) => (/<feedBackLayer [\s\S]*?<\/feedBackLayer>/.exec(t)[0].match(/<loc /g) ?? []).length;
eq('an edit on the layer does not write the panel onto the slide', shapes(xml), shapes(src[slidePath]));
check('a moved title is marked as having its own place', (Number(/name="Said title" state="(\d+)"/.exec(xml)?.[1]) & 0x2000) !== 0, /name="Said title" state="(\d+)"/.exec(xml)?.[0]);
const again = await open(moved);
eq('so it comes back where it was put', byName(again, 'Said title').x, byName(opened, 'Said title').x + 30);
eq('and the words nobody moved stay on the layout', [byName(again, 'Said body').x, byName(again, 'Said body').y], [byName(opened, 'Said body').x, byName(opened, 'Said body').y]);

const own = await open(await onMaster(accessible, 0x1a307));
eq('a title that was moved in Storyline stays where it was moved', [byName(own, 'Said title').x, byName(own, 'Said title').y], [20, 10]);
eq('nothing went wrong on the page', errors, []);
await finish(browser);
