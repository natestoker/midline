// Submit, review, reset and print results: the results block's buttons in
// the player, the review walk, the print page, the editor options and the
// Storyline round trip of the trigger actions.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const mc = (id, q, x = 40, y = 40) => { const b = f.createBlock('multipleChoice', x, y); return { ...b, id, name: id, w: 500, h: 360, props: { ...b.props, question: q, choices: [{ id: id + 'a', text: 'Right' }, { id: id + 'b', text: 'Wrong' }], correctChoiceIds: [id + 'a'] } }; };
const results = (() => { const b = f.createBlock('results', 200, 60); return { ...b, id: 'rs', name: 'Results', w: 560, h: 360, props: { ...b.props, showReview: true, showRetry: true, showPrint: true } }; })();
const btn = (id, label, x, y) => { const b = f.createBlock('button', x, y); return { ...b, id, name: label, props: { ...b.props, label } }; };
const slide = (id, blocks, triggers = []) => ({ id, name: id, width: 960, height: 540, triggers, layers: [{ id: 'l_' + id, name: 'Base layer', visibleByDefault: true, blocks }] });
const project = f.createDemoProject();
project.banks = [];
project.completion = { mode: 'allSlides', autoScore: true, passingScore: 80 };
project.slides = [
  slide('q1', [mc('mc1', 'First question')]),
  slide('q2', [mc('mc2', 'Second question')]),
  slide('end', [results, btn('again', 'Start over', 40, 460)], [{ id: 't-again', event: 'onClick', sourceBlockId: 'again', conditions: [], actions: [{ type: 'resetQuiz' }] }])
];
project.variables = [];

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, project);
const next = () => pl.locator('[data-nav="next"]').click().then(() => pl.waitForTimeout(300));
await pl.locator('.mc-choice', { hasText: 'Right' }).click();
await pl.locator('.mc-submit').click();
await next();
await pl.locator('.mc-choice', { hasText: 'Wrong' }).click();
await pl.locator('.mc-submit').click();
await next();
eq('the results show 50 percent', (await pl.locator('.rs-score').textContent()), '50%');
eq('with Review, Retry and Print buttons', await pl.locator('.rs-btn').allTextContents(), ['Review', 'Retry', 'Print']);
eq('the results buttons pass axe', await axeViolations(pl, '.player-stage'), []);

await pl.locator('.rs-btn', { hasText: 'Review' }).click();
await pl.waitForTimeout(300);
eq('Review opens the first question with a banner', (await pl.locator('.player-review-banner').textContent()), 'Review 1 of 2Correct');
check('the learner answer is still picked', await pl.locator('.mc-choice.selected', { hasText: 'Right' }).count() === 1);
check('and the choices are read only', await pl.locator('.mc-choice', { hasText: 'Wrong' }).isDisabled());
eq('the review banner passes axe', await axeViolations(pl, '.player-stage'), []);
await next();
eq('Next goes to the second question', (await pl.locator('.player-review-banner').textContent()), 'Review 2 of 2Incorrect');
check('which shows the right answer it missed', await pl.locator('.mc-choice.right', { hasText: 'Right' }).count() === 1 && await pl.locator('.mc-choice.wrong', { hasText: 'Wrong' }).count() === 1);
check('with no Try again in review', await pl.locator('.mc-block button', { hasText: 'Try again' }).count() === 0);
await next();
check('Next after the last question returns to the results, review over', await pl.locator('.rs-score').isVisible() && await pl.locator('.player-review-banner').count() === 0);

await pl.locator('.rs-btn', { hasText: 'Print' }).click();
await pl.waitForTimeout(150);
const printText = await pl.evaluate(() => document.querySelector('.midline-print-frame')?.contentDocument?.body.innerText ?? '');
check('Print lays out the score and each question', printText.includes('Score: 50%') && printText.includes('First question') && printText.includes('Incorrect'), printText);

await pl.locator('.rs-btn', { hasText: 'Retry' }).click();
await pl.waitForTimeout(300);
check('Retry goes back to the first question, fresh', await pl.getByText('First question').isVisible() && await pl.locator('.mc-choice.selected').count() === 0 && await pl.locator('.mc-submit').count() === 1);
await pl.context().close();

// ---- the editor ---------------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 'end', blockId: 'rs' }); }, project);
await ed.waitForTimeout(300);
check('the results block draws its buttons on the canvas', (await ed.locator('.stage-block .rs-btn').count()) === 3);
const reviewBox = ed.getByLabel('Review button');
check('the results options list the buttons', await reviewBox.isChecked());
await reviewBox.uncheck();
eq('turning Review off saves it', await ed.evaluate(() => window.__forgeStore.getState().project.slides[2].layers[0].blocks[0].props.showReview), false);
await ed.evaluate(() => window.__forgeStore.getState().undo());
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 'end', blockId: 'again' }));
await ed.locator('.rtab', { hasText: 'Triggers' }).click();
await ed.waitForTimeout(300);
eq('the reset trigger reads as reset results', await ed.locator('.tp-summary').first().getAttribute('title'), 'Reset the results when Start over is clicked.');

// A button comes back from Storyline as a shape plus its label, each with
// the click trigger, so each action is counted once.
// ---- Storyline round trip ---------------------------------------------------------------
const trip = JSON.parse(JSON.stringify(project));
trip.slides[2].triggers.push(
  { id: 't-sub', event: 'onClick', sourceBlockId: 'again', conditions: [], actions: [{ type: 'submitResults' }] },
  { id: 't-rev', event: 'onClick', sourceBlockId: 'again', conditions: [], actions: [{ type: 'reviewResults' }] });
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), trip);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(file));
const slides = await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')));
const endXml = slides.find((x) => x.includes('Start over')) ?? '';
const endG = /<sld [^>]*?\bg="([^"]+)"/.exec(endXml)?.[1];
check('reset, submit and review are written as the results slide actions', ['ResetQuizSL', 'SubmitQuizSL', 'ReviewQuizSL'].every((a) => endXml.includes(`action="${a}"`) && endXml.includes(`<customData enumName="${a}" data="" g="${endG}" bool="false" />`)), endG);
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Results.story', mimeType: 'application/octet-stream', buffer: readFileSync(file) });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
eq('all three come back as results actions', await ed.evaluate(() => window.__forgeStore.getState().project.slides.flatMap((s) => s.triggers).flatMap((t) => t.actions.map((a) => a.type)).filter((x, i, all) => /Results|resetQuiz/.test(x) && all.indexOf(x) === i).sort()), ['resetQuiz', 'reviewResults', 'submitResults']);

await browser.close();
finish();
