// Freeform questions (Slide.question): a slide's own objects are the answers.
// In the player (mouse, keyboard, what screen readers hear), in the slide
// inspector, and in the Storyline file.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const shape = (id, name, x, y, w = 160, h = 70) => ({ id, type: 'shape', name, x, y, w, h, props: { kind: 'rectangle', fill: '#dfeee6', borderColor: '#1c5a41', borderWidth: 2, cornerRadius: 8 } });
const note = (id, text) => ({ id, type: 'text', name: text, x: 300, y: 380, w: 420, h: 60, props: { html: `<p>${text}</p>`, fontSize: 22, align: 'left', color: '#ffffff' } });
const fb = (id, text) => ({ id, name: text, visibleByDefault: false, blocks: [note(`${id}_t`, text)] });
const slide = (id, name, blocks, question, extra = {}) => ({
  id, name, width: 960, height: 540, triggers: [],
  layers: [{ id: `${id}_base`, name: 'Base layer', visibleByDefault: true, blocks }, fb(`${id}_ok`, `${name} right`), fb(`${id}_no`, `${name} wrong`), fb(`${id}_try`, `${name} try again`)],
  question: { correctLayerId: `${id}_ok`, incorrectLayerId: `${id}_no`, ...question }, ...extra
});
const field = { ...f.createBlock('textEntry', 60, 80), id: 'field', name: 'Capital' };
const project = f.createDemoProject();
project.banks = [];
project.variables = [{ id: 'v_field', name: `txt_field_value`, type: 'string', defaultValue: '' }];
project.completion = { ...(project.completion ?? {}), autoScore: true, passingScore: 50 };
project.slides = [
  slide('s1', 'Pick', [shape('a', 'Apple', 60, 80), shape('b', 'Brick', 260, 80), shape('c', 'Cherry', 460, 80)], { kind: 'pickOne', choices: [{ blockId: 'a' }, { blockId: 'b', correct: true }, { blockId: 'c' }], maxAttempts: 2, tryAgainLayerId: 's1_try' }),
  slide('s2', 'Drag', [shape('d1', 'Cat', 60, 60), shape('d2', 'Trout', 60, 160), shape('t1', 'Land', 500, 40, 220, 110), shape('t2', 'Water', 500, 200, 220, 110)], { kind: 'dragDrop', choices: [{ blockId: 'd1', targetId: 't1' }, { blockId: 'd2', targetId: 't2' }] }),
  slide('s3', 'Type', [field], { kind: 'textEntry', choices: [], entryBlockId: 'field', answers: ['Paris'] }),
  slide('s4', 'Key', [shape('k', 'Press S to save', 60, 80, 300, 70)], { kind: 'shortcutKey', choices: [], key: 's', maxAttempts: 1 })
];

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, project);
const el = (id) => pl.locator(`[data-block-id="${id}"]`);
const attr = (id, a) => el(id).getAttribute(a);
const submit = pl.getByRole('button', { name: 'Submit', exact: true });
const notice = pl.locator('.player-question-notice');
const next = pl.getByRole('button', { name: /^Next/ });
check('a question slide shows Submit even when the course hides it', await submit.isVisible());
eq('a choice is a radio button to screen readers', [await attr('a', 'role'), await attr('a', 'aria-checked')], ['radio', 'false']);
await submit.click();
eq('Submit with nothing chosen asks for an answer', [await notice.isVisible(), await notice.textContent()], [true, 'Choose an answer first.']);
await el('a').click();
await el('c').click();
eq('picking Cherry turns Apple off, and the prompt goes', [await attr('a', 'aria-checked'), await attr('c', 'aria-checked'), await notice.isVisible()], ['false', 'true', false]);
check('the picked choice shows an outline', await el('c').evaluate((n) => n.classList.contains('set-selected') && getComputedStyle(n).outlineStyle === 'solid'));
eq('the question slide has no axe violations', await axeViolations(pl, '.player-stage'), []);
await submit.click();
check('a wrong answer with a try left shows the try again layer', await pl.getByText('Pick try again').isVisible() && !(await pl.getByText('Pick wrong').isVisible()));
await el('b').focus();
await pl.keyboard.press('Space');
eq('Space picks the focused choice', await attr('b', 'aria-checked'), 'true');
await submit.click();
check('the right answer shows the correct layer', await pl.getByText('Pick right').isVisible());
eq('and the question stops taking answers', [await attr('b', 'aria-disabled'), await attr('a', 'aria-disabled')], ['true', 'true']);
await el('a').click({ force: true });
eq('a click on a finished question changes nothing', [await attr('a', 'aria-checked'), await attr('b', 'aria-checked')], ['false', 'true']);

// Drag and drop: the mouse for one item, the keyboard for the other.
await next.click();
await pl.waitForTimeout(500);
check('drag items say they can be dragged', await attr('d1', 'aria-roledescription') === 'draggable' && await attr('t1', 'aria-roledescription') === null);
const box = async (id) => el(id).boundingBox();
const centre = async (id) => { const r = await box(id); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
const from = await centre('d1'), to = await centre('t2');
await pl.mouse.move(from.x, from.y);
await pl.mouse.down();
await pl.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
await pl.mouse.move(to.x, to.y, { steps: 6 });
await pl.mouse.up();
await pl.waitForTimeout(200);
const d1 = await centre('d1'), t2 = await centre('t2');
check('a dropped item snaps onto the target', Math.abs(d1.x - t2.x) < 2 && Math.abs(d1.y - t2.y) < 2, JSON.stringify([d1, t2]));
await el('d2').focus();
await pl.keyboard.press('Enter');
await pl.keyboard.press('ArrowRight');
await pl.keyboard.press('ArrowRight');
await pl.keyboard.press('Enter');
await pl.waitForTimeout(150);
check('the keyboard drops the other item on Water', (await pl.locator('.player-drag-status').textContent()).includes('Dropped Trout on Water'), await pl.locator('.player-drag-status').textContent());
await submit.click();
check('Cat on Water is wrong', await pl.getByText('Drag wrong').isVisible());
// Put Cat on Land with the keyboard and submit again.
await el('d1').focus();
await pl.keyboard.press('Enter');
await pl.keyboard.press('ArrowRight');
await pl.keyboard.press('Enter');
await submit.click();
check('every item on its own target is right', await pl.getByText('Drag right').isVisible());
check('and the items can no longer be dragged', await attr('d1', 'aria-roledescription') === null);

// Text entry.
await next.click();
await pl.waitForTimeout(500);
await submit.click();
eq('an empty field asks for an answer', await notice.textContent(), 'Type an answer first.');
await pl.locator('[data-block-id="field"] input').fill('paris');
await submit.click();
check('the typed answer is graded without regard to capitals', await pl.getByText('Type right').isVisible());

// Shortcut key.
await next.click();
await pl.waitForTimeout(500);
check('a shortcut key question has no Submit', !(await submit.isVisible()));
await pl.locator('.player-main').focus();
await pl.keyboard.press('s');
check('pressing the key answers it', await pl.getByText('Key right').isVisible());
await pl.context().close();

// ---- the editor ---------------------------------------------------------------------
const plain = JSON.parse(JSON.stringify(project));
for (const s of plain.slides) { delete s.question; s.layers = s.layers.slice(0, 1); }
const openSection = async (page) => {
  const head = page.locator('[data-section="slide.question"] .insp-fold-head');
  if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
  await page.waitForTimeout(150);
};
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1' }); }, plain);
await ed.waitForTimeout(300);
await openSection(ed);
const section = ed.locator('[data-section="slide.question"]');
const q = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].question);
await section.getByLabel('Question type').selectOption('pickOne');
eq('choosing Pick one makes the slide a question', await q(), { kind: 'pickOne', choices: [] });
await section.getByLabel('Cherry is a choice').check();
await section.getByLabel('Apple is a choice').check();
await section.getByLabel('Brick is a choice').check();
await section.getByLabel('Apple is correct').check();
await section.getByLabel('Brick is correct').check();
eq('choices keep the slide order, and pick one keeps a single right answer', (await q()).choices, [{ blockId: 'a' }, { blockId: 'b', correct: true }, { blockId: 'c' }]);
eq('nothing is flagged on a sound question', await section.locator('.question-problems li').count(), 0);
await section.getByRole('button', { name: 'Add feedback layers' }).click();
const made = await ed.evaluate(() => { const s = window.__forgeStore.getState().project.slides[0]; return { names: s.layers.map((l) => l.name), linked: s.question.correctLayerId === s.layers[1].id && s.question.incorrectLayerId === s.layers[2].id, actions: s.triggers.map((t) => t.actions[0].type) }; });
eq('Add feedback layers makes a Correct and an Incorrect layer with a way out of each', made, { names: ['Base layer', 'Correct', 'Incorrect'], linked: true, actions: ['nextSlide', 'hideLayer'] });
await section.getByLabel('Attempts').selectOption('2');
eq('attempts are saved', (await q()).maxAttempts, 2);
eq('the question settings pass axe', await axeViolations(ed, '[data-section="slide.question"]'), []);
await section.getByLabel('Question type').selectOption('dragDrop');
await section.getByLabel('Brick is a drag item').uncheck();
await section.getByLabel('Apple belongs on').selectOption('b');
eq('a drag item gets its target', (await q()).choices, [{ blockId: 'a', targetId: 'b' }, { blockId: 'c' }]);
check('the target can no longer be made a drag item', await section.getByLabel('Brick is a drag item').isDisabled());
await section.getByLabel('Question type').selectOption('shortcutKey');
await section.getByRole('button', { name: 'Set key' }).click();
await ed.keyboard.press('g');
eq('Set key takes the next key pressed', (await q()).key, 'g');
check('and shows it', (await section.locator('.question-key').textContent()).includes('Right key: G'));
await section.getByLabel('Question type').selectOption('pickMany');
check('a question with no right answer says so', (await section.locator('.question-problems').textContent()).includes('no choice is marked correct'));
await section.getByLabel('Question type').selectOption('');
eq('Not a question removes it', await q(), undefined);

// The same settings in the light theme.
const light = await editorPage(browser, undefined, 'light');
await light.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1' }); }, project);
await light.waitForTimeout(300);
await openSection(light);
eq('light: the question settings pass axe', await axeViolations(light, '[data-section="slide.question"]'), []);
await light.context().close();

// ---- Storyline file -------------------------------------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').textContent();
check('the report says the shortcut key question was not saved', report.includes('the shortcut key question was not saved'), report.slice(0, 400));
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(file));
const names = Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n));
const xmls = await Promise.all(names.map((n) => zip.file(n).async('string')));
const of = (slideName) => xmls.find((x) => new RegExp(`<sld [^>]*name="${slideName}"`).test(x)) ?? '';
const gOf = (xml, name) => new RegExp(`<\\w+ g="([^"]+)"[^>]*name="${name}"`).exec(xml)?.[1];
const pick = of('Pick');
check('the pick one slide is a question slide with the player Submit on', pick.includes('layoutType="Quiz Questions"') && pick.includes('<freePickOneIntr ') && /<navData [^>]*submit="true"/.test(pick));
const choices = [...pick.matchAll(/<intrFreeChoice [^>]*shpG="([^"]+)"[^>]*><scoringData correct="(true|false)"/g)].map((m) => [m[1], m[2]]);
eq('its choices are the slide\'s own shapes, with the right one marked', choices, [[gOf(pick, 'Apple'), 'false'], [gOf(pick, 'Brick'), 'true'], [gOf(pick, 'Cherry'), 'false']]);
const intr = /<freePickOneIntr g="([^"]+)"/.exec(pick)?.[1];
check('Submit submits that question', new RegExp(`action="submitInteraction"[\\s\\S]*?submitG="${intr}"`).test(pick));
const fbLayers = [...pick.matchAll(/<feedBackLayer g="([^"]+)"[^>]*defaultName="([^"]+)"/g)].map((m) => [m[1], m[2]]);
eq('the feedback layers are the author\'s own, written as feedback layers', fbLayers.map((x) => x[1]), ['Correct', 'Incorrect', 'Try Again']);
check('and the question names them', pick.includes(`corFbG="${fbLayers[0][0]}"`) && pick.includes(`incFbG="${fbLayers[1][0]}"`) && pick.includes(`tryFbG="${fbLayers[2][0]}"`) && pick.includes('showTryFb="true"') && pick.includes('attempts="two"'));
const drag = of('Drag');
const pairs = [...drag.matchAll(/<intrFreeChoice [^>]*shpG="([^"]+)" matchShpG="([^"]+)"/g)].map((m) => [m[1], m[2]]);
eq('drag items are paired with their targets', pairs, [[gOf(drag, 'Cat'), gOf(drag, 'Land')], [gOf(drag, 'Trout'), gOf(drag, 'Water')]]);
const type = of('Type');
check('the text entry question points at the field and lists the answer', type.includes('<freeTextEntryIntr ') && type.includes(`textEntryG="${gOf(type, 'Capital')}"`) && type.includes('<text>Paris</text>'));
check('the shortcut key slide stays an ordinary slide', of('Key').includes('layoutType="Content"'));

// The saved file opens again and still scores.
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Freeform.story', mimeType: 'application/octet-stream', buffer: readFileSync(file) });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => window.__forgeStore.getState().project.slides.map((s) => s.name));
check('the file opens again in Midline', back.includes('Pick') && back.includes('Drag'), JSON.stringify(back));

await browser.close();
finish();
