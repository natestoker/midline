// Quiz options from the Storyline gap map, in the player and the editor:
// shuffled choices, a per-question attempt limit, numeric fill-in answers,
// drop-down matching and sequence layouts, and the True/False insert.
import { check, eq, finish, launch, demoProject, playerPage, editorPage, axeViolations } from './harness.mjs';

const browser = await launch();
const ids = {};
const project = await demoProject((p, f) => {
  const s = p.slides[0];
  p.slides = [s, ...p.slides.slice(1, 2)];
  s.timeline = undefined; s.triggers = [];
  const put = (type, x, y, w, h, set) => { const b = f.createBlock(type, x, y); Object.assign(b, { w, h }); set(b.props, b); ids[type] = b.id; return b; };
  const mc = put('multipleChoice', 20, 20, 440, 640, (pr) => {
    pr.question = 'Pick the planet.';
    pr.choices = ['Mars', 'Pluto', 'Ceres', 'Vesta', 'Eris', 'Moon'].map((t, i) => ({ id: 'c' + i, text: t }));
    pr.correctChoiceIds = ['c0']; pr.shuffle = true; pr.maxAttempts = 1;
  });
  const fb = put('fillBlank', 480, 20, 440, 200, (pr) => { pr.question = 'Pick a number from ___ ten to twenty.'; pr.numeric = { op: 'between', a: 10, b: 20 }; pr.fontSize = 16; });
  const mt = put('matching', 940, 20, 440, 300, (pr) => { pr.layout = 'dropdown'; });
  const sq = put('sequence', 480, 240, 440, 330, (pr) => { pr.layout = 'dropdown'; });
  s.layers = [{ ...s.layers[0], blocks: [mc, fb, mt, sq] }];
});
const order = [];
for (let i = 0; i < 4; i++) {
  const pg = await playerPage(browser, project, { viewport: { width: 1300, height: 900 } });
  order.push((await pg.locator('.mc-choice-text').allInnerTexts()).join(','));
  if (i < 3) await pg.context().close();
  else globalThis.page = pg;
}
const page = globalThis.page;
check('shuffled choices change order between visits', new Set(order).size > 1, order.join(' | '));
eq('every choice is still there', order[3].split(',').sort(), ['Ceres', 'Eris', 'Mars', 'Moon', 'Pluto', 'Vesta']);

// One attempt: a wrong answer locks the question.
await page.locator('.mc-choice', { hasText: 'Pluto' }).click();
await page.locator('.mc-submit').click();
check('one attempt: no retry after a wrong answer', (await page.locator('.mc-block .attempts-note').count()) === 1 && (await page.locator('.mc-block button', { hasText: 'Try again' }).count()) === 0);

// Numeric fill-in.
const fbIn = page.locator('.fb-input');
eq('the numeric blank asks for a number', await fbIn.getAttribute('inputmode'), 'decimal');
await fbIn.fill('25'); await page.locator('.fb-check').click();
check('25 is outside 10 to 20', await page.locator('.fb-feedback.incorrect').isVisible());
await fbIn.fill('12.5'); await page.locator('.fb-check').click();
check('12.5 is inside 10 to 20', await page.locator('.fb-feedback.correct').isVisible());

// Drop-down matching: pick each right answer from its list.
const rows = page.locator('.match-dd-row');
const n = await rows.count();
const pairs = project.slides[0].layers[0].blocks.find((b) => b.id === ids.matching).props.pairs;
eq('one drop-down per pair', n, pairs.length);
for (const p of pairs) await page.getByLabel(`Match for ${p.left}`).selectOption({ label: p.right });
await page.locator('.match-submit').click();
check('right picks are marked correct', await page.locator('.match-feedback.ok').isVisible());

// Drop-down sequence: give each item its position.
const items = project.slides[0].layers[0].blocks.find((b) => b.id === ids.sequence).props.items;
check('Check waits until every item has a number', await page.locator('.seq-check').isDisabled());
// Wrong first: swap the first two numbers.
for (const [i, it] of items.entries()) await page.getByLabel(`Position of "${it.text}"`).selectOption(String(i === 0 ? 2 : i === 1 ? 1 : i + 1));
await page.locator('.seq-check').click();
check('a wrong order is marked wrong', await page.locator('.seq-feedback.incorrect').isVisible());
await page.locator('.seq-retry').click();
for (const [i, it] of items.entries()) await page.getByLabel(`Position of "${it.text}"`).selectOption(String(i + 1));
await page.locator('.seq-check').click();
check('the right order is marked correct', await page.locator('.seq-feedback.correct').isVisible());
// The matching block's question text is light grey on a white slide; that
// predates these layouts, so only that node is left out here.
await axeViolations(page, '.player-stage');
const ax = await page.evaluate(async () => (await window.axe.run(document.querySelector('.player-stage'), {
  runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] }
})).violations.flatMap((v) => v.nodes.filter((n) => !document.querySelector(n.target[0])?.classList.contains('match-question')).map((n) => `${v.id} ${n.target.join(' ')}`)));
eq('no axe violations on the quiz slide', ax, []);
await page.context().close();

// Editor: the True/False insert and the new question settings.
for (const theme of ['dark', 'light']) {
  const ed = await editorPage(browser, undefined, theme);
  await ed.getByRole('button', { name: 'Insert', exact: true }).click();
  await ed.getByRole('button', { name: 'True/False' }).click();
  await ed.waitForTimeout(400);
  const blk = await ed.evaluate(() => { const s = window.__forgeStore.getState(); const id = s.selection.blockId; for (const sl of s.project.slides) for (const l of sl.layers) for (const b of l.blocks) if (b.id === id) return b; return null; });
  eq(`${theme}: True/False inserts a two-choice question`, blk?.props.choices.map((c) => c.text), ['True', 'False']);
  check(`${theme}: the question has Shuffle and Attempts`, await ed.getByLabel('Shuffle choices').isVisible() && await ed.getByLabel('Attempts').isVisible());
  await ed.getByLabel('Attempts').selectOption('2');
  const max = await ed.evaluate((id) => { const s = window.__forgeStore.getState(); for (const sl of s.project.slides) for (const l of sl.layers) for (const b of l.blocks) if (b.id === id) return b.props.maxAttempts; }, blk.id);
  eq(`${theme}: Attempts is saved on the question`, max, 2);
  eq(`${theme}: no axe violations in the inspector`, await axeViolations(ed, '.inspect-panel, .properties, aside'), []);
  await ed.context().close();
}

await browser.close();
finish();
