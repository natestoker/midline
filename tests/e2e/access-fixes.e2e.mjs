// One-click accessibility fixes: the Issues list, the Publish dialog and the
// Course report, and what a learner gets from them.
import { check, eq, finish, launch, editorPage, playerPage, demoProject, axeViolations } from './harness.mjs';

const browser = await launch();
const SHOTS = process.env.SHOTS;
const wav = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

for (const theme of ['dark', 'light']) {
  const page = await editorPage(browser, { width: 1500, height: 950 }, theme);
  const state = (fn, arg) => page.evaluate(`(${fn})(window.__forgeStore.getState(), ${JSON.stringify(arg ?? null)})`);
  const item = (title) => page.locator('.issues-item', { hasText: title });
  const openList = async () => { if (!(await page.locator('.issues-pop').count())) await page.locator('.issues-pill').click(); };
  const settle = () => page.waitForTimeout(700);

  await page.evaluate((src) => window.__forgeStore.getState().mutate((p) => {
    const s = p.slides[0];
    const base = s.layers[0].blocks;
    const t = (id, name, y, html, props, x = 640) => base.push({ id, name, type: 'text', x, y, w: 480, h: 50, props: { html, fontSize: 20, align: 'left', ...props } });
    t('faint1', 'Faint one', 300, '<p>Hard to see</p>', { color: '#cccccc' }, 320);
    t('faint2', 'Faint two', 360, '<p>Hard to see too</p>', { color: '#dddddd' }, 320);
    t('byColor', 'Color words', 600, '<p>Click the green button to go on.</p>', {});
    t('term', 'Term', 660, '<p>Phishing</p>', {});
    s.layers.push({ id: 'tip', name: 'Tip', visibleByDefault: false, blocks: [{ id: 'tipText', name: 'Tip text', type: 'text', x: 100, y: 600, w: 400, h: 50, props: { html: '<p>A fake message</p>', fontSize: 20, align: 'left' } }] });
    s.triggers.push({ id: 'hov', event: 'onHover', sourceBlockId: 'term', conditions: [], actions: [{ type: 'showLayer', layerId: 'tip' }] });
    base.push({ id: 'clip', name: 'Voice clip', type: 'audio', x: 80, y: 640, w: 300, h: 50, props: { src, controls: true, autoplay: false, voiceScript: 'Welcome to the course.', spoken: 'Welcome to the course.' } });
  }), wav);
  await settle();
  await openList();
  await page.waitForTimeout(300);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/issues-${theme}.png` });
  eq(`[${theme}] axe: the list with its fixes`, await axeViolations(page, '.issues'), []);

  // Fix all, then one Undo.
  const inks = (s) => s.project.slides[0].layers[0].blocks.filter((b) => b.id.startsWith('faint')).map((b) => b.props.color);
  await item('hard to read').getByRole('button', { name: /^Fix all 2/ }).click();
  await settle();
  eq(`[${theme}] Fix all clears the contrast issue`, await item('hard to read').count(), 0);
  check(`[${theme}] the texts got darker grays`, (await state(inks)).every((c) => /^#([0-7].)\1\1$/.test(c)), JSON.stringify(await state(inks)));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/fixed-${theme}.png` });
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
  await settle();
  eq(`[${theme}] one Undo puts both back`, await state(inks), ['#cccccc', '#dddddd']);

  // Fix on one row leaves the other.
  await openList();
  await item('hard to read').locator('.issues-sub-item').first().getByRole('button', { name: /^Fix/ }).click();
  await settle();
  eq(`[${theme}] Fix on a row changes only that one`, (await state(inks))[1], '#dddddd');
  await openList();
  await item('hard to read').getByRole('button', { name: /^Fix/ }).first().click();
  await settle();

  // A hover gets a click, a clip gets its words.
  await openList();
  await item('needs a mouse').getByRole('button', { name: /^Fix/ }).click();
  await settle();
  eq(`[${theme}] the hover also works on a click`, await state((s) => s.project.slides[0].triggers.filter((t) => t.sourceBlockId === 'term').map((t) => t.event)), ['onHover', 'onClick']);
  await openList();
  await item('no transcript').getByRole('button', { name: /^Fix/ }).click();
  await settle();
  eq(`[${theme}] the clip has its transcript`, await state((s) => s.project.slides[0].layers[0].blocks.find((b) => b.id === 'clip').props.transcript), 'Welcome to the course.');

  // What only the author knows has no Fix, only This is fine.
  await openList();
  const color = item('by its color');
  eq(`[${theme}] a direction by color offers no Fix`, await color.getByRole('button', { name: /^Fix/ }).count(), 0);
  await color.getByRole('button', { name: /^Mark as fine/ }).click();
  await settle();
  eq(`[${theme}] This is fine takes it off the list`, await item('by its color').count(), 0);
  eq(`[${theme}] and it is kept in the project`, await state((s) => s.project.reviewed.length), 1);

  if (theme === 'dark') {
    // The same fixes from the Publish dialog and the Course report.
    await page.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides[0].layers[0].blocks.find((b) => b.id === 'faint1').props.color = '#cccccc'; }));
    await settle();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('midline:publish')));
    await page.waitForTimeout(600);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/publish.png` });
    const dialog = page.getByRole('dialog', { name: /publish/i });
    await dialog.getByRole('button', { name: /^Fix/ }).first().click();
    await settle();
    check('Fix in the Publish dialog', (await state(inks))[0] !== '#cccccc', (await state(inks))[0]);
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides[0].layers[0].blocks.find((b) => b.id === 'faint1').props.color = '#cccccc'; }));
    await settle();
    await page.getByRole('button', { name: 'Report', exact: true }).first().click();
    await page.waitForTimeout(1500);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/report.png` });
    await page.locator('.cr-acts').getByRole('button', { name: /^Fix/ }).first().click();
    await settle();
    check('Fix in the Course report', (await state(inks))[0] !== '#cccccc', (await state(inks))[0]);
  }
  await page.context().close();
}

// The learner's side: the fixed hover opens with Enter, and the clip's words
// are in the player.
const p = await demoProject((pr) => {
  const s = pr.slides[0];
  s.layers[0].blocks.push({ id: 'term', name: 'Term', type: 'text', x: 640, y: 600, w: 300, h: 50, props: { html: '<p>Phishing</p>', fontSize: 20, align: 'left' } });
  s.layers[0].blocks.push({ id: 'clip', name: 'Voice clip', type: 'audio', x: 80, y: 620, w: 300, h: 50, props: { src: wav, controls: true, autoplay: false, transcript: 'Welcome to the course.' } });
  s.layers.push({ id: 'tip', name: 'Tip', visibleByDefault: false, blocks: [{ id: 'tipText', name: 'Tip text', type: 'text', x: 640, y: 660, w: 400, h: 50, props: { html: '<p>A fake message</p>', fontSize: 20, align: 'left' } }] });
  s.triggers.push({ id: 'h', event: 'onHover', sourceBlockId: 'term', conditions: [], actions: [{ type: 'showLayer', layerId: 'tip' }] });
  s.triggers.push({ id: 'c', event: 'onClick', sourceBlockId: 'term', conditions: [], actions: [{ type: 'showLayer', layerId: 'tip' }] });
});
const play = await playerPage(browser, p);
const term = play.locator('[data-block-id="term"]');
await term.evaluate((el) => (el.matches('[tabindex="0"],button') ? el : el.querySelector('[tabindex="0"],button')).focus());
await play.keyboard.press('Enter');
await play.waitForTimeout(500);
check('Enter opens what a hover shows', await play.getByText('A fake message').isVisible());
await play.getByRole('button', { name: 'Transcript' }).click();
await play.waitForTimeout(400);
check('the Transcript panel has the clip\'s words', (await play.locator('.player-transcript').innerText()).includes('Welcome to the course.'), await play.locator('.player-transcript').innerText());
if (SHOTS) await play.screenshot({ path: `${SHOTS}/player.png` });
eq('axe: the player with the Transcript open', await axeViolations(play, '.player-transcript'), []);

await browser.close();
finish();
