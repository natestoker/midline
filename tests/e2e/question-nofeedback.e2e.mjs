// A slide question with no feedback (Storyline's Feedback: None): Submit
// grades it and goes to the next slide. Saves as feedbk="none" with no
// made-up feedback layers, and opens back the same.
import { check, eq, finish, launch, editorPage, playerPage, factory } from './harness.mjs';
import { readFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const JSZip = createRequire(import.meta.url)('jszip');

const browser = await launch();
const f = await factory();
const ch = (id, name, y) => ({ id, type: 'shape', name, x: 100, y, w: 300, h: 50, props: { kind: 'rectangle', fill: '#336699', text: name }, stateStyles: { selected: { fill: '#ffaa00' } } });
const text = (id, t) => ({ id, type: 'text', name: t, x: 100, y: 40, w: 600, h: 50, props: { html: `<p>${t}</p>`, fontSize: 24, align: 'left', color: '#1c211d' } });
const project = f.createDemoProject();
project.banks = [];
project.slides = [
  { id: 's1', name: 'Question', width: 960, height: 540, triggers: [],
    layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [text('q', 'Which is blue?'), ch('a', 'Sky', 140), ch('b', 'Grass', 220)] }],
    question: { kind: 'pickOne', choices: [{ blockId: 'a', correct: true }, { blockId: 'b' }], noFeedback: true } },
  { id: 's2', name: 'After', width: 960, height: 540, triggers: [], layers: [{ id: 'base2', name: 'Base layer', visibleByDefault: true, blocks: [text('t2', 'Next slide here')] }] }
];

// ---- the player ----
const pl = await playerPage(browser, project);
await pl.locator('[data-block-id="a"]').click();
await pl.getByRole('button', { name: 'Submit', exact: true }).click();
await pl.waitForTimeout(400);
check('Submit goes straight to the next slide', await pl.getByText('Next slide here').isVisible());
await pl.context().close();

// ---- save and open ----
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report', { timeout: 60000 });
const path = await dl.path();
if (process.env.STORY_OUT) copyFileSync(path, process.env.STORY_OUT);
const zip = await JSZip.loadAsync(readFileSync(path));
const xml = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).join('');
check('the question saves with Storyline\'s Feedback: None', /<freePickOneIntr [\s\S]*?<intrProps feedbk="none"/.test(xml));
check('no Correct / Incorrect layers are made up', !/name="Correct"|name="Incorrect"/.test(xml));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report', { timeout: 60000 }); await ed.locator('.story-report .btn-accent').click();
const back = await ed.evaluate(() => { const s = window.__forgeStore.getState().project.slides[0]; return s.question && { kind: s.question.kind, n: s.question.choices.length, noFeedback: !!s.question.noFeedback, layers: !!(s.question.correctLayerId || s.question.incorrectLayerId) }; });
eq('opening it gives the same question, still with no feedback', back, { kind: 'pickOne', n: 2, noFeedback: true, layers: false });
await browser.close();
finish();
