// Storyline's "When revisiting" on slides: a slide set to resume comes back
// the way the learner left it (answers, object states, layers, timeline);
// a slide set to reset starts over.
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const blk = (type, id, x, y, w, h, props = {}, more = {}) => { const b = f.createBlock(type, x, y); return { ...b, id, name: id, w, h, props: { ...b.props, ...props }, ...more }; };
const slide = (id, revisit, blocks, extra = {}) => ({
  id, name: id, width: 960, height: 540, triggers: [], ...(revisit ? { revisit } : {}),
  layers: [{ id: `base-${id}`, name: 'Base layer', visibleByDefault: true, blocks }, { id: `pop-${id}`, name: 'Pop', visibleByDefault: false, blocks: [blk('text', `poptext-${id}`, 600, 300, 200, 60, { html: `<p>Layer on ${id}</p>` })] }],
  ...extra
});
const mcq = (id) => blk('multipleChoice', id, 40, 40, 500, 300, { shuffle: false });
const card = (id) => blk('shape', id, 600, 40, 120, 80, {}, { stateStyles: { visited: { fill: '#00AA55' } } });
const showPop = (s, src) => ({ id: `t-${s}`, event: 'onClick', sourceBlockId: src, conditions: [], actions: [{ type: 'showLayer', layerId: `pop-${s}` }] });

const project = f.createDemoProject();
project.slides = [
  slide('keeps', 'resume', [mcq('mc1'), card('card1')], { triggers: [showPop('keeps', 'card1')], timeline: { duration: 30, autoAdvance: false } }),
  slide('middle', null, [blk('text', 'mid', 40, 40, 300, 60, { html: '<p>In between</p>' })]),
  slide('forgets', null, [mcq('mc2'), card('card2')], { triggers: [showPop('forgets', 'card2')] }),
  slide('decides', 'auto', [mcq('mc3')])
];
project.banks = [];
project.player = { ...f.defaultPlayerSettings(), menu: { show: true } };

const page = await playerPage(browser, project);
const next = () => page.locator('button:has-text("Next")').first().click().then(() => page.waitForTimeout(500));
const back = () => page.locator('button:has-text("Prev"), button:has-text("Back")').first().click().then(() => page.waitForTimeout(500));
const picked = () => page.locator('.mc-block [aria-checked="true"]').count();
const pickSecond = () => page.locator('.mc-block [role="radio"]').nth(1).click();
const layerShown = (s) => page.getByText(`Layer on ${s}`).isVisible();

// Resume: pick an answer, open the layer, mark the card, let time run.
await pickSecond();
await page.locator('[data-block-id="card1"]').click();
await page.waitForTimeout(2200);
check('the layer opened', await layerShown('keeps'));
await next();
await back();
eq('resume: the answer is still picked', await picked(), 1);
eq('resume: the same choice', await page.locator('.mc-block [role="radio"]').nth(1).getAttribute('aria-checked'), 'true');
check('resume: the layer is still open', await layerShown('keeps'));
const t = Number(await page.locator('.player-seek').inputValue());
check('resume: the timeline picks up where it was, not at 0', t > 1.5 && t < 10, String(t));

// Reset (the default).
await next(); await next();
await pickSecond();
await page.locator('[data-block-id="card2"]').click();
await page.waitForTimeout(300);
check('the second slide\'s layer opened', await layerShown('forgets'));
await next();
await back();
eq('reset: the answer is cleared', await picked(), 0);
check('reset: the layer is closed again', !(await layerShown('forgets')));

// Automatically decide: a question slide resumes.
await next();
await pickSecond();
await back();
await next();
eq('auto: a question slide resumes', await picked(), 1);
await page.context().close();

// The setting in the editor.
const ed = await editorPage(browser);
await ed.evaluate((p) => { window.__forgeStore.getState().setProject(p); window.__forgeStore.getState().select({ slideId: p.slides[1].id, blockId: null }); }, project);
await ed.waitForTimeout(400);
const sel = ed.getByLabel('When revisiting');
eq('a slide resets by default', await sel.inputValue(), 'reset');
await sel.selectOption('resume');
eq('choosing Resume saves it', await ed.evaluate(() => window.__forgeStore.getState().project.slides[1].revisit), 'resume');
await sel.selectOption('reset');
eq('choosing Reset clears it', await ed.evaluate(() => window.__forgeStore.getState().project.slides[1].revisit ?? null), null);
eq('the slide section has no axe violations', await axeViolations(ed, '.insp-items'), []);

await browser.close();
finish();
