// Scoring by choice and feedback by choice: the multiple choice block in the
// player, its properties, and the freeform question inspector.
import { check, eq, finish, launch, editorPage, playerPage, axeViolations } from './harness.mjs';

const browser = await launch();
const shape = (id, name, y) => ({ id, type: 'shape', name, x: 40, y, w: 200, h: 50, props: { shape: 'rect', fill: '#dde' } });
const project = {
  id: 'cp', title: 'Points', variables: [], completion: { mode: 'allSlides', autoScore: true, passingScore: 80 },
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, menu: { show: false } },
  slides: [
    { id: 's1', name: 'MC', width: 960, height: 540, triggers: [], layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [
      { id: 'mc', type: 'multipleChoice', name: 'Pick tools', x: 20, y: 20, w: 600, h: 480, props: {
        question: 'Which tools are safe?', allowMultiple: true, feedbackCorrect: 'All right.', feedbackIncorrect: 'Not quite.',
        choices: [{ id: 'x', text: 'Gloves' }, { id: 'y', text: 'Goggles' }, { id: 'z', text: 'Bare hands' }], correctChoiceIds: ['x', 'y'],
        scoreByChoice: true, choicePoints: { x: 6, y: 4, z: -2 }, choiceFeedback: { z: 'Bare hands get burned.' }, maxAttempts: 1
      } }
    ] }] },
    { id: 's2', name: 'Freeform', width: 960, height: 540, triggers: [], layers: [{ id: 'b2', name: 'Base layer', visibleByDefault: true, blocks: [shape('a', 'Apple', 40), shape('b', 'Brick', 120)] }, { id: 'l1', name: 'About apples', visibleByDefault: false, blocks: [] }] }
  ]
};

// Player.
const pl = await playerPage(browser, project);
await pl.locator('.mc-choice.live', { hasText: 'Gloves' }).click();
await pl.locator('.mc-choice.live', { hasText: 'Bare hands' }).click();
await pl.locator('.mc-submit.live').click();
await pl.waitForTimeout(200);
check('the picked choice shows its own feedback', await pl.locator('.mc-choice-feedback', { hasText: 'Bare hands get burned.' }).isVisible());
eq('the points earned show', (await pl.locator('.mc-points').innerText()).trim(), '4 of 10 points');
eq('axe: answered question with choice feedback', await axeViolations(pl, '.mc-block'), []);
await pl.context().close();

// Editor: multiple choice properties.
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); const c = JSON.parse(JSON.stringify(p)); const mc = c.slides[0].layers[0].blocks[0].props; delete mc.scoreByChoice; delete mc.choicePoints; delete mc.choiceFeedback; s.setProject(c); s.select({ slideId: 's1', layerId: 'b1', blockId: 'mc' }); }, project);
await ed.waitForTimeout(400);
const box = ed.getByLabel('Score by choice');
await box.check();
const props = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props);
eq('turning it on starts from the answer key', (await props()).choicePoints, { x: 10, y: 10, z: 0 });
await ed.getByLabel('Points for choice 3').fill('-5');
eq('a choice can take points away', (await props()).choicePoints.z, -5);
await ed.locator('.mc-editor-choice-feedback summary').click();
await ed.getByLabel('When "Bare hands" is picked').fill('Ouch.');
eq('feedback by choice is saved', (await props()).choiceFeedback, { z: 'Ouch.' });

// Editor: freeform question inspector.
await ed.evaluate(() => { const s = window.__forgeStore.getState(); s.mutate((p) => { p.slides[1].question = { kind: 'pickOne', choices: [{ blockId: 'a', correct: true }, { blockId: 'b' }] }; }); s.select({ slideId: 's2', layerId: 'b2', blockId: null }); });
await ed.waitForTimeout(300);
const head = ed.locator('[data-section="slide.question"] .insp-fold-head');
if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
await ed.waitForTimeout(150);
const section = ed.locator('[data-section="slide.question"]');
await section.getByLabel('Score by choice').check();
const q = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[1].question);
eq('freeform: points start from the answer key', (await q()).choices.map((c) => c.points), [10, 0]);
await section.getByLabel('Points for Brick').fill('3');
await section.getByLabel('Layer to show when Apple is picked').selectOption('l1');
const after = await q();
eq('freeform: points and a choice layer are saved', [after.choices[1].points, after.choices[0].feedbackLayerId], [3, 'l1']);
eq('freeform: no problems flagged', await section.locator('.question-problems li').count(), 0);
eq('axe: question inspector with points', await axeViolations(ed, '[data-section="slide.question"]'), []);

await browser.close();
finish();
