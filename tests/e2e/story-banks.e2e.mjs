// Question banks, shuffled answers and drag options in Storyline files: saved
// to a new file, opened again, and saved over the file that was opened.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));
ed.on('dialog', (d) => { errors.push(d.message()); void d.accept(); });

const box = (id, name, x, y) => ({ id, type: 'shape', name, x, y, w: 160, h: 70, props: { kind: 'rectangle', fill: '#117788', borderColor: 'transparent', borderWidth: 0 } });
const words = (id, text) => ({ id, type: 'text', name: text, x: 80, y: 30, w: 600, h: 60, props: { html: `<p>${text}</p>` } });
const slide = (id, title, blocks, more = {}) => ({ id, title, name: title, width: 960, height: 540, background: '#ffffff', triggers: [], layers: [{ id: `${id}-base`, name: 'Base', visible: true, blocks }], ...more });
const mc = (n) => slide(`q${n}`, `Question ${n}`, [{ id: `mc${n}`, type: 'multipleChoice', name: `Choice ${n}`, x: 80, y: 80, w: 700, h: 360, props: { question: `Number ${n}?`, choices: [{ id: 'a', text: 'Yes' }, { id: 'b', text: 'No' }, { id: 'c', text: 'Maybe' }], correctChoiceIds: ['a'], allowMultiple: false, feedbackCorrect: 'Right', feedbackIncorrect: 'Wrong', shuffle: n === 1 } }]);
const project = {
  id: 'p', title: 'Banks', variables: [],
  slides: [
    slide('intro', 'Intro', [words('t0', 'Start'), box('go', 'Go', 80, 200)], { triggers: [{ id: 'tr', name: 'Go', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'goToSlide', slideId: 'q1' }] }] }),
    mc(1), mc(2), mc(3), mc(4),
    slide('drag', 'Sort', [words('t1', 'Sort them'), box('d1', 'Item one', 80, 150), box('d2', 'Item two', 80, 260), box('z1', 'Zone one', 500, 150), box('z2', 'Zone two', 500, 260)], {
      question: { kind: 'dragDrop', points: 10, choices: [{ blockId: 'd1', targetId: 'z1' }, { blockId: 'd2', targetId: 'z2' }], shuffle: true, drag: { snap: 'center', onePerTarget: true } }
    }),
    slide('end', 'End', [words('t9', 'Done')])
  ],
  banks: [{ id: 'bk', name: 'Final & quiz', slideIds: ['q1', 'q2', 'q3', 'q4'], draw: 2, shuffle: true, groups: [{ id: 'g', name: 'Rest', slideIds: ['q2', 'q3', 'q4'], draw: 1 }] }]
};
// Saving a course with questions and no results slide adds one.
const titles = [...project.slides.map((s) => s.name), 'Results'];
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
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Bank.story', mimeType: 'application/octet-stream', buffer: bytes });
  await ed.waitForSelector('.story-report');
  const report = await ed.locator('.story-report').innerText();
  await ed.locator('.story-report .btn-accent').click();
  return { p: await get(), report };
}
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
const drawOf = (parts) => Object.entries(parts).filter(([k, v]) => k.startsWith('story/slides/slide') && /<bankSld [^>]*bankG=/.test(v));
const bankScenes = (parts) => [...parts['story/story.xml'].match(/<bankLst>([\s\S]*?)<\/bankLst>/)[1].matchAll(/<scene [\s\S]*?<\/scene>/g)].map((m) => ({ name: /\sname="([^"]*)"/.exec(m[0])[1], n: (m[0].match(/<sldId>/g) ?? []).length }));
const sceneIds = (parts) => { const s = parts['story/story.xml']; return (s.slice(s.indexOf('<sceneLst'), s.indexOf('</sceneLst>')).match(/<sldId>/g) ?? []).length; };
const names = (p, b) => b.slideIds.map((id) => p.slides.find((s) => s.id === id)?.name);

// ---------- a new file ----------
await set(project);
const first = await save();
check('banks are no longer reported as left out', !/question banks were left out/.test(first.report), first.report);
const draw = drawOf(first.parts);
eq('one draw slide', draw.length, 1);
check('it draws 2 at random', /incCnt="2" rnd="true"/.test(draw[0][1]), draw[0][1].slice(0, 900));
eq('it lists the four questions, the ungrouped one always shown', [...draw[0][1].matchAll(/inc="(\w+)" exc="false"/g)].map((m) => m[1]), ['true', 'false', 'false', 'false']);
eq('the bank holds the four questions', bankScenes(first.parts).filter((b) => b.n), [{ name: 'Final &amp; quiz', n: 4 }]);
eq('the scenes hold the other slides and the draw', sceneIds(first.parts), 5);
const drawG = /<bankSld g="([^"]+)"/.exec(draw[0][1])[1];
check('a jump to the first question goes to the draw', Object.values(first.parts).some((x) => x.includes(`jumpG="${drawG}"`)));
eq('the shuffled questions say so', Object.entries(first.parts).filter(([k, x]) => k.startsWith('story/slides/slide') && / shuffle="true" attempts=/.test(x)).length, 2);
const quizItems = (parts) => [...(/<questionIdLst>([\s\S]*?)<\/questionIdLst>/.exec(parts['story/story.xml'].slice(parts['story/story.xml'].indexOf('<quizLst>')))?.[1] ?? '').matchAll(/<item>([^<]*)/g)].map((m) => m[1]);
eq('the quiz counts the draw and the other question', [quizItems(first.parts).length, quizItems(first.parts).includes(drawG)], [2, true]);
check('the drag options are saved', Object.values(first.parts).some((x) => /<dragDrop [^>]*snapLoc="cntr"[^>]*onlyOne="true"/.test(x)));

// ---------- opened again ----------
const a = await open(first.bytes);
eq('slides come back in place', a.p.slides.map((s) => s.name), titles);
const bank = a.p.banks[0];
eq('the bank comes back', { name: bank.name, slides: names(a.p, bank), shuffle: bank.shuffle, groups: bank.groups?.map((g) => [names(a.p, g), g.draw]) }, { name: 'Final & quiz', slides: ['Question 1', 'Question 2', 'Question 3', 'Question 4'], shuffle: true, groups: [[['Question 2', 'Question 3', 'Question 4'], 1]] });
eq('shuffle comes back on the questions', a.p.slides.map((s) => !!(s.question?.shuffle || s.answerShuffle?.on || s.layers.some((l) => l.blocks.some((b) => b.props.shuffle)))), [false, true, false, false, false, true, false, false]);
eq('drag options come back', [a.p.slides[5].question?.drag?.snap, a.p.slides[5].question?.drag?.onePerTarget], ['center', true]);
eq('the jump lands on the first question', a.p.slides[0].triggers.flatMap((t) => t.actions).find((x) => x.type === 'goToSlide')?.slideId, a.p.slides[1].id);

// ---------- saved over ----------
const same = await save();
eq('nothing edited: every part is as it was', differ(first.parts, same.parts), []);

const edit = async (run) => { await set(await ed.evaluate(({ p, run }) => { const q = structuredClone(p); new Function('p', run)(q); return q; }, { p: a.p, run })); return save(); };
const more = await edit('p.banks[0].groups = undefined; p.banks[0].draw = 3; p.banks[0].name = "Renamed";');
eq('a new count changes the draw and the bank name only', differ(first.parts, more.parts).filter((k) => !k.startsWith('docProps/')), [draw[0][0], 'story/story.xml'].sort());
check('the new count is saved', /incCnt="3"/.test(more.parts[draw[0][0]]) && !/inc="true"/.test(more.parts[draw[0][0]]));
eq('and the name', bankScenes(more.parts).filter((b) => b.n), [{ name: 'Renamed', n: 4 }]);

const fewer = await edit('const id = p.banks[0].slideIds[2]; p.slides = p.slides.filter((s) => s.id !== id); p.banks[0].slideIds.splice(2, 1); p.banks[0].groups[0].slideIds = p.banks[0].groups[0].slideIds.filter((x) => x !== id);');
eq('a deleted question leaves the bank', bankScenes(fewer.parts).filter((b) => b.n).map((b) => b.n), [3]);
eq('and the draw', (drawOf(fewer.parts)[0][1].match(/sldG="/g) ?? []).length, 3);

const loose = await edit('p.banks = [];');
eq('without the bank its questions are ordinary slides', [bankScenes(loose.parts).filter((b) => b.n).length, sceneIds(loose.parts), drawOf(loose.parts).length], [0, 8, 0]);
eq('and the quiz counts each of them', quizItems(loose.parts).length, 5);
const back = await open(loose.bytes);
eq('and open that way', [back.p.slides.map((s) => s.name), back.p.banks?.length ?? 0], [titles, 0]);

await set(back.p);
await ed.evaluate(() => { const s = window.__forgeStore.getState(); const p = structuredClone(s.project); p.banks = [{ id: 'new', name: 'Added later', slideIds: p.slides.slice(1, 4).map((x) => x.id), draw: 1, shuffle: true }]; s.setProject(p); });
const added = await save();
eq('a bank added to an opened file', [bankScenes(added.parts).filter((b) => b.n), sceneIds(added.parts), drawOf(added.parts).length], [[{ name: 'Added later', n: 3 }], 6, 1]);
const again = await open(added.bytes);
eq('opens with its questions in place', [again.p.slides.map((s) => s.name), again.p.banks.map((b) => [b.name, b.draw, b.slideIds.length])], [titles, [['Added later', 1, 3]]]);

const sh = await (async () => { await open(first.bytes); await ed.evaluate(() => { const s = window.__forgeStore.getState(); const p = structuredClone(s.project); p.slides[5].question.shuffle = undefined; p.slides[5].question.drag = { ...p.slides[5].question.drag, onePerTarget: undefined }; s.setProject(p); }); return save(); })();
const changed = differ(first.parts, sh.parts).filter((k) => !k.startsWith('docProps/'));
eq('shuffle and a drag option change one slide', changed.length, 1);
check('in place', /shuffle="false"/.test(sh.parts[changed[0]]) && /onlyOne="false"/.test(sh.parts[changed[0]]));

eq('no errors on the page', errors, []);
await finish(browser);
