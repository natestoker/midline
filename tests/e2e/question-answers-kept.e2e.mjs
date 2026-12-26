// Deleting an answer, changing which one is right and resizing a question,
// saved over a Storyline file with the rest of the slide left alone.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));

const box = (id, name, x, y, fill = '#117788') => ({ id, type: 'shape', name, x, y, w: 160, h: 70, props: { kind: 'rectangle', fill, borderColor: 'transparent', borderWidth: 0 } });
const slide = (id, name, blocks, more = {}) => ({ id, title: name, name, width: 960, height: 540, background: '#ffffff', triggers: [], layers: [{ id: `${id}-base`, name: 'Base', visibleByDefault: true, blocks }], ...more });
const own = (id, name, blocks, question) => {
  const s = slide(id, name, blocks, { question: { correctLayerId: `${id}-ok`, incorrectLayerId: `${id}-no`, maxAttempts: 1, ...question } });
  for (const [k, words] of [['ok', 'Correct'], ['no', 'Incorrect']]) s.layers.push({ id: `${id}-${k}`, name: words, visibleByDefault: false, blocks: [{ id: `${id}-${k}t`, type: 'text', name: words, x: 200, y: 60, w: 400, h: 60, props: { html: `<p>${words}</p>`, fontSize: 24, color: '#111111', align: 'left' } }] });
  return s;
};
const course = {
  id: 'p', title: 'Answers', variables: [], scenes: [{ id: 'a', name: 'First' }],
  slides: [
    own('pick', 'Pick', [box('p1', 'One', 80, 100), box('p2', 'Two', 80, 200), box('p3', 'Three', 80, 300), box('p4', 'Beside', 600, 100, '#884400')], { kind: 'pickOne', choices: [{ blockId: 'p1', correct: true }, { blockId: 'p2' }, { blockId: 'p3' }] }),
    own('drag', 'Drag', [box('t1', 'Left bin', 80, 380, '#334455'), box('t2', 'Right bin', 500, 380, '#554433'), box('d1', 'Item one', 80, 60), box('d2', 'Item two', 300, 60), box('d3', 'Item three', 520, 60)], { kind: 'dragDrop', choices: [{ blockId: 'd1', targetId: 't1' }, { blockId: 'd2', targetId: 't2' }, { blockId: 'd3', targetId: 't2' }] }),
    slide('form', 'Form', [{ id: 'f-mc', type: 'multipleChoice', name: 'Form', x: 80, y: 80, w: 700, h: 360, props: { question: 'Form?', choices: [{ id: 'a', text: 'Yes' }, { id: 'b', text: 'No' }], correctChoiceIds: ['a'], allowMultiple: false, feedbackCorrect: 'Right', feedbackIncorrect: 'Wrong' } }]),
    slide('end', 'End', [{ id: 'res', type: 'results', name: 'Results', x: 80, y: 80, w: 600, h: 300, props: { heading: 'Your score', passMessage: 'Passed', failMessage: 'Not yet', noScoreMessage: '', showPassMark: true, fontSize: 24, align: 'center' } }])
  ]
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
  for (const [name, f] of Object.entries((await JSZip.loadAsync(bytes)).files)) if (!f.dir && /\.xml$/.test(name)) parts[name] = await f.async('string');
  return { bytes, parts, report };
}
async function open(bytes) {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Answers.story', mimeType: 'application/octet-stream', buffer: bytes });
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  return get();
}
const part = (parts, name) => Object.keys(parts).find((k) => /^story\/slides\/slide[^/]*\.xml$/.test(k) && new RegExp(`<(?:sld|rsltSld)\\b[^>]*name="${name}"`).test(parts[k]));
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k] && !k.startsWith('docProps/')).sort();
const at = (x, name) => new RegExp(` ${name}="([^"]*)"`).exec(x)?.[1];
const answersIn = (x) => [...x.matchAll(/<intrFreeChoice [^>]*?shpG="([^"]+)" matchShpG="([^"]+)"[\s\S]*?correct="(\w+)"[\s\S]*?<\/intrFreeChoice>/g)].map((m) => ({ shape: m[1], target: m[2], correct: m[3] }));
// The whole element with this id, whatever is nested in it.
const element = (x, g) => {
  const open = new RegExp(`<(\\w+) [^>]*?(?<= )g="${g}"`).exec(x);
  if (!open) return '';
  let depth = 0;
  for (const t of x.slice(open.index).matchAll(new RegExp(`<(/?)${open[1]}\\b[^>]*?(/?)>`, 'g'))) { if (t[2]) continue; depth += t[1] ? -1 : 1; if (!depth) return x.slice(open.index, open.index + t.index + t[0].length); }
  return '';
};
const locOf = (el) => { const all = [...el.matchAll(/<loc [^>]*>/g)].at(-1)[0]; return ['l', 't', 'r', 'b'].map((k) => Math.round(Number(at(all, k)))); };

await set(course);
const made = await save();
// The multiple choice question as Storyline's Form view keeps it: its answers
// are radio buttons that belong to the question.
const zip = await JSZip.loadAsync(made.bytes);
{
  const path = part(made.parts, 'Form');
  let x = made.parts[path].replace(/freePickOneIntr/g, 'multiChoiceIntr');
  const g = /<multiChoiceIntr g="([^"]+)"/.exec(x)[1];
  for (const a of answersIn(x)) {
    const old = element(x, a.shape);
    x = x.replace(old, () => old.replace(/^<roundRect/, `<radio parentG="${g}"`).replace(/<\/roundRect>$/, `<scoreData correct="${a.correct}" /></radio>`));
  }
  zip.file(path, x);
}
const file = await zip.generateAsync({ type: 'nodebuffer' });

// ---------- answers ----------
let p = await open(file);
const named = (s, n) => s.layers[0].blocks.find((b) => b.name === n);
const before = await save();
const S = (name) => p.slides.find((s) => s.name === name);
eq('both questions come in with their answers', [S('Pick').question.choices.length, S('Drag').question.choices.length], [3, 3]);
const remove = (id) => ed.evaluate((x) => window.__forgeStore.getState().deleteBlock(x), id);
await remove(named(S('Pick'), 'Three').id);
await remove(named(S('Drag'), 'Item one').id);
const fewer = await save();
eq('only the two question slides change', differ(before.parts, fewer.parts), ['Pick', 'Drag'].map((n) => part(before.parts, n)).sort());
check('neither is rebuilt or written new', !/written new|rebuilt|re-made/i.test(fewer.report), fewer.report);
for (const [n, i] of [['Pick', 2], ['Drag', 0]]) {
  const a = before.parts[part(before.parts, n)], b = fewer.parts[part(before.parts, n)];
  const lost = answersIn(a)[i].shape;
  eq(`${n}: the answer is off the question`, answersIn(b), answersIn(a).filter((x) => x.shape !== lost));
  check(`${n}: nothing names its object`, !b.includes(lost));
  const order = (x) => [...(/<order>([\s\S]*?)<\/order>/.exec(x)?.[1] ?? '').matchAll(/<g>([^<]+)/g)].map((m) => m[1]);
  eq(`${n}: nor does the order of the items`, order(b), order(a).filter((g) => g !== lost));
  const rest = answersIn(b)[0].shape;
  check(`${n}: the other answers are as they were`, element(b, rest).replace(/ zOrder="\d+"/, '') === element(a, rest).replace(/ zOrder="\d+"/, ''));
}
p = await open(fewer.bytes);
eq('it opens again without them', [S('Pick').question.choices.map((c) => !!c.correct), S('Drag').question.choices.length], [[true, false], 2]);

// ---------- which one is right, and a target taken away ----------
const start = await save();
await ed.evaluate((pick) => {
  const st = window.__forgeStore.getState();
  const next = structuredClone(st.project);
  const q = next.slides.find((s) => s.id === pick).question;
  delete q.choices[0].correct; q.choices[1].correct = true;
  st.setProject(next);
}, S('Pick').id);
await remove(named(S('Drag'), 'Left bin').id);
const turned = await save();
check('still nothing rebuilt', !/written new|rebuilt|re-made/i.test(turned.report), turned.report);
{
  const k = part(start.parts, 'Pick');
  eq('the right answer changes', answersIn(turned.parts[k]).map((x) => x.correct), ['false', 'true']);
  const bare = (x) => x.replace(/<scoringData correct="\w+"/g, '<scoringData');
  check('and nothing else on the slide', bare(turned.parts[k]) === bare(start.parts[k]));
}

// ---------- a Form view question, moved and stretched ----------
p = await open(file);
const q = S('Form').layers[0].blocks.find((b) => b.type === 'multipleChoice');
check('the Form question is one block', !!q);
const formPart = part(before.parts, 'Form');
const move = async (patch) => {
  await ed.evaluate(([slideId, id, x]) => {
    const st = window.__forgeStore.getState(); const next = structuredClone(st.project);
    Object.assign(next.slides.find((s) => s.id === slideId).layers[0].blocks.find((b) => b.id === id), x);
    st.setProject(next);
  }, [S('Form').id, q.id, patch]);
  return save();
};
const partsOf = (x) => { const g = /<multiChoiceIntr g="([^"]+)"/.exec(x)[1]; const title = at(/<intrProps [^>]*>/.exec(x)[0], 'titleBoxG'); return [g, title, ...[...x.matchAll(new RegExp(`<radio parentG="${g}" g="([^"]+)"`, 'g'))].map((m) => m[1])].map((id) => element(x, id)).filter(Boolean); };
const was = partsOf(before.parts[formPart]).map(locOf);
const shifted = await move({ x: q.x + 40, y: q.y + 20 });
check('moved without a rebuild', !/written new|rebuilt|re-made/i.test(shifted.report), shifted.report);
eq('every part of it moves', partsOf(shifted.parts[formPart]).map(locOf), was.map(([l, t, r, b]) => [l + 40, t + 20, r + 40, b + 20]));
const wide = await move({ x: q.x, y: q.y, w: q.w * 0.8, h: q.h + 60 });
check('resized without a rebuild', !/written new|rebuilt|re-made/i.test(wide.report), wide.report);
eq('only its slide changes', differ(before.parts, wide.parts), [formPart]);
eq('its answers keep their place across it', partsOf(wide.parts[formPart]).map(locOf).map(([l, , r]) => [l, r]), was.map(([l, , r]) => [l, r].map((v) => Math.round(q.x + (v - q.x) * 0.8))));
p = await open(wide.bytes);
const back = S('Form').layers[0].blocks.find((b) => b.type === 'multipleChoice');
eq('it opens again at that size', ['x', 'y', 'w', 'h'].map((k) => Math.round(back[k])), [q.x, q.y, q.w * 0.8, q.h + 60].map(Math.round));

// ---------- results ----------
p = await open(file);
const end = p.slides.find((s) => s.layers[0].blocks.some((b) => b.type === 'results'));
await ed.evaluate((slideId) => {
  const st = window.__forgeStore.getState(); const next = structuredClone(st.project);
  Object.assign(next.slides.find((s) => s.id === slideId).layers[0].blocks.find((b) => b.type === 'results'), { x: 30, w: 500, h: 90 });
  st.setProject(next);
}, end.id);
const res = await save();
check('a resized results block rebuilds nothing', !/written new|rebuilt|re-made/i.test(res.report), res.report);
eq('and leaves the file as it was', differ(before.parts, res.parts), []);

eq('no errors on the page', errors, []);
await finish(browser);
