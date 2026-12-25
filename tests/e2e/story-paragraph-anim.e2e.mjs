// Text that comes in one paragraph at a time: in the player (with seeking),
// in the editor, and saved to a .story file, opened and saved over again.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, editorPage, eq, finish, launch, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const block = (id, type, y, h, props, more = {}) => ({ id, type, name: id, x: 40, y, w: 600, h, props, ...more });
const html = '<p>First point</p><p><br></p><p>Second <b>point</b></p><ul><li>Third point</li></ul>';
const fade = { type: 'fade', duration: 0.5, ease: 'power2.out' };
const project = {
  id: 'p', title: 'Paragraphs', variables: [],
  player: { next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, submit: { show: false, label: 'Submit' }, menu: { show: false }, seekbar: true },
  slides: [{ id: 's1', name: 'One', title: 'One', width: 960, height: 540, triggers: [], timeline: { duration: 12, autoAdvance: false }, layers: [{ id: 'b', name: 'base', visible: true, visibleByDefault: true, blocks: [
    block('list', 'text', 20, 200, { html, fontSize: 20, color: '#112233' }, { timing: { start: 1, animIn: fade, paragraphs: [0, 3, 6] } }),
    block('card', 'shape', 260, 160, { kind: 'rectangle', fill: '#DDEEFF', borderColor: '#334455', borderWidth: 1, cornerRadius: 0, text: { html: '<p>In a card</p><p>Later</p>', fontSize: 20, color: '#112233' } }, { timing: { start: 2, animIn: fade, paragraphs: [1, 4] } })
  ] }] }]
};
const browser = await launch();

// ---- in the player ------------------------------------------------------------
const pl = await playerPage(browser, project);
const seek = async (t) => {
  await pl.evaluate((v) => {
    const el = document.querySelector('input[type="range"][aria-label*="imeline" i], .player-seek input, input[type="range"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v * (Number(el.max) > 100 ? 1000 : 1)));
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  }, t);
  await pl.waitForTimeout(120);
};
// What a learner sees: a word's opacity times that of everything around it.
const seen = (page, words) => page.evaluate((list) => list.map((w) => {
  const walk = document.createTreeWalker(document.querySelector('.player-stage, .stage') ?? document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.textContent.includes(w)) continue;
    let o = 1;
    for (let e = n.parentElement; e; e = e.parentElement) { const s = getComputedStyle(e); o *= s.visibility === 'hidden' || s.display === 'none' ? 0 : Number(s.opacity); }
    return o > 0.95 ? 1 : o < 0.05 ? 0 : 0.5;
  }
  return 0;
}), words);
const words = ['First', 'Second', 'Third', 'In a card', 'Later'];
const range = await pl.evaluate(() => [...document.querySelectorAll('input[type="range"]')].map((e) => [e.getAttribute('aria-label'), e.max]));
check('the player has a seekbar', range.length > 0, JSON.stringify(range));
for (const [t, want] of [[0.2, [0, 0, 0, 0, 0]], [2, [1, 0, 0, 0, 0]], [4.9, [1, 1, 0, 1, 0]], [8.5, [1, 1, 1, 1, 1]], [2, [1, 0, 0, 0, 0]]]) {
  await seek(t);
  eq(`the paragraphs shown at ${t} s`, await seen(pl, words), want);
}
await seek(2.8);
eq('the card itself is there before its words', await pl.locator('[data-block-id="card"]').evaluate((e) => { let o = 1; for (let n = e; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o > 0.95; }), true);

// ---- in the editor ----------------------------------------------------------------
const ed = await editorPage(browser);
const load = async (p) => { await ed.evaluate((x) => window.__forgeStore.getState().setProject(x), p); await ed.waitForTimeout(250); };
const store = (fn, arg) => ed.evaluate(`(${fn})(window.__forgeStore.getState(), ${JSON.stringify(arg ?? null)})`);
await load(project);
await store((s) => s.select({ blockId: 'list', blockIds: ['list'] }));
await ed.waitForTimeout(200);
await ed.locator('.tab', { hasText: 'Animate' }).first().click();
const starts = () => ed.locator('input[aria-label*="starts at"], label:has-text("starts at") input').evaluateAll((a) => a.map((e) => e.value));
eq('the timing panel lists when each paragraph starts', await starts(), ['1', '4', '7']);
eq('axe: paragraph starts', await axeViolations(ed, '.sidebar-right'), []);
const second = ed.locator('input[aria-label*="starts at"], label:has-text("starts at") input').nth(1);
await second.fill('5'); await second.press('Tab');
eq('a new start is kept from the start of the text', await store((s) => s.project.slides[0].layers[0].blocks[0].timing.paragraphs), [0, 4, 6]);
eq('the timeline marks each one', await ed.locator('.tl-para').count() >= 3, true);

// ---- saved, opened, saved over ------------------------------------------------------
const save = async () => {
  await ed.getByRole('button', { name: /^File/ }).click();
  const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
  await ed.waitForSelector('.story-report');
  const report = await ed.locator('.story-report').innerText();
  await ed.locator('.story-report .btn-accent').click();
  const path = await dl.path();
  const zip = await JSZip.loadAsync(readFileSync(path));
  return { path, report, xml: await zip.file('story/slides/slide.xml').async('string') };
};
const open = async (path) => {
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  await ed.waitForTimeout(300);
};
// Each paragraph as the file has it: its words by the offsets, its start.
const listed = (xml) => [...xml.matchAll(/<parLst><p .*?<\/parLst>(<plain>[^<]*<\/plain>)/gs)].map((m) => {
  const plain = m[1].slice(7, -8);
  return [...m[0].matchAll(/<p g=[^>]* start="(\d+)" end="(\d+)".*?<paraTmCtx [^>]*start="(\d+)".*?<text>([^<]*)<\/text>/gs)].map((p) => [plain.slice(+p[1], +p[2]) === p[4] ? p[4] : `${plain.slice(+p[1], +p[2])} / ${p[4]}`, +p[3]]);
});
const one = await save();
eq('the file lists the paragraphs, the last one first, with their starts', listed(one.xml), [[['Third point', 7000], ['Second point', 5000], ['First point', 1000]], [['Later', 6000], ['In a card', 3000]]]);
eq('the effect is set to come in by paragraph', (one.xml.match(/<fade [^>]*lvl="txt1"/g) ?? []).length, 2);
check('and nothing is reported as lost', !/paragraph|animation/i.test(one.report), one.report.slice(0, 400));
await open(one.path);
const timings = () => store((s) => s.project.slides[0].layers[0].blocks.map((b) => b.timing));
eq('it opens with the same times', (await timings()).map((t) => [t.start, t.animIn?.type, t.paragraphs]), [[1, 'fade', [0, 4, 6]], [2, 'fade', [1, 4]]]);
const same = await save();
eq('saved again untouched, the slide is the same', same.xml === one.xml, true);
await store((s) => { const id = s.project.slides[0].layers[0].blocks[0].id; s.updateBlock(id, (b) => { b.timing.paragraphs = [0, 2, 8]; }); });
const moved = await save();
const noTimes = (x) => x.replace(/<paraTmCtx [^>]*>/g, '<paraTmCtx>');
eq('a new time changes that time', listed(moved.xml)[0].map((p) => p[1]), [9000, 3000, 1000]);
eq('and nothing else on the slide', noTimes(moved.xml) === noTimes(one.xml), true);
await store((s) => { const id = s.project.slides[0].layers[0].blocks[0].id; s.updateBlock(id, (b) => { b.props.html = b.props.html.replace('First', 'Very first'); }); });
eq('changed words keep every start', listed((await save()).xml)[0], [['Third point', 9000], ['Second point', 3000], ['Very first point', 1000]]);

await browser.close();
finish();
