// Theme colors like Storyline's: the color menu in every color field offers
// the twelve theme colors and their tints and shades as references, Course
// settings edits the theme (with presets), objects that use a theme color
// follow it in the editor and the player, and .story files carry the theme
// and the references both ways. Made-up content only.
import JSZip from 'jszip';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { axeViolations, check, eq, finish, launch, editorPage, playerPage, demoProject } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);
const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
// Does the block draw this color anywhere (an SVG fill, a background, a text color)?
const draws = async (page, id, hex) => page.locator(`[data-block-id="${id}"]`).first().evaluate((el, [h, r]) => {
  const html = el.outerHTML.toLowerCase();
  if (html.includes(h.toLowerCase()) || html.includes(r)) return true;
  return [el, ...el.querySelectorAll('*')].some((n) => { const cs = getComputedStyle(n); return cs.backgroundColor === r || cs.fill === r || cs.color === r; });
}, [hex, rgb(hex)]);

// A slide with one shape and one text box.
await ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  st.mutate((p) => {
    const s = p.slides[0];
    s.layers[0].blocks.push(
      { id: 'tc_shape', type: 'shape', name: 'Theme shape', x: 60, y: 60, w: 200, h: 120, props: { kind: 'rectangle', fill: '#888888', borderColor: 'transparent', borderWidth: 0 } },
      { id: 'tc_text', type: 'text', name: 'Theme text', x: 300, y: 60, w: 300, h: 80, props: { html: '<p>Follows the theme</p>', fontSize: 20, color: 'theme:dk2' } }
    );
  });
  st.select({ slideId: st.project.slides[0].id, blockId: 'tc_shape', blockIds: [] });
});
await ed.waitForTimeout(300);

// The color menu.
const rb = ed.locator('.ribbon');
const ribbonFormat = ed.locator('.ribbon-tab', { hasText: 'Format' });
if (await ribbonFormat.count()) await ribbonFormat.click();
const menuBtn = rb.getByRole('button', { name: 'Theme colors for Fill color' });
check('the fill color field has a theme colors menu', (await menuBtn.count()) === 1);
await menuBtn.click();
const menu = rb.locator('.theme-menu');
await menu.waitFor();
eq('the menu has the 12 theme colors, each with 5 tints and shades', await menu.locator('.theme-menu-swatch').count(), 72);
check('the menu names Storyline\'s slots', (await menu.getByRole('button', { name: 'Text/Background - Dark 1', exact: true }).count()) === 1 && (await menu.getByRole('button', { name: 'Followed hyperlink', exact: true }).count()) === 1);
// Every swatch must be the thing under the pointer at its own center: the
// ribbon shelf used to cut the menu off after the first row.
const hiddenSwatches = (page) => page.locator('.theme-menu').evaluate((m) => [...m.querySelectorAll('.theme-menu-swatch')].filter((b) => {
  const r = b.getBoundingClientRect();
  return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== b;
}).length);
eq('every theme color can be seen and clicked', await hiddenSwatches(ed), 0);
const fullView = ed.viewportSize();
for (const size of [{ width: 1024, height: 700 }, { width: 760, height: 600 }, { width: 1280, height: 260 }]) {
  await ed.setViewportSize(size);
  await ed.waitForTimeout(150);
  eq(`every theme color shows at ${size.width} by ${size.height}`, await hiddenSwatches(ed), 0);
}
await ed.setViewportSize(fullView);
await ed.waitForTimeout(150);
eq('axe: the theme color menu', await axeViolations(ed, '.theme-menu'), []);
await menu.getByRole('button', { name: 'Accent 1, Lighter 40%' }).click();
let shape = (await project()).slides[0].layers[0].blocks.find((b) => b.id === 'tc_shape');
eq('picking a theme color stores a reference, not a hex', shape.props.fill, 'theme:accent1/3');
check('the field says it follows the theme', (await rb.locator('.theme-ref-chip').first().innerText()).includes('Accent 1, Lighter 40%'));
check('the menu closes after picking', (await rb.locator('.theme-menu').count()) === 0);

// Theme editor: presets and slot colors.
await ed.getByRole('button', { name: 'Course', exact: true }).click();
await ed.waitForSelector('.cs-root');
await ed.getByLabel('Theme preset').selectOption('corporate');
let p = await project();
eq('a preset sets the theme colors', p.theme.colors.accent1, '#13315C');
eq('a preset sets the theme fonts', p.theme.fonts, { heading: 'Lato', body: 'Lato' });
eq('a preset sets the accent to Accent 1', p.theme.accent, '#13315c');
check('the twelve slots are listed', (await ed.locator('.cs-theme-slot').count()) === 12);
eq('axe: Course settings theme colors', await axeViolations(ed, '.cs-root'), []);
await ed.keyboard.press('Escape');
await ed.waitForTimeout(300);
const lighter40 = (hex) => {
  // HSL lightness + 40% of the rest, the Office rule (see shared/theme.ts).
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b); const l = (max + min) / 2; const d = max - min;
  const s = d === 0 ? 0 : l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = d === 0 ? 0 : max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6;
  const nl = l + (1 - l) * 0.4;
  const q = nl < 0.5 ? nl * (1 + s) : nl + s - nl * s; const pp = 2 * nl - q;
  const f = (t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; };
  return '#' + [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
};
check('editor: the shape draws the new theme\'s Accent 1, Lighter 40%', await draws(ed, 'tc_shape', lighter40('#13315C')), lighter40('#13315C'));
check('editor: the text draws the new theme\'s Dark 2', await draws(ed, 'tc_text', '#0B2545'));

// Changing one slot recolors what uses it.
await ed.evaluate(() => window.__forgeStore.getState().mutate((pr) => { pr.theme = { ...pr.theme, colors: { ...pr.theme.colors, accent1: '#AA2200' } }; }));
await ed.waitForTimeout(250);
check('editor: changing Accent 1 recolors the shape', await draws(ed, 'tc_shape', lighter40('#AA2200')), lighter40('#AA2200'));
shape = (await project()).slides[0].layers[0].blocks.find((b) => b.id === 'tc_shape');
eq('the shape still holds its reference', shape.props.fill, 'theme:accent1/3');

// Font picker: heading and body font at the top.
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: window.__forgeStore.getState().project.slides[0].id, blockId: 'tc_text', blockIds: [] }));
await ed.waitForTimeout(250);
if (await ribbonFormat.count()) await ribbonFormat.click();
const fontSel = rb.getByLabel('Font', { exact: true });
const opts = await fontSel.locator('option').allInnerTexts();
eq('the font picker starts with the theme fonts', opts.slice(1, 3), ['Heading font (Lato)', 'Body font (Lato)']);
await fontSel.selectOption('theme:heading');
eq('choosing Heading font stores a reference', (await project()).slides[0].layers[0].blocks.find((b) => b.id === 'tc_text').props.fontFamily, 'theme:heading');
await ed.evaluate(() => window.__forgeStore.getState().mutate((pr) => { pr.theme = { ...pr.theme, fonts: { heading: 'Merriweather', body: 'Lato' } }; }));
await ed.waitForTimeout(400);
const fam = await ed.locator('.stage [data-block-id="tc_text"] p').first().evaluate((el) => getComputedStyle(el).fontFamily);
check('editor: Heading font follows the theme\'s heading font', fam.includes('Merriweather'), fam);
eq('the project does not list theme references as fonts to load', ((await project()).fonts ?? []).filter((f) => f.startsWith('theme:')), []);

// Older projects (accent and palette only) still show their brand swatches.
await ed.evaluate(() => window.__forgeStore.getState().mutate((pr) => { pr.theme = { accent: '#3ddc97', palette: ['#5b8def'] }; }));
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: window.__forgeStore.getState().project.slides[0].id, blockId: 'tc_shape', blockIds: [] }));
await ed.waitForTimeout(250);
if (await ribbonFormat.count()) await ribbonFormat.click();
check('older project: brand swatches are still offered', (await rb.locator('.brand-swatches').first().locator('.brand-swatch').count()) === 2);
check('older project: Accent 1 is the course accent', await draws(ed, 'tc_shape', lighter40('#3DDC97')), lighter40('#3DDC97'));

// Player (and so published HTML): references resolve.
const course = await demoProject((pr) => {
  pr.theme = { accent: '#2f9e6e', colors: { dk1: '#111111', lt1: '#FFFFFF', dk2: '#224466', lt2: '#EEEEEE', accent1: '#2F9E6E', accent2: '#C0504D', accent3: '#9BBB59', accent4: '#8064A2', accent5: '#4BACC6', accent6: '#F79646', hlink: '#0000FF', folHlink: '#800080' }, fonts: { heading: 'Merriweather', body: 'Lato' } };
  pr.slides[0].layers[0].blocks.push(
    { id: 'tc_shape', type: 'shape', name: 'Theme shape', x: 60, y: 60, w: 200, h: 120, props: { kind: 'rectangle', fill: 'theme:accent1', borderColor: 'transparent', borderWidth: 0 } },
    { id: 'tc_text', type: 'text', name: 'Theme text', x: 300, y: 60, w: 300, h: 80, props: { html: '<p>Plain <span style="color: var(--mt-accent2, #000000)">red</span></p>', fontSize: 20, color: 'theme:dk2', fontFamily: 'theme:heading' } }
  );
});
const pl = await playerPage(browser, course);
check('player: the shape draws Accent 1', await draws(pl, 'tc_shape', '#2F9E6E'));
check('player: the text draws Dark 2', await draws(pl, 'tc_text', '#224466'));
check('player: rich text draws Accent 2', await draws(pl, 'tc_text', '#C0504D'));
const pfam = await pl.locator('[data-block-id="tc_text"] p').first().evaluate((el) => getComputedStyle(el).fontFamily);
check('player: Heading font is the theme\'s heading font', pfam.includes('Merriweather'), pfam);

// .story: save with references, check the XML, open it again.
await ed.evaluate((pr) => window.__forgeStore.getState().setProject(pr), course);
await ed.waitForTimeout(300);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const saved = readFileSync(await download.path());
if (process.env.STORY_OUT) { mkdirSync(process.env.STORY_OUT, { recursive: true }); writeFileSync(join(process.env.STORY_OUT, 'Theme colors test.story'), saved); }
const zip = await JSZip.loadAsync(saved);
let xml = '';
for (const name of Object.keys(zip.files)) if (/^story\/slides\/slide[^/]*\.xml$/.test(name)) xml += await zip.file(name).async('string');
check('.story: the shape fill is a scheme color', xml.includes('<solidFill><clr><schemeClr val="accent1" /></clr></solidFill>'));
check('.story: text colors are scheme colors', /ForegroundColor=&quot;dk2,00&quot;/.test(xml));
check('.story: rich text keeps its theme color', /ForegroundColor=&quot;accent2,00&quot;/.test(xml));
check('.story: Heading font is +major', /FontFamily=&quot;\+major&quot;/.test(xml));
check('.story: no Midline tokens are left', !/MT~/.test(xml));
const masterXml = await zip.file('story/slideMasters/slideMaster.xml').async('string');
check('.story: the master carries the theme colors', masterXml.includes('<accent1><srgbClr val="2F9E6E" /></accent1>') && masterXml.includes('<dk2><srgbClr val="224466" /></dk2>'));
check('.story: the master carries the theme fonts', /<fonts [^>]*major="Merriweather" minor="Lato"/.test(masterXml));

await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Theme round trip.story', mimeType: 'application/octet-stream', buffer: saved });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(300);
const back = await project();
const blocks = back.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks));
const bShape = blocks.find((b) => b.name === 'Theme shape');
const bText = blocks.find((b) => b.name === 'Theme text');
eq('round trip: the theme colors come back', [back.theme?.colors?.accent1, back.theme?.colors?.dk2], ['#2F9E6E', '#224466']);
eq('round trip: the theme fonts come back', back.theme?.fonts, { heading: 'Merriweather', body: 'Lato' });
eq('round trip: the shape still uses Accent 1', bShape?.props.fill, 'theme:accent1');
eq('round trip: the text still uses Dark 2 and the heading font', [bText?.props.color, bText?.props.fontFamily], ['theme:dk2', 'theme:heading']);
check('round trip: rich text keeps Accent 2', /var\(--mt-accent2, #C0504D\)/i.test(bText?.props.html ?? ''), bText?.props.html);

// Import: picker variants (",07" on text, <grad val="8"/> on shapes) and a
// master with a theme of its own (written out as fixed colors).
const tz = await JSZip.loadAsync(saved);
const slidePath = Object.keys(tz.files).find((n) => /^story\/slides\/slide\.xml$/.test(n));
let sx = await tz.file(slidePath).async('string');
sx = sx.replace('<solidFill><clr><schemeClr val="accent1" /></clr></solidFill>', '<solidFill><clr><schemeClr val="accent1" /><grad val="8" /></clr></solidFill>').replace(/ForegroundColor=&quot;dk2,00&quot;/g, 'ForegroundColor=&quot;dk2,07&quot;');
tz.file(slidePath, sx);
const variants = await tz.generateAsync({ type: 'nodebuffer' });
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Variants.story', mimeType: 'application/octet-stream', buffer: variants });
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
await ed.waitForTimeout(300);
const vb = (await project()).slides.flatMap((s) => s.layers.flatMap((l) => l.blocks));
eq('import: a shape variant is a reference with its row', vb.find((b) => b.name === 'Theme shape')?.props.fill, 'theme:accent1/3');
eq('import: a text variant is a reference with its row', vb.find((b) => b.name === 'Theme text')?.props.color, 'theme:dk2/2');

await browser.close();
finish();
