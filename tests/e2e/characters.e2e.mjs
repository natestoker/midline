// Character builder: Insert > Image > Character, mix and match Open Peeps
// parts, place the character as a picture, edit it again, play it, and save
// it to Storyline.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, factory, playerPage } from './harness.mjs';
const JSZip = createRequire(import.meta.url)('jszip');

const browser = await launch();
const f = await factory();
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  p.slides = [{ id: 's1', name: 'People', width: 960, height: 540, triggers: [], layers: [{ id: 's1_base', name: 'Base layer', visibleByDefault: true, blocks: [] }] }];
  return p;
};
const ed = await editorPage(browser, { width: 1280, height: 860 });
// This suite covers Open Peeps; the builder opens on the set picked last.
await ed.evaluate(() => localStorage.setItem('midline.characterSet', 'openPeeps'));
const errors = [];
ed.on('pageerror', (e) => errors.push(e.message));
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: null, blockIds: [] }); }, make());
await ed.waitForTimeout(300);
const blocks = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.map((b) => ({ id: b.id, type: b.type, name: b.name, w: b.w, h: b.h, src: b.props.src, credit: b.props.credit, character: b.props.character })));
const dialog = ed.getByRole('dialog', { name: 'Character' });
const svgOf = (src) => Buffer.from(src.split(',')[1], 'base64').toString('utf8');

// ---- opening it ------------------------------------------------------------------
await ed.locator('.ribbon-tab', { hasText: 'Insert' }).click();
await ed.locator('.rbn-mbtn', { hasText: 'Image' }).click();
await ed.getByRole('menuitem', { name: 'Character', exact: true }).click();
await dialog.locator('.char-preview svg').waitFor({ timeout: 8000 });
check('Insert > Image > Character opens the builder', await dialog.isVisible());
check('the preview draws a person', (await dialog.locator('.char-preview path').count()) > 3);
eq('the parts are Body, Face, Hair, Facial hair and Glasses, then Saved', await dialog.getByRole('tab').allInnerTexts(), ['Body', 'Face', 'Hair', 'Facial hair', 'Glasses', 'Saved']);
check('bodies are grouped standing, sitting, head and shoulders', /Standing[\s\S]*Sitting[\s\S]*Head and shoulders/.test(await dialog.locator('.char-grid').innerText()));
check('there are 65 bodies to choose from', (await dialog.locator('.char-opt').count()) === 65);
eq('the dialog passes axe', await axeViolations(ed, '[role="dialog"]'), []);
const link = dialog.getByRole('link', { name: /Visit Open Peeps to support the artist/ });
eq('the builder credits Open Peeps with a link', [await link.getAttribute('href'), await link.getAttribute('target')], ['https://www.openpeeps.com', '_blank']);
eq('it offers a color per part', await dialog.locator('.char-colors legend').allInnerTexts(), ['Lines', 'Clothes', 'Skin', 'Shoes', 'Hair']);

// ---- picking parts -----------------------------------------------------------------
await dialog.getByRole('button', { name: 'Wheelchair' }).click();
eq('picking a body marks it', await dialog.getByRole('button', { name: 'Wheelchair' }).getAttribute('aria-pressed'), 'true');
await dialog.getByRole('tab', { name: 'Face' }).click();
eq('33 faces', await dialog.locator('.char-opt').count(), 33);
const faceBefore = await dialog.locator('.char-current').innerText();
await dialog.getByRole('button', { name: 'Next face' }).click();
check('Next face moves to another face', (await dialog.locator('.char-current').innerText()) !== faceBefore);
await dialog.getByRole('tab', { name: 'Glasses' }).click();
await dialog.getByRole('button', { name: 'Glass round', exact: true }).click();
await dialog.getByRole('button', { name: 'Clothes #fde68a' }).click();
eq('a fill swatch is marked', await dialog.getByRole('button', { name: 'Clothes #fde68a' }).getAttribute('aria-pressed'), 'true');
check('the preview uses the fill color', (await dialog.locator('.char-preview').innerHTML()).includes('#fde68a'));
if (process.env.CHAR_SHOT) await ed.screenshot({ path: process.env.CHAR_SHOT });
const box = await dialog.locator('.char-preview svg').getAttribute('viewBox');
check('the preview is framed to the person (wheelchair is wide)', (() => { const [, , w, h] = box.split(' ').map(Number); return w > 900 && h > 900; })(), box);

// ---- placing it ----------------------------------------------------------------------
await dialog.getByRole('button', { name: 'Add to this slide' }).click();
check('the dialog closes', !(await dialog.isVisible()));
let list = await blocks();
eq('one picture is added', list.map((b) => b.type), ['image']);
const pic = list[0];
check('it is an SVG picture', pic.src.startsWith('data:image/svg+xml;base64,'));
eq('it remembers its parts', [pic.character.generator, pic.character.parts.pose, pic.character.parts.accessory, pic.character.colors.fill], ['openPeeps', 'sitting/Wheelchair', 'GlassRound', '#fde68a']);
check('it carries the Open Peeps credit', /Open Peeps by Pablo Stanley.*CC0/.test(pic.credit));
const [, , vw, vh] = /viewBox="([^"]+)"/.exec(svgOf(pic.src))[1].split(' ').map(Number);
check('its box has the drawing\'s shape', Math.abs(pic.w / pic.h - vw / vh) < 0.02, `${pic.w}x${pic.h} vs ${vw}x${vh}`);
check('and fits on the slide', pic.w <= 960 && pic.h <= 540 && pic.h >= 200);
const img = ed.locator(`[data-block-id="${pic.id}"] img`);
await img.waitFor();
check('the canvas shows it', await img.evaluate((i) => i.complete && i.naturalWidth > 0));

// ---- editing it again ----------------------------------------------------------------
await ed.evaluate((id) => window.__forgeStore.getState().select({ slideId: 's1', layerId: 's1_base', blockId: id, blockIds: [id] }), pic.id);
await ed.waitForTimeout(200);
await ed.getByRole('button', { name: 'Edit character' }).click();
const edit = ed.getByRole('dialog', { name: 'Edit character' });
await edit.locator('.char-preview svg').waitFor();
eq('it reopens on the same body', await edit.getByRole('button', { name: 'Wheelchair' }).getAttribute('aria-pressed'), 'true');
await edit.getByRole('button', { name: 'Walking A' }).click();
await edit.getByLabel('Mirror').check();
// Undo merges records made within 400 ms; let the add settle so Save is its own step.
await ed.waitForTimeout(450);
await edit.getByRole('button', { name: 'Save changes' }).click();
list = await blocks();
eq('still one picture, same block', [list.length, list[0].id], [1, pic.id]);
eq('with the new body and mirrored', [list[0].character.parts.pose, list[0].character.flip, list[0].character.parts.accessory], ['standing/WalkingWB', true, 'GlassRound']);
check('the picture changed', list[0].src !== pic.src && svgOf(list[0].src).includes('scale(-1 1)'));
check('the height is kept and the width follows the new shape', list[0].h === pic.h && list[0].w < pic.w, `${list[0].w}x${list[0].h}`);
await ed.keyboard.press('Control+z');
await ed.waitForTimeout(200);
eq('one undo brings the old character back', (await blocks())[0].character.parts.pose, 'sitting/Wheelchair');
await ed.keyboard.press('Control+y');
await ed.waitForTimeout(200);

// ---- per-part colors in the inspector ---------------------------------------------------
const section = ed.locator('[data-section="character"]');
await section.getByLabel('Hair color', { exact: true }).waitFor({ timeout: 8000 });
check('selecting a character shows its Character section, open', await section.isVisible());
for (const name of ['Lines color', 'Clothes color', 'Skin color', 'Shoes color', 'Hair color', 'Glasses color']) check(`the section has ${name}`, (await section.getByLabel(name, { exact: true }).count()) === 1);
check('no facial hair color without a beard', (await section.getByLabel('Facial hair color', { exact: true }).count()) === 0);
const sLink = section.getByRole('link', { name: /Visit Open Peeps to support the artist/ });
eq('the section credits Open Peeps with a link', await sLink.getAttribute('href'), 'https://www.openpeeps.com');
const before = (await blocks())[0];
const setHex = async (label, hex) => {
  const box = section.getByLabel(`${label} (hex)`);
  await box.fill(hex);
  await box.press('Enter');
  await ed.waitForTimeout(250);
};
await setHex('Hair color', '#a0522d');
await setHex('Skin color', '#8d5a3b');
await setHex('Clothes color', '#86efac');
await setHex('Shoes color', '#1f2f5c');
list = await blocks();
eq('the shoe color is saved', list[0].character.colors.shoes, '#1f2f5c');
const bodyPart = /data-part="body">([^]*?)<\/g><g transform/.exec(svgOf(list[0].src))?.[1] ?? '';
check('hands take Skin and shoes take Shoes, under the lines', bodyPart.includes('fill="#8d5a3b"') && bodyPart.includes('fill="#1f2f5c"') && bodyPart.indexOf('fill="#1f2f5c"') < bodyPart.lastIndexOf('fill="#'), bodyPart.length);
eq('the colors are saved on the character', [list[0].character.colors.hair, list[0].character.colors.skin, list[0].character.colors.fill], ['#a0522d', '#8d5a3b', '#86efac']);
const recolored = svgOf(list[0].src);
check('the picture is redrawn with each color', ['#a0522d', '#8d5a3b', '#86efac'].every((h) => recolored.includes(`fill="${h}"`)));
check('the hair color is only on the hair', /data-part="hair"[^]*#a0522d/.test(recolored) && !/data-part="body"[^]*?#a0522d[^]*data-part="hair"/.test(recolored));
eq('the frame and size stay the same', [/viewBox="([^"]+)"/.exec(recolored)[1], list[0].w, list[0].h], [/viewBox="([^"]+)"/.exec(svgOf(before.src))[1], before.w, before.h]);
check('the canvas shows the new picture', await ed.locator(`[data-block-id="${pic.id}"] img`).evaluate((i, src) => i.getAttribute('src') === src, list[0].src));
eq('the inspector passes axe', await axeViolations(ed, '[data-section="character"]'), []);

// ---- double-click reopens the builder -----------------------------------------------------
await ed.locator(`[data-block-id="${pic.id}"]`).dblclick();
const again = ed.getByRole('dialog', { name: 'Edit character' });
await again.locator('.char-preview svg').waitFor();
check('double-clicking a character reopens the builder', await again.isVisible());
const bodyLabel = { 'standing/WalkingWB': 'Walking A', 'sitting/Wheelchair': 'Wheelchair' }[(await blocks())[0].character.parts.pose];
eq('on its body', await again.getByRole('button', { name: bodyLabel, exact: true }).getAttribute('aria-pressed'), 'true');
eq('with its colors', await again.getByRole('button', { name: 'Skin #8d5a3b' }).getAttribute('aria-pressed'), 'true');
await again.getByRole('tab', { name: 'Facial hair' }).click();
await again.getByRole('button', { name: 'Full', exact: true }).click();
check('a beard adds its own color, following the hair', await again.getByRole('button', { name: 'Facial hair #a0522d' }).getAttribute('aria-pressed') === 'true');
await again.getByRole('button', { name: 'Facial hair #b91c1c' }).click();
await ed.waitForTimeout(450);
await again.getByRole('button', { name: 'Save changes' }).click();
list = await blocks();
eq('the builder saves the beard color', [list[0].character.parts.facialHair, list[0].character.colors.facialHair, list[0].character.colors.hair], ['Full', '#b91c1c', '#a0522d']);
check('and draws it', /data-part="facialHair"[^]*#b91c1c/.test(svgOf(list[0].src)));

// ---- command search and Random -------------------------------------------------------------
await ed.keyboard.press('Control+k');
await ed.keyboard.type('character');
await ed.keyboard.press('Enter');
await dialog.locator('.char-preview svg').waitFor();
const r0 = await dialog.locator('.char-preview').innerHTML();
await dialog.getByRole('button', { name: 'Random' }).click();
let changed = false;
for (let i = 0; i < 4 && !changed; i++) { changed = (await dialog.locator('.char-preview').innerHTML()) !== r0; if (!changed) await dialog.getByRole('button', { name: 'Random' }).click(); }
check('Ctrl+K "character" opens it and Random makes someone new', changed);
await dialog.getByRole('button', { name: 'Cancel' }).click();
eq('Cancel adds nothing', (await blocks()).length, 1);

// ---- the player ------------------------------------------------------------------------
const project = await ed.evaluate(() => window.__forgeStore.getState().project);
const pl = await playerPage(browser, project);
const pimg = pl.locator('img').first();
await pimg.waitFor();
check('the player shows the character', await pimg.evaluate((i) => i.complete && i.naturalWidth > 0));
check('with its part colors', await pimg.evaluate((i) => ['#b91c1c', '#86efac', '#1f2f5c'].every((h) => atob(i.src.split(',')[1]).includes(h))));

// ---- Save as Storyline ---------------------------------------------------------------------
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
const pngs = Object.keys(zip.files).filter((n) => /^story\/media\/.*\.png$/.test(n));
const slideXmls = await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide[0-9a-f]*\.xml$/.test(n)).map((n) => zip.file(n).async('string')));
eq('a picture without states has Storyline\'s plain picture flags (the old ones made it hard to click)', slideXmls.map((x) => /<pic [^>]*? state="(\d+)"/.exec(x)?.[1]).find(Boolean), '106567');
check('the .story holds the character as a PNG picture', pngs.length >= 1, pngs.join(','));
// The PNG is drawn from the recolored SVG: look for the clothes color.
const [greenish, shoeish] = await ed.evaluate(async (b64s) => {
  let best = 0, shoes = 0;
  for (const b64 of b64s) {
    const img = new Image();
    await new Promise((res) => { img.onload = res; img.onerror = res; img.src = `data:image/png;base64,${b64}`; });
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const near = (r, g, b) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) < 12 && Math.abs(d[i + 1] - g) < 12 && Math.abs(d[i + 2] - b) < 12 && d[i + 3] > 200) n++; return n; };
    best = Math.max(best, near(0x86, 0xef, 0xac));
    shoes = Math.max(shoes, near(0x1f, 0x2f, 0x5c));
  }
  return [best, shoes];
}, await Promise.all(pngs.map((n) => zip.file(n).async('base64'))));
check('the Storyline picture carries the part colors', greenish > 50, greenish);
check('including the shoes', shoeish > 20, shoeish);
const report = await ed.locator('[role="dialog"]').innerText().catch(() => '');
check('the report does not complain about the picture', !/picture|image/i.test(report.split('\n').filter((l) => /could not|left out|not saved/i.test(l)).join(' ')), report.slice(0, 400));

// ---- light theme -----------------------------------------------------------------------
const lt = await editorPage(browser, { width: 1280, height: 860 }, 'light');
await lt.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: null, blockIds: [] }); }, make());
await lt.keyboard.press('Control+k');
await lt.keyboard.type('character');
await lt.keyboard.press('Enter');
await lt.getByRole('dialog', { name: 'Character' }).locator('.char-preview svg').waitFor();
eq('the dialog passes axe in the light theme', await axeViolations(lt, '[role="dialog"]'), []);

eq('no page errors', errors, []);
await browser.close();
finish();
