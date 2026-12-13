// A Storyline result slide opened in Midline keeps being the result slide:
// its result object comes in as a quiet results block (it draws nothing; the
// slide's own text and pass / fail layers show the result) and Save as
// Storyline writes Storyline's result object back on that slide, pointing at
// those layers, instead of adding a second Results slide at the end. The
// layers' "score >= pass mark" conditions are written as Storyline's own
// ScorePercent >= PassPercent.
import { launch, editorPage, playerPage, finish, check, eq } from './harness.mjs';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const text = (id, t, y = 100) => ({ id, type: 'text', name: t, x: 100, y, w: 600, h: 60, props: { html: `<p>${t}</p>`, fontSize: 24, align: 'left', color: '#1c211d' } });
const project = {
  id: 'or', title: 'Own results', variables: [], completion: { mode: 'allSlides', autoScore: true, passingScore: 80 },
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, menu: { show: false } },
  slides: [
    { id: 's1', name: 'Question', width: 960, height: 540, triggers: [], layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [
      { id: 'mc', type: 'multipleChoice', name: 'Planet', x: 20, y: 20, w: 600, h: 480, props: {
        question: 'Which planet is red?', allowMultiple: false, feedbackCorrect: 'Right.', feedbackIncorrect: 'No.',
        choices: [{ id: 'x', text: 'Mars' }, { id: 'y', text: 'Venus' }], correctChoiceIds: ['x'], maxAttempts: 1 } }] }] },
    { id: 's2', name: 'My results', width: 960, height: 540, layers: [
      { id: 'b2', name: 'Base layer', visibleByDefault: true, blocks: [
        text('score', 'Your score: %Score%'),
        { id: 'rs', type: 'results', name: 'Storyline results', x: 0, y: 0, w: 260, h: 40, props: { heading: '', passMessage: '', failMessage: '', noScoreMessage: '', showPassMark: false, fontSize: 24, align: 'center', quiet: true, passLayerId: 'ok', failLayerId: 'no' } }] },
      { id: 'ok', name: 'Success', visibleByDefault: false, blocks: [text('okt', 'You passed', 300)] },
      { id: 'no', name: 'Failure', visibleByDefault: false, blocks: [text('not', 'Try again', 300)] }],
      triggers: [
        { id: 'tok', event: 'onSlideLoad', actions: [{ type: 'showLayer', layerId: 'ok' }], conditions: [{ variableId: '', score: true, operator: 'gte', value: 80 }] },
        { id: 'tno', event: 'onSlideLoad', actions: [{ type: 'showLayer', layerId: 'no' }], conditions: [{ variableId: '', score: true, operator: 'lt', value: 80 }] }] }
  ]
};

// Midline's player: the quiet block draws nothing; the slide's own layers show.
const pl = await playerPage(browser, project);
await pl.locator('.mc-choice.live', { hasText: 'Mars' }).click();
await pl.locator('.mc-submit.live').click();
await pl.waitForTimeout(300);
await pl.getByRole('button', { name: 'Next' }).click();
await pl.waitForTimeout(600);
check('the slide\'s own Success layer shows for a pass', await pl.getByText('You passed').isVisible());
check('the Failure layer stays hidden', !(await pl.getByText('Try again').isVisible()));
eq('the quiet results block draws nothing', await pl.locator('.rs-block').count(), 0);

// Save as Storyline.
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const report = await ed.locator('.story-report').innerText();
check('no Results slide is added', !/Results slide was added/.test(report));
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
const slides = await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')));
eq('two slides are saved', slides.length, 2);
const res = slides.find((x) => x.includes('<rsltsIntr'));
check('the result object is on the results slide', !!res && res.includes('Your score'));
const story = await zip.file('story/story.xml').async('string');
const sldG = res.match(/<sld g="([^"]+)"/)[1];
eq('the quiz names that slide as its result slide', story.match(/<quiz [^>]*resultSldG="([^"]+)"/)[1], sldG);
const layerG = (name) => res.match(new RegExp(`<sldLayer g="([^"]+)"[^>]*name="${name}"`))[1];
eq('Success and Failure point at the slide\'s own layers', [res.match(/<success [^>]*g="([^"]+)"/)[1], res.match(/<failure [^>]*g="([^"]+)"/)[1]], [layerG('Success'), layerG('Failure')]);
const quiz = story.match(/<quiz [^>]*>/)[0];
const scorePct = quiz.match(/scorePct="([^"]+)"/)[1], passPct = quiz.match(/passPct="([^"]+)"/)[1];
const cond = res.match(/name="Show layer Success[^"]*"[\s\S]*?<condLst>([\s\S]*?)<\/condLst>/)[1];
check('the pass condition is ScorePercent >= PassPercent', cond.includes(`op="gte"`) && cond.includes(`varG="${scorePct}"`) && cond.includes(`varG2="${passPct}"`) && cond.includes('dataType="var"'));
eq('only Storyline\'s two layers are on the slide', (res.match(/<sldLayer g=/g) ?? []).length, 2);

// Open it again: the result slide still has its quiet result object.
await ed.locator('.story-report .btn-accent').click();
await ed.waitForSelector('.story-report', { state: 'detached' });
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(await dl.path());
await ed.waitForSelector('.story-report', { timeout: 60000 }); await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => window.__forgeStore.getState().project);
check('the opened file replaced the course', back.id !== 'or' || back.slides[0].id !== 's1');
eq('still two slides', back.slides.length, 2);
const rs = back.slides[1].layers[0].blocks.find((b) => b.type === 'results');
check('the results slide has a quiet results block', !!rs && rs.props.quiet === true);
const lname = (id) => back.slides[1].layers.find((l) => l.id === id)?.name;
eq('it points at the Success and Failure layers', [lname(rs?.props.passLayerId), lname(rs?.props.failLayerId)], ['Success', 'Failure']);
await browser.close(); finish();
