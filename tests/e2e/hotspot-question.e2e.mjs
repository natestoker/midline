// Freeform hotspot question: click anywhere, the mark, Submit, the keyboard
// path, the slide inspector and the Storyline save report.
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';
import { readFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const JSZip = createRequire(import.meta.url)('jszip');

const browser = await launch();
const f = await factory();
const spot = (id, name, x, y) => ({ ...f.createBlock('hotspot', x, y), id, name, x, y, w: 160, h: 120 });
const box = (id, name, x, y, fill) => ({ id, type: 'shape', name, x, y, w: 160, h: 120, props: { kind: 'rectangle', fill, borderColor: 'transparent', borderWidth: 0, cornerRadius: 0 } });
const note = (id, text) => ({ id, type: 'text', name: text, x: 300, y: 400, w: 420, h: 60, props: { html: `<p>${text}</p>`, fontSize: 22, align: 'left', color: '#1c211d' } });
const fb = (id, text) => ({ id, name: text, visibleByDefault: false, blocks: [note(`${id}_t`, text)] });
const project = f.createDemoProject();
project.banks = [];
project.completion = { ...(project.completion ?? {}), autoScore: true, passingScore: 50 };
project.slides = [{
  id: 's1', name: 'Find the valve', width: 960, height: 540, triggers: [],
  layers: [
    { id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [box('pic1', 'Valve picture', 100, 100, '#9fc5b0'), box('pic2', 'Pump picture', 500, 100, '#c5b09f'), spot('valve', 'Valve', 100, 100), spot('pump', 'Pump', 500, 100)] },
    fb('ok', 'Right, that is the valve'), fb('no', 'Not the valve'), fb('try', 'Try again')
  ],
  question: { kind: 'hotspot', choices: [{ blockId: 'valve', correct: true }, { blockId: 'pump' }], correctLayerId: 'ok', incorrectLayerId: 'no', tryAgainLayerId: 'try', maxAttempts: 3 }
}];

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, project);
const stage = await pl.locator('.player-stage').boundingBox();
const k = stage.width / 960;
const at = (x, y) => ({ x: stage.x + x * k, y: stage.y + y * k });
const submit = pl.getByRole('button', { name: 'Submit', exact: true });
let p = at(800, 450);
await pl.mouse.click(p.x, p.y);
await pl.waitForTimeout(150);
const mark = pl.locator('.player-hotspot-mark');
check('a click on empty slide leaves a mark', await mark.isVisible());
const mb = await mark.boundingBox();
check('the mark sits where the click was', Math.abs(mb.x + mb.width / 2 - p.x) < 3 && Math.abs(mb.y + mb.height / 2 - p.y) < 3, JSON.stringify([mb, p]));
await submit.click();
await pl.waitForTimeout(200);
check('a miss is wrong and shows try again', await pl.getByText('Try again').isVisible());
p = at(560, 150);
await pl.mouse.click(p.x, p.y);
await pl.waitForTimeout(150);
eq('a click in the pump area picks it', await pl.locator('[data-block-id="pump"]').getAttribute('aria-checked'), 'true');
p = at(150, 160);
await pl.mouse.click(p.x, p.y);
await pl.waitForTimeout(150);
eq('a click in the valve area picks it instead', [await pl.locator('[data-block-id="valve"]').getAttribute('aria-checked'), await pl.locator('[data-block-id="pump"]').getAttribute('aria-checked')], ['true', 'false']);
await submit.click();
await pl.waitForTimeout(200);
check('the right area is right', await pl.getByText('Right, that is the valve').isVisible());
check('and the try again layer goes away', !(await pl.getByText('Try again').isVisible()));
eq('the player has no axe violations', await axeViolations(pl, '.player-stage'), []);
await pl.screenshot({ path: '/tmp/hotspot-player.png' });
await pl.context().close();

// ---- keyboard ------------------------------------------------------------------------
const kb = await playerPage(browser, project);
await kb.locator('[data-block-id="valve"]').focus();
await kb.keyboard.press('Enter');
await kb.waitForTimeout(150);
eq('Enter on an area picks it', await kb.locator('[data-block-id="valve"]').getAttribute('aria-checked'), 'true');
check('and marks it', await kb.locator('.player-hotspot-mark').isVisible());
await kb.context().close();

// ---- the slide inspector ------------------------------------------------------------
const plain = JSON.parse(JSON.stringify(project));
delete plain.slides[0].question;
const ed = await editorPage(browser);
await ed.evaluate((pp) => { const s = window.__forgeStore.getState(); s.setProject(pp); s.select({ slideId: 's1' }); }, plain);
await ed.waitForTimeout(300);
const head = ed.locator('[data-section="slide.question"] .insp-fold-head');
if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
await ed.waitForTimeout(150);
const section = ed.locator('[data-section="slide.question"]');
await section.getByLabel('Question type').selectOption('hotspot');
await section.getByLabel('Valve is an area').check();
await section.getByLabel('Pump is an area').check();
await section.getByLabel('Valve is correct').check();
eq('the inspector saves a hotspot question', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].question), { kind: 'hotspot', choices: [{ blockId: 'valve', correct: true }, { blockId: 'pump' }] });
eq('axe: question section', await axeViolations(ed, '[data-section="slide.question"]'), []);

// ---- Save as Storyline: Storyline's own hotspot question, and back -------------------
// The areas go inside the question object (as in a Storyline-made file),
// each with its right / wrong mark; two attempts save as the word "two".
await ed.evaluate((pp) => window.__forgeStore.getState().setProject(pp), { ...project, slides: [{ ...project.slides[0], question: { ...project.slides[0].question, maxAttempts: 2 } }] });
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').textContent();
check('the save report no longer says the hotspot question was not saved', !report.includes('hotspot question was not saved'), report.slice(0, 400));
const storyPath = await dl.path();
if (process.env.STORY_OUT) copyFileSync(storyPath, process.env.STORY_OUT);
const zip = await JSZip.loadAsync(readFileSync(storyPath));
const xml = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).join('');
const intr = /<freeHotSpotIntr [\s\S]*?<\/freeHotSpotIntr>/.exec(xml)?.[0] ?? '';
check('the slide has Storyline\'s hotspot question', !!intr);
const areas = [...intr.matchAll(/<clkAreaRect [^>]*name="([^"]+)"[\s\S]*?<scoreData correct="(\w+)"/g)].map((m) => [m[1], m[2]]);
eq('both areas sit inside it with their right / wrong mark', areas, [['Valve', 'true'], ['Pump', 'false']]);
check('two attempts are written as "two"', /<intrProps [^>]*attempts="two"/.test(intr));
check('the Try Again layer is its try-again feedback', /showTryFb="true"/.test(intr));
check('each area is also in the slide\'s own list, as Storyline writes it', (xml.match(/<clkAreaRect /g) ?? []).length === 4);
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(storyPath);
await ed.waitForSelector('.story-report', { timeout: 60000 }); await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => {
  const s = window.__forgeStore.getState().project.slides[0];
  const all = s.layers.flatMap((l) => l.blocks); const nm = (id) => all.find((b) => b.id === id)?.name;
  const ln = (id) => s.layers.find((l) => l.id === id)?.name;
  const q = s.question;
  return q && { kind: q.kind, choices: q.choices.map((c) => [nm(c.blockId), !!c.correct]), layers: [ln(q.correctLayerId), ln(q.incorrectLayerId), ln(q.tryAgainLayerId)], max: q.maxAttempts, clickGrades: s.triggers.some((t) => t.actions.some((a) => a.type === 'markCorrect' || a.type === 'markIncorrect')) };
});
eq('opening it brings the same hotspot question back', back, { kind: 'hotspot', choices: [['Valve', true], ['Pump', false]], layers: ['Right, that is the valve', 'Not the valve', 'Try again'], max: 2, clickGrades: false });

await browser.close();
finish();
