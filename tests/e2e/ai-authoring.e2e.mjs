// AI alt text, quiz questions and translation. Each uses the service the
// author set up for the assistant. No real AI is called: Claude's stand-in
// hook answers here, by what each request asks for.
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
// A 2x2 red PNG.
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP8z8DAwMDAxAAGAAkEAQMf4VzFAAAAAElFTkSuQmCC';
const text = (id, html, y) => ({ ...f.createBlock('text', 60, y), id, name: id, w: 600, h: 60, props: { ...f.createBlock('text', 0, 0).props, html } });
const image = (id, name, x, alt = '') => ({ ...f.createBlock('image', x, 260), id, name, w: 160, h: 120, props: { ...f.createBlock('image', 0, 0).props, src: PIC, alt } });
const make = () => {
  const p = f.createDemoProject();
  p.title = 'Forklift safety';
  p.banks = [];
  p.variables = [];
  p.slides = [
    { id: 's1', name: 'Checks', width: 960, height: 540, triggers: [], layers: [{ id: 's1_base', name: 'Base layer', visibleByDefault: true, blocks: [text('t1', '<p>Check the <strong>brakes</strong> before every shift.</p>', 60), image('pic1', 'Brake photo', 60), image('pic2', 'Divider', 260), image('pic3', 'Described', 460, 'Already described')] }] },
    { id: 's2', name: 'Corners', width: 960, height: 540, triggers: [], layers: [{ id: 's2_base', name: 'Base layer', visibleByDefault: true, blocks: [text('t2', '<p>Sound the horn at corners.</p>', 60)] }] }
  ];
  return p;
};

const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1' }); }, make());
await ed.waitForTimeout(300);
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const past = () => ed.evaluate(() => window.__forgeStore.getState().past.length);
const blk = async (id) => (await project()).slides.flatMap((s) => s.layers[0].blocks).find((b) => b.id === id);
const palette = async (words) => { await ed.keyboard.press('Control+k'); await ed.keyboard.type(words); await ed.waitForTimeout(200); await ed.keyboard.press('Enter'); await ed.waitForTimeout(300); };

// ---- nothing set up: the job says so and sends the author to the setup ---------
await palette('Write alt text with AI');
const dialog = ed.getByRole('dialog');
check('with no AI service set up, the alt text job says where to set one up', (await dialog.innerText()).includes('Set one up on the AI Assistant tab first'));
eq('that message passes axe', await axeViolations(ed, '[role="dialog"]'), []);
await dialog.getByRole('button', { name: 'Open the AI Assistant tab' }).click();
await ed.getByRole('heading', { name: 'Set up the assistant' }).waitFor();
check('and its button opens the setup', await dialog.count() === 0);

// ---- the stand-in AI ------------------------------------------------------------
await ed.evaluate(() => {
  const seen = [];
  window.__seen = seen;
  window.__altAnswers = ['"Image of a mechanic pressing a forklift brake pedal."', 'DECORATIVE', 'A red warning square.'];
  const reply = (text) => ({ id: 'm', type: 'message', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text }] });
  window.__midlineAssistant = async (request) => {
    const parts = request.messages[0].content;
    const words = parts.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    seen.push({ system: request.system.slice(0, 40), tools: request.tools.length, images: parts.filter((b) => b.type === 'image').map((b) => [b.source.type, b.source.media_type, b.source.data.length > 20]), words });
    await new Promise((r) => setTimeout(r, 60));
    if (request.system.startsWith('You write alt text')) return reply(window.__altAnswers.shift() ?? 'A picture.');
    if (request.system.startsWith('You write quiz questions')) {
      return reply('```json\n' + JSON.stringify({ questions: [
        { type: 'mc', question: 'What do you check before every shift?', choices: ['The brakes', 'The radio', 'The paint'], answers: ['The brakes'], correctFeedback: 'Yes, the brakes.', incorrectFeedback: 'Look at the first slide again.' },
        { type: 'tf', question: 'You sound the horn at corners.', answers: ['True'] },
        { type: 'mc', question: 'A question with a bad key', choices: ['A', 'B'], answers: ['Z'] }
      ] }) + '\n```');
    }
    if (request.system.startsWith('You translate')) {
      const src = JSON.parse(words.slice(words.indexOf('{')));
      const es = { 'Forklift safety': 'Seguridad con montacargas', Checks: 'Revisiones', Corners: 'Esquinas', '<p>Check the <strong>brakes</strong> before every shift.</p>': '<p>Revise los <strong>frenos</strong> antes de cada turno.</p>', '<p>Sound the horn at corners.</p>': 'Toque la bocina en las esquinas.' };
      return reply(JSON.stringify(Object.fromEntries(Object.entries(src).map(([k, v]) => [k, es[v] ?? v]))));
    }
    return reply('Hello.');
  };
});
// The setup screen re-reads the stand-in when the tab is opened again.
await ed.getByRole('tab', { name: /Inspect/ }).click();
await ed.getByRole('tab', { name: 'AI Assistant' }).click();
const tools = ed.getByRole('group', { name: 'AI tools' });
await tools.waitFor();
eq('the assistant tab has the three AI tools', await tools.getByRole('button').allInnerTexts(), ['Alt text', 'Quiz questions', 'Translate']);
eq('the assistant tab with its tools passes axe', await axeViolations(ed, '.as-root'), []);

// ---- alt text for every picture that has none -----------------------------------
await tools.getByRole('button', { name: 'Alt text' }).click();
eq('the job lists the pictures with no alt text, not the one that has it', await dialog.locator('.ai-alt-row label').allInnerTexts(), ['Slide 1, Brake photo', 'Slide 1, Divider']);
check('it says where the pictures are sent', (await dialog.locator('.ai-lead').innerText()).includes('sent to Claude'));
eq('the alt text job passes axe', await axeViolations(ed, '[role="dialog"]'), []);
await dialog.getByRole('button', { name: 'Write alt text for all 2' }).click();
await dialog.getByText('Wrote 2.').waitFor();
const first = dialog.getByLabel('Slide 1, Brake photo');
eq('the description comes back cleaned up', await first.inputValue(), 'A mechanic pressing a forklift brake pedal.');
check('a decorative picture is called out and left empty', await dialog.getByLabel('Slide 1, Divider').inputValue() === '' && (await dialog.locator('.ai-alt-row.decor .ai-note').innerText()).includes('decoration'));
let seen = await ed.evaluate(() => window.__seen);
eq('each request carries the picture as a JPEG, the slide\'s words, and no tools', [seen.length, seen[0].images, seen[0].tools, seen[0].words.includes('Check the brakes before every shift.'), seen[0].words.includes('Slide: Checks')], [2, [['base64', 'image/jpeg', true]], 0, true, true]);
check('nothing changed in the course yet', (await blk('pic1')).props.alt === '' && (await past()) === 0);
await first.fill('A mechanic tests the brake pedal.');
await dialog.getByRole('button', { name: 'Apply to the course' }).click();
await ed.waitForTimeout(300);
eq('Apply writes the checked text and hides the decorative picture from screen readers', [(await blk('pic1')).props.alt, (await blk('pic2')).props.alt, (await blk('pic2')).aria, (await blk('pic3')).props.alt], ['A mechanic tests the brake pedal.', '', 'exclude', 'Already described']);
eq('as one undo step', await past(), 1);
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(200);
eq('Undo takes it all back', [(await blk('pic1')).props.alt, (await blk('pic2')).aria ?? null], ['', null]);

// ---- one picture, from its own settings ----------------------------------------
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's1', layerId: 's1_base', blockId: 'pic1', blockIds: [] }));
await ed.getByRole('tab', { name: /Inspect/ }).click();
await ed.waitForTimeout(300);
const one = ed.locator('.sidebar-right').getByRole('button', { name: 'Write with AI' });
await one.scrollIntoViewIfNeeded();
await one.click();
await ed.locator('.alt-ai-note').getByText('Written by AI').waitFor();
eq('Write with AI on a picture fills its alt text', (await blk('pic1')).props.alt, 'A red warning square.');
eq('the picture\'s settings pass axe', await axeViolations(ed, '.sidebar-right'), []);

// ---- quiz questions ------------------------------------------------------------
await palette('Write questions with AI');
check('the quiz job counts the words it will read', /About \d+ words to work from/.test(await dialog.innerText()));
eq('the quiz form passes axe', await axeViolations(ed, '[role="dialog"]'), []);
await dialog.getByLabel('How many questions').fill('3');
await dialog.getByLabel('True or false').check();
await dialog.getByRole('button', { name: 'Write the questions' }).click();
await dialog.locator('.ai-quiz-row').first().waitFor();
seen = await ed.evaluate(() => window.__seen);
const ask = seen[seen.length - 1];
eq('the request names the count and types and carries the course text', [ask.words.includes('Write 3 questions'), ask.words.includes('"mc", "tf"'), ask.words.includes('Sound the horn at corners.'), ask.images.length], [true, true, true, 0]);
eq('good questions are shown with their answer key', [await dialog.locator('.ai-quiz-row').count(), await dialog.locator('.ai-quiz-choices li.right').allInnerTexts()], [2, ['The brakes (right answer)', 'True (right answer)']]);
check('a question with a wrong answer key is left out, and it says so', (await dialog.locator('.ai-note').innerText()).includes('named a right answer that is not one of its choices'));
eq('the question list passes axe', await axeViolations(ed, '[role="dialog"]'), []);
await dialog.locator('.ai-quiz-pick input').nth(1).uncheck();
const before = (await project()).slides.length;
await dialog.getByRole('button', { name: 'Add 1 question slide' }).click();
await ed.waitForTimeout(300);
const after = await project();
const q = after.slides[after.slides.length - 1].layers[0].blocks[0];
eq('the ticked question becomes a slide with the right answer marked', [after.slides.length - before, q.type, q.props.question, q.props.choices.find((c) => c.id === q.props.correctChoiceIds[0]).text, q.props.feedbackCorrect], [1, 'multipleChoice', 'What do you check before every shift?', 'The brakes', 'Yes, the brakes.']);
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(200);
eq('one Undo removes it', (await project()).slides.length, before);

// ---- translation ---------------------------------------------------------------
await ed.getByRole('tab', { name: 'AI Assistant' }).click();
await tools.getByRole('button', { name: 'Translate' }).click();
await dialog.getByRole('heading', { name: 'Or translate it with AI' }).waitFor();
eq('the translate dialog with its AI part passes axe', await axeViolations(ed, '[role="dialog"]'), []);
check('Translate waits for a language', await dialog.getByRole('button', { name: 'Translate', exact: true }).isDisabled());
await dialog.getByLabel('Translate into').fill('Spanish');
const pastBefore = await past();
await dialog.getByRole('button', { name: 'Translate', exact: true }).click();
await dialog.locator('.tr-result').waitFor();
const done = await project();
eq('the course text is translated in place', [done.title, done.slides[0].name, done.slides[0].layers[0].blocks[0].props.html], ['Seguridad con montacargas', 'Revisiones', '<p>Revise los <strong>frenos</strong> antes de cada turno.</p>']);
eq('a translation that lost its formatting is not used', done.slides[1].layers[0].blocks[0].props.html, '<p>Sound the horn at corners.</p>');
const said = await dialog.locator('.tr-result').innerText();
check('the result counts what was left and asks for a human check', /were left as they were/.test(said) && said.includes('Have someone who speaks the language read it'), said);
eq('the whole translation is one undo step', (await past()) - pastBefore, 1);
await dialog.getByRole('button', { name: 'Close' }).click();
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(200);
eq('Undo brings the first language back', [(await project()).title, (await project()).slides[0].name], ['Forklift safety', 'Checks']);
check('no key and nothing from the AI setup is saved in the course', !/apiKey|sk-ant/.test(JSON.stringify(await project())));
await ed.context().close();

// ---- light theme ----------------------------------------------------------------
const light = await editorPage(browser, undefined, 'light');
await light.evaluate((p) => { window.__midlineAssistant = async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'x' }] }); window.__forgeStore.getState().setProject(p); }, make());
await light.waitForTimeout(300);
for (const [words, name] of [['Write alt text with AI', 'alt text job'], ['Write questions with AI', 'quiz form']]) {
  await light.keyboard.press('Control+k'); await light.keyboard.type(words); await light.waitForTimeout(200); await light.keyboard.press('Enter'); await light.waitForTimeout(300);
  eq(`light: the ${name} passes axe`, await axeViolations(light, '[role="dialog"]'), []);
  await light.keyboard.press('Escape');
  await light.waitForTimeout(150);
}
await light.context().close();

// Published courses must not carry the AI code: the image block's files are
// shared with the player.
check('the player file has none of the AI service code in it', !/anthropic|chat\/completions/i.test(readFileSync(new URL('../../dist/player.html', import.meta.url), 'utf8')));

await finish(browser);
