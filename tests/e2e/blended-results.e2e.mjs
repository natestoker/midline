// Blended results: a quiz that adds up other quizzes. The results card in
// the player, the Quizzes page in Course settings, and the Storyline file.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();
const shape = (id, name, x) => ({ id, type: 'shape', name, x, y: 120, w: 200, h: 80, props: { kind: 'rectangle', fill: '#dfeee6', borderColor: '#1c5a41', borderWidth: 2, cornerRadius: 8, text: name, textColor: '#12281d' } });
const base = (id, blocks) => [{ id: `${id}_base`, name: 'Base layer', visibleByDefault: true, blocks }];
const qslide = (id, name) => ({ id, name, width: 960, height: 540, triggers: [], layers: base(id, [shape(`${id}y`, `${name} yes`, 80), shape(`${id}n`, `${name} no`, 360)]), question: { kind: 'pickOne', choices: [{ blockId: `${id}y`, correct: true }, { blockId: `${id}n` }] } });
const results = (id, quizId) => ({ ...f.createBlock('results', 180, 100), id, props: { ...f.createBlock('results', 0, 0).props, quizId, showRetry: true, showPassMark: true } });
const rslide = (id, name, quizId) => ({ id, name, width: 960, height: 540, triggers: [], layers: base(id, [results(`${id}_card`, quizId)]) });
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  p.completion = { mode: 'passed', autoScore: true, passingScore: 80, quizId: 'all' };
  p.slides = [qslide('a1', 'Part A one'), qslide('a2', 'Part A two'), rslide('aEnd', 'Part A result', 'qa'), qslide('b1', 'Part B one'), qslide('b2', 'Part B two'), qslide('b3', 'Part B three'), qslide('b4', 'Part B four'), rslide('bEnd', 'Part B result', 'qb'), rslide('final', 'Overall result', 'all')];
  p.quizzes = [
    { id: 'qa', name: 'Part A', slideIds: ['a1', 'a2'], resultSlideId: 'aEnd' },
    { id: 'qb', name: 'Part B', slideIds: ['b1', 'b2', 'b3', 'b4'], resultSlideId: 'bEnd' },
    { id: 'all', name: 'Overall', slideIds: [], blend: ['qa', 'qb'], passingScore: 70, resultSlideId: 'final' }
  ];
  return p;
};

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, make());
const el = (id) => pl.locator(`[data-block-id="${id}"]`);
const submit = pl.getByRole('button', { name: 'Submit', exact: true });
const next = pl.getByRole('button', { name: /^Next/ });
const answer = async (id) => { await el(id).click(); await submit.click(); await next.click(); await pl.waitForTimeout(250); };
await answer('a1y'); await answer('a2y');
await next.click(); await pl.waitForTimeout(250);
await answer('b1y'); await answer('b2n'); await answer('b3y'); await answer('b4n');
await next.click(); await pl.waitForTimeout(400);
const card = el('final_card').locator('.rs-block');
const text = await card.textContent();
check('the overall card adds both parts: 4 of 6 right is 67%, under its 70% pass mark', (await card.locator('.rs-score').textContent()) === '67%' && text.includes('Pass mark: 70%') && (await card.locator('.rs-score').getAttribute('class')).includes('fail'), text);
eq('the overall result slide has no axe violations', await axeViolations(pl, '.player-main'), []);
await card.getByRole('button', { name: 'Retry' }).click();
await pl.waitForTimeout(400);
check('Retry on the overall card goes back to the first question of the first part', await el('a1y').isVisible());
eq('the first answer is forgotten', await el('a1y').getAttribute('aria-checked'), 'false');
await pl.context().close();

// ---- the editor ---------------------------------------------------------------------
const ed = await editorPage(browser);
const plain = make();
delete plain.quizzes; delete plain.completion.quizId;
for (const s of plain.slides) for (const b of s.layers[0].blocks) if (b.type === 'results') delete b.props.quizId;
await ed.evaluate((p) => { const st = window.__forgeStore.getState(); st.setProject(p); st.select({ slideId: 'a1' }); }, plain);
await ed.keyboard.press('Control+k');
await ed.keyboard.type('pass marks');
await ed.keyboard.press('Enter');
const dlg = ed.getByRole('dialog', { name: 'Course settings' });
await dlg.waitFor();
const quizzes = () => ed.evaluate(() => window.__forgeStore.getState().project.quizzes);
const cardN = (n) => dlg.locator('.quiz-card').nth(n);
await dlg.getByRole('button', { name: '+ Add quiz' }).click();
for (const s of ['4. Part B one', '5. Part B two', '6. Part B three', '7. Part B four']) await cardN(0).getByLabel(s).uncheck();
await dlg.getByRole('button', { name: '+ Add quiz' }).click();
for (const s of ['4. Part B one', '5. Part B two', '6. Part B three', '7. Part B four']) await cardN(1).getByLabel(s).check();
await dlg.getByRole('button', { name: '+ Add quiz' }).click();
await dlg.getByLabel('Quiz 3 scores').selectOption({ label: 'Other quizzes added together (blended)' });
check('a blended quiz hides the timer and its own slides', (await cardN(2).getByLabel('Timed').count()) === 0 && (await cardN(2).getByLabel('1. Part A one').count()) === 0);
await cardN(2).getByLabel('Quiz 1', { exact: true }).check();
await cardN(2).getByLabel('Quiz 2', { exact: true }).check();
check('it counts every question in both', (await cardN(2).textContent()).includes('6 questions'), await cardN(2).locator('.hint').first().textContent());
check('a quiz cannot add up one that already adds it up', (await cardN(0).getByLabel('Quiz 1 scores').selectOption({ label: 'Other quizzes added together (blended)' }), (await cardN(0).locator('.check-item').allTextContents()).map((t) => t.trim()).join(',') === 'Quiz 2'), await cardN(0).locator('.check-item').allTextContents());
await cardN(0).getByLabel('Quiz 1 scores').selectOption({ label: 'Its own question slides' });
await dlg.getByLabel('The score sent to the LMS').selectOption({ label: 'Quiz 3' });
const made = await quizzes();
eq('the blend is saved', made.map((q) => ({ name: q.name, n: q.slideIds.length, blend: q.blend?.map((id) => made.find((x) => x.id === id).name) })), [
  { name: 'Quiz 1', n: 0 }, { name: 'Quiz 2', n: 4 }, { name: 'Quiz 3', n: 0, blend: ['Quiz 1', 'Quiz 2'] }
]);
eq('the Quizzes page passes axe', await axeViolations(ed, '.cs-root'), []);
await dlg.getByRole('button', { name: 'Done' }).click();

// ---- Storyline file -------------------------------------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), make());
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').textContent();
check('the report says the blend went in as one quiz', report.includes('blended quiz "Overall" was saved as one quiz over all its questions'), report.slice(0, 800));
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(file));
const story = await zip.file('story/story.xml').async('string');
const quizXml = /<quiz [^>]*>/.exec(story)?.[0] ?? '';
eq('that quiz lists all six questions with the blend\'s pass mark', [(/<questionIdLst>(.*?)<\/questionIdLst>/.exec(story)?.[1].match(/<item>/g) ?? []).length, /passScore="(\d+)"/.exec(quizXml)?.[1]], [6, '70']);

// A file whose third result slide tracks the other two opens as a blend.
const slideG = {};
for (const name of Object.keys(zip.files).filter((n) => /^story\/slides\/slide[^/]*\.xml$/.test(n))) {
  const xml = await zip.file(name).async('string');
  const m = /<sld [^>]*>/.exec(xml)?.[0] ?? '';
  slideG[/ name="([^"]*)"/.exec(m)?.[1]] = / g="([^"]+)"/.exec(m)?.[1];
}
const items = (names) => `<questionIdLst>${names.map((n) => `<item>${slideG[n]}</item>`).join('')}</questionIdLst>`;
const copy = (g, name, pass, result, names) => quizXml.replace(/ g="[^"]+"/, ` g="${g}"`).replace('name="Quiz1"', `name="${name}"`).replace(/passScore="\d+"/, `passScore="${pass}"`)
  .replace(/resultSldG="[^"]+"/, `resultSldG="${slideG[result]}"`).replace(/scorePct="[^"]+"/, `scorePct="${g}-pct"`).replace(/scorePoints="[^"]+"/, `scorePoints="${g}-pts"`) + `${items(names)}<dataLst /></quiz>`;
const three = story.replace(/<quizLst>.*<\/quizLst>/s, `<quizLst>${copy('aaaaaaaa-0000-0000-0000-000000000001', 'PartA', 80, 'Part A result', ['Part A one', 'Part A two'])}${copy('aaaaaaaa-0000-0000-0000-000000000002', 'PartB', 80, 'Part B result', ['Part B one', 'Part B two', 'Part B three', 'Part B four'])}${copy('aaaaaaaa-0000-0000-0000-000000000003', 'Overall', 70, 'Overall result', ['Part A result', 'Part B result'])}</quizLst>`);
check('the hand-made file has three quizzes', (three.match(/<quiz /g) ?? []).length === 3 && Object.keys(slideG).length >= 9, JSON.stringify(slideG));
zip.file('story/story.xml', three);
const dir = mkdtempSync(join(tmpdir(), 'ef-blend-'));
const path = join(dir, 'Blended.story');
writeFileSync(path, await zip.generateAsync({ type: 'nodebuffer' }));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; return (p.quizzes ?? []).map((q) => ({ name: q.name, slides: q.slideIds.length, blend: q.blend?.map((id) => p.quizzes.find((x) => x.id === id)?.name), pass: q.passingScore })); });
eq('the result slide that tracks result slides opens as a blended quiz', back, [
  { name: 'PartA', slides: 2, pass: 80 }, { name: 'PartB', slides: 4, pass: 80 }, { name: 'Overall', slides: 0, blend: ['PartA', 'PartB'], pass: 70 }
]);

await finish(browser);
