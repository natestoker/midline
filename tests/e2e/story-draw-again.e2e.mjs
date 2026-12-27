// A second draw from the same question bank: in the editor, in the player, saved
// to a new Storyline file, opened again and saved over the file.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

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
const link = { id: 'tr', name: 'Go', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'goToSlide', slideId: 'more' }] };
const project = {
  id: 'p', title: 'Draws', variables: [],
  slides: [
    slide('intro', 'Intro', [words('t0', 'Start'), box('go', 'Go', 80, 200)], { triggers: [link] }),
    mc(1), mc(2), mc(3), mc(4),
    slide('mid', 'Middle', [words('t1', 'Halfway')]),
    slide('more', 'Second try', [], { drawAgain: { bankId: 'bk', draw: 3, shuffle: true } }),
    slide('end', 'End', [words('t9', 'Done')])
  ],
  banks: [{ id: 'bk', name: 'Pool', slideIds: ['q1', 'q2', 'q3', 'q4'], draw: 2, shuffle: true }]
};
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
const quizItems = (parts) => { const x = parts['story/story.xml']; return [...(/<questionIdLst>([\s\S]*?)<\/questionIdLst>/.exec(x.slice(x.indexOf('<quizLst>')))?.[1] ?? '').matchAll(/<item>([^<]*)/g)].map((m) => m[1]); };
const gOf = ([, xml]) => /<bankSld g="([^"]+)"/.exec(xml)[1];
const flags = (xml, attr) => [...xml.matchAll(new RegExp(`sldG="[^"]*"[^>]*\\s${attr}="(\\w+)"`, 'g'))].map((m) => m[1] === 'true');
const media = (k) => !k.startsWith('docProps/');

// ---------- a new file ----------
await set(project);
const first = await save();
const draws = drawOf(first.parts);
eq('two draw slides', draws.map(([, x]) => [/ name="([^"]*)"/.exec(x)[1], /incCnt="(-?\d+)"/.exec(x)[1]]), [['Draw from Pool', '2'], ['Second try', '3']]);
eq('both draw from one bank', [new Set(draws.map(([, x]) => /bankG="([^"]+)"/.exec(x)[1])).size, bankScenes(first.parts).filter((b) => b.n)], [1, [{ name: 'Pool', n: 4 }]]);
eq('the scenes hold the other slides and both draws', sceneIds(first.parts), 6);
eq('no part for the stand-in itself', Object.keys(first.parts).filter((k) => /^story\/slides\/slide[^/]*\.xml$/.test(k)).length, 10);
check('a jump to the second draw goes to it', Object.values(first.parts).some((x) => x.includes(`jumpG="${gOf(draws[1])}"`)));
eq('the quiz counts both draws', quizItems(first.parts), draws.map(gOf));

// ---------- opened again ----------
const a = await open(first.bytes);
eq('slides come back in place', a.p.slides.map((s) => s.name), titles);
eq('one bank', a.p.banks.map((b) => [b.name, b.draw, b.slideIds.length, b.never]), [['Pool', 2, 4, undefined]]);
eq('and its second draw', a.p.slides[6].drawAgain, { bankId: a.p.banks[0].id, draw: 3, shuffle: true });
eq('the jump leads there', a.p.slides[0].triggers.flatMap((t) => t.actions).find((x) => x.type === 'goToSlide')?.slideId, a.p.slides[6].id);
check('nothing is said to be left out', !/drawn from more than once|stays in the Storyline file/.test(a.report), a.report);

// ---------- saved over ----------
eq('nothing edited: every part is as it was', differ(first.parts, (await save()).parts), []);
const edit = async (run, from = a.p) => { await set(await ed.evaluate(({ p, run }) => { const q = structuredClone(p); new Function('p', run)(q); return q; }, { p: from, run })); return save(); };

const count = await edit('p.slides[6].drawAgain.draw = 1;');
eq('its count changes only its slide', differ(first.parts, count.parts).filter(media), [draws[1][0]]);
check('to the new count', /incCnt="1"/.test(count.parts[draws[1][0]]));

const never = await edit('p.banks[0].never = [p.banks[0].slideIds[0]]; p.slides[6].drawAgain = { ...p.slides[6].drawAgain, draw: 0, never: [p.banks[0].slideIds[3]] };');
eq('questions one draw never gives', drawOf(never.parts).map(([, x]) => flags(x, 'exc')), [[true, false, false, false], [false, false, false, true]]);
eq('and the count leaves those out', drawOf(never.parts).map(([, x]) => /incCnt="(-?\d+)"/.exec(x)[1]), ['2', '3']);
const split = await open(never.bytes);
eq('and that comes back', [split.p.slides.map((s) => s.name), split.p.banks[0].never, split.p.slides[6].drawAgain.never], [titles, [split.p.slides[1].id], [split.p.slides[4].id]]);
eq('unedited, that file is left alone too', differ(never.parts, (await save()).parts), []);

const question = await edit('p.slides[2].layers[0].blocks[0].x += 5;');
eq('an edited question changes one slide', differ(first.parts, question.parts).filter(media).filter((k) => k !== 'story/story.xml').length, 1);
eq('and both draws stay', drawOf(question.parts).length, 2);

const moved = await edit('p.slides.splice(7, 0, p.slides.splice(6, 1)[0]);');
eq('moved after the last slide', (await open(moved.bytes)).p.slides.map((s) => s.name), ['Intro', 'Question 1', 'Question 2', 'Question 3', 'Question 4', 'Middle', 'End', 'Second try', 'Results']);

const gone = await edit('p.slides.splice(6, 1); p.slides[0].triggers = [];');
eq('deleted: the bank and its first draw stay', [drawOf(gone.parts).length, bankScenes(gone.parts).filter((b) => b.n), quizItems(gone.parts)], [1, [{ name: 'Pool', n: 4 }], [gOf(draws[0])]]);
const once = await open(gone.bytes);
eq('and the file opens without it', once.p.slides.map((s) => s.name), titles.filter((t) => t !== 'Second try'));

const loose = await edit('p.banks = []; p.slides.splice(6, 1); p.slides[0].triggers = [];');
eq('without the bank both draws go', [drawOf(loose.parts).length, bankScenes(loose.parts).filter((b) => b.n).length, sceneIds(loose.parts), quizItems(loose.parts).length], [0, 0, 8, 4]);

// A project opened by the version before this one has no second draw in it.
const older = await edit('p.slides.splice(6, 1); p.slides[0].triggers = []; p.slides[2].layers[0].blocks[0].x += 5; p.storySource.since = 216; p.storySource.banks = p.storySource.banks.filter((b) => !b.again);');
eq('opened by 0.2.216: the second draw stays in the file', drawOf(older.parts).map(([, x]) => x), draws.map(([, x]) => x));

// ---------- the player ----------
const learner = await playerPage(browser, { ...project, slides: project.slides.map((s) => ({ ...s, layers: s.layers.map((l) => ({ ...l, visibleByDefault: true })) })).map((s) => (s.drawAgain ? { ...s, drawAgain: { bankId: 'bk', draw: 1, shuffle: false, never: ['q2', 'q3', 'q4'] } } : s)), banks: [{ ...project.banks[0], draw: 1, shuffle: false, never: ['q2', 'q3', 'q4'] }] });
const next = async () => { await learner.getByRole('button', { name: 'Next', exact: true }).click(); await learner.waitForTimeout(400); };
const picked = () => learner.locator('input:checked, [aria-checked="true"]').count();
await next();
check('the first draw shows the question', await learner.getByText('Number 1?').isVisible());
await learner.getByText('Yes', { exact: true }).click();
eq('it is answered', await picked(), 1);
await next();
check('the slide between the draws', await learner.getByText('Halfway').isVisible());
await next();
check('the second draw shows it again', await learner.getByText('Number 1?').isVisible());
eq('not answered yet', await picked(), 0);
await next();
check('and then the course goes on', await learner.getByText('Done').isVisible());
await learner.context().close();

// ---------- the editor ----------
await set(once.p);
await ed.evaluate(() => window.__forgeUi?.getState().setCourseSettings('banks'));
if (!(await ed.locator('.bank-card').count())) {
  await ed.keyboard.press('Control+k');
  await ed.keyboard.type('question banks');
  await ed.keyboard.press('Enter');
}
await ed.locator('.bank-card').waitFor();
await ed.getByRole('button', { name: '+ Draw from this bank again' }).click();
eq('the button adds a draw after the bank', (await get()).slides.findIndex((s) => s.drawAgain), 5);
await ed.getByLabel('Slides drawn at slide 6').fill('4');
await ed.getByLabel('Slides drawn at slide 6').blur();
eq('its count is set there', (await get()).slides[5].drawAgain.draw, 4);
check('it is not offered as a question', !/6\. Draw from Pool/.test(await ed.locator('.bank-slides').innerText()));
const axe = await ed.evaluate(() => [...document.querySelectorAll('.bank-again button')].every((b) => b.textContent.trim() || b.getAttribute('aria-label')));
check('its buttons have names', axe);
await ed.locator('.bank-again-name').click();
await ed.keyboard.press('Escape');
await ed.locator('.draw-again-card').waitFor();
check('the canvas says what the slide does', /Draws 4 of 4 from "Pool"/.test(await ed.locator('.draw-again-card').innerText()));
if (process.env.SHOT) await ed.screenshot({ path: process.env.SHOT });
const added = await save();
eq('a draw added to an opened file', [drawOf(added.parts).length, quizItems(added.parts).length, sceneIds(added.parts)], [2, 2, 6]);
const last = await open(added.bytes);
eq('opens in place', last.p.slides[5].drawAgain, { bankId: last.p.banks[0].id, draw: 0, shuffle: true });

eq('no errors on the page', errors, []);
await finish(browser);
