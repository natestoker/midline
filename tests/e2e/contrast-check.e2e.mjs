// Low-contrast text in the issues list: the row, Show, and fixing it.
import { check, eq, finish, launch, editorPage, axeViolations } from './harness.mjs';

const browser = await launch();
for (const theme of ['dark', 'light']) {
  const page = await editorPage(browser, { width: 1500, height: 900 }, theme);
  eq(`[${theme}] the demo course has no issues`, await page.locator('.issues-pill').count(), 0);
  await page.evaluate(() => {
    window.__forgeStore.getState().mutate((p) => {
      p.slides[1].layers[0].blocks.push({ id: 'faint', type: 'text', name: 'Faint note', x: 60, y: 420, w: 400, h: 50, props: { html: '<p>Hard to read</p>', fontSize: 16, align: 'left', color: '#c8c8c8' } });
    });
  });
  await page.waitForTimeout(700);
  eq(`[${theme}] the pill counts it`, (await page.locator('.issues-pill').innerText()).trim(), '1 issue');
  await page.locator('.issues-pill').click();
  check(`[${theme}] the row says the text is hard to read`, (await page.locator('.issues-title').first().innerText()).includes('hard to read'));
  eq(`[${theme}] the object row names the slide, text and ratio`, await page.locator('.issues-sub-name').allInnerTexts(), ['Slide 2 · Faint note (1.7:1, needs 4.5:1)']);
  eq(`[${theme}] no alt text box on a text row`, await page.locator('.issues-sub-item input').count(), 0);
  eq(`[${theme}] axe: issues list`, await axeViolations(page, '.issues'), []);
  await page.locator('.issues-sub-item').getByRole('button', { name: /Show Slide 2/ }).click();
  await page.waitForTimeout(250);
  eq(`[${theme}] Show selects the text on its slide`, await page.evaluate(() => { const s = window.__forgeStore.getState(); return [s.project.slides.findIndex((x) => x.id === s.selection.slideId), s.selection.blockId]; }), [1, 'faint']);
  await page.evaluate(() => {
    window.__forgeStore.getState().mutate((p) => { p.slides[1].layers[0].blocks.find((b) => b.id === 'faint').props.color = '#333333'; });
  });
  await page.waitForTimeout(700);
  eq(`[${theme}] darker text clears it`, await page.locator('.issues-pill').count(), 0);
  await page.context().close();
}
await browser.close();
finish();
