// Every object draws in the editor the way learners get it, in the light and
// the dark editor theme, and with words that show on a white slide. Also the
// checks for objects still as Insert made them.
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const browser = await launch();
// Background, text and accent colors, field by field.
const look = (page, root) => page.evaluate((root) => {
  const q = (s) => document.querySelector(`${root} ${s}`);
  const css = (s, k) => { const e = q(s); return e ? getComputedStyle(e)[k] : null; };
  return {
    matchQuestion: css('.match-question', 'color'), matchLeft: css('.match-item.left', 'backgroundColor'), matchRight: css('.match-item.right', 'backgroundColor'), matchRightInk: css('.match-item.right', 'color'),
    results: css('.rs-block', 'backgroundColor'), resultsInk: css('.rs-block', 'color'),
    timer: css('.timer-block', 'color'), field: css('[data-block-id]', 'colorScheme')
  };
}, root);
const got = {};
for (const theme of ['light', 'dark']) {
  const ed = await editorPage(browser, { width: 1500, height: 900 }, theme);
  await ed.evaluate(() => {
    const g = () => window.__forgeStore.getState();
    g().mutate((p) => { p.theme = undefined; p.slides = [p.slides[0]]; const s = p.slides[0]; s.background = undefined; s.timeline = undefined; s.triggers = []; s.layers = [{ ...s.layers[0], blocks: [] }]; });
    const s = g().project.slides[0]; g().select({ slideId: s.id, layerId: s.layers[0].id, blockId: null });
    ['matching', 'results', 'timer'].forEach((t) => g().addBlock(t));
    g().select({ blockId: null, blockIds: [] });
  });
  await ed.waitForTimeout(400);
  got[theme] = await look(ed, '.stage');
  if (theme === 'light') {
    await ed.keyboard.press('Control+Enter');
    await ed.waitForSelector('.player .match-question');
    got.learner = await look(ed, '.player');
    await ed.keyboard.press('Escape');

    await ed.evaluate(() => { const g = () => window.__forgeStore.getState(); g().addBlock('image'); g().addBlock('video'); });
    await ed.locator('.toolbar').getByRole('button', { name: 'Report' }).click();
    const text = await ed.getByRole('dialog').innerText();
    check('pictures and videos with no file are reported', /2 pictures, videos or sounds have no file/.test(text), text.slice(0, 600));
    check('and so is a question nobody edited', /still has its sample words/.test(text));
    await ed.keyboard.press('Escape');
    const [chooser] = await Promise.all([ed.waitForEvent('filechooser'), ed.locator('.stage [data-block-id]', { hasText: 'No video yet' }).first().dblclick()]);
    await chooser.setFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') });
    await ed.waitForTimeout(300);
    check('double-clicking an empty video asks for the file', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.some((b) => b.type === 'video' && b.props.src.startsWith('data:video/mp4'))));
  }
}
const { field: _a, ...light } = got.light, { field: _b, ...dark } = got.dark, { field, ...learner } = got.learner;
eq('the light editor shows what learners get', light, learner);
eq('and so does the dark one', dark, learner);
eq('fields and check boxes are light for learners', field, 'light');
eq('words show on a white slide', [learner.matchQuestion, learner.timer], ['rgb(28, 33, 29)', 'rgb(28, 33, 29)']);
eq('both matching columns are the same card', learner.matchLeft, learner.matchRight);
await browser.close();
finish();
