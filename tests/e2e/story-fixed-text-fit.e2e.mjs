// Save as Storyline: text in a shape that keeps its size (here a flashcard's
// back) is made small enough to fit the shape, as Storyline would let it spill
// out. Each back is measured at the size written in the file, in Segoe UI,
// against the card's own box.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { check, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
ed.on('dialog', (d) => d.accept());
await ed.getByRole('button', { name: /^File/ }).click();
await ed.locator('.menu-item', { hasText: 'Sample courses' }).click();
await ed.locator('.samples-card', { hasText: 'Galactic Pizza' }).click();
await ed.waitForTimeout(400);
// One back three times as long as the demo's, so it has to be made smaller.
const LONG = 'Neptune is the windiest planet we know of, with gusts over 2,000 km/h, and it takes about 165 Earth years to go once around the Sun.';
const backs = await ed.evaluate((LONG) => {
  const st = window.__forgeStore.getState();
  const p = structuredClone(st.project);
  const fc = p.slides.flatMap((s) => s.layers[0].blocks).find((b) => b.type === 'flashcards');
  fc.props.cards[7].back = LONG;
  st.setProject(p);
  return fc.props.cards.map((c) => c.back);
}, LONG);

await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
let xml = '';
for (const name of Object.keys(zip.files).filter((n) => /^story\/slides\/slide\d+\.xml$/.test(n))) {
  const x = await zip.file(name).async('string');
  if (x.includes('thick clouds trap')) xml = x;
}
check('the flashcard slide is in the file', !!xml);
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const doc = unesc(unesc(xml));
const loc = [...xml.matchAll(/typeName="Card 1"[\s\S]*?<loc l="([\d.]+)" t="([\d.]+)" r="([\d.]+)" b="([\d.]+)"/g)][0];
const w = Number(loc[3]) - Number(loc[1]), h = Number(loc[4]) - Number(loc[2]);
check('cards are their Midline size', w > 200 && h > 60, `${w} x ${h}`);

const written = backs.map((t) => {
  const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = doc.match(new RegExp(`Span Text="${esc}"><Style FontFamily="([^"]+)" FontSize="([\\d.]+)"`));
  return m ? { text: t, px: Number(m[2]) / 0.5625 } : { text: t, px: 0 };
});
check('every back is written with a font size', written.every((x) => x.px > 0), JSON.stringify(written));
check('no back is shrunk to an unreadable size', written.every((x) => x.px >= 10), JSON.stringify(written));
const heights = await ed.evaluate(({ written, w }) => written.map((x) => {
  const d = document.createElement('div');
  d.style.cssText = `position:absolute;left:-9999px;width:${w - 20}px;font:400 ${x.px}px/1.33 "Segoe UI", sans-serif;overflow-wrap:break-word`;
  d.textContent = x.text;
  document.body.appendChild(d);
  const r = d.getBoundingClientRect().height;
  d.remove();
  return r;
}), { written, w });
const tooTall = written.filter((x, i) => heights[i] > h - 12).map((x, i) => `${x.text.slice(0, 20)}... ${Math.round(heights[i])}px`);
check('every back fits inside its card', tooTall.length === 0, `card ${h}px tall: ${tooTall.join('; ')}`);
check('the long back was made smaller to fit', written[7].px < 16, JSON.stringify(written[7]));
check('the short backs keep their size', written.slice(0, 7).every((x) => x.px === 16), JSON.stringify(written.slice(0, 7).map((x) => x.px)));
await browser.close();
finish();
