// Course settings > Theme > Fonts: a heading and body font for every text box
// that has no font of its own, in the editor, the player and .story export.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, demoProject, axeViolations } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);

// Put a heading and a plain paragraph on the first slide, no font set.
await ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  st.mutate((p) => {
    const s = p.slides[0];
    s.layers[0].blocks.push({ id: 'tf_text', type: 'text', name: 'Theme font text', x: 40, y: 40, w: 500, h: 160, props: { html: '<h2>Big idea</h2><p>Plain words</p>', fontSize: 18 } });
  });
  st.select({ slideId: st.project.slides[0].id, blockIds: [] });
});

await ed.getByRole('button', { name: 'Course', exact: true }).click();
await ed.waitForSelector('.cs-root');
const heading = ed.getByLabel('Heading font');
const body = ed.getByLabel('Body font');
check('the Theme section has a heading font picker', await heading.isVisible());
await heading.selectOption('Merriweather');
await body.selectOption('Lato');
eq('axe: Theme section with fonts', await axeViolations(ed, '.cs-root'), []);
const theme = await ed.evaluate(() => window.__forgeStore.getState().project.theme);
eq('the theme keeps both fonts', theme.fonts, { heading: 'Merriweather', body: 'Lato' });
const fonts = await ed.evaluate(() => window.__forgeStore.getState().project.fonts ?? []);
check('the fonts are listed for publishing', fonts.includes('Merriweather') && fonts.includes('Lato'), fonts);
// Changing the accent must not drop the fonts.
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.theme = { ...p.theme, accent: '#5b8def' }; }));
await ed.keyboard.press('Escape');
await ed.waitForTimeout(300);

const fam = (sel) => ed.locator(sel).first().evaluate((el) => getComputedStyle(el).fontFamily);
check('editor: the paragraph uses the body font', (await fam('.stage [data-block-id="tf_text"] p')).includes('Lato'), await fam('.stage [data-block-id="tf_text"] p'));
check('editor: the heading uses the heading font', (await fam('.stage [data-block-id="tf_text"] h2')).includes('Merriweather'), await fam('.stage [data-block-id="tf_text"] h2'));

// A text box with its own font keeps it.
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { const b = p.slides[0].layers[0].blocks.find((x) => x.id === 'tf_text'); b.props.fontFamily = 'Roboto'; }));
await ed.waitForTimeout(200);
check('editor: a text box with its own font keeps it', (await fam('.stage [data-block-id="tf_text"] h2')).includes('Roboto'), await fam('.stage [data-block-id="tf_text"] h2'));
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { const b = p.slides[0].layers[0].blocks.find((x) => x.id === 'tf_text'); delete b.props.fontFamily; }));

// Save as Storyline: plain text carries the body font.
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const zip = await JSZip.loadAsync(readFileSync(await download.path()));
let xml = '';
for (const name of Object.keys(zip.files)) if (/^story\/slides\/slide[^/]*\.xml$/.test(name)) xml += await zip.file(name).async('string');
// Storyline's theme font references: +minor for body text, +major for
// headings, with the fonts themselves in the masters.
check('.story: plain text is written in the body font', /FontFamily=(&quot;|&amp;quot;|")\+minor/.test(xml));
check('.story: a heading is written in the heading font', /FontFamily=(&quot;|&amp;quot;|")\+major/.test(xml));
const master = (await zip.file('story/slideMasters/slideMaster.xml').async('string'));
check('.story: the masters carry the theme fonts', /<fonts [^>]*major="Merriweather" minor="Lato"/.test(master), /<fonts[^>]*>/.exec(master)?.[0]);

// Player.
const project = await demoProject((p) => {
  p.theme = { accent: '#3ddc97', fonts: { heading: 'Merriweather', body: 'Lato' } };
  p.slides[0].layers[0].blocks.push({ id: 'tf_text', type: 'text', name: 'Theme font text', x: 40, y: 40, w: 500, h: 160, props: { html: '<h2>Big idea</h2><p>Plain words</p>', fontSize: 18 } });
});
const pl = await playerPage(browser, project);
const pfam = (sel) => pl.locator(sel).first().evaluate((el) => getComputedStyle(el).fontFamily);
check('player: the paragraph uses the body font', (await pfam('[data-block-id="tf_text"] p')).includes('Lato'), await pfam('[data-block-id="tf_text"] p'));
check('player: the heading uses the heading font', (await pfam('[data-block-id="tf_text"] h2')).includes('Merriweather'), await pfam('[data-block-id="tf_text"] h2'));

await browser.close();
finish();
