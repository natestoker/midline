// Batch 10 of the Storyline gaps: Open file (Jump to file), bank groups,
// the screen reader toggle on timeline rows, the learner Accessibility menu
// and focus colour, the Preview JavaScript console, and template usage.
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, demoProject, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const blk = (type, id, x, y, w, h, props = {}) => { const b = f.createBlock(type, x, y); return { ...b, id, name: id, w, h, props: { ...b.props, ...props } }; };
// Headless Chromium has no PDF viewer (a PDF tab stays blank), so the tab
// check uses a picture.
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const zipUrl = 'data:application/zip;base64,' + Buffer.from('PK\u0003\u0004').toString('base64');

const project = await demoProject((p) => {
  const s0 = p.slides[0];
  s0.layers[0].blocks.push(
    blk('button', 'getAid', 60, 420, 180, 50, { label: 'Job aid' }),
    blk('button', 'getZip', 260, 420, 180, 50, { label: 'Templates' }),
    { ...blk('shape', 'deco', 500, 420, 80, 80, {}), emphasis: 'pulse' },
    blk('text', 'words', 620, 420, 260, 60, { html: '<p>Read me</p>' })
  );
  s0.triggers = [
    ...s0.triggers,
    { id: 'tAid', event: 'onClick', sourceBlockId: 'getAid', conditions: [], actions: [{ type: 'openFile', resourceId: 'rAid' }] },
    { id: 'tZip', event: 'onClick', sourceBlockId: 'getZip', conditions: [], actions: [{ type: 'openFile', resourceId: 'rZip' }] },
    { id: 'tKey', event: 'onKeyPress', key: 'k', conditions: [], actions: [{ type: 'executeJs', code: 'document.title = "key ran";' }] },
    { id: 'tLog', event: 'onSlideLoad', conditions: [], actions: [{ type: 'executeJs', code: 'console.log("loaded", 1 + 1); missingThing();' }] }
  ];
  p.resources = [{ id: 'rAid', title: 'Job aid.png', url: png }, { id: 'rZip', title: 'Templates.zip', url: zipUrl }];
  p.banks = [{ id: 'bk', name: 'Practice', slideIds: p.slides.slice(1, 5).map((s) => s.id), draw: 0, shuffle: false }];
  p.player = { ...p.player, accessibilityMenu: true, focusColor: '#ff00aa' };
});

// ---- the player: Open file, Accessibility menu, focus colour ----------------
{
  const page = await playerPage(browser, project);
  const ctx = page.context();
  const [tab] = await Promise.all([ctx.waitForEvent('page', { timeout: 4000 }).catch(() => null), page.locator('.player-block', { hasText: 'Job aid' }).first().click()]);
  check('Open file shows a packed picture in a new tab', Boolean(tab) && tab.url().startsWith('blob:'), tab?.url());
  if (tab) await tab.close();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 4000 }).catch(() => null), page.locator('.player-block', { hasText: 'Templates' }).first().click()]);
  eq('a file a browser cannot show downloads under its own name', dl?.suggestedFilename(), 'Templates.zip');

  const menuBtn = page.getByRole('button', { name: 'Accessibility settings' });
  eq('the Accessibility button is there', await menuBtn.count(), 1);
  await menuBtn.click();
  const panel = page.locator('#player-a11y-panel');
  eq('it opens a panel of four checkboxes and a text size choice', [await panel.locator('input[type="checkbox"]').count(), await panel.locator('select').count()], [4, 1]);
  eq('the panel has no axe violations', await axeViolations(page, '.player-a11y'), []);
  await page.locator('main.player-main').focus();
  await page.keyboard.press('k'); await page.waitForTimeout(200);
  eq('keyboard shortcuts work by default', await page.title(), 'key ran');
  await page.evaluate(() => { document.title = 'reset'; });
  await panel.getByLabel('Keyboard shortcuts').uncheck();
  await panel.getByLabel('Larger captions').check();
  await panel.getByLabel('Reduce motion').check();
  await page.locator('main.player-main').focus();
  await page.keyboard.press('k'); await page.waitForTimeout(200);
  eq('with shortcuts off the key trigger does not run', await page.title(), 'reset');
  await page.waitForTimeout(400);
  eq('Reduce motion stops a looping emphasis', await page.locator('[data-block-id="deco"] .block-fx').evaluate((el) => getComputedStyle(el).transform), 'none');
  const cls = await page.locator('.player').first().getAttribute('class');
  check('reduce motion and larger captions reach the player', /reduce-motion/.test(cls) && /big-captions/.test(cls), cls);
  eq('the choices are remembered', await page.evaluate(() => JSON.parse(localStorage.getItem('midline.a11y'))), { backgroundAudio: true, keyShortcuts: false, reduceMotion: true, bigCaptions: true, textSize: 1, textSpacing: false });
  const ring = await page.evaluate(() => {
    const b = document.querySelector('.player-block[tabindex]') ?? document.querySelector('.player-block');
    b.setAttribute('tabindex', '0'); b.focus({ focusVisible: true });
    return getComputedStyle(document.querySelector('.player')).getPropertyValue('--player-focus').trim();
  });
  eq('the focus colour is set on the player', ring, '#ff00aa');
  await ctx.close();
}

// ---- the editor ---------------------------------------------------------------
const ed = await editorPage(browser, { width: 1700, height: 1000 });
await ed.evaluate((p) => {
  window.__forgeStore.getState().setProject(p);
  window.__forgeStore.getState().select({ slideId: p.slides[0].id, blockId: 'words' });
}, project);
await ed.waitForTimeout(500);
const blockOf = (id) => ed.evaluate((id) => {
  for (const l of window.__forgeStore.getState().project.slides[0].layers) for (const b of l.blocks) if (b.id === id) return b;
  return null;
}, id);

// Screen reader toggle on timeline rows.
const wordsRow = ed.locator('.timeline-header-row').filter({ has: ed.locator('.tl-block-name', { hasText: /^words$/ }) }).first();
const readBtn = wordsRow.locator('.tl-acc-btn');
eq('a text block reads by default', [await readBtn.getAttribute('aria-pressed'), await readBtn.getAttribute('aria-label')], ['true', 'Hide from screen readers']);
await readBtn.click();
await ed.waitForTimeout(200);
eq('clicking hides it from screen readers', (await blockOf('words')).aria, 'exclude');
eq('and the button says so', await wordsRow.locator('.tl-acc-btn').getAttribute('aria-pressed'), 'false');
const decoBtn = ed.locator('.timeline-header-row').filter({ has: ed.locator('.tl-block-name', { hasText: /^deco$/ }) }).first().locator('.tl-acc-btn');
eq('a plain shape is hidden in Auto', await decoBtn.getAttribute('aria-label'), 'Read by screen readers');
await decoBtn.click();
await ed.waitForTimeout(200);
eq('clicking makes it read', (await blockOf('deco')).aria, 'include');

// Bank groups.
await ed.evaluate(() => window.__uiStore?.getState?.().setCourseSettings?.('banks'));
await ed.waitForTimeout(300);
await ed.getByRole('button', { name: '+ Add group' }).click();
await ed.getByRole('button', { name: '+ Add group' }).click();
const bankSlides = await ed.evaluate(() => window.__forgeStore.getState().project.banks[0].slideIds.map((id) => window.__forgeStore.getState().project.slides.find((s) => s.id === id).name));
await ed.getByLabel(`Group for ${bankSlides[0]}`).selectOption({ label: 'Group 1' });
await ed.getByLabel(`Group for ${bankSlides[1]}`).selectOption({ label: 'Group 1' });
await ed.getByLabel(`Group for ${bankSlides[2]}`).selectOption({ label: 'Group 2' });
await ed.getByLabel('Slides drawn from Group 1').fill('1');
await ed.waitForTimeout(200);
const groups = await ed.evaluate(() => window.__forgeStore.getState().project.banks[0].groups.map((g) => [g.name, g.slideIds.length, g.draw]));
eq('two groups, with their slides and draw', groups, [['Group 1', 2, 1], ['Group 2', 1, 0]]);
check('the bank says how many each learner gets', /Each learner gets 3 of 4/.test(await ed.locator('.bank-total').innerText()), await ed.locator('.bank-total').innerText());
eq('the banks section with groups has no axe violations', await axeViolations(ed, '.cs-banks'), []);
await ed.keyboard.press('Escape');
await ed.waitForTimeout(300);

// Template usage.
await ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  st.saveSlideAsTemplate(st.project.slides[1].id, 'Question layout');
  const tpl = window.__forgeStore.getState().project.templates[0];
  window.__forgeStore.getState().addSlideFromTemplate(tpl.id);
});
await ed.waitForTimeout(300);
const usage = ed.locator('.template-usage').first();
eq('the template says how many slides use it', await usage.innerText(), '2 slides');
check('and which ones', /^Used by 2\. .+, \d+\. Question layout$/.test(await usage.getAttribute('title')), await usage.getAttribute('title'));
await ed.evaluate(() => { const st = window.__forgeStore.getState(); st.deleteTemplate(st.project.templates[0].id); });
eq('deleting the template unlinks its slides', await ed.evaluate(() => window.__forgeStore.getState().project.slides.filter((s) => s.templateId).length), 0);

// Preview console.
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: window.__forgeStore.getState().project.slides[0].id, blockId: null }));
await ed.getByRole('button', { name: /Preview/ }).first().click();
await ed.waitForTimeout(500);
const fromStart = ed.locator('.menu button, .menu-item').first();
if (await fromStart.count()) await fromStart.click();
await ed.waitForSelector('.preview-overlay .player');
await ed.waitForTimeout(700);
const conBtn = ed.locator('.player-console-btn');
check('Preview shows a Console button with the error count', /Console\s*1/.test(await conBtn.innerText()), await conBtn.innerText());
const clash = await ed.evaluate(() => {
  const a = document.querySelector('.player-console-btn').getBoundingClientRect();
  return [...document.querySelectorAll('.player-why-btn, .player-inspector-btn, .player-info-tabs, .player-hamburger')].some((el) => {
    const b = el.getBoundingClientRect();
    return b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  });
});
check('the Console button is clear of the other Preview buttons', !clash);
await conBtn.click();
await ed.waitForTimeout(300);
const logText = await ed.locator('.player-console-log').innerText();
check('the load trigger\'s output and error are listed', /loaded 2/.test(logText) && /missingThing is not defined/.test(logText), logText);
const box = ed.getByLabel('Run JavaScript');
await box.fill('forge.getVariable("missing") === undefined ? 6 * 7 : 0');
await box.press('Enter');
await ed.waitForTimeout(200);
check('a typed line runs with forge in scope and shows its value', /\n?42\s*$/.test(await ed.locator('.player-console-log').innerText()), await ed.locator('.player-console-log').innerText());
await box.press('ArrowUp');
eq('Up brings back the last line', await box.inputValue(), 'forge.getVariable("missing") === undefined ? 6 * 7 : 0');
eq('the console has no axe violations', await axeViolations(ed, '.player-console'), []);
await ed.getByRole('button', { name: 'Clear' }).click();
check('Clear empties it', /Nothing yet/.test(await ed.locator('.player-console-log').innerText()));

await browser.close();
finish();
