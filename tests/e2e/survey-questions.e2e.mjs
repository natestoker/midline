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
    ] }] }
  ]
};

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
await page.context().close();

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

await browser.close();
finish();
