// Save as Storyline draws an SVG picture (a character) at twice its shown
// size. An SVG with only a viewBox loads tiny (106 x 150 for 850 x 1200), and
// was saved that small, so it came out blurry in Storyline.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
await ed.evaluate(() => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 850 1200"><rect width="850" height="1200" fill="#c04"/><circle cx="425" cy="400" r="200" fill="#fff"/></svg>';
  window.__forgeStore.getState().addBlock('image', (b) => { b.props.src = 'data:image/svg+xml;base64,' + btoa(svg); b.props.alt = 'A character'; b.name = 'Character'; b.w = 300; b.h = 424; });
});
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const zip = await JSZip.loadAsync(readFileSync(await download.path()));
const sizes = [];
for (const f of Object.keys(zip.files).filter((f) => /^story\/media\/.*\.png$/.test(f))) {
  const b = await zip.file(f).async('uint8array');
  sizes.push([(b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19], (b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]]);
}
const big = sizes.find(([w, h]) => Math.abs(w / h - 850 / 1200) < 0.02 && w >= 590);
check('the SVG picture is saved at twice its shown size, keeping its shape', Boolean(big), JSON.stringify(sizes));
await browser.close();
finish();
