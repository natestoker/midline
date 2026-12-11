// Survey questions: pick one survey, Likert scale, short answer and ranking.
// Recorded as neutral interactions, never scored. Also the Insert buttons.
import { check, eq, finish, launch, editorPage, publishedPage, axeViolations } from './harness.mjs';

const browser = await launch();
const mc = (id, props, y = 20) => ({ id, type: 'multipleChoice', name: id, x: 20, y, w: 440, h: 300, props: { allowMultiple: false, feedbackCorrect: 'Right.', feedbackIncorrect: 'Wrong.', ...props } });
const project = {
  id: 'sv', title: 'Survey', variables: [], completion: { mode: 'allSlides', autoScore: true, passingScore: 50 },
  player: { submit: { show: false, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, menu: { show: false } },
  slides: [
    { id: 's1', name: 'Pick', width: 960, height: 540, triggers: [], layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [
      mc('quiz', { question: 'Two plus two?', choices: [{ id: 'a', text: 'Four' }, { id: 'b', text: 'Five' }], correctChoiceIds: ['a'] }),
      mc('poll', { question: 'How useful?', choices: [{ id: 'u', text: 'Very' }, { id: 'n', text: 'Not' }], correctChoiceIds: [], survey: true, feedbackCorrect: 'Thanks!' }, 0)
    ].map((b, i) => ({ ...b, x: 20 + i * 470 })) }] },
    { id: 's2', name: 'Likert', width: 960, height: 540, triggers: [], layers: [{ id: 'b2', name: 'Base layer', visibleByDefault: true, blocks: [
      { id: 'lk', type: 'likert', name: 'Likert', x: 20, y: 20, w: 760, h: 260, props: { question: 'Rate these', statements: [{ id: 'st1', text: 'Clear' }, { id: 'st2', text: 'Useful' }], scale: ['Disagree', 'Neutral', 'Agree'], message: 'Noted.' } },
      { id: 'sa', type: 'fillBlank', name: 'Short answer', x: 20, y: 300, w: 500, h: 200, props: { question: 'Any comments?', correctAnswers: [], survey: true, fontSize: 16, feedbackCorrect: 'Got it.', feedbackIncorrect: '' } }
    ] }] },
    { id: 's3', name: 'Essay', width: 960, height: 540, triggers: [], layers: [{ id: 'b3', name: 'Base layer', visibleByDefault: true, blocks: [
      { id: 'es', type: 'fillBlank', name: 'Essay', x: 20, y: 20, w: 700, h: 320, props: { question: 'What will you change?', correctAnswers: [], survey: true, essay: true, fontSize: 16, feedbackCorrect: 'Recorded.', feedbackIncorrect: '' } }
    ] }] }
  ]
};
const essayText = 'First line.\nSecond line, ' + 'with a lot more to say. '.repeat(15);

const page = await publishedPage(browser, project, 'scorm12', () => {
  const store = {};
  window.API = {
    LMSInitialize: () => 'true', LMSFinish: () => 'true', LMSCommit: () => 'true', LMSGetLastError: () => '0',
    LMSGetValue: (k) => (k === 'cmi.interactions._count' ? '0' : store[k] || ''),
    LMSSetValue: (k, v) => { store[k] = v; return 'true'; }
  };
  window.__store = store;
});
const poll = page.locator('[data-block-id="poll"]');
check('a survey shows no right-answer marks before or after', (await poll.locator('.mc-mark').first().innerText()) === 'A');
await poll.locator('.mc-choice.live', { hasText: 'Very' }).click();
await poll.locator('.mc-submit.live').click();
await page.waitForTimeout(200);
check('the survey shows its message', await poll.locator('.mc-feedback.survey', { hasText: 'Thanks!' }).isVisible());
let s = await page.evaluate(() => ({ ...window.__store }));
const idx = (id) => Object.keys(s).find((k) => /cmi\.interactions\.\d+\.id/.test(k) && s[k] === id)?.split('.')[2];
const pi = idx('poll');
eq('the survey is sent as a neutral choice with no correct pattern', [s[`cmi.interactions.${pi}.result`], s[`cmi.interactions.${pi}.type`], s[`cmi.interactions.${pi}.student_response`], s[`cmi.interactions.${pi}.correct_responses.0.pattern`]], ['neutral', 'choice', '0', undefined]);
check('the survey does not change the score', !s['cmi.core.score.raw'] || s['cmi.core.score.raw'] === '0', s['cmi.core.score.raw']);
await page.locator('[data-block-id="quiz"] .mc-choice.live', { hasText: 'Four' }).click();
await page.locator('[data-block-id="quiz"] .mc-submit.live').click();
await page.waitForTimeout(200);
s = await page.evaluate(() => ({ ...window.__store }));
eq('the one scored question decides the score', s['cmi.core.score.raw'], '100');
check('a survey answer can be changed', await poll.getByRole('button', { name: 'Change answer' }).isVisible());
eq('axe: survey question', await axeViolations(page, '[data-block-id="poll"]'), []);

await page.locator('.player-chrome-btn', { hasText: 'Next' }).click();
await page.waitForTimeout(500);
const lk = page.locator('[data-block-id="lk"]');
check('Submit waits for every statement', await lk.locator('.lk-submit').isDisabled());
await lk.getByLabel('Clear: Agree').check();
await lk.getByLabel('Useful: Neutral').check();
eq('axe: Likert scale', await axeViolations(page, '[data-block-id="lk"]'), []);
await lk.locator('.lk-submit').click();
await page.waitForTimeout(200);
check('the Likert message shows', await lk.getByText('Noted.').isVisible());
s = await page.evaluate(() => ({ ...window.__store }));
const l1 = idx('lk_1'), l2 = idx('lk_2');
eq('each statement is its own likert interaction', [s[`cmi.interactions.${l1}.type`], s[`cmi.interactions.${l1}.student_response`], s[`cmi.interactions.${l1}.result`], s[`cmi.interactions.${l2}.student_response`]], ['likert', '2', 'neutral', '1']);

const sa = page.locator('[data-block-id="sa"]');
await sa.locator('.fb-input').fill('More examples please');
await sa.locator('.fb-check').click();
await page.waitForTimeout(200);
check('short answer accepts any text', await sa.getByText('Got it.').isVisible());
s = await page.evaluate(() => ({ ...window.__store }));
const si = idx('sa');
eq('short answer is sent as neutral fill-in', [s[`cmi.interactions.${si}.type`], s[`cmi.interactions.${si}.student_response`], s[`cmi.interactions.${si}.result`]], ['fill-in', 'More examples please', 'neutral']);
eq('the score is still 100', s['cmi.core.score.raw'], '100');

await page.locator('.player-chrome-btn', { hasText: 'Next' }).click();
await page.waitForTimeout(500);
const es = page.locator('[data-block-id="es"]');
const box = es.getByRole('textbox', { name: 'Your answer' });
eq('the essay is a multi-line box', await box.evaluate((e) => e.tagName), 'TEXTAREA');
await box.fill(essayText);
await box.press('Enter');
check('Enter makes a new line instead of submitting', !(await es.getByText('Recorded.').isVisible()));
check('a count shows how much room is left', (await es.locator('.fb-essay-count').textContent()).endsWith('/ 4000'));
eq('axe: essay', await axeViolations(page, '[data-block-id="es"]'), []);
await es.locator('.fb-check').click();
await page.waitForTimeout(200);
check('the essay message shows', await es.getByText('Recorded.').isVisible());
s = await page.evaluate(() => ({ ...window.__store }));
const ei = idx('es');
eq('SCORM 1.2 gets the essay as neutral fill-in, cut to 255 characters', [s[`cmi.interactions.${ei}.type`], s[`cmi.interactions.${ei}.result`], s[`cmi.interactions.${ei}.student_response`]?.length], ['fill-in', 'neutral', 255]);
await page.context().close();

// SCORM 2004 keeps the whole essay as long-fill-in.
const p04 = await publishedPage(browser, { ...project, slides: [project.slides[2]] }, 'scorm2004', () => {
  const store = {};
  window.API_1484_11 = {
    Initialize: () => 'true', Terminate: () => 'true', Commit: () => 'true', GetLastError: () => '0', GetErrorString: () => '', GetDiagnostic: () => '',
    GetValue: (k) => (k === 'cmi.interactions._count' ? '0' : k === 'cmi.mode' ? 'normal' : store[k] || ''),
    SetValue: (k, v) => { store[k] = v; return 'true'; }
  };
  window.__store = store;
});
await p04.locator('[data-block-id="es"] textarea').fill(essayText);
await p04.locator('[data-block-id="es"] .fb-check').click();
await p04.waitForTimeout(300);
s = await p04.evaluate(() => ({ ...window.__store }));
const e4 = Object.keys(s).find((k) => /cmi\.interactions\.\d+\.id/.test(k) && s[k] === 'es')?.split('.')[2];
eq('SCORM 2004 gets long-fill-in with the full answer', [s[`cmi.interactions.${e4}.type`], s[`cmi.interactions.${e4}.result`], s[`cmi.interactions.${e4}.learner_response`]?.length], ['long-fill-in', 'neutral', essayText.trim().length]);
await p04.context().close();

// Insert buttons.
const ed = await editorPage(browser);
await ed.getByRole('button', { name: 'Insert', exact: true }).click();
await ed.getByRole('button', { name: /^Survey/ }).click();
await ed.getByRole('menuitem', { name: 'Likert scale' }).click();
await ed.waitForTimeout(300);
await ed.getByRole('button', { name: /^Survey/ }).click();
await ed.getByRole('menuitem', { name: 'Survey question' }).click();
await ed.waitForTimeout(300);
const types = await ed.evaluate(() => { const s = window.__forgeStore.getState(); const sl = s.project.slides.find((x) => x.id === s.selection.slideId); return sl.layers[0].blocks.slice(-2).map((b) => [b.type, b.props.survey ?? null]); });
eq('Insert adds a Likert scale and a survey question', types, [['likert', null], ['multipleChoice', true]]);
check('the survey checkbox shows in properties', await ed.getByLabel('Survey question (not scored)').isChecked());
for (const name of ['Essay', 'How many']) {
  await ed.getByRole('button', { name: /^Survey/ }).click();
  await ed.getByRole('menuitem', { name, exact: true }).click();
  await ed.waitForTimeout(300);
}
const more = await ed.evaluate(() => { const s = window.__forgeStore.getState(); const sl = s.project.slides.find((x) => x.id === s.selection.slideId); return sl.layers[0].blocks.slice(-2).map((b) => [b.type, b.name, !!b.props.survey, !!b.props.essay, b.props.numeric?.op ?? null]); });
eq('Insert > Survey adds an essay and a how many question', more, [['fillBlank', 'Essay', true, true, null], ['fillBlank', 'How many', true, false, 'gte']]);
check('the essay box shows on the canvas', await ed.locator('.fb-essay-input').first().isVisible());
await ed.evaluate(() => { const s = window.__forgeStore.getState(); const sl = s.project.slides.find((x) => x.id === s.selection.slideId); const b = sl.layers[0].blocks.find((x) => x.name === 'Essay'); s.select({ slideId: sl.id, blockId: b.id, blockIds: [b.id] }); });
await ed.waitForTimeout(300);
check('an essay has the Essay box ticked', await ed.getByLabel('Essay (a large box for a long answer)').isChecked());

await browser.close();
finish();
