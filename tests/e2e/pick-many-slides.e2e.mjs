// Several slides at once: picking them in the slide list and in Story view,
// then moving, copying, restyling and deleting them, each in one undo.
import { check, eq, finish, launch, editorPage, axeViolations } from './harness.mjs';

const browser = await launch();
for (const theme of ['dark', 'light']) {
  const t = (s) => `[${theme}] ${s}`;
  const ed = await editorPage(browser, undefined, theme);
  const errors = [];
  ed.on('pageerror', (e) => errors.push(e.message));
  const beat = () => ed.waitForTimeout(450);
  const names = () => ed.evaluate(() => window.__forgeStore.getState().project.slides.filter((s) => !s.master).map((s) => s.name).join(' '));
  const picked = () => ed.evaluate(() => { const s = window.__forgeStore.getState(); return s.project.slides.filter((x) => s.selection.slideIds?.includes(x.id)).map((x) => x.name).join(' '); });
  const field = (k) => ed.evaluate((k) => window.__forgeStore.getState().project.slides.filter((s) => !s.master).map((s) => s[k] ?? '-').join(' '), k);
  const undo = async () => { await ed.evaluate(() => window.__forgeStore.getState().undo()); await beat(); };
  const serious = async (sel) => (await axeViolations(ed, sel)).filter((v) => /^(serious|critical)/.test(v));
  const items = ed.locator('.slides-list .slide-item');
  const bar = ed.locator('.slides-panel .pick-bar, .pick-bar').first();
  await ed.evaluate(() => {
    const s = window.__forgeStore.getState();
    while (s.project.slides.length && window.__forgeStore.getState().project.slides.filter((x) => !x.master).length < 8) window.__forgeStore.getState().addSlide();
    window.__forgeStore.getState().mutate((p) => { let i = 0; for (const x of p.slides) if (!x.master) x.name = 'ABCDEFGHIJ'[i++]; });
  });
  await beat();
  eq(t('start'), await names(), 'A B C D E F G H');

  // Picking.
  await items.nth(1).click();
  check(t('one slide shows no bar'), await ed.locator('.pick-bar').count() === 0);
  await items.nth(3).click({ modifiers: ['Shift'] });
  eq(t('Shift picks a run'), await picked(), 'B C D');
  check(t('the bar counts them'), /3 slides/.test(await bar.innerText()));
  check(t('a picked slide says so'), /, selected$/.test(await items.nth(2).getAttribute('aria-label')));
  await items.nth(5).click({ modifiers: ['Control'] });
  await items.nth(2).click({ modifiers: ['Control'] });
  eq(t('Ctrl adds one and takes one'), await picked(), 'B D F');
  eq(t('axe: slide list with several picked'), await serious('.pick-bar'), []);
  await items.nth(0).click();
  eq(t('a plain click lets them go'), await picked(), '');

  // Keyboard.
  await items.nth(2).click();
  await ed.keyboard.press('Shift+ArrowDown');
  await ed.keyboard.press('Shift+ArrowDown');
  eq(t('Shift and down picks more'), await picked(), 'C D E');
  await ed.keyboard.press('Shift+ArrowUp');
  eq(t('Shift and up picks fewer'), await picked(), 'C D');
  await beat();
  await ed.keyboard.press('Alt+ArrowDown');
  eq(t('Alt and down moves them together'), await names(), 'A B E C D F G H');
  await undo();
  eq(t('one undo puts them back'), await names(), 'A B C D E F G H');
  await items.nth(2).click();
  await ed.keyboard.press('Control+a');
  eq(t('Ctrl+A picks every slide'), await picked(), 'A B C D E F G H');
  await ed.keyboard.press('Delete');
  eq(t('and they cannot all be deleted'), await names(), 'A B C D E F G H');
  check(t('Midline says why'), /at least one slide/.test(await ed.locator('.toast').innerText()));
  await ed.keyboard.press('Escape');
  eq(t('Esc lets them go'), await picked(), '');

  // Dragging a picked slide takes the others along.
  await ed.locator('.slides-list').evaluate((el) => { el.scrollTop = 0; });
  await items.nth(0).click();
  await items.nth(1).click({ modifiers: ['Shift'] });
  await beat();
  const box = await items.nth(0).boundingBox();
  await ed.mouse.move(box.x + 60, box.y + 30);
  await ed.mouse.down();
  await ed.mouse.move(box.x + 60, box.y + 50, { steps: 4 });
  await ed.mouse.move(box.x + 60, box.y + 30 + box.height + 8, { steps: 8 });
  await ed.mouse.up();
  eq(t('drag moves the group'), await names(), 'C A B D E F G H');
  eq(t('and they stay picked after the drop'), await picked(), 'A B');
  await beat();
  await undo();
  eq(t('undo puts the drag back'), await names(), 'A B C D E F G H');

  // Bar: copy and delete.
  await items.nth(1).click();
  await items.nth(2).click({ modifiers: ['Shift'] });
  await beat();
  await ed.getByRole('button', { name: 'Duplicate the selected slides' }).click();
  eq(t('copies go after the last one'), await names(), 'A B C B copy C copy D E F G H');
  await beat();
  await ed.getByRole('button', { name: 'Delete the selected slides' }).click();
  eq(t('the copies are what is picked next'), await names(), 'A B C D E F G H');
  await beat();
  await ed.locator('.toast button', { hasText: 'Undo' }).click();
  eq(t('Undo in the message brings both back'), await names(), 'A B C B copy C copy D E F G H');
  await undo();

  // Settings on all of them.
  await items.nth(1).click();
  await items.nth(3).click({ modifiers: ['Shift'] });
  await ed.getByRole('button', { name: 'Change the selected slides' }).click();
  const panel = ed.locator('.slide-props');
  await panel.getByLabel('Transition', { exact: true }).selectOption('fade');
  eq(t('a transition on all three'), await field('transition'), '- fade fade fade - - - -');
  await items.nth(4).click({ modifiers: ['Control'] });
  eq(t('a setting they do not share says so'), await panel.getByLabel('Transition', { exact: true }).evaluate((s) => s.selectedOptions[0].textContent), 'Different on each');
  await items.nth(4).click({ modifiers: ['Control'] });
  await beat();
  const before = await field('look');
  await panel.getByLabel('Look', { exact: true }).selectOption({ index: 2 });
  await beat();
  const looks = (await field('look')).split(' ');
  check(t('a look on all three and no others'), looks[1] !== '-' && looks[1] === looks[2] && looks[2] === looks[3] && looks.filter((x) => x === '-').length === 5, looks.join(' '));
  await undo();
  eq(t('one undo takes the look off all of them'), await field('look'), before);
  await panel.getByLabel('Next button', { exact: true }).selectOption({ index: 1 });
  check(t('player buttons on all three'), (await ed.evaluate(() => window.__forgeStore.getState().project.slides.filter((s) => s.nav?.next).length)) >= 3);
  eq(t('axe: settings for several slides'), await serious('.slide-props'), []);
  await beat();
  await panel.getByLabel('Scene', { exact: true }).selectOption('__new');
  eq(t('a new scene of them'), await ed.evaluate(() => { const p = window.__forgeStore.getState().project; return p.scenes.map((s) => `${s.name}:${p.slides.filter((x) => x.sceneId === s.id && !x.master).map((x) => x.name).join('')}`); }), ['Scene 1:AEFGH', 'Scene 2:BCD']);
  await undo();

  // Right-click menu, command search and Story view.
  await items.nth(2).click({ button: 'right' });
  check(t('the menu is about all of them'), await ed.getByRole('menuitem', { name: 'Delete 3 slides' }).count() === 1);
  await ed.keyboard.press('Escape');
  await ed.keyboard.press('Control+k');
  await ed.keyboard.type('duplicate 3');
  await ed.waitForTimeout(200);
  check(t('command search offers it'), /Duplicate 3 slides/.test(await ed.getByRole('dialog').innerText()));
  await ed.keyboard.press('Escape');
  await ed.locator('.statusbar, footer').getByRole('button', { name: /Story View/ }).click();
  const nodes = ed.locator('.storyview-node');
  await nodes.nth(0).waitFor();
  await nodes.nth(5).click({ modifiers: ['Control'] });
  eq(t('Story view picks too, and stays open'), [await picked(), await nodes.count()], ['B C D F', 8]);
  eq(t('axe: Story view with several picked'), await serious('.storyview'), []);
  await beat();
  await ed.locator('.storyview').getByRole('button', { name: 'Delete the selected slides' }).click();
  eq(t('and deletes them'), await names(), 'A E G H');
  eq(t('no page errors'), errors, []);
  await ed.close();
}
await browser.close();
finish();
