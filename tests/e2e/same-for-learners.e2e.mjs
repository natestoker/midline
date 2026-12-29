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
    timer: css('.timer-block', 'color'), tab: css('.tab-btn.active', 'color'), tabLine: css('.tab-btn.active', 'borderBottomColor'), bar: css('.pw-bar-fill', 'backgroundColor'), field: css('[data-block-id]', 'colorScheme')
  };
}, root);
const got = {};
for (const theme of ['light', 'dark']) {
  const ed = await editorPage(browser, { width: 1500, height: 900 }, theme);
  await ed.evaluate(() => {
    const g = () => window.__forgeStore.getState();
    g().mutate((p) => { p.theme = undefined; p.player = { ...p.player, accent: '#ffb000' }; p.slides = [p.slides[0]]; const s = p.slides[0]; s.background = undefined; s.timeline = undefined; s.triggers = []; s.layers = [{ ...s.layers[0], blocks: [] }]; });
    const s = g().project.slides[0]; g().select({ slideId: s.id, layerId: s.layers[0].id, blockId: null });
    ['matching', 'results', 'timer', 'textEntry', 'fillBlank', 'tabs', 'progress'].forEach((t) => g().addBlock(t));
    g().select({ blockId: null, blockIds: [] });
  });
  await ed.waitForTimeout(400);
  got[theme] = await look(ed, '.stage');
  if (theme === 'light') {
    await ed.keyboard.press('Control+Enter');
    await ed.waitForSelector('.player .match-question');
    got.learner = await look(ed, '.player');
    // What a learner types shows up in every field.
    const ink = await ed.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return [...document.querySelectorAll('.player [data-block-id] :is(input, textarea, select)')].filter((e) => !['range', 'radio', 'checkbox'].includes(e.type)).map((e) => { const s = getComputedStyle(e), a = lum(s.color), b = lum(s.backgroundColor); return [e.className, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]; });
    });
    check('typed words show in every field', ink.length >= 2 && ink.every(([, r]) => r >= 4.5), JSON.stringify(ink));
    await ed.keyboard.press('Escape');

    await ed.evaluate(() => { const g = () => window.__forgeStore.getState(); g().addBlock('image'); g().addBlock('video'); });
    await ed.locator('.toolbar').getByRole('button', { name: 'Report' }).click();
    const text = await ed.getByRole('dialog').innerText();
    check('pictures and videos with no file are reported', /2 pictures, videos or sounds have no file/.test(text), text.slice(0, 600));
    check('and so is a question nobody edited', /objects? still ha(s|ve) (its|their) sample words/.test(text));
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
eq('the open tab has readable words over the course color', [learner.tab, learner.tabLine], ['rgb(28, 33, 29)', 'rgb(255, 176, 0)']);
eq('both matching columns are the same card', learner.matchLeft, learner.matchRight);
await browser.close();
finish();
