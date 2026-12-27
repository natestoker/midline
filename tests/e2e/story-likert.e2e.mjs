// A Likert scale saved as Storyline's own Likert question, and read back.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(e.message));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
let report = '';
const closeReport = async () => { await ed.waitForSelector('.story-report'); report = await ed.locator('.story-report').innerText(); await ed.locator('.story-report .btn-accent').click(); };
async function save(out) {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  if (out) writeFileSync(out, bytes);
  await closeReport();
  const zip = await JSZip.loadAsync(bytes);
  const parts = {};
  for (const n of Object.keys(zip.files)) if (/^story\/(slides\/[^/]+|story)\.xml$/.test(n)) parts[n] = await zip.file(n).async('string');
  return { bytes, parts };
}
async function open(bytes, name) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: bytes });
  await closeReport();
  return project();
}

const SCALE = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];
const likert = (over = {}) => {
  const b = f.createBlock('likert', 100, 60);
  return { ...b, w: 760, h: 420, props: { question: 'How much do you agree & why?', statements: [{ id: 'a', text: 'The course was easy to follow.' }, { id: 'b', text: 'I can use what I learned at work.' }, { id: 'c', text: 'I "liked" it <a lot>.' }], scale: SCALE, message: '', ...over } };
};
const slide = (name, ...blocks) => { const s = f.createSlide(name); s.layers[0].blocks = blocks; return s; };
const course = (...slides) => ({ ...f.createProject('Survey'), slides });
const slideNamed = (parts, name) => Object.entries(parts).find(([n, x]) => n.includes('/slides/') && new RegExp(`<sld [^>]*\\bname="${name}"`).test(x))?.[1] ?? '';
const attr = (xml, tag, key) => [...xml.matchAll(new RegExp(`<${tag} [^>]*?\\b${key}="([^"]*)"`, 'g'))].map((m) => m[1]);
const element = (xml, tag) => new RegExp(`<${tag} [\\s\\S]*?</${tag}>`).exec(xml)?.[0] ?? '';

// ---------- saved ----------
const mc = f.createBlock('multipleChoice', 80, 80);
await set(course(
  slide('Survey', likert()),
  slide('Seven', likert({ scale: ['1', '2', '3', '4', '5', '6', '7'], message: 'Thanks!' })),
  slide('Both', { ...mc, h: 300 }, likert()),
  slide('Eleven', likert({ scale: Array.from({ length: 11 }, (_, i) => String(i)) })),
  slide('Own', likert(), { ...f.createBlock('text', 80, 490), name: 'Scale key', w: 300, h: 40 }),
  slide('End', f.createBlock('text', 80, 80))
));
const first = await save(process.env.LIKERT_OUT);
const xml = slideNamed(first.parts, 'Survey');
eq('one question object, its scale and a row for each statement', ['likertIntr', 'likertScale', 'likertScaleLabel', 'likertStatement'].map((t) => attr(xml, t, 'g').length), [1, 1, 10, 3]);
check('no marks are left in the XML', !/@@|undefined|="NaN"(?! modify)/.test(xml));
const [intrG] = attr(xml, 'likertIntr', 'g'), [scaleG] = attr(xml, 'likertScale', 'g');
eq('the question names its scale', [attr(xml, 'likertIntr', 'scaleG'), attr(xml, 'likertScale', 'ownerG')], [[scaleG], [intrG]]);
eq('rows belong to the question, labels to the scale', [new Set(attr(xml, 'likertStatement', 'parentG')), new Set(attr(xml, 'likertScaleLabel', 'parentG'))].map((s) => [...s]), [[intrG], [scaleG]]);
const listed = (x) => [...(/<childLst>([\s\S]*?)<\/childLst>/.exec(x)?.[1] ?? '').matchAll(/<g>([^<]+)</g)].map((m) => m[1]);
eq('the question lists its rows, last first', listed(element(xml, 'likertIntr')), attr(xml, 'likertStatement', 'g').reverse());
eq('the scale lists its labels', listed(element(xml, 'likertScale')), attr(xml, 'likertScaleLabel', 'g'));
eq('five labels are used, five are spare', attr(xml, 'likertScaleLabel', 'scaleIdx'), ['0', '1', '2', '3', '4', '-1', '-1', '-1', '-1', '-1']);
eq('the scale keeps its words', [...element(xml, 'likertScale').matchAll(/Text=&quot;([^&]*)&quot;/g)].map((m) => m[1]), SCALE);
eq('it is worth no points', /<likertIntr [\s\S]*?<intrProps [^>]*corPts="(\d+)"/.exec(xml)?.[1], '0');
eq('Submit submits it', /submitInteraction[\s\S]*?<interaction submitG="([^"]+)"/.exec(xml)?.[1], intrG);
eq('its slide is a question slide', attr(xml, 'sld', 'layoutType'), ['Quiz Questions']);
const ids = [...xml.matchAll(/ g="([0-9a-f-]{36})"/g)].map((m) => m[1]).filter((g) => !g.startsWith('00000000'));
eq('no id is used twice', ids.filter((g, i) => ids.indexOf(g) !== i), []);
const locs = [...xml.matchAll(/<likertStatement [\s\S]*?<loc l="([\d.]+)" t="([\d.]+)" r="([\d.]+)" b="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
check('rows follow each other down', locs.every((l, i) => i === 0 || l[1] === locs[i - 1][3]));
const labels = [...xml.matchAll(/<likertScaleLabel [^>]*scaleIdx="\d"[\s\S]*?<loc l="([\d.]+)" t="([\d.]+)" r="([\d.]+)" b="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
check('the columns stand over the rows', labels[0][0] > locs[0][0] && labels.at(-1)[2] <= locs[0][2] && labels[0][3] === locs[0][1]);
check('text margins are whole numbers', [...xml.matchAll(/<textMargin [^>]*>/g)].every((m) => !/\d\.\d/.test(m[0])));
check('a line says what the numbers stand for', xml.includes('1 = Strongly disagree'));
check('a scale of numbers needs no such line', !slideNamed(first.parts, 'Seven').includes('1 = 1'));
eq('a slide with a scored question keeps that one', [attr(slideNamed(first.parts, 'Both'), 'freePickOneIntr', 'g').length, attr(slideNamed(first.parts, 'Both'), 'likertIntr', 'g').length], [1, 0]);
eq('Storyline has no scale of eleven', attr(slideNamed(first.parts, 'Eleven'), 'likertIntr', 'g').length, 0);
check('the report names the tables', /Likert survey was saved as a table/.test(report));
const seven = slideNamed(first.parts, 'Seven');
const thanksG = attr(seven, 'feedBackLayer', 'g');
eq('a message is a thank you panel the question names', [thanksG.length, attr(seven, 'intrProps', 'thankFbG'), attr(seven, 'intrProps', 'feedbk')], [1, thanksG, ['intr']]);
check('and says the message', seven.includes('Thanks!'));
eq('no message, no panel', [attr(xml, 'feedBackLayer', 'g'), attr(xml, 'intrProps', 'feedbk')], [[], ['none']]);

// ---------- opened again ----------
const back = await open(first.bytes, 'survey.story');
const at = (p, name) => p.slides.find((s) => s.name === name);
const lk = at(back, 'Survey').layers[0].blocks.filter((b) => b.type === 'likert');
eq('it comes back as one Likert scale', lk.map((b) => [b.props.question, b.props.statements.map((s) => s.text), b.props.scale]), [['How much do you agree & why?', ['The course was easy to follow.', 'I can use what I learned at work.', 'I "liked" it <a lot>.'], SCALE]]);
eq('with nothing left beside it', at(back, 'Survey').layers[0].blocks.map((b) => b.type), ['likert']);
eq('the message comes back in the block, with no layer left over', [at(back, 'Seven').layers.length, at(back, 'Seven').layers[0].blocks.map((b) => b.props.message)], [1, ['Thanks!']]);
eq('an object of your own with the same name stays', at(back, 'Own').layers[0].blocks.map((b) => b.type).sort(), ['likert', 'text']);
eq('the version it was opened with is kept', back.storySource.since, 228);

// ---------- changed and saved over ----------
const before = slideNamed(first.parts, 'Seven');
await set({ ...back, slides: back.slides.map((s) => (s.name !== 'Survey' ? s : { ...s, layers: s.layers.map((l, i) => (i ? l : { ...l, blocks: l.blocks.map((b) => ({ ...b, props: { ...b.props, scale: ['No', 'Maybe', 'Yes'] } })) })) })) });
const second = await save();
const changed = slideNamed(second.parts, 'Survey');
eq('a new scale is saved', [...element(changed, 'likertScale').matchAll(/Text=&quot;([^&]*)&quot;/g)].map((m) => m[1]), ['No', 'Maybe', 'Yes']);
eq('still one question', attr(changed, 'likertIntr', 'g').length, 1);
check('the other slides are not touched', slideNamed(second.parts, 'Seven') === before);
const again = await open(second.bytes, 'survey.story');
eq('and reads back', at(again, 'Survey').layers[0].blocks.map((b) => [b.type, b.props.scale]), [['likert', ['No', 'Maybe', 'Yes']]]);

eq('no errors on the page', errors, []);
await finish(browser);
