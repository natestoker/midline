// The editor's parts have names, F6 moves between them, and a slide with no
// timeline shows its speaker notes in the space under it.
import { axeViolations, check, demoProject, editorPage, eq, finish, launch } from './harness.mjs';

const browser = await launch();
const project = await demoProject();
const bare = project.slides.find((s) => !s.timeline && !s.layers.some((l) => l.timeline)), timed = project.slides.find((s) => s.timeline);
for (const theme of ['dark', 'light']) {
  const ed = await editorPage(browser, undefined, theme);
  const go = (id) => ed.evaluate((s) => window.__forgeStore.getState().select({ slideId: s, blockId: null, blockIds: [] }), id);
  await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
  await go(timed.id);

  // Names a screen reader can list.
  for (const [role, name] of [['banner', 'Top bar'], ['region', 'Ribbon'], ['complementary', 'Slides and layers'], ['main', 'Slide'], ['region', 'Timeline'], ['complementary', 'Settings'], ['contentinfo', 'Status bar']]) {
    eq(`${theme}: ${name}`, await ed.getByRole(role, { name, exact: true }).count(), 1);
  }

  // F6 goes round them, and back.
  const at = () => ed.evaluate(() => document.activeElement.closest('[data-part]')?.dataset.part ?? '');
  const walk = async (key, n) => { const seen = []; for (let i = 0; i < n; i++) { await ed.keyboard.press(key); seen.push(await at()); } return seen; };
  await ed.evaluate(() => document.activeElement?.blur());
  eq(`${theme}: F6 in page order, then round again`, await walk('F6', 8), ['top', 'ribbon', 'slides', 'slide', 'timeline', 'settings', 'status', 'top']);
  eq(`${theme}: Shift+F6 goes back`, await walk('Shift+F6', 3), ['status', 'settings', 'timeline']);
  await ed.keyboard.press('Shift+F6');
  check(`${theme}: on the slide it is the stage`, await ed.evaluate(() => document.activeElement.classList.contains('stage')));
  await ed.keyboard.press('Shift+F6');
  await ed.keyboard.press('Tab');
  eq(`${theme}: Tab goes on inside the part`, await at(), 'slides');

  // Notes under a slide with no timeline, and the slide keeps its size.
  const height = () => ed.locator('.canvas-wrap').evaluate((e) => e.getBoundingClientRect().height);
  const before = await height();
  await go(bare.id);
  const notes = ed.getByRole('textbox', { name: 'Speaker notes under the slide' });
  await notes.fill('Say hello first.');
  eq(`${theme}: the notes are the slide's`, await ed.evaluate((id) => window.__forgeStore.getState().project.slides.find((s) => s.id === id).notes, bare.id), 'Say hello first.');
  eq(`${theme}: and the same as in the settings`, await ed.getByRole('textbox', { name: 'Speaker notes', exact: true }).inputValue(), 'Say hello first.');
  eq(`${theme}: the slide keeps its size`, await height(), before);
  const box = await notes.boundingBox(), panel = await ed.locator('.timeline-panel').boundingBox();
  check(`${theme}: the notes fill the space and stay in it`, box.height > 80 && box.y + box.height <= panel.y + panel.height, JSON.stringify([box, panel]));
  eq(`${theme}: axe`, await axeViolations(ed, '.timeline-panel'), []);
  await go(timed.id);
  eq(`${theme}: a timeline takes the space back`, await notes.count(), 0);

  // Not behind a dialog.
  await ed.keyboard.press('Shift+?');
  await ed.getByRole('dialog', { name: 'Keyboard shortcuts' }).waitFor();
  await ed.keyboard.press('F6');
  check(`${theme}: F6 stays in an open dialog`, await ed.evaluate(() => !!document.activeElement.closest('[role="dialog"]')));
  await ed.context().close();
}
await browser.close();
finish();
