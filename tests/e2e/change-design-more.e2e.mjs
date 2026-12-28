// Change design, the rest of it: pictures, interactions both ways, looks,
// motion and Surprise me, then the player and a saved .story file.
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
const one = { ...f.createSlide('One'), id: 'slide-1', width: 1280, height: 720 };
const POINTS = [['Look at the sender', 'The name can say your bank while the address does not.'], ['Hover over the link', 'Read where it really goes before you click.'], ['Ask before you pay', 'Call the person on a number you already have.']];
one.layers[0].blocks = [
  text('heading-1', '<h2>Spot a fake email</h2>', 60, 40, 900, 70, { fontSize: 26 }),
  ...POINTS.flatMap(([a, b], i) => [text(`point-${i}`, `<h3>${a}</h3>`, 60 + i * 390, 200, 360, 40), text(`words-${i}`, `<p>${b}</p>`, 60 + i * 390, 250, 360, 120)])
];
const quiz = { ...f.createSlide('Two'), id: 'slide-2', width: 1280, height: 720 };
quiz.layers[0].blocks = [text('heading-2', '<h2>Quick check</h2>', 60, 30, 900, 60), f.createBlock('multipleChoice', 200, 120)];
p.slides = [one, quiz];

const ed = await editorPage(browser, { width: 1400, height: 950 });
const open = async (id = 'slide-1') => {
  await ed.evaluate((x) => { document.activeElement?.blur(); const s = window.__forgeStore.getState(); s.select({ slideId: x, layerId: s.project.slides.find((q) => q.id === x).layers[0].id, blockId: null }); }, id);
  await ed.getByRole('button', { name: 'Change design' }).first().click();
  await dialog.waitFor();
};
const set = (x) => ed.evaluate((v) => window.__forgeStore.getState().setProject(v), x);
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const slideNow = async () => (await project()).slides[0];
const undo = () => ed.evaluate(() => window.__forgeStore.getState().undo());
const dialog = ed.getByRole('dialog');
const tab = (name) => dialog.getByRole('button', { name, exact: true }).click();
const look = (name) => dialog.locator('.cd-look', { hasText: name }).click();
const pick = async (name) => { await dialog.locator('.ns-name', { hasText: name }).first().click(); await dialog.waitFor({ state: 'hidden' }); };
const plain = (s) => s.layers[0].blocks.filter((b) => b.type === 'text').map((b) => b.props.html.replace(/<[^>]*>/g, '')).sort();
await set(p);
const start = plain(p.slides[0]);

// Every kind of design can be used and read by everyone.
await open();
for (const [name, n] of [['With pictures', 8], ['Interactive', 8], ['Ideas', 9]]) {
  await tab(name);
  eq(`${name}: how many`, await dialog.locator('.ns-card').count(), n);
  eq(`${name}: none too tight`, await dialog.locator('.ns-name:disabled').count(), 0);
  eq(`axe: ${name}`, await axeViolations(ed, '[role=dialog]'), []);
}
check('says what is left out and why', (await dialog.innerText()).includes('Face-off (for slides with two points)'));

// Picture spots come with the design and go again if nobody fills them.
await tab('With pictures');
await pick('Photo cards');
eq('three spots for pictures', (await slideNow()).layers[0].blocks.filter((b) => b.role === 'slot').length, 3);
await open();
await tab('Ideas');
await pick('Sticky notes');
let s = await slideNow();
eq('empty spots are gone', s.layers[0].blocks.filter((b) => b.type === 'image').length, 0);
eq('the words are the same', plain(s), start);

// To a click to reveal, to another interaction, and back.
const played = {};
for (const name of ['Click to reveal', 'Topics and a panel', 'One at a time', 'Flip cards', 'Accordion', 'Points on a picture', 'Match them up', 'Put in order']) {
  await open();
  await tab('Interactive');
  await pick(name);
  played[name] = (await project());
}
s = played['Click to reveal'].slides[0];
eq('a layer for each point', s.layers.length, 4);
eq('a trigger for each button', s.triggers.map((t) => [t.event, t.actions[0].type]), [1, 2, 3].map(() => ['onClick', 'showLayer']));
await open();
await tab('Slides with points');
await pick('Cards');
s = await slideNow();
eq('back to plain words', plain(s), start);
eq('no layers or triggers left behind', [s.layers.length, s.triggers.length], [1, 0]);

// The interactions work for a learner.
const solo = (name) => ({ ...played[name], slides: [played[name].slides[0]] });
const view = async (name, run) => { const pl = await playerPage(browser, solo(name)); if (process.env.SHOTS) await pl.screenshot({ path: `${process.env.SHOTS}/play-${name.replace(/ /g, '')}.png` }); await run(pl); if (process.env.SHOTS) await pl.screenshot({ path: `${process.env.SHOTS}/play-${name.replace(/ /g, '')}-2.png` }); await pl.context().close(); };
const says = (pl, words) => pl.getByText(words).first().isVisible();
await Promise.all([
  view('Click to reveal', async (pl) => {
    eq('reveal: shut at first', await says(pl, POINTS[1][1]), false);
    await pl.getByRole('button', { name: POINTS[1][0] }).click();
    await pl.waitForTimeout(600);
    eq('reveal: a click opens it', await says(pl, POINTS[1][1]), true);
    eq('axe: reveal', await axeViolations(pl, '.player-stage'), []);
  }),
  view('Topics and a panel', async (pl) => {
    eq('topics: the first is open', await says(pl, POINTS[0][1]), true);
    await pl.getByRole('button', { name: POINTS[2][0] }).click();
    await pl.waitForTimeout(400);
    eq('topics: a click changes the panel', [await says(pl, POINTS[0][1]), await says(pl, POINTS[2][1])], [false, true]);
    eq('axe: topics', await axeViolations(pl, '.player-stage'), []);
  }),
  view('One at a time', async (pl) => {
    const next = pl.locator('.player-stage').getByRole('button', { name: 'Next' });
    await next.click(); await pl.waitForTimeout(700); await next.click(); await pl.waitForTimeout(700);
    eq('one at a time: two clicks to the third', [await says(pl, POINTS[2][1]), await next.count()], [true, 0]);
  }),
  view('Flip cards', async (pl) => { await pl.locator('.fc-card').first().click(); await pl.waitForTimeout(700); check('flip: the card turns', await pl.locator('.fc-card.flipped').count() === 1); }),
  view('Accordion', async (pl) => { await pl.getByRole('button', { name: POINTS[1][0] }).click(); await pl.waitForTimeout(300); eq('accordion: opens', await says(pl, POINTS[1][1]), true); }),
  view('Match them up', async (pl) => {
    for (const [a, b] of POINTS) { await pl.locator('.match-item.left', { hasText: a }).click(); await pl.locator('.match-item.right', { hasText: b }).click(); }
    await pl.locator('.match-submit').click();
    check('match: the right pairs are right', await pl.locator('.match-feedback.ok').isVisible());
  }),
  view('Put in order', async (pl) => { eq('order: three to sort', await pl.locator('.seq-row').count(), 3); })
]);

// A look on one slide, then on the whole course, each one undo.
await set(p);
await open();
await look('Comic');
eq('axe: a look', await axeViolations(ed, '[role=dialog]'), []);
await pick('Your layout');
s = await slideNow();
eq('the slide is in Comic', [s.look, JSON.stringify(s).includes('Bangers')], ['comic', true]);
eq('nothing moved', s.layers[0].blocks.filter((b) => b.id).filter((b) => p.slides[0].layers[0].blocks.some((x) => x.id === b.id)).map((b) => [b.x, b.y, b.w]), p.slides[0].layers[0].blocks.map((b) => [b.x, b.y, b.w]));
eq('the other slide is not', JSON.stringify((await project()).slides[1]).includes('Bangers'), false);
check('its fonts travel with the course', ((await project()).fonts ?? []).includes('Bangers'));
await ed.waitForTimeout(900); // changes made in quick succession are one undo
const before = JSON.stringify(await project());
await open();
await look('Chalkboard');
await dialog.getByRole('button', { name: 'Use Chalkboard on the whole course' }).click();
await dialog.waitFor({ state: 'hidden' });
let all = await project();
eq('the course is in Chalkboard', [all.theme.look, all.slides.some((x) => x.look)], ['chalkboard', false]);
const chalk = structuredClone(all);
await undo();
check('one undo takes it all back', JSON.stringify(await project()) === before);

// A quiz keeps its places and can still wear a look.
await open('slide-2');
check('a quiz says why not', (await dialog.innerText()).includes('nothing moves'));
eq('no layouts for a quiz', await dialog.getByRole('button', { name: 'Interactive', exact: true }).count(), 0);
await look('Blueprint');
await pick('Your layout');
eq('the quiz is in Blueprint', (await project()).slides[1].look, 'blueprint');
eq('the question is still there', (await project()).slides[1].layers[0].blocks.filter((b) => b.type === 'multipleChoice').length, 1);

// Motion.
await set(p);
await open();
await dialog.getByLabel('Motion').selectOption('cascade');
await ed.waitForTimeout(1200);
await pick('Cards');
s = await slideNow();
const starts = [1, 2, 3].map((n) => s.layers[0].blocks.find((b) => b.role === `item-${n}-title`)?.timing?.start ?? 0);
check('the points come in one after another', starts[0] < starts[1] && starts[1] < starts[2], String(starts));

// Surprise me.
await open();
await tab('Surprise me');
await dialog.getByRole('button', { name: 'Use this one' }).waitFor();
const first = await dialog.locator('.cd-rolled-name').innerText();
eq('axe: a surprise', await axeViolations(ed, '[role=dialog]'), []);
await dialog.getByRole('button', { name: 'Try another' }).click();
check('another one is another one', (await dialog.locator('.cd-rolled-name').innerText()) !== first);
await dialog.getByRole('button', { name: 'Use this one' }).click();
await dialog.waitFor({ state: 'hidden' });
check('it is on the slide', !!(await slideNow()).look);

// Saved as Storyline: every version on a slide of its own.
const many = { ...chalk, slides: [...Object.entries(played).map(([name, x], i) => ({ ...structuredClone(x.slides[0]), id: `copy-${i}`, name })), chalk.slides[0]] };
await set(many);
await ed.getByRole('button', { name: /^File/ }).click();
const [file] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
await ed.waitForSelector('.story-report');
if (process.env.SHOTS) console.log(await ed.locator('.story-report').innerText());
const xml = Object.values((await JSZip.loadAsync(readFileSync(await file.path()))).files).filter((z) => /slides\/.*\.xml$/.test(z.name));
const saved = await Promise.all(xml.map((z) => z.async('string')));
eq('the .story file has every point on every slide', saved.filter((x) => POINTS.every(([, b]) => x.includes(b.slice(0, 20)))).length, many.slides.length);

const sizeIn = (x, words) => Number(new RegExp(`Text=(?:&quot;|")${words}[^>]*?(?:&gt;|>)\\s*(?:&lt;|<)Style[^>]*?FontSize=(?:&quot;|")([\\d.]+)`).exec(x)?.[1] ?? 0);
const last = saved.find((x) => sizeIn(x, 'Spot a fake email') && sizeIn(x, POINTS[0][1].slice(0, 20)));
check('a heading is saved at the size it is drawn', !!last && sizeIn(last, 'Spot a fake email') > sizeIn(last, POINTS[0][1].slice(0, 20)) * 1.5, last ? `${sizeIn(last, 'Spot a fake email')} and ${sizeIn(last, POINTS[0][1].slice(0, 20))}` : 'not found');

// On a phone the words stay in order and readable.
await Promise.all([solo('Click to reveal'), { ...chalk, slides: [chalk.slides[0]] }].map(async (x, i) => {
  const phone = await playerPage(browser, x, { viewport: { width: 390, height: 844 }, mobile: true });
  if (process.env.SHOTS) await phone.screenshot({ path: `${process.env.SHOTS}/phone-${i}.png` });
  eq(`axe: phone ${i}`, await axeViolations(phone, '.player-stage'), []);
}));
const light = await editorPage(browser, { width: 1400, height: 950 }, 'light');
await light.evaluate((x) => { const st = window.__forgeStore.getState(); st.setProject(x); st.select({ slideId: 'slide-1', layerId: x.slides[0].layers[0].id, blockId: null }); }, p);
await light.getByRole('button', { name: 'Change design' }).first().click();
await light.getByRole('dialog').locator('.cd-look', { hasText: 'Soft pastel' }).click();
eq('axe: light', await axeViolations(light, '[role=dialog]'), []);

await browser.close();
finish();
