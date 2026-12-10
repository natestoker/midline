// Several quizzes and a timed quiz: the player's clock and what happens
// when it runs out, the Quizzes page in Course settings, the results card
// and trigger choices, and the Storyline round trip.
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
const results = (id, quizId) => ({ ...f.createBlock('results', 180, 100), id, ...(quizId ? {} : {}), props: { ...f.createBlock('results', 0, 0).props, quizId, showRetry: true } });
const rslide = (id, name, quizId) => ({ id, name, width: 960, height: 540, triggers: [], layers: base(id, [results(`${id}_card`, quizId)]) });
const make = (limit) => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  p.completion = { mode: 'passed', autoScore: true, passingScore: 80, quizId: 'qb' };
  p.slides = [qslide('a1', 'Pre one'), rslide('aEnd', 'Pretest result', 'qa'), qslide('b1', 'Exam one'), qslide('b2', 'Exam two'), rslide('bEnd', 'Exam result', 'qb')];
  p.quizzes = [
    { id: 'qa', name: 'Pretest', slideIds: ['a1'], passingScore: 50, resultSlideId: 'aEnd' },
    { id: 'qb', name: 'Final exam', slideIds: ['b1', 'b2'], resultSlideId: 'bEnd', timeLimit: limit }
  ];
  return p;
};

// ---- the player ---------------------------------------------------------------------
const project = make(4);
const pl = await playerPage(browser, project);
const el = (id) => pl.locator(`[data-block-id="${id}"]`);
const submit = pl.getByRole('button', { name: 'Submit', exact: true });
const next = pl.getByRole('button', { name: /^Next/ });
const clock = pl.locator('.player-quiz-timer');
check('an untimed quiz shows no clock', (await clock.count()) === 0);
await el('a1y').click();
await submit.click();
await next.click();
await pl.waitForTimeout(400);
const card = (id) => el(id).locator('.rs-block');
check('the pretest card shows the pretest alone: 100% against its own pass mark', (await card('aEnd_card').locator('.rs-score').textContent()) === '100%' && (await card('aEnd_card').textContent()).includes('Pass mark: 50%'), await card('aEnd_card').textContent());
await next.click();
await pl.waitForTimeout(300);
check('the timed quiz shows its clock, counting down', await clock.isVisible() && /^0:0[2-4]$/.test((await clock.textContent()).trim()), await clock.textContent());
eq('the clock is a timer with a name', [await clock.getAttribute('role'), /Final exam\. Time left: 0:0\d/.test(await clock.getAttribute('aria-label'))], ['timer', true]);
eq('the timed slide has no axe violations', await axeViolations(pl, '.player-main'), []);
await el('b1y').click();
await submit.click();
await next.click();
await pl.waitForTimeout(300);
check('the clock carries on to the next slide', await clock.isVisible());
await pl.waitForFunction(() => document.querySelector('.player-time-up.on'), null, { timeout: 8000 });
await pl.waitForTimeout(300);
check('time up says so', (await pl.locator('.player-time-up').textContent()) === 'Final exam: Time is up.', await pl.locator('.player-time-up').textContent());
check('and takes the learner to the exam result', await el('bEnd_card').isVisible() && (await clock.count()) === 0);
check('the unanswered question counts as wrong: 50%, not passed', (await card('bEnd_card').locator('.rs-score').textContent()) === '50%' && (await card('bEnd_card').locator('.rs-score').getAttribute('class')).includes('fail'), await card('bEnd_card').textContent());
// Retry on the exam card resets the exam only and starts its clock again.
await card('bEnd_card').getByRole('button', { name: 'Retry' }).click();
await pl.waitForTimeout(400);
check('Retry goes back to the exam\'s first question with a fresh clock', await el('b1y').isVisible() && /^0:0[3-4]$/.test((await clock.textContent()).trim()), await clock.count() ? await clock.textContent() : 'no clock');
eq('the first answer is forgotten', await el('b1y').getAttribute('aria-checked'), 'false');
await pl.context().close();

// The other clock formats.
for (const [format, pattern] of [['elapsed', /^0:0[0-2]$/], ['totalElapsed', /^0:0[0-2] \/ 1:00$/], ['none', null]]) {
  const p = make(60);
  p.player = { ...(p.player ?? { next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, submit: { show: false, label: 'Submit' }, menu: { show: true } }), timerFormat: format };
  p.slides = p.slides.slice(2);
  const page = await playerPage(browser, p);
  await page.waitForTimeout(600);
  const c = page.locator('.player-quiz-timer');
  if (pattern) check(`clock format ${format}`, pattern.test((await c.textContent()).trim()), await c.textContent());
  else check('clock format none hides it', (await c.count()) === 0);
  await page.context().close();
}

// ---- the editor ---------------------------------------------------------------------
const ed = await editorPage(browser);
const plain = make(0);
delete plain.quizzes; delete plain.completion.quizId;
for (const s of plain.slides) for (const b of s.layers[0].blocks) if (b.type === 'results') delete b.props.quizId;
await ed.evaluate((p) => { const st = window.__forgeStore.getState(); st.setProject(p); st.select({ slideId: 'a1' }); }, plain);
await ed.keyboard.press('Control+k');
await ed.keyboard.type('pass marks');
await ed.keyboard.press('Enter');
const dlg = ed.getByRole('dialog', { name: 'Course settings' });
await dlg.waitFor();
const quizzes = () => ed.evaluate(() => window.__forgeStore.getState().project.quizzes);
await dlg.getByRole('button', { name: '+ Add quiz' }).click();
eq('the first quiz starts with every question slide', (await quizzes()).map((q) => [q.name, q.slideIds]), [['Quiz 1', ['a1', 'b1', 'b2']]]);
await dlg.getByLabel('1. Pre one').uncheck();
await dlg.getByRole('button', { name: '+ Add quiz' }).click();
check('a slide in one quiz cannot go in another', await dlg.locator('.quiz-card').nth(1).getByLabel(/3\. Exam one/).isDisabled());
await dlg.locator('.quiz-card').nth(1).getByLabel('1. Pre one').check();
await dlg.locator('.quiz-card').nth(0).getByLabel('Timed').check();
await dlg.getByLabel('Quiz 1 time allowed in minutes').fill('2.5');
await dlg.getByLabel('Quiz 1 time allowed in minutes').blur();
await dlg.getByLabel('Quiz 1: when time runs out, go to').selectOption('bEnd');
await dlg.locator('.quiz-card').nth(1).getByLabel('Its own pass mark').check();
await dlg.getByLabel('Quiz 2 pass mark').fill('50');
await dlg.getByLabel('Quiz 2 pass mark').blur();
await dlg.getByLabel('The score sent to the LMS').selectOption({ label: 'Quiz 1' });
const made = await quizzes();
eq('the quizzes are saved', made.map((q) => ({ name: q.name, slideIds: q.slideIds, passingScore: q.passingScore, timeLimit: q.timeLimit, resultSlideId: q.resultSlideId })), [
  { name: 'Quiz 1', slideIds: ['b1', 'b2'], timeLimit: 150, resultSlideId: 'bEnd' },
  { name: 'Quiz 2', slideIds: ['a1'], passingScore: 50 }
]);
eq('and the LMS quiz is on the completion settings', await ed.evaluate(() => window.__forgeStore.getState().project.completion.quizId), made[0].id);
eq('the Quizzes page passes axe', await axeViolations(ed, '.cs-root'), []);
await dlg.getByRole('button', { name: 'Done' }).click();

// The results card picks its quiz.
await ed.evaluate(() => { const st = window.__forgeStore.getState(); st.select({ slideId: 'aEnd', blockId: 'aEnd_card', blockIds: ['aEnd_card'] }); });
await ed.waitForTimeout(300);
await ed.getByLabel('Shows the score of').selectOption({ label: 'Quiz 2' });
eq('a results card can show one quiz', await ed.evaluate(() => window.__forgeStore.getState().project.slides[1].layers[0].blocks[0].props.quizId), made[1].id);
const marks = await ed.locator('.rs-passmark').allTextContents();
check('and previews that quiz\'s pass mark', marks.some((m) => m.includes('50%')), JSON.stringify(marks));

// ---- Storyline file -------------------------------------------------------------------
const out = make(150);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), out);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').textContent();
check('the report says only the reported quiz was saved', report.includes('only the quiz "Final exam" was saved'), report.slice(0, 600));
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(file));
const story = await zip.file('story/story.xml').async('string');
const quizXml = /<quiz [^>]*>/.exec(story)?.[0] ?? '';
check('the Storyline quiz is timed for two and a half minutes with the exam\'s pass mark', quizXml.includes('timed="true"') && quizXml.includes('timeLimit="PT2M30S"') && quizXml.includes('passScore="80"'), quizXml);
eq('and lists the exam\'s two question slides only', (/<questionIdLst>(.*?)<\/questionIdLst>/.exec(story)?.[1].match(/<item>/g) ?? []).length, 2);

// Opening it again brings the timed quiz back.
const dir = mkdtempSync(join(tmpdir(), 'ef-quiz-'));
const one = join(dir, 'Timed.story');
writeFileSync(one, readFileSync(file));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(one);
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const inOne = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; return { quizzes: p.quizzes.map((q) => ({ name: q.name, n: q.slideIds.length, timeLimit: q.timeLimit, passingScore: q.passingScore, result: p.slides.find((s) => s.id === q.resultSlideId)?.name })), reported: p.completion.quizId === p.quizzes[0].id }; });
eq('a timed Storyline quiz opens as a timed quiz', inOne, { quizzes: [{ name: 'Quiz1', n: 2, timeLimit: 150, passingScore: 80, result: 'Exam result' }], reported: true });

// A file with two quizzes (the second made by hand from the first).
const items = [.../<item>([^<]+)<\/item>/g[Symbol.matchAll](/<questionIdLst>(.*?)<\/questionIdLst>/.exec(story)[1])].map((m) => m[1]);
const second = quizXml.replace(/ g="[^"]+"/, ' g="11111111-2222-3333-4444-555555555555"').replace('name="Quiz1"', 'name="Quiz2"').replace('timed="true"', 'timed="false"').replace('passScore="80"', 'passScore="60"')
  .replace(/resultSldG="[^"]+"/, 'resultSldG="00000000-0000-0000-0000-000000000000"').replace(/scorePct="[^"]+"/, 'scorePct="v2-pct"').replace(/scorePoints="[^"]+"/, 'scorePoints="v2-pts"');
const two = story.replace(/<questionIdLst>.*?<\/questionIdLst>/, `<questionIdLst><item>${items[0]}</item></questionIdLst>`).replace('</quiz>', `</quiz>${second}<questionIdLst><item>${items[1]}</item></questionIdLst><dataLst /></quiz>`);
zip.file('story/story.xml', two);
const twoPath = join(dir, 'Two quizzes.story');
writeFileSync(twoPath, await zip.generateAsync({ type: 'nodebuffer' }));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(twoPath);
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const inTwo = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; return { quizzes: (p.quizzes ?? []).map((q) => ({ name: q.name, slides: q.slideIds.map((id) => p.slides.find((s) => s.id === id)?.name), timeLimit: q.timeLimit, passingScore: q.passingScore })), reported: (p.quizzes ?? []).find((q) => q.id === p.completion.quizId)?.name }; });
eq('two Storyline quizzes open as two quizzes, each with its own slides', inTwo, { quizzes: [{ name: 'Quiz1', slides: ['Exam one'], timeLimit: 150, passingScore: 80 }, { name: 'Quiz2', slides: ['Exam two'], passingScore: 60 }], reported: 'Quiz1' });

await finish(browser);
