// Change design: the slide's own words in other layouts, picked from a gallery.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, playerPage, factory } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const f = await factory();
const p = f.createDemoProject();
p.banks = [];
p.variables = [];
const text = (id, html, x, y, w, h, more = {}) => { const b = f.createBlock('text', x, y); return { ...b, id, w, h, props: { ...b.props, html, fontSize: 20, ...more } }; };
const shape = f.createBlock('shape', 40, 200);
const one = { ...f.createSlide('One'), id: 's1', width: 1280, height: 720 };
one.layers[0].blocks = [
  { ...shape, id: 'deco', w: 1200, h: 400 },
  text('head', '<h2>Spot a fake email</h2>', 60, 40, 900, 70, { fontSize: 26 }),
  text('list', '<ul><li>Look at the sender</li><li>Hover over the link</li><li>Ask before you pay</li></ul>', 60, 220, 900, 300),
  { ...f.createBlock('button', 60, 600), id: 'go', w: 200, h: 56 }
];
one.triggers = [{ id: 't1', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'goToSlide', slideId: 's2' }] }];
const quiz = { ...f.createSlide('Two'), id: 's2', width: 1280, height: 720 };
quiz.layers[0].blocks = [f.createBlock('multipleChoice', 200, 100)];
p.slides = [one, quiz];

const ed = await editorPage(browser, { width: 1400, height: 950 });
await ed.evaluate((x) => { const s = window.__forgeStore.getState(); s.setProject(x); s.select({ slideId: 's1', layerId: x.slides[0].layers[0].id, blockId: null }); }, p);
const slideNow = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0]);
const dialog = ed.getByRole('dialog');
const pick = async (name) => { await dialog.locator('.ns-name', { hasText: name }).first().click(); await dialog.waitFor({ state: 'hidden' }); };

await ed.getByRole('button', { name: 'Change design' }).first().click();
await dialog.waitFor();
await ed.waitForTimeout(900);
eq('opens on the designs for points', await dialog.getByRole('button', { name: 'Slides with points' }).getAttribute('aria-pressed'), 'true');
eq('eight to pick from', await dialog.locator('.ns-card').count(), 8);
check('with the slide\'s own words in them', (await dialog.locator('[data-design=cards] .ns-thumb').innerText()).includes('Hover over the link'));
eq('axe: the gallery', await axeViolations(ed, '[role=dialog]'), []);
await pick('Cards');
let s = await slideNow();
const role = (r) => s.layers[0].blocks.filter((b) => b.role === r);
eq('the heading is the same object', role('title').map((b) => b.id), ['head']);
eq('the list is three points', [1, 2, 3].map((n) => role(`item-${n}-body`)[0].props.html), ['<p>Look at the sender</p>', '<p>Hover over the link</p>', '<p>Ask before you pay</p>']);
check('the old decoration is gone', !s.layers[0].blocks.some((b) => b.id === 'deco'));
eq('the button keeps its trigger', [s.layers[0].blocks.some((b) => b.id === 'go'), s.triggers], [true, one.triggers]);

// Nothing runs out of its box or into its neighbor, as the editor draws it.
const spills = () => ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  return st.project.slides[0].layers[0].blocks.filter((b) => b.type === 'text').flatMap((b) => {
    const el = [...document.querySelectorAll(`[data-block-id="${b.id}"] .text-content`)].find((x) => !x.closest('.slide-preview'));
    return el && el.offsetHeight > b.h + 2 ? [`${b.role} ${el.offsetHeight} > ${b.h}`] : el ? [] : [`${b.role} not drawn`];
  });
});
for (const [family, names] of [['Slides with points', ['Numbered grid', 'Checklist', 'Mixed tiles', 'One big, rest small', 'Steps', 'Full-width bands', 'Numbered list']], ['Title slides', ['Split', 'Centered', 'Minimal', 'Color card', 'Reversed split', 'Dark panel', 'Bottom strip', 'Editorial']]]) {
  for (const name of names) {
    await ed.evaluate(() => document.activeElement?.blur());
    await ed.getByRole('button', { name: 'Change design' }).first().click();
    await dialog.getByRole('button', { name: family }).click();
    await pick(name);
    await ed.waitForTimeout(150);
    eq(`${name}: the words fit their boxes`, await spills(), []);
  }
}
s = await slideNow();
eq('after sixteen designs, the same words', s.layers[0].blocks.filter((b) => b.type === 'text').length, 4);

// One undo per design.
await ed.evaluate(() => window.__forgeStore.getState().setProject(window.__forgeStore.getState().project));
const was = JSON.stringify(await slideNow());
await ed.keyboard.press('Control+k');
await ed.waitForTimeout(300);
await ed.keyboard.type('change design');
await ed.waitForTimeout(300);
await ed.keyboard.press('Enter');
await dialog.getByRole('button', { name: 'Slides with points' }).click();
await pick('Mixed tiles');
check('the slide changed', JSON.stringify(await slideNow()) !== was);
const made = await ed.evaluate(() => window.__forgeStore.getState().project);
await ed.evaluate(() => window.__forgeStore.getState().undo());
eq('one undo puts it back', JSON.stringify(await slideNow()) === was, true);

// Saved as Storyline and opened again, the words are all there.
await ed.evaluate((x) => window.__forgeStore.getState().setProject(x), { ...made, slides: [made.slides[0]] });
await ed.getByRole('button', { name: /^File/ }).click();
const [file] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
if (process.env.SHOTS) console.log(await ed.locator('.story-report').innerText());
await ed.locator('.story-report .btn-accent').click();
const xml = Object.values((await JSZip.loadAsync(readFileSync(await file.path()))).files).filter((z) => /slides\/.*\.xml$/.test(z.name));
const saved = (await Promise.all(xml.map((z) => z.async('string')))).join('');
check('the .story file has every point', ['Look at the sender', 'Hover over the link', 'Ask before you pay'].every((w) => saved.includes(w)));
await ed.evaluate((x) => window.__forgeStore.getState().setProject(x), made);

// A slide it can't lay out says why.
await ed.evaluate(() => { const st = window.__forgeStore.getState(); st.select({ slideId: 's2', layerId: st.project.slides[1].layers[0].id, blockId: null }); });
await ed.getByRole('button', { name: 'Change design' }).first().click();
check('a quiz says why not', (await dialog.innerText()).includes('works on slides made of text'));

// It plays, on a desktop and on a phone.
const pl = await playerPage(browser, made);
if (process.env.SHOTS) await pl.screenshot({ path: `${process.env.SHOTS}/cd-play.png` });
const phone = await playerPage(browser, made, { viewport: { width: 390, height: 844 }, mobile: true });
if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/cd-phone.png` });
const order = await phone.evaluate(() => document.querySelector('.player-stage')?.innerText ?? '');
check('phone: the points are in order', order.indexOf('Look at') >= 0 && order.indexOf('Look at') < order.indexOf('Hover') && order.indexOf('Hover') < order.indexOf('Ask before'), order);
eq('axe: the phone view', (await axeViolations(phone, '.player-stage')).filter((v) => /contrast/.test(v)), []);
await pl.locator('[data-block-id="go"]').click();
await pl.locator('.mc-choice').first().waitFor();
check('the button still goes to its slide', true);

const light = await editorPage(browser, { width: 1400, height: 950 }, 'light');
await light.evaluate((x) => { const st = window.__forgeStore.getState(); st.setProject(x); st.select({ slideId: 's1', layerId: x.slides[0].layers[0].id, blockId: null }); }, made);
await light.getByRole('button', { name: 'Change design' }).first().click();
eq('axe: the gallery, light', await axeViolations(light, '[role=dialog]'), []);

await browser.close();
finish();
