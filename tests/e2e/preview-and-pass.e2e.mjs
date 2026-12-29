// Preview in one click, and Midline asks whether passing the questions
// completes the course: once when the first one goes in, again in Publish.
import { axeViolations, check, demoProject, editorPage, eq, finish, launch } from './harness.mjs';

const browser = await launch();
const demo = await demoProject();
const blank = await demoProject((p) => {
  p.slides = p.slides.slice(0, 2); delete p.completion; p.id = 'fresh';
  for (const s of p.slides) { s.triggers = []; s.layers = [{ ...s.layers[0], blocks: [] }]; delete s.timeline; delete s.question; }
});
for (const theme of ['dark', 'light']) {
  const page = await editorPage(browser, undefined, theme);
  const load = (p) => page.evaluate((x) => { const s = window.__forgeStore.getState(); s.setProject(x); s.select({ slideId: x.slides[1].id }); }, p);
  const done = () => page.evaluate(() => window.__forgeStore.getState().project.completion ?? null);

  // One click plays from this slide; the arrow has the rest.
  await load(demo);
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.locator('.preview-overlay').waitFor();
  check(`${theme}: Preview starts on the slide you are on`, await page.locator('.preview-overlay').getByText(demo.slides[1].name).first().isVisible());
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Preview options' }).click();
  eq(`${theme}: axe on the Preview buttons and menu`, await axeViolations(page, '.split-btn'), []);
  await page.locator('.menu-item', { hasText: 'Preview from the start' }).click();
  await page.locator('.preview-overlay').getByText(demo.slides[0].name).first().waitFor();
  await page.keyboard.press('Escape');

  // Opening a course does not ask; adding a first question does.
  await load(blank);
  await page.waitForTimeout(300);
  eq(`${theme}: opening a course does not ask`, await page.locator('.toast', { hasText: 'have to pass' }).count(), 0);
  const quiz = page.locator('.ribbon-body').getByRole('button', { name: 'Quiz', exact: true });
  await page.locator('.ribbon-tab', { hasText: 'Insert' }).click();
  await quiz.click();
  const ask = page.locator('.toast', { hasText: 'have to pass' });
  await ask.waitFor();
  eq(`${theme}: axe on the question`, await axeViolations(page, '.toast'), []);
  if (theme === 'dark') {
    await ask.getByRole('button', { name: 'Yes, 80%' }).click();
    eq('yes makes passing part of completing', await done(), { mode: 'viewedAndPassed', autoScore: true, passingScore: 80, passAsked: true });
    await page.keyboard.press('Control+z');
    eq('and one undo takes it back', await done(), null);
  }

  // Passed over: Publish asks, for a course that reports to an LMS.
  await page.getByRole('button', { name: 'Publish', exact: true }).first().click();
  await page.locator('.pd-target-name', { hasText: 'SCORM 1.2' }).first().click();
  await page.locator('.pd-ask').waitFor();
  eq(`${theme}: asked in one place at a time`, await ask.count(), 0);
  eq(`${theme}: axe on the question in Publish`, await axeViolations(page, '.pd-ask'), []);
  await page.locator('.pd-ask').getByRole('button', { name: /^No/ }).click();
  eq(`${theme}: no keeps the rule and is not asked again`, [await done(), await page.locator('.pd-ask').count()], [{ mode: 'allSlides', passAsked: true }, 0]);
  await page.context().close();
}
await browser.close();
finish();
