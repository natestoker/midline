// The slide transitions added in 0.2.72: each one plays when the slide
// changes and leaves nothing behind on the stage.
import { check, eq, finish, launch, editorPage, playerPage, demoProject } from './harness.mjs';

const browser = await launch();
const NEW = ['wipeDown', 'splitHorizontal', 'splitVertical', 'blinds', 'clock', 'box', 'diamond', 'cover', 'newsflash'];

// The pickers list them.
const ed = await editorPage(browser, { width: 1500, height: 950 });
await ed.getByRole('button', { name: 'Course', exact: true }).click();
await ed.locator('.cs-nav button', { hasText: 'Theme' }).click().catch(() => {});
await ed.waitForTimeout(300);
const options = await ed.getByLabel('Default slide transition').locator('option').evaluateAll((els) => els.map((o) => o.value));
eq('26 choices with None', options.length, 26);
check('every new transition is in the list', NEW.every((k) => options.includes(k)), options.join(','));
await ed.context().close();

for (const kind of NEW) {
  const page = await playerPage(browser, await demoProject((p) => { p.slideTransition = kind; }));
  await page.waitForTimeout(400);
  const name = () => page.locator('.player-main').getAttribute('aria-label');
  const first = await name();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Part way through, something on the stage is being animated.
  await page.waitForTimeout(150);
  const mid = await page.locator('.player-stage').evaluate((el) => {
    let n = el;
    while (n && n !== document.body) {
      const s = n.style;
      if (s.clipPath || s.maskImage || s.transform || s.opacity) return true;
      n = n.parentElement;
    }
    return [...el.querySelectorAll('*')].some((c) => c.style.clipPath || c.style.maskImage || c.style.transform);
  });
  check(`${kind}: it is animating part way through`, mid);
  await page.waitForTimeout(1100);
  check(`${kind}: the next slide is showing`, (await name()) !== first);
  const left = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('.player-stage, .player-stage *, .player-stage-area, .player-main')) {
      const s = el.style;
      if (s.clipPath || s.maskImage || s.getPropertyValue('-webkit-mask-image')) out.push(el.className + ':' + (s.clipPath || s.maskImage));
    }
    return out;
  });
  eq(`${kind}: no clip or mask is left on the stage`, left, []);
  const box = await page.locator('.player-stage').boundingBox();
  const area = await page.locator('.player-stage-area').boundingBox();
  check(`${kind}: the stage is back in place`, box && area && box.x >= area.x - 1 && box.x + box.width <= area.x + area.width + 1, JSON.stringify([box, area]));
  await page.context().close();
}

await browser.close();
finish();
