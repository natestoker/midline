// File > Question settings: many questions changed at once, then saved over a
// Storyline file with nothing but those settings changed.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const ZERO = '00000000-0000-0000-0000-000000000000';
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));

const box = (id, name, x, y) => ({ id, type: 'shape', name, x, y, w: 160, h: 70, props: { kind: 'rectangle', fill: '#117788', borderColor: 'transparent', borderWidth: 0 } });
const slide = (id, name, blocks, more = {}) => ({ id, title: name, name, width: 960, height: 540, background: '#ffffff', triggers: [], layers: [{ id: `${id}-base`, name: 'Base', visibleByDefault: true, blocks }], ...more });
const mc = (id, name, props = {}) => slide(id, name, [{ id: `${id}-mc`, type: 'multipleChoice', name, x: 80, y: 80, w: 700, h: 360, props: { question: `${name}?`, choices: [{ id: 'a', text: 'Yes' }, { id: 'b', text: 'No' }], correctChoiceIds: ['a'], allowMultiple: false, feedbackCorrect: 'Right.', feedbackIncorrect: 'Wrong.', ...props } }]);
const own = (id, name, more = {}) => {
  const s = slide(id, name, [box(`${id}x`, 'Yes', 80, 200), box(`${id}y`, 'No', 80, 320)], { question: { kind: 'pickOne', choices: [{ blockId: `${id}x`, correct: true }, { blockId: `${id}y` }], correctLayerId: `${id}-ok`, incorrectLayerId: `${id}-no`, maxAttempts: 1, ...more } });
  for (const [k, words] of [['ok', 'Correct'], ['no', 'Incorrect']]) s.layers.push({ id: `${id}-${k}`, name: words, visibleByDefault: false, blocks: [{ id: `${id}-${k}t`, type: 'text', name: words, x: 200, y: 60, w: 400, h: 60, props: { html: `<p>${words}</p>` } }] });
  return s;
};
const course = {
  id: 'p', title: 'Settings', variables: [], scenes: [{ id: 'a', name: 'First' }, { id: 'b', name: 'Second' }],
  slides: [{ ...slide('intro', 'Intro', [box('b0', 'Start', 80, 80)]), sceneId: 'a' }, own('one', 'Own one'), own('two', 'Own two'), { ...mc('three', 'Block three', { maxAttempts: 2 }), sceneId: 'b' }]
};
const get = () => ed.evaluate(() => window.__forgeStore.getState().project);
const set = (p) => ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p);
async function save() {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  const bytes = readFileSync(await dl.path());
  await ed.waitForSelector('.story-report');
  const report = await ed.locator('.story-report').innerText();
  await ed.locator('.story-report .btn-accent').click();
  const parts = {};
  for (const [name, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir) parts[name] = await f.async(/\.(xml|rels)$/.test(name) ? 'string' : 'base64');
  return { bytes, parts, report };
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Set.story', mimeType: 'application/octet-stream', buffer: bytes });
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  return get();
}
const dialog = async () => { await ed.getByRole('button', { name: 'Change the whole course' }).click(); await ed.locator('.menu-item', { hasText: 'Question settings' }).click(); await ed.waitForSelector('.qs'); };
const field = (label) => ed.locator('.qs-grid').getByLabel(label);
const go = ed.locator('.qs .btn-accent');
const status = () => ed.locator('.qs [role=status]').innerText();
const slidesOf = (parts) => Object.keys(parts).filter((k) => /^story\/slides\/slide[^/]*\.xml$/.test(k));
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k] && !k.startsWith('docProps/')).sort();
const intr = (x) => /<intrProps [^>]*>/.exec(x)?.[0] ?? '';
const at = (x, name) => new RegExp(` ${name}="([^"]*)"`).exec(x)?.[1];
const part = (parts, name) => slidesOf(parts).find((k) => new RegExp(`<sld [^>]*name="${name}"`).test(parts[k]));

// ---------- the dialog ----------
await set(course);
await dialog();
eq('it lists the questions', await ed.locator('.qs .fr-snippet').allInnerTexts(), ['Own one', 'Own two', 'Block three?']);
check('nothing can be applied before a setting is chosen', await go.isDisabled());
eq('axe: dark', await axeViolations(ed, '.modal-content'), []);
await ed.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
eq('axe: light', await axeViolations(ed, '.modal-content'), []);
await ed.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
await ed.locator('.qs-pool').selectOption({ label: 'Scene: First (2)' });
eq('a scene picks its questions', await ed.locator('.qs .fr-item input').evaluateAll((x) => x.map((i) => i.checked)), [true, true, false]);
await ed.getByLabel('All questions').check();
await field('Points').fill('20');
eq('points work on a slide\'s own questions', [await ed.locator('.qs-grid .hint').allInnerTexts(), await go.innerText()], [['Works on 2 of the 3 picked.'], 'Change 2 questions']);
await field('Attempts').selectOption('2');
eq('only what changes is counted', await go.innerText(), 'Change 2 questions');
check('it offers Try again layers', /Add a Try again layer to the 2 questions/.test(await ed.locator('.qs').innerText()));
await field('Answers').selectOption('on');
await go.click();
check('it says what it did', /Changed 3 questions/.test(await status()), await status());
let p = await get();
eq('attempts, points and shuffle', p.slides.slice(1, 3).map((s) => [s.question.maxAttempts, s.question.points, s.question.shuffle, s.layers.length]), [[2, 20, true, 4], [2, 20, true, 4]]);
eq('and the quiz block', [p.slides[3].layers[0].blocks[0].props.maxAttempts, p.slides[3].layers[0].blocks[0].props.shuffle], [2, true]);
await ed.locator('.qs-bar input').press('Escape');
await ed.evaluate(() => window.__forgeStore.getState().undo());
eq('one undo puts it all back', (await get()).slides, course.slides);

// ---------- the learner ----------
await dialog();
await field('Attempts').selectOption('3');
await go.click();
const learner = structuredClone(await get());
await ed.locator('.modal-header button').click();
learner.slides = learner.slides.slice(1, 2);
const pl = await playerPage(browser, learner);
await pl.locator('[data-block-id="oney"]').click();
await pl.getByRole('button', { name: 'Submit' }).click();
check('a wrong answer shows Try again', await pl.getByText('Have another go').isVisible());

// ---------- saved over a Storyline file ----------
await set(course);
const first = await save();
eq('a quiz block saves its attempts, with a Try Again layer', [at(intr(first.parts[part(first.parts, 'Block three')]), 'attempts'), (first.parts[part(first.parts, 'Block three')].match(/defaultName="Try Again"/g) ?? []).length], ['two', 1]);
// The quiz block as Storyline's Form view keeps it: its answers are radio
// buttons that belong to the question.
const formZip = await JSZip.loadAsync(first.bytes);
{
  const path = part(first.parts, 'Block three');
  let x = first.parts[path].replace(/freePickOneIntr/g, 'multiChoiceIntr');
  const g = /<multiChoiceIntr g="([^"]+)"/.exec(x)[1];
  for (const m of [...x.matchAll(/<intrFreeChoice [^>]*?shpG="([^"]+)"[\s\S]*?correct="(\w+)"/g)]) {
    const start = x.indexOf(`<roundRect g="${m[1]}"`);
    let depth = 0, end = start;
    for (const t of x.slice(start).matchAll(/<(\/?)roundRect\b[^>]*?(\/?)>/g)) { if (t[2]) continue; depth += t[1] ? -1 : 1; if (!depth) { end = start + t.index; break; } }
    x = `${x.slice(0, start)}<radio parentG="${g}"${x.slice(start + '<roundRect'.length, end)}<scoreData correct="${m[2]}" /></radio>${x.slice(end + '</roundRect>'.length)}`;
  }
  x = x.replace(/ attempts="two"/, ' attempts="one"').replace(/ tryFbG="[^"]*"/, ` tryFbG="${ZERO}"`).replace(/<feedBackLayer (?:(?!<feedBackLayer )[\s\S])*?defaultName="Try Again"[\s\S]*?<\/feedBackLayer>/, '');
  formZip.file(path, x);
}
const file = await formZip.generateAsync({ type: 'nodebuffer' });
p = await open(file);
const form = p.slides[3].layers[0].blocks.find((b) => b.type === 'multipleChoice');
eq('a Form view question comes in as a quiz block, with its attempts', form?.props.maxAttempts, 1);
const before = await save();
await dialog();
await field('Attempts').selectOption('3');
await field('Points').fill('5');
await field('Answers').selectOption('on');
await go.click();
await ed.locator('.modal-header button').click();
const after = await save();
const names = ['Own one', 'Own two', 'Block three'];
eq('only the question slides change', differ(before.parts, after.parts), names.map((n) => part(before.parts, n)).sort());
check('none is written new', !/written new|rebuilt/i.test(after.report), after.report);
for (const n of names) {
  const a = before.parts[part(before.parts, n)], b = after.parts[part(before.parts, n)], q = intr(b);
  const tryG = at(q, 'tryFbG');
  eq(`${n}: its settings`, [at(q, 'attempts'), at(q, 'shuffle'), at(q, 'corPts'), at(q, 'showTryFb')], ['three', 'true', n === 'Block three' ? at(intr(a), 'corPts') : '5', 'true']);
  const layer = new RegExp(`<feedBackLayer g="${tryG}"(?:(?!</feedBackLayer>)[\\s\\S])*</feedBackLayer>`).exec(b)?.[0] ?? '';
  check(`${n}: its Try Again layer is there and closes`, /defaultName="Try Again"/.test(layer) && layer.includes(`hideG="${tryG}"`), layer.slice(0, 300));
  const bare = (x) => x.replace(layer, '').replace(/<intrProps [^>]*>/, '');
  eq(`${n}: nothing else moved`, bare(b) === bare(a), true);
  const ids = [...b.matchAll(/<(?:feedBackLayer|sldLayer) [^>]*? id="(\d+)"/g)].map((m) => m[1]);
  eq(`${n}: layer ids stay apart`, new Set(ids).size, ids.length);
}
const again = await open(after.bytes);
eq('it opens again with the settings', [again.slides[1].question.maxAttempts, again.slides[2].question.points, !!again.slides[1].question.tryAgainLayerId, again.slides[3].layers[0].blocks.find((b) => b.type === 'multipleChoice')?.props.maxAttempts, again.slides[3].layers.length], [3, 5, true, 3, 1]);

await dialog();
await field('Feedback').selectOption('off');
await go.click();
await ed.locator('.modal-header button').click();
const quiet = await save();
eq('no feedback is one word in two slides', differ(after.parts, quiet.parts), ['Own one', 'Own two'].map((n) => part(before.parts, n)).sort());
eq('and nothing else', ['Own one', 'Own two'].map((n) => { const k = part(before.parts, n); return quiet.parts[k] === after.parts[k].replace(/feedbk="intr"/, 'feedbk="none"'); }), [true, true]);

eq('no errors on the page', errors, []);
await finish(browser);
