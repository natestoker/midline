// Learner text size and spacing in the player's Accessibility menu: the text
// grows inside its box (which scrolls), spacing meets WCAG 1.4.12, the
// choices are remembered, and the panel passes axe.
import { check, eq, finish, launch, playerPage, axeViolations, demoProject, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const blk = (type, id, x, y, w, h, props = {}) => { const b = f.createBlock(type, x, y); return { ...b, id, name: id, w, h, props: { ...b.props, ...props } }; };
const long = '<p>' + 'Words that need room to grow. '.repeat(12) + '</p><p>Second paragraph.</p>';

const project = await demoProject((p) => {
  const s0 = p.slides[0];
  s0.layers[0].blocks.push(blk('text', 'words', 60, 380, 300, 90, { html: long }));
  p.player = { ...p.player, accessibilityMenu: true };
});

{
  const page = await playerPage(browser, project);
  const words = page.locator('[data-block-id="words"]');
  const before = await words.evaluate((el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
  await page.getByRole('button', { name: 'Accessibility settings' }).click();
  const panel = page.locator('#player-a11y-panel');
  const size = panel.getByLabel('Text size');
  eq('Text size starts at 100%', await size.inputValue(), '1');
  eq('the panel has no axe violations', await axeViolations(page, '.player-a11y'), []);
  await size.selectOption('1.5');
  await page.waitForTimeout(200);
  eq('the text is zoomed to 150%', await words.locator('.text-content').evaluate((el) => getComputedStyle(el).zoom), '1.5');
  const after = await words.evaluate((el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
  eq('the text box keeps its size on the slide', after, before);
  const scroll = await words.locator('.text-block').evaluate((el) => ({ oy: getComputedStyle(el).overflowY, over: el.scrollHeight > el.clientHeight }));
  check('the box scrolls to show the larger text', scroll.oy === 'auto' && scroll.over, JSON.stringify(scroll));

  await panel.getByLabel('More space in text').check();
  await page.waitForTimeout(200);
  const sp = await words.locator('.text-content p').first().evaluate((el) => {
    const c = getComputedStyle(el); const fs = parseFloat(c.fontSize);
    return { lh: +(parseFloat(c.lineHeight) / fs).toFixed(2), ls: +(parseFloat(c.letterSpacing) / fs).toFixed(2), ws: +(parseFloat(c.wordSpacing) / fs).toFixed(2), mb: +(parseFloat(c.marginBottom) / fs).toFixed(2) };
  });
  eq('spacing matches WCAG 1.4.12', sp, { lh: 1.5, ls: 0.12, ws: 0.16, mb: 2 });
  eq('the choices are remembered', await page.evaluate(() => { const a = JSON.parse(localStorage.getItem('midline.a11y')); return [a.textSize, a.textSpacing]; }), [1.5, true]);

  await page.reload();
  await page.waitForTimeout(800);
  const cls = await page.locator('.player').first().getAttribute('class');
  check('after a reload the player still uses them', /learner-text/.test(cls) && /learner-spacing/.test(cls), cls);
  await page.context().close();
}

// With the menu off, saved choices do nothing.
{
  const off = structuredClone(project); off.player.accessibilityMenu = false;
  const page = await playerPage(browser, off);
  await page.evaluate(() => localStorage.setItem('midline.a11y', JSON.stringify({ keyShortcuts: true, reduceMotion: false, bigCaptions: false, textSize: 2, textSpacing: true })));
  await page.reload(); await page.waitForTimeout(800);
  const cls = await page.locator('.player').first().getAttribute('class');
  check('without the menu, saved text choices are ignored', !/learner-text|learner-spacing/.test(cls), cls);
  await page.context().close();
}

await browser.close();
finish();
