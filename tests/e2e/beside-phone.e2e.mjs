// The phone view beside the slide: drawn the way the player draws it on a
// phone, follows every edit, picks objects, and never plays anything.
import { axeViolations, check, demoProject, editorPage, eq, factory, finish, launch, playerPage } from './harness.mjs';

const browser = await launch();
const { createBlock } = await factory();
// Slide 1 stacked, with script and sound that must stay silent; slide 2 wide.
const project = await demoProject((p) => {
  const s = p.slides[0];
  delete s.timeline; delete s.masterId;
  s.layers = [s.layers[0]];
  const put = (type, id, x, y, w, h, props = {}) => { const b = { ...createBlock(type, x, y), id, w, h }; Object.assign(b.props, props); return b; };
  s.layers[0].blocks = [
    put('text', 't1', 80, 40, 900, 80, { html: '<p>First words</p>' }),
    put('multipleChoice', 'q', 80, 150, 700, 340),
    put('image', 'pic', 820, 150, 300, 200),
    put('button', 'btn', 80, 560, 220, 56, { label: 'Look here' }),
    put('text', 't2', 80, 640, 900, 50, { html: '<p>Last words</p>' })
  ];
  s.triggers = [
    { id: 'js', event: 'onSlideLoad', conditions: [], actions: [{ type: 'executeJs', code: 'window.__ran = (window.__ran || 0) + 1;' }] },
    { id: 'c', event: 'onClick', sourceBlockId: 'btn', conditions: [], actions: [{ type: 'executeJs', code: 'window.__ran = 99;' }] }
  ];
});
const rows = (page, scope, sel, key) => page.evaluate(({ scope, sel, key }) => {
  const els = [...document.querySelectorAll(`${scope} [${sel}]`)], k = document.querySelector(scope).getBoundingClientRect().width / 390;
  const top = els[0].getBoundingClientRect().top;
  return els.map((e) => { const r = e.getBoundingClientRect(); return [e.dataset[key], Math.round((r.top - top) / k), Math.round(r.height / k)]; });
}, { scope, sel, key });
const inPane = (page) => rows(page, '.phone-pane-player', 'data-phone-block', 'phoneBlock');
const onPhone = async (p) => { const pl = await playerPage(browser, p, { viewport: { width: 390, height: 844 }, mobile: true }); const r = await rows(pl, '.player-stage.reflow', 'data-block-id', 'blockId'); await pl.context().close(); return r; };
const near = (a, b) => a.length === b.length && a.every((r, i) => r[0] === b[i][0] && Math.abs(r[1] - b[i][1]) <= 4 && Math.abs(r[2] - b[i][2]) <= 4);
const now = (page) => page.evaluate(() => window.__forgeStore.getState().project);
const order = async (page) => (await inPane(page)).map((r) => r[0]).join();

for (const theme of ['dark', 'light']) {
  const page = await editorPage(browser, undefined, theme);
  page.on('pageerror', (e) => check('no page errors', false, e.message));
  await page.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
  const phone = page.locator('.statusbar').getByRole('button', { name: 'Phone' });
  await phone.click();
  const pane = page.locator('.phone-pane');
  await pane.locator('[data-phone-block="t1"]').waitFor();
  eq(`${theme}: Phone reads as pressed`, await phone.getAttribute('aria-pressed'), 'true');
  eq(`${theme}: axe on the phone view`, await axeViolations(page, '.phone-pane'), []);
  if (theme === 'light') { await page.context().close(); continue; }

  const [mine, real] = [await inPane(page), await onPhone(project)];
  check('the view matches the player on a phone', near(mine, real), JSON.stringify({ mine, real }));

  // An edit on the slide shows up.
  await page.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides[0].layers[0].blocks[0].props.html = '<p>Changed words</p>'; }));
  await pane.locator('[data-phone-block="t1"]', { hasText: 'Changed words' }).waitFor();

  // A click picks the object on the slide and presses nothing.
  const box = await pane.locator('[data-phone-block="q"]').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + 30);
  eq('a click picks the object on the slide', await page.evaluate(() => window.__forgeStore.getState().selection.blockId), 'q');
  await pane.locator('.phone-picked').waitFor();

  // Order, for phones only.
  const places = async () => (await now(page)).slides[0].layers[0].blocks.map((b) => [b.id, b.x, b.y]);
  const before = await places();
  eq('starts in slide order', await order(page), 't1,q,pic,btn,t2');
  await pane.getByRole('button', { name: 'Move down on phones' }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-phone-block]')][2]?.dataset.phoneBlock === 'q');
  eq('moved down one', await order(page), 't1,pic,q,btn,t2');
  await pane.getByRole('button', { name: 'Leave out on phones' }).click();
  await pane.getByRole('button', { name: /^Show .* on phones$/ }).waitFor();
  eq('left out', await order(page), 't1,pic,btn,t2');
  eq('nothing moved on the slide', await places(), before);
  const changed = await now(page);
  eq('the player keeps the order and leaves it out', (await onPhone(changed)).map((r) => r[0]).join(), 't1,pic,btn,t2');
  await pane.getByRole('button', { name: /^Show .* on phones$/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-phone-block]').length === 5);
  await pane.getByRole('button', { name: "Back to the slide's order" }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-phone-block]')][1]?.dataset.phoneBlock === 'q');
  await page.locator('body').press('Control+z');
  await page.waitForFunction(() => [...document.querySelectorAll('[data-phone-block]')][1]?.dataset.phoneBlock === 'pic');
  check('one undo brings the order back', true);
  eq('no script of the course ran', await page.evaluate(() => window.__ran ?? 0), 0);

  // The wide layout: chosen here, or because of what is on the slide.
  await pane.getByLabel('Layout on a phone').selectOption('fit');
  await pane.locator('.phone-pane-wide .slide-preview-stage').waitFor();
  const wide = await pane.locator('.phone-pane-wide .slide-preview').boundingBox(), whole = await pane.boundingBox();
  check('the wide slide stays inside the view', wide.x >= whole.x && wide.x + wide.width <= whole.x + whole.width && wide.height < 200, JSON.stringify(wide));
  await pane.getByLabel('Layout on a phone').selectOption('');

  // Try it plays this slide at phone size; the view waits behind it.
  await pane.getByRole('button', { name: 'Try it' }).click();
  await page.locator('.preview-phone-frame.phone').waitFor();
  eq('the view is put away while Preview plays', await pane.count(), 0);
  await page.keyboard.press('Escape');
  await pane.waitFor();
  await pane.getByRole('button', { name: 'Close the phone view' }).click();
  eq('closed', await pane.count(), 0);
  await page.context().close();
}
// 3D models and 360 pictures fill their box, so the column has to give them one.
{
  const p = await demoProject((d) => {
    d.slides = [d.slides[0]]; const s = d.slides[0];
    s.phoneLayout = 'reflow'; s.triggers = []; s.layers = [s.layers[0]]; delete s.timeline; delete s.masterId;
    s.layers[0].blocks = ['model3d', 'panorama'].map((t, i) => ({ ...createBlock(t, 40, 40 + i * 340), id: t, w: 400, h: 300 }));
    s.layers[0].blocks[0].props.src = 'data:model/gltf-binary;base64,AAAA';
  });
  const rowsNow = await onPhone(p);
  check('3D models and 360 pictures have a height on a phone', rowsNow.length === 2 && rowsNow.every((r) => r[2] > 200), JSON.stringify(rowsNow));
}
await browser.close();
finish();
