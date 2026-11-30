// The issues pill in the toolbar and the plain-sentence line on a trigger.
import { check, eq, finish, launch, editorPage, axeViolations } from './harness.mjs';

const browser = await launch();
for (const theme of ['dark', 'light']) {
  const page = await editorPage(browser, { width: 1500, height: 900 }, theme);
  eq(`[${theme}] a clean course shows no pill`, await page.locator('.issues-pill').count(), 0);
  eq(`[${theme}] the save status reads in words`, (await page.locator('.save-state').innerText()).trim(), 'All changes saved');

  // A trigger whose source and layer are gone, and an image with no alt text.
  await page.evaluate(() => {
    window.__forgeStore.getState().mutate((p) => {
      p.slides[0].triggers.push({ id: 'tx', event: 'onClick', sourceBlockId: 'gone', conditions: [], actions: [{ type: 'showLayer', layerId: 'nope' }] });
      p.slides[0].layers[0].blocks.push({ id: 'blk_img1', type: 'image', x: 900, y: 500, w: 200, h: 120, props: { src: '', alt: '' } });
    });
  });
  await page.waitForTimeout(700);
  eq(`[${theme}] the pill counts both`, (await page.locator('.issues-pill').innerText()).trim(), '2 issues');
  check(`[${theme}] an error makes the pill red`, await page.locator('.issues-pill.err').count() === 1);
  await page.locator('.issues-pill').click();
  eq(`[${theme}] the list has a row each`, await page.locator('.issues-item').count(), 2);
  eq(`[${theme}] axe: issues list`, await axeViolations(page, '.issues'), []);

  // Mark as decorative fixes the image in one click and keeps the list open.
  await page.locator('.issues-item', { hasText: 'alt text' }).getByRole('button', { name: 'Mark as decorative' }).click();
  await page.waitForTimeout(500);
  eq(`[${theme}] the image is left out for screen readers`, await page.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.id === 'blk_img1').aria), 'exclude');
  eq(`[${theme}] one issue is left`, (await page.locator('.issues-pill').innerText()).trim(), '1 issue');

  // Open trigger jumps to the Triggers panel with the trigger open.
  if (!(await page.locator('.issues-pop').count())) await page.locator('.issues-pill').click();
  await page.locator('.issues-item').getByRole('button', { name: 'Open trigger' }).click();
  await page.waitForTimeout(500);
  eq(`[${theme}] the popover closed`, await page.locator('.issues-pop').count(), 0);
  const sentence = page.locator('.tp-sentence.err');
  eq(`[${theme}] the broken trigger's sentence is shown as an error`, await sentence.count(), 1);
  const text = (await sentence.innerText()).replace(/\s+/g, ' ');
  check(`[${theme}] it reads as a sentence with the reason under it`, text.startsWith('Show layer (deleted layer) when (deleted block) is clicked.') && text.includes('deleted'), text);
  eq(`[${theme}] axe: Triggers panel with a broken trigger`, await axeViolations(page, '.tp-root'), []);

  // A healthy trigger: the sentence follows edits.
  await page.evaluate(() => { window.__forgeStore.getState().mutate((p) => { p.slides[0].triggers = p.slides[0].triggers.filter((t) => t.id !== 'tx'); }); });
  await page.waitForTimeout(500);
  eq(`[${theme}] fixing it clears the pill`, await page.locator('.issues-pill').count(), 0);
  await page.locator('.tp-summary').first().click();
  await page.waitForTimeout(300);
  const ok = (await page.locator('.tp-sentence').first().innerText()).trim();
  check(`[${theme}] a healthy trigger reads as a plain sentence`, /^[A-Z].+ when .+\.$/.test(ok) && !ok.includes('→'), ok);
  await page.context().close();
}
await browser.close();
finish();
