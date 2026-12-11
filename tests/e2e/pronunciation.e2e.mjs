// Pronunciation: Course settings > Pronunciation, and the respellings the
// voice reads when narration is generated. The voice model is not
// downloaded here: a stand-in (window.__midlineTts) records what it was
// asked to say and returns a short tone.
import { check, eq, finish, launch, editorPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const ed = await editorPage(browser);
await ed.evaluate(() => {
  window.__ttsSaid = [];
  window.__midlineTts = {
    generate: async (text) => {
      window.__ttsSaid.push(text);
      const audio = new Float32Array(2400);
      for (let i = 0; i < audio.length; i++) audio[i] = Math.sin(i / 5) * 0.3;
      return { audio, sampling_rate: 24000 };
    }
  };
});
const p = f.createDemoProject();
p.slides = [p.slides[0]];
p.slides[0].notes = 'Publish it to SCORM. Ask Nguyen about SQL Server.';
await ed.evaluate((proj) => { const st = window.__forgeStore.getState(); st.setProject(proj); st.select({ slideId: proj.slides[0].id }); }, p);
await ed.waitForTimeout(300);

// Course settings > Pronunciation.
await ed.keyboard.press('Control+k');
await ed.keyboard.type('pronunciation');
await ed.keyboard.press('Enter');
const dlg = ed.getByRole('dialog', { name: 'Course settings' });
await dlg.waitFor();
check('an empty page explains what it is for', await dlg.getByText('No pronunciations yet').isVisible());
eq('the empty page passes axe', await axeViolations(ed, '.cs-root'), []);
await dlg.getByRole('button', { name: 'Add a word' }).click();
await dlg.getByLabel('Word 1', { exact: true }).fill('SCORM');
await dlg.getByLabel('Word 1 sounds like').fill('skorm');
await dlg.getByRole('button', { name: 'Add a word' }).click();
await dlg.getByLabel('Word 2', { exact: true }).fill('Nguyen');
await dlg.getByLabel('Word 2 sounds like').fill('win');
await dlg.getByLabel('Word 2 sounds like').blur();
eq('the words are saved on the course', await ed.evaluate(() => window.__forgeStore.getState().project.pronunciations.map((x) => [x.word, x.sayAs])), [['SCORM', 'skorm'], ['Nguyen', 'win']]);
eq('the nav shows how many', (await dlg.locator('.cs-nav-item', { hasText: 'Pronunciation' }).locator('.cs-count').textContent()).trim(), '2');
await dlg.getByRole('button', { name: 'Hear Nguyen' }).click();
await ed.waitForTimeout(600);
check('Hear it speaks the respelling', (await ed.evaluate(() => window.__ttsSaid.slice(-1)[0])) === 'win');
check('and plays it', await dlg.getByLabel('How Nguyen sounds').isVisible());
eq('the filled page passes axe', await axeViolations(ed, '.cs-root'), []);
await dlg.getByRole('button', { name: 'Done' }).click();

// Generating narration reads the respellings; the captions keep the words.
await ed.evaluate(() => { window.__ttsSaid = []; });
await ed.locator('button', { hasText: 'Narration' }).first().click();
const modal = ed.getByRole('dialog', { name: /^Narration/ });
await modal.waitFor();
check('the narration panel says how many pronunciations apply', await modal.getByText('2 pronunciations applied.').isVisible());
await modal.getByRole('button', { name: 'Bake narration' }).click();
await modal.locator('.bake-result audio').waitFor({ timeout: 15000 });
eq('the voice is given the respelled text', await ed.evaluate(() => window.__ttsSaid), ['Publish it to skorm.', 'Ask win about SQL Server.']);
await modal.getByRole('button', { name: 'Set as narration' }).click();
await ed.waitForTimeout(400);
const vtt = await ed.evaluate(() => { const s = window.__forgeStore.getState().project.slides[0]; const a = s.layers.flatMap((l) => l.blocks).find((b) => b.type === 'audio'); return a?.props.captionsVtt ?? s.timeline?.captionsVtt ?? ''; });
check('the captions keep the real words', vtt.includes('Publish it to SCORM.') && vtt.includes('Ask Nguyen about SQL Server.'), vtt);

await finish(browser);
