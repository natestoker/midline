// Midline asks in its own windows, never the browser's, and does what undo
// can bring back without asking. The File menu is grouped.
import { axeViolations, check, demoProject, editorPage, eq, finish, launch } from './harness.mjs';

const browser = await launch();
const project = await demoProject();
const slide = project.slides.find((s) => s.timeline), words = slide.layers[0].blocks.find((b) => b.type === 'text');
for (const theme of ['dark', 'light']) {
  const ed = await editorPage(browser, undefined, theme);
  ed.on('dialog', (d) => { check('no browser box', false, d.message()); void d.dismiss(); });
  const now = () => ed.evaluate(() => window.__forgeStore.getState().project);
  const cues = async () => ((await now()).slides.find((s) => s.id === slide.id).timeline.cues ?? []).map((c) => c.name);
  await ed.evaluate(([p, s, l, b]) => { const st = window.__forgeStore.getState(); st.setProject(p); st.select({ slideId: s, layerId: l, blockId: b, blockIds: [] }); }, [project, slide.id, slide.layers[0].id, words.id]);

  // The menus.
  await ed.getByRole('button', { name: /^File/ }).click();
  eq(`${theme}: File is in four parts`, await ed.locator('.menu-head').allInnerTexts(), ['Courses', 'Save', 'Open or import', 'Take it elsewhere']);
  eq(`${theme}: axe on the File menu`, await axeViolations(ed, '.toolbar .menu'), []);
  const box = await ed.locator('.toolbar .menu').boundingBox();
  check(`${theme}: and fits a laptop screen`, box.y + box.height < 720, JSON.stringify(box));
  await ed.keyboard.press('Escape');
  await ed.getByRole('button', { name: 'Change the whole course' }).click();
  eq(`${theme}: what changes the whole course`, (await ed.locator('.toolbar .menu-item').allInnerTexts()).map((t) => t.trim()), ['Find and replace', 'Spelling', 'Replace fonts', 'Question settings', 'Languages and translation']);
  await ed.keyboard.press('Escape');

  // A name.
  await ed.evaluate((b) => window.__forgeStore.getState().select({ blockId: b, blockIds: [] }), words.id);
  await ed.getByRole('button', { name: /Save this look as a style/ }).click();
  const ask = ed.getByRole('dialog', { name: 'Save a text style' });
  await ask.waitFor();
  eq(`${theme}: axe on the question`, await axeViolations(ed, '.modal-content'), []);
  eq(`${theme}: the name is ready to type over`, await ed.evaluate(() => { const i = document.activeElement; return [i.tagName, i.selectionStart, i.selectionEnd === i.value.length && i.value.length > 0]; }), ['INPUT', 0, true]);
  await ed.keyboard.type('My style'); await ed.keyboard.press('Escape');
  eq(`${theme}: Escape saves nothing`, [(await now()).textStyles?.length ?? 0, await ask.count()], [0, 0]);
  await ed.getByRole('button', { name: /Save this look as a style/ }).click();
  await ed.keyboard.type('My style'); await ed.keyboard.press('Enter');
  await ask.waitFor({ state: 'detached' });
  eq(`${theme}: Enter saves it`, (await now()).textStyles.map((s) => s.name), ['My style']);

  // Cues are named on the timeline; deleting one can be undone.
  const before = await cues();
  const flag = ed.locator('.timeline-cue-flag').first();
  await flag.dblclick();
  const name = ed.getByRole('textbox', { name: 'Cue name' });
  await name.fill('Point here'); await name.press('Enter');
  eq(`${theme}: a cue is renamed in place`, (await cues())[0], 'Point here');
  await flag.click({ button: 'right' });
  eq(`${theme}: and deleted without a question`, (await cues()).length, before.length - 1);
  await ed.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  eq(`${theme}: Undo brings it back`, (await cues()).length, before.length);

  // A link is typed under the text toolbar.
  if (theme === 'dark') {
    await ed.locator(`.canvas-area [data-block-id="${words.id}"]`).first().dblclick();
    await ed.keyboard.press('Control+a');
    await ed.getByRole('button', { name: 'Link', exact: true }).click();
    const field = ed.getByRole('textbox', { name: 'Web page or email address' });
    await field.waitFor();
    eq('axe on the link field', await axeViolations(ed, '.rte-link'), []);
    await field.fill('example.com/help');
    await ed.getByRole('button', { name: 'Add link' }).click();
    await ed.getByRole('button', { name: 'Link', exact: true }).click();
    check('the link is there to change', /example\.com\/help/.test(await field.inputValue()));
    await ed.getByRole('button', { name: 'Remove link' }).click();
    check('and to remove', await ed.locator('.text-block.editing a').count() === 0);
  }
  await ed.context().close();
}
await browser.close();
finish();
