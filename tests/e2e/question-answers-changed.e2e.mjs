// Adding an answer, taking one off its question, changing a hotspot question's
// areas and resizing one of two dropdown questions, saved over a Storyline
// file with the rest of the slide left alone.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));

const box = (id, name, x, y, fill = '#117788') => ({ id, type: 'shape', name, x, y, w: 160, h: 70, props: { kind: 'rectangle', fill, borderColor: 'transparent', borderWidth: 0 } });
const area = (id, name, x) => ({ id, type: 'hotspot', name, x, y: 120, w: 140, h: 120, props: { shape: 'rectangle', showInPreview: false, label: name } });
const label = (id, name, x, y) => ({ id, type: 'button', name, x, y, w: 160, h: 60, props: { label: name, fill: '#224466', textColor: '#ffffff' } });
const own = (id, name, blocks, question) => {
  const s = { id, title: name, name, width: 960, height: 540, background: '#ffffff', triggers: [], layers: [{ id: `${id}-base`, name: 'Base', visibleByDefault: true, blocks }], question: { correctLayerId: `${id}-ok`, incorrectLayerId: `${id}-no`, maxAttempts: 1, ...question } };
  for (const [k, words] of [['ok', 'Correct'], ['no', 'Incorrect']]) s.layers.push({ id: `${id}-${k}`, name: words, visibleByDefault: false, blocks: [{ id: `${id}-${k}t`, type: 'text', name: words, x: 200, y: 60, w: 400, h: 60, props: { html: `<p>${words}</p>`, fontSize: 24, color: '#111111', align: 'left' } }] });
  return s;
};
const course = {
  id: 'p', title: 'Answers', variables: [], scenes: [{ id: 'a', name: 'First' }],
  slides: [
    own('pick', 'Pick', [box('p1', 'One', 80, 60), box('p2', 'Two', 80, 160), box('p3', 'Three', 80, 260), box('p4', 'Beside', 600, 100, '#884400')], { kind: 'pickOne', choices: [{ blockId: 'p1', correct: true }, { blockId: 'p2' }, { blockId: 'p3' }] }),
    own('drag', 'Drag', [box('t1', 'Left bin', 80, 380, '#334455'), box('t2', 'Right bin', 500, 380, '#554433'), box('d1', 'Item one', 80, 60), box('d2', 'Item two', 300, 60), box('d3', 'Item three', 520, 60)], { kind: 'dragDrop', choices: [{ blockId: 'd1', targetId: 't1' }, { blockId: 'd2', targetId: 't2' }] }),
    own('spot', 'Spot', [area('h1', 'North', 60), area('h2', 'East', 260), area('h3', 'South', 460)], { kind: 'hotspot', choices: [{ blockId: 'h1', correct: true }, { blockId: 'h2' }, { blockId: 'h3' }] }),
    own('rad', 'Radios', ['Red', 'Green', 'Blue', 'Spare'].map((n, i) => ({ ...label(`r${i}`, n, 80, 60 + i * 80), ...(i < 3 ? { buttonSet: 'Pick One' } : {}), props: { label: n, variant: 'outline', fontSize: 16, control: 'radio' } })), { kind: 'pickOne', choices: [{ blockId: 'r0', correct: true }, { blockId: 'r1' }, { blockId: 'r2' }] }),
    own('twin', 'Twin', ['A', 'B'].flatMap((q, i) => [0, 1].flatMap((n) => [label(`${q}l${n}`, `${q} label ${n}`, 40 + i * 460, 120 + n * 100), label(`${q}c${n}`, `${q} combo ${n}`, 240 + i * 460, 120 + n * 100)])), { kind: 'pickOne', choices: [{ blockId: 'Al0', correct: true }] })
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
const part = (parts, name) => Object.keys(parts).find((k) => /^story\/slides\/slide[^/]*\.xml$/.test(k) && new RegExp(`<sld\\b[^>]*name="${name}"`).test(parts[k]));
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k] && !k.startsWith('docProps/')).sort();
const at = (x, name) => new RegExp(` ${name}="([^"]*)"`).exec(x)?.[1];
const answersIn = (x) => [...x.matchAll(/<intrFreeChoice [^>]*?shpG="([^"]+)" matchShpG="([^"]+)"[\s\S]*?correct="(\w+)"[\s\S]*?<\/intrFreeChoice>/g)].map((m) => ({ shape: m[1], target: m[2], correct: m[3] }));
const orderIn = (x) => [...(/<order>([\s\S]*?)<\/order>/.exec(x)?.[1] ?? '').matchAll(/<g>([^<]+)/g)].map((m) => m[1]);
// Every element with this id, whole, in the order they come.
const elements = (x, g) => [...x.matchAll(new RegExp(`<(\\w+) [^>]*?(?<= )g="${g}"`, 'g'))].map((open) => {
  let depth = 0;
  for (const t of x.slice(open.index).matchAll(new RegExp(`<(/?)${open[1]}\\b[^>]*?(/?)>`, 'g'))) { if (t[2]) { if (!depth) return x.slice(open.index, open.index + t.index + t[0].length); continue; } depth += t[1] ? -1 : 1; if (!depth) return x.slice(open.index, open.index + t.index + t[0].length); }
  return '';
});
const named = (x, name) => { const open = new RegExp(`<\\w+ [^>]*typeName="${name}"[^>]*>`).exec(x)[0]; return at(open, 'g'); };
const bare = (x) => x.replace(/ zOrder="\d+"/, '');
const kept = (r) => !/written new|rebuilt|re-made/i.test(r.report);

await set(course);
const made = await save();
// Two matching questions with dropdowns on one slide. The dropdowns stand on
// their own, with nothing to say which question each is part of.
const zip = await JSZip.loadAsync(made.bytes);
{
  const path = part(made.parts, 'Twin');
  let x = made.parts[path];
  const intr = elements(x, at(/<freePickOneIntr [^>]*>/.exec(x)[0], 'g'))[0];
  const gs = { A: '11111111-1111-4111-8111-111111111111', B: '22222222-2222-4222-8222-222222222222' };
  const asked = (q, l) => intr.replace(/freePickOneIntr/g, 'matchDropDownIntr').replace(/ g="[^"]*"/, ` g="${gs[q]}"`).replace(/<choices>[\s\S]*?<\/choices>/, '<choices />').replace(/<loc ([^>]*?)l="[^"]*" t="[^"]*" r="[^"]*" b="[^"]*"/, `<loc $1l="${l}" t="100" r="${l + 440}" b="400"`);
  for (const q of ['A', 'B']) for (const n of [0, 1]) for (const [kind, tag] of [['label', 'intrLabelDropDown'], ['combo', 'comboMatch']]) {
    const old = elements(x, named(x, `${q} ${kind} ${n}`))[0], was = /^<(\w+)/.exec(old)[1];
    x = x.replace(old, () => old.replace(/^<\w+/, `<${tag}${kind === 'label' ? ` parentG="${gs[q]}"` : ''}`).replace(new RegExp(`</${was}>$`), `</${tag}>`));
  }
  zip.file(path, x.replace(intr, () => asked('A', 20) + asked('B', 480)));
}
const file = await zip.generateAsync({ type: 'nodebuffer' });
let p = await open(file);
const S = (name) => p.slides.find((s) => s.name === name);
const B = (slide, name) => S(slide).layers[0].blocks.find((b) => b.name === name);
const start = await save();
const tick = async (slide, name, label) => {
  await ed.evaluate((id) => window.__forgeStore.getState().select({ slideId: id }), S(slide).id);
  const section = ed.locator('[data-section="slide.question"]');
  await section.waitFor();
  if (!(await section.getByLabel(label, { exact: true }).count())) await section.locator('.insp-fold-head').click();
  await section.getByLabel(label, { exact: true }).click();
  p = await get();
};

// ---------- pick one: one answer more, one fewer ----------
const k = (n) => part(start.parts, n);
const pick0 = start.parts[k('Pick')];
await tick('Pick', 'Beside', 'Beside is a choice');
eq('ticking adds the answer', S('Pick').question.choices.length, 4);
eq('it joins the set of the others', B('Pick', 'Beside').buttonSet, B('Pick', 'One').buttonSet);
const more = await save();
check('an added answer rebuilds nothing', kept(more), more.report);
eq('and changes only its slide', differ(start.parts, more.parts), [k('Pick')]);
{
  const x = more.parts[k('Pick')], g = named(x, 'Beside');
  eq('it is on the question, after the others', answersIn(x), [...answersIn(pick0), { shape: g, target: '00000000-0000-0000-0000-000000000000', correct: 'false' }]);
  eq('it has a Selected state and the set of a Pick One', [(elements(x, g)[0].match(/name="Selected"/g) ?? []).length > 0, at(elements(x, g)[0], 'grpId'), at(elements(x, g)[0], 'initState')], [true, 'Pick One', 'Normal']);
  for (const n of ['One', 'Two', 'Three']) check(`${n} is as it was`, elements(x, named(x, n))[0] === elements(pick0, named(pick0, n))[0]);
}
p = await open(more.bytes);
eq('it opens again with four answers', S('Pick').question.choices.map((c) => !!c.correct), [true, false, false, false]);
const four = await save();
await tick('Pick', 'Two', 'Two is a choice');
check('an answer that is taken off no longer clears the others', !B('Pick', 'Two').buttonSet && !S('Pick').triggers.some((t) => t.sourceBlockId === B('Pick', 'Two').id || t.actions.some((a) => a.blockId === B('Pick', 'Two').id)));
const fewer = await save();
check('taking one off rebuilds nothing', kept(fewer), fewer.report);
eq('and changes only its slide', differ(four.parts, fewer.parts), [k('Pick')]);
{
  const a = four.parts[k('Pick')], x = fewer.parts[k('Pick')], g = named(a, 'Two');
  eq('it is off the question', answersIn(x), answersIn(a).filter((y) => y.shape !== g));
  check('its object stays, out of the set', elements(x, g)[0] === elements(a, g)[0].replace(/ grpId="[^"]*"/, ''));
  eq('no trigger is written for it', (x.match(/<trig /g) ?? []).length, (a.match(/<trig /g) ?? []).length);
}
p = await open(fewer.bytes);
eq('it opens again with three', S('Pick').question.choices.length, 3);

// ---------- radio buttons as answers ----------
p = await open(file);
const setIn = (x, n) => at(/^<[^>]*>/.exec(elements(x, named(x, n))[0])[0], 'grpId');
eq('radio buttons come in as the answers', [S('Radios').question.choices.length, B('Radios', 'Green').props.control], [3, 'radio']);
await tick('Radios', 'Green', 'Green is a choice');
await tick('Radios', 'Spare', 'Spare is a choice');
const radios = await save();
check('ticking and unticking radio buttons rebuilds nothing', kept(radios), radios.report);
eq('and changes only their slide', differ(start.parts, radios.parts), [k('Radios')]);
{
  const x = radios.parts[k('Radios')];
  eq('the question lists the ones ticked', answersIn(x).map((y) => y.shape), ['Red', 'Blue', 'Spare'].map((n) => named(x, n)));
  eq('each is in the set it should be', ['Red', 'Green', 'Blue', 'Spare'].map((n) => setIn(x, n)), ['Pick One', 'Radio buttons', 'Pick One', 'Pick One']);
}

// ---------- a new object as an answer ----------
p = await open(file);
const edit = async (fn, arg) => { await ed.evaluate(([src, x]) => { const st = window.__forgeStore.getState(); const next = structuredClone(st.project); new Function('p', 'x', src)(next, x); st.setProject(next); }, [`(${fn})(p, x)`, arg]); p = await get(); };
await edit((q, b) => { const s = q.slides.find((y) => y.name === 'Pick'); s.layers[0].blocks.push(b); s.question.choices.splice(1, 0, { blockId: b.id }); }, box('new1', 'Fresh', 340, 60));
const fresh = await save();
check('a new object as an answer rebuilds nothing', kept(fresh), fresh.report);
{
  const x = fresh.parts[k('Pick')];
  eq('it goes where the author has it', answersIn(x).map((y) => y.shape), ['One', 'Fresh', 'Two', 'Three'].map((n) => named(x, n)));
}

// ---------- drag and drop ----------
p = await open(file);
await edit((q) => {
  const s = q.slides.find((y) => y.name === 'Drag'), id = (n) => s.layers[0].blocks.find((b) => b.name === n).id;
  s.question.choices = [{ blockId: id('Item three'), targetId: id('Left bin') }, { ...s.question.choices[1], targetId: id('Left bin') }];
});
const drag = await save();
check('drag items and targets change without a rebuild', kept(drag), drag.report);
eq('and only on their slide', differ(start.parts, drag.parts), [k('Drag')]);
{
  const x = drag.parts[k('Drag')], [three, two, left] = ['Item three', 'Item two', 'Left bin'].map((n) => named(x, n));
  eq('each item has its target', answersIn(x).map((y) => [y.shape, y.target]), [[three, left], [two, left]]);
  eq('and the items come in that order', orderIn(x), [three, two]);
}

// ---------- hotspot ----------
p = await open(file);
eq('the hotspot question comes in', S('Spot').question?.kind, 'hotspot');
const spot0 = start.parts[k('Spot')];
const pairsMatch = (x) => ['North', 'East', 'South', 'West'].every((n) => { if (!x.includes(`typeName="${n}"`)) return true; const c = elements(x, named(x, n)); return c.length === 2 ? bare(c[0]) === bare(c[1]) : c.length === 1 && !c[0].includes('<scoreData'); });
check('each area is in the file twice, the same', pairsMatch(spot0));
await ed.evaluate((id) => window.__forgeStore.getState().deleteBlock(id), B('Spot', 'East').id);
const less = await save();
check('a deleted area rebuilds nothing', kept(less), less.report);
eq('and changes only its slide', differ(start.parts, less.parts), [k('Spot')]);
check('both copies are gone', !less.parts[k('Spot')].includes(named(spot0, 'East')));
check('the others still match', pairsMatch(less.parts[k('Spot')]) && elements(less.parts[k('Spot')], named(spot0, 'North')).length === 2);
p = await open(less.bytes);
eq('it opens again with two areas', S('Spot').question.choices.map((c) => !!c.correct), [true, false]);

p = await open(file);
await edit((q) => {
  const s = q.slides.find((y) => y.name === 'Spot'), bl = (n) => s.layers[0].blocks.find((b) => b.name === n);
  s.question.choices = s.question.choices.filter((c) => c.blockId !== bl('North').id);
  s.question.choices[1].correct = true;
  bl('South').x += 50; bl('South').w += 20;
});
const turned = await save();
check('an unticked, a moved and a newly right area rebuild nothing', kept(turned), turned.report);
{
  const x = turned.parts[k('Spot')], [n, e, s] = ['North', 'East', 'South'].map((y) => elements(x, named(x, y)));
  eq('the unticked one stays on the slide only', [n.length, e.length, s.length], [1, 2, 2]);
  check('the copies match', pairsMatch(x));
  eq('the right one is marked', [n, e, s].map((y) => /<scoreData correct="(\w+)"/.exec(y[0])?.[1]), [undefined, 'false', 'true']);
}
p = await open(turned.bytes);
await edit((q) => { const s = q.slides.find((y) => y.name === 'Spot'); s.question.choices.unshift({ blockId: s.layers[0].blocks.find((b) => b.name === 'North').id }); });
const again = await save();
check('ticked again, still no rebuild', kept(again), again.report);
check('and it is in the question again', pairsMatch(again.parts[k('Spot')]) && elements(again.parts[k('Spot')], named(spot0, 'North')).length === 2);

// ---------- two dropdown questions on one slide ----------
p = await open(file);
const twins = S('Twin').layers[0].blocks.filter((b) => b.type === 'matching');
eq('both dropdown questions come in', twins.length, 2);
if (twins.length === 2) {
  await edit((q, id) => { const b = q.slides.find((y) => y.name === 'Twin').layers[0].blocks.find((y) => y.id === id); b.x += 10; b.y += 30; }, twins[1].id);
  const twin = await save();
  check('moving one of them rebuilds nothing', kept(twin), twin.report);
  const was = start.parts[k('Twin')], x = twin.parts[k('Twin')];
  const left = (y, n) => { const el = elements(y, named(was, n))[0]; return Math.round(Number(at([...el.matchAll(/<loc [^>]*>/g)].at(-1)[0], 'l'))); };
  eq('its own dropdowns move, and the other question stays', ['A label 0', 'A combo 0', 'A combo 1', 'B label 0', 'B combo 0', 'B combo 1'].map((n) => left(x, n) - left(was, n)), [0, 0, 0, 10, 10, 10]);
}

// ---------- artwork from the slide's layout ----------
// The slide's own part has no object for it, so a change to it is reported.
{
  const z = await JSZip.loadAsync(start.bytes);
  const pick = start.parts[k('Pick')], g = at(/<sld [^>]*>/.exec(pick)[0], 'layoutG');
  const layout = Object.keys(start.parts).find((n) => /slideLayouts\/[^/]+\.xml$/.test(n) && start.parts[n].includes(`"${g}"`));
  const art = elements(pick, named(pick, 'Beside'))[0].replace(/ g="[^"]*"/, ' g="33333333-3333-4333-8333-333333333333"').replace(/typeName="Beside"/, 'typeName="Layout art"').replace(/ grpId="[^"]*"/, '');
  let y = start.parts[layout];
  y = /<shapeLst>/.test(y) ? y.replace('<shapeLst>', `<shapeLst>${art}`) : /<shapeLst ?\/>/.test(y) ? y.replace(/<shapeLst ?\/>/, `<shapeLst>${art}</shapeLst>`) : y.replace(/(<bg\b[^>]*\/>|<\/bg>)/, `$1<shapeLst>${art}</shapeLst>`);
  z.file(layout, y);
  const withArt = await z.generateAsync({ type: 'nodebuffer' });
  p = await open(withArt);
  const theirs = S('Pick').layers[0].blocks.find((b) => b.name === 'Layout art');
  check('artwork on the layout shows on the slide', !!theirs, S('Pick').layers[0].blocks.map((b) => b.name));
  await edit((q) => { q.slides.find((x) => x.name === 'Pick').layers[0].blocks.find((b) => b.name === 'One').x += 20; });
  const quiet = await save();
  check('editing the slide\'s own object says nothing about the layout', !/came from the slide's layout/.test(quiet.report), quiet.report);
  p = await open(withArt);
  await edit((q) => { q.slides.find((x) => x.name === 'Pick').layers[0].blocks.find((b) => b.name === 'Layout art').x += 20; });
  const told = await save();
  check('moving the layout\'s artwork is reported', /"Layout art" came from the slide's layout/.test(told.report), told.report);
}

eq('no errors on the page', errors, []);
await finish(browser);
