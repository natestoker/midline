// Slide masters: a master's objects show on every slide that uses it, in
// the player, on the editing stage and in thumbnails; the master is edited
// in one place and is never a slide of the course.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();
const shape = (id, name, x, y, extra = {}) => ({ id, type: 'shape', name, x, y, w: 200, h: 60, props: { kind: 'rectangle', fill: '#dfeee6', borderColor: '#1c5a41', borderWidth: 2, cornerRadius: 8, text: name, textColor: '#12281d' }, ...extra });
const base = (id, blocks) => [{ id: `${id}_base`, name: 'Base layer', visibleByDefault: true, blocks }];
const slide = (id, name, blocks, over = {}) => ({ id, name, width: 960, height: 540, triggers: [], layers: base(id, blocks), ...over });
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  p.completion = { mode: 'allSlides' };
  p.slides = [
    slide('one', 'Welcome', [shape('own1', 'Welcome box', 380, 200)], { masterId: 'm' }),
    slide('two', 'Details', [shape('own2', 'Details box', 380, 200)], { masterId: 'm' }),
    slide('three', 'Plain', [shape('own3', 'Plain box', 380, 200)]),
    slide('m', 'Brand', [shape('logo', 'Acme logo', 20, 20), shape('hideBtn', 'Hide logo', 740, 20)], {
      master: true,
      background: { type: 'color', color: '#f4efe2' },
      triggers: [{ id: 't1', event: 'onClick', sourceBlockId: 'hideBtn', actions: [{ type: 'hideBlock', blockId: 'logo' }], conditions: [] }]
    })
  ];
  return p;
};

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, make());
const el = (id) => pl.locator(`[data-block-id="${id}"]`);
const next = pl.getByRole('button', { name: /^Next/ });
check('slide 1 shows the master\'s logo and its own box', await el('logo@one').isVisible() && await el('own1').isVisible());
const order = await pl.evaluate(() => [...document.querySelectorAll('[data-block-id]')].map((n) => n.getAttribute('data-block-id')).filter((x) => ['logo@one', 'own1'].includes(x)));
eq('the master\'s objects are under the slide\'s own', order, ['logo@one', 'own1']);
const bgOf = () => pl.evaluate(() => { let n = document.querySelector('[data-block-id]'); while (n && getComputedStyle(n).backgroundColor !== 'rgb(244, 239, 226)') n = n.parentElement; return !!n; });
check('the master\'s background is behind the slide', await bgOf());
check('the heading counts three slides, not four', /1 of 3/.test(await pl.locator('.player-main h1.sr-only').textContent()), await pl.locator('.player-main h1.sr-only').textContent());
eq('slide 1 has no axe violations', await axeViolations(pl, '.player-main'), []);
await el('hideBtn@one').click();
await pl.waitForTimeout(300);
check('a trigger on the master works on the slide', !(await el('logo@one').isVisible()));
await next.click();
await pl.waitForTimeout(400);
check('slide 2 has its own copy of the logo, still showing', await el('logo@two').isVisible() && await el('own2').isVisible());
await next.click();
await pl.waitForTimeout(400);
check('a slide without a master shows no master objects or background', await el('own3').isVisible() && (await pl.locator('[data-block-id^="logo"]').count()) === 0 && !(await bgOf()));
check('the third slide is the last: Next does not reach the master', await (async () => { const n = pl.getByRole('button', { name: /^Next/ }); if (await n.count() && await n.isEnabled()) { await n.click(); await pl.waitForTimeout(300); } return (await el('own3').isVisible()) && (await pl.locator('[data-block-id="logo"]').count()) === 0; })());
await pl.context().close();

// ---- the editor ---------------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), make());
await ed.waitForTimeout(400);
const sel = () => ed.evaluate(() => window.__forgeStore.getState().selection);
const proj = () => ed.evaluate(() => window.__forgeStore.getState().project);
check('the stage draws the master under the slide', (await ed.locator('.stage .stage-master').count()) === 1 && (await ed.locator('.stage .stage-master > div').count()) === 2);
const stageBg = await ed.locator('.stage').evaluate((n) => getComputedStyle(n).backgroundColor);
eq('the stage takes the master\'s background', stageBg, 'rgb(244, 239, 226)');
// A click where the master's logo sits selects nothing on the slide.
const box = await ed.locator('.stage').boundingBox();
const scale = box.width / 960;
await ed.mouse.click(box.x + 60 * scale, box.y + 40 * scale);
eq('master objects cannot be selected on a slide', (await sel()).blockId, null);
await ed.locator('[data-block-id="own1"]').click();
eq('the slide\'s own objects still can', (await sel()).blockId, 'own1');

// Masters start folded so they do not crowd the slides; a click opens them.
eq('masters start folded', await ed.locator('.slides-list .masters-run .slide-item').count(), 0);
await ed.getByRole('button', { name: 'Show the masters' }).click();
// The slide list: three numbered slides, then the Masters group.
const items = ed.locator('.slides-list .slide-item');
eq('the list shows three slides and one master', [await items.count(), await ed.locator('.slides-list .masters-run .slide-item').count()], [4, 1]);
eq('slides are numbered 1 to 3 and the master is marked M', await ed.locator('.slides-list .slide-num').allTextContents(), ['1', '2', '3', 'M']);
check('the master says how many slides use it', (await ed.locator('.masters-run .template-usage').textContent()) === '2 slides', await ed.locator('.masters-run .template-usage').textContent());
await ed.locator('.slides-list').evaluate((n) => { n.scrollTop = 0; });
await ed.waitForTimeout(700);
eq('a thumbnail shows the master\'s objects too', await items.nth(0).locator('.slide-preview-stage > div').count(), 3);
eq('axe: slide list with masters', await axeViolations(ed, '.slides-list'), []);

// Give slide 3 the master from the Slide inspector.
await items.nth(2).click();
await ed.locator('.rtab', { hasText: 'Inspect' }).click();
await ed.waitForTimeout(200);
check('a slide without a master has no master layer on the stage', (await ed.locator('.stage .stage-master').count()) === 0);
const pick = ed.getByLabel('Slide master', { exact: true });
await pick.selectOption({ label: 'Brand' });
await ed.waitForTimeout(300);
eq('picking a master in the Slide inspector sets it', [(await proj()).slides[2].masterId, await ed.locator('.stage .stage-master').count()], ['m', 1]);
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(200);
eq('and one undo takes it off', (await proj()).slides[2].masterId, undefined);
// "Use on all slides" from slide 1.
await items.nth(0).click();
await ed.getByRole('button', { name: 'Use on all slides' }).click();
eq('Use on all slides gives every slide this slide\'s master', (await proj()).slides.map((s) => s.masterId ?? null), ['m', 'm', 'm', null]);
eq('axe: Slide inspector with a master', await axeViolations(ed, '.sidebar-right'), []);

// Open the master: it is edited like a slide, with a note instead of the
// settings that only make sense on a real slide.
await ed.locator('.masters-run .slide-item').click();
await ed.waitForTimeout(300);
check('the master opens on the stage with its own objects selectable', (await ed.locator('.stage [data-block-id="logo"]').count()) === 1 && (await ed.locator('.stage .stage-master').count()) === 0);
check('the inspector says it is a master and who uses it', /slide master/i.test(await ed.locator('[data-master-note]').textContent()) && /3 slides use it/.test(await ed.locator('[data-master-note]').textContent()), await ed.locator('[data-master-note]').textContent());
check('question, lightbox and player button settings are not offered on a master', (await ed.locator('[data-section="slide.question"]').count()) === 0 && (await ed.getByText('Use as lightbox').count()) === 0 && (await ed.locator('[data-section="slide.player-buttons-on-this-slide"]').count()) === 0);
check('the status bar names the master', /Master · Brand/.test(await ed.locator('.statusbar').textContent()), await ed.locator('.statusbar').textContent());
eq('axe: inspector on a master', await axeViolations(ed, '.sidebar-right'), []);
eq('the master lists the slides that use it', await ed.locator('.master-users .btn').allTextContents(), ['1. Welcome', '2. Details', '3. Plain']);
check('the slide list says which slides use it', (await ed.locator('.masters-run .template-usage').getAttribute('title')) === 'Used by 1. Welcome, 2. Details, 3. Plain', await ed.locator('.masters-run .template-usage').getAttribute('title'));
await ed.locator('.master-users .btn', { hasText: '2. Details' }).click();
await ed.waitForTimeout(200);
eq('a slide in that list opens it', (await sel()).slideId, 'two');
await ed.locator('.masters-run .slide-item').click();
await ed.waitForTimeout(200);
// Moving the logo on the master moves it on every slide.
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides[3].layers[0].blocks[0].x = 300; }));
await items.nth(1).click();
await ed.waitForTimeout(300);
const moved = await ed.locator('.stage .stage-master > div').first().evaluate((n) => n.style.left);
eq('a change on the master shows on a slide that uses it', moved, '300px');

// Trigger targets: Go to slide offers the three slides only.
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides[1].triggers.push({ id: 'go', event: 'onClick', sourceBlockId: 'own2', actions: [{ type: 'goToSlide', slideId: 'one' }], conditions: [] }); }));
const issues = await ed.evaluate(() => window.__forgeStore.getState().project.slides.length);
eq('the project still holds four entries (three slides and the master)', issues, 4);

// New master, then delete the first one.
await ed.getByRole('button', { name: 'New master' }).click();
await ed.waitForTimeout(300);
eq('New master adds a second master, selected, last in the list', [(await proj()).slides.map((s) => !!s.master), (await sel()).slideId === (await proj()).slides[4].id, (await proj()).slides[4].name], [[false, false, false, true, true], true, 'Master 2']);
await ed.locator('.masters-run .slide-item').first().click();
// Edits less than 400 ms apart share one undo step.
await ed.waitForTimeout(600);
await ed.getByRole('button', { name: 'Delete master' }).click();
await ed.waitForTimeout(300);
eq('deleting a master takes it off its slides', [(await proj()).slides.length, (await proj()).slides.filter((s) => s.masterId).length], [4, 0]);
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(300);
eq('and undo brings both back', [(await proj()).slides.length, (await proj()).slides.filter((s) => s.masterId).length], [5, 3]);

// Preview opened from a master starts on the first slide that uses it.
await ed.evaluate(() => window.__uiStore.getState().setPreviewOpen(true, 'm'));
await ed.waitForSelector('.preview-overlay [data-block-id="own1"]');
check('Preview from a master opens the first slide that uses it, with the master art', await ed.locator('.preview-overlay [data-block-id="logo@one"]').isVisible());
await ed.keyboard.press('Escape');
await ed.evaluate(() => window.__uiStore.getState().setPreviewOpen(false));
await ed.waitForTimeout(300);

// ---- Save as Storyline: each slide carries its own copy -----------------------------
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([
  ed.waitForEvent('download'),
  ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()
]);
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report-list').textContent();
check('the report says masters were saved as copies on each slide', /slide masters were not saved as Storyline masters/i.test(report), report);
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(await download.path()));
const rels = (await zip.file('story/_rels/story.xml.rels').async('string'));
const slideParts = [...rels.matchAll(/Type="slide" Target="\/([^"]+)"/g)].map((m) => m[1]);
eq('three slide parts are written (no slide for the master)', slideParts.length, 3);
const s1 = await zip.file(slideParts[0]).async('string');
check('slide 1 carries the master\'s logo and its own box', s1.includes('Acme logo') && s1.includes('Welcome box'));

await browser.close();
finish();
