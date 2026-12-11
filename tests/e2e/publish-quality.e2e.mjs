// Publish quality: every picture and audio file is compressed in the
// published copy, and the project keeps its originals.
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, axeViolations } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser, { width: 1500, height: 950 });

// A 2400 px noise picture, used on two objects.
await ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  const c = document.createElement('canvas'); c.width = 2400; c.height = 1800;
  const g = c.getContext('2d');
  const d = g.createImageData(c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i] = Math.random() * 255; d.data[i + 1] = Math.random() * 255; d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  const src = c.toDataURL('image/png');
  const p = structuredClone(st.project);
  const base = p.slides[0].layers[0];
  for (const id of ['picA', 'picB']) base.blocks.push({ id, type: 'image', name: id, x: 40, y: 40, w: 200, h: 150, props: { src, alt: 'Noise' } });
  st.setProject(p);
});
const srcLength = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.id === 'picA').props.src.length);
const original = await srcLength();

await ed.locator('button:has-text("Publish")').first().click();
await ed.waitForTimeout(800);
const quality = ed.getByLabel('Media quality');
eq('publishing as authored is the default', await quality.inputValue(), '');
await quality.selectOption('small');
eq('the level is saved with the course', await ed.evaluate(() => window.__forgeStore.getState().project.publishQuality), 'small');
check('the help says what the level does', /1280 pixels/.test(await ed.locator('.pd-card', { hasText: 'Media quality' }).innerText()));
eq('the publish dialog has no axe violations', await axeViolations(ed, '.pd-overlay'), []);

const publish = async () => {
  const [download] = await Promise.all([ed.waitForEvent('download', { timeout: 120000 }), ed.locator('.pd-publish').click()]);
  return readFileSync(await download.path(), 'utf8');
};
const small = await publish();
check('the status says what was saved', /Media compressed from/.test(await ed.locator('.pd-overlay').innerText()));
check('the published file is smaller than the picture alone was', small.length < original, `${small.length} vs ${original}`);
eq('the project keeps its original', await srcLength(), original);

await quality.selectOption('');
eq('As authored removes the setting', await ed.evaluate(() => window.__forgeStore.getState().project.publishQuality ?? null), null);
const full = await publish();
check('published as authored it is much bigger', full.length > small.length * 2, `${full.length} vs ${small.length}`);

await browser.close();
finish();
