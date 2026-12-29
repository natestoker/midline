// Saved characters: save one from the builder, reload the editor, find it on
// the Saved tab and add it to a slide; save from the inspector; rename,
// delete, Export and Import; command search; axe in dark and light.
import { readFileSync } from 'node:fs';
import { axeViolations, check, eq, finish, launch, editorPage, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  const slide = (id, name) => ({ id, name, width: 960, height: 540, triggers: [], layers: [{ id: `${id}_base`, name: 'Base layer', visibleByDefault: true, blocks: [] }] });
  p.slides = [slide('s1', 'One'), slide('s2', 'Two')];
  return p;
};
const load = async (page, slideId = 's1') => {
  await page.evaluate(([p, id]) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: id, layerId: `${id}_base`, blockId: null, blockIds: [] }); }, [make(), slideId]);
  await page.waitForTimeout(300);
};
const blocksOn = (page, i) => page.evaluate((n) => window.__forgeStore.getState().project.slides[n].layers[0].blocks.map((b) => ({ id: b.id, type: b.type, src: b.props.src, character: b.props.character })), i);
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('midline.characters') ?? '[]'));
const openBuilder = async (page) => {
  await page.locator('.ribbon-tab', { hasText: 'Insert' }).click();
  await page.locator('.rbn-mbtn', { hasText: 'Image' }).click();
  await page.getByRole('menuitem', { name: 'Character', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Character' });
  await d.locator('.char-preview svg').waitFor({ timeout: 8000 });
  return d;
};

const ed = await editorPage(browser, { width: 1280, height: 860 });
// This suite covers Open Peeps; the builder opens on the set picked last.
await ed.evaluate(() => localStorage.setItem('midline.characterSet', 'openPeeps'));
await ed.evaluate(() => localStorage.removeItem('midline.characters'));
await load(ed);

// ---- save from the builder --------------------------------------------------------------
let dialog = await openBuilder(ed);
await dialog.getByRole('tab', { name: /^Saved/ }).click();
check('the Saved tab says how to save one when empty', /No saved characters yet/.test(await dialog.locator('#char-panel').innerText()));
eq('the empty Saved tab passes axe', await axeViolations(ed, '[role="dialog"]'), []);
await dialog.getByRole('tab', { name: 'Body' }).click();
await dialog.getByRole('button', { name: 'Wheelchair' }).click();
await dialog.getByRole('tab', { name: 'Glasses' }).click();
await dialog.getByRole('button', { name: 'Glass round', exact: true }).click();
await dialog.getByRole('button', { name: 'Clothes #fde68a' }).click();
await dialog.getByLabel('Mirror').check();
const nameBox = dialog.getByLabel('Character name');
eq('a name is suggested', await nameBox.inputValue(), 'Character 1');
await nameBox.fill('Nurse Kim');
await dialog.getByRole('button', { name: 'Save to library' }).click();
await ed.waitForTimeout(200);
let lib = await stored(ed);
eq('it is kept in this browser', lib.map((c) => [c.name, c.parts.pose, c.parts.accessory, c.colors.fill, c.flip]), [['Nurse Kim', 'sitting/Wheelchair', 'GlassRound', '#fde68a', true]]);
eq('the Saved tab counts it', await dialog.getByRole('tab', { name: /^Saved/ }).innerText(), 'Saved (1)');
eq('the name box moves on to the next name', await nameBox.inputValue(), 'Character 2');
await dialog.getByRole('button', { name: 'Cancel' }).click();
eq('saving adds nothing to the slide', (await blocksOn(ed, 0)).length, 0);

// ---- reload, then use it on another slide ----------------------------------------------
await ed.reload({ waitUntil: 'domcontentloaded' });
await ed.waitForTimeout(1200);
await ed.keyboard.press('Escape');
await load(ed, 's2');
dialog = await openBuilder(ed);
await dialog.getByRole('tab', { name: /^Saved/ }).click();
const card = dialog.getByRole('button', { name: 'Use Nurse Kim' });
check('after a reload the saved character is still there', await card.isVisible());
check('with a picture of it', (await card.locator('path').count()) > 3);
eq('the Saved tab with a character passes axe', await axeViolations(ed, '[role="dialog"]'), []);
await card.click();
check('using it draws it in the preview', (await dialog.locator('.char-preview').innerHTML()).includes('#fde68a') && (await dialog.locator('.char-preview').innerHTML()).includes('scale(-1 1)'));
await dialog.getByRole('button', { name: 'Add to this slide' }).click();
let two = await blocksOn(ed, 1);
eq('it is added to slide two with its parts', two.map((b) => [b.type, b.character.parts.pose, b.character.parts.accessory, b.character.colors.fill, b.character.flip]), [['image', 'sitting/Wheelchair', 'GlassRound', '#fde68a', true]]);
check('as an SVG picture', two[0].src.startsWith('data:image/svg+xml;base64,'));
eq('slide one is untouched', (await blocksOn(ed, 0)).length, 0);

// ---- save from the inspector ---------------------------------------------------------------
await ed.evaluate((id) => window.__forgeStore.getState().select({ slideId: 's2', layerId: 's2_base', blockId: id, blockIds: [id] }), two[0].id);
const section = ed.locator('[data-section="character"]');
await section.getByLabel('Hair color', { exact: true }).waitFor({ timeout: 8000 });
const hex = section.getByLabel('Hair color (hex)');
await hex.fill('#a0522d');
await hex.press('Enter');
await ed.waitForTimeout(250);
await section.getByLabel('Character name').fill('Kim, red hair');
await section.getByRole('button', { name: 'Save to library' }).click();
await ed.waitForTimeout(200);
lib = await stored(ed);
eq('the inspector saves the picture as it is now', lib.map((c) => [c.name, c.colors.hair]), [['Nurse Kim', undefined], ['Kim, red hair', '#a0522d']]);
eq('the inspector passes axe', await axeViolations(ed, '[data-section="character"]'), []);
const filter = ed.getByPlaceholder(/Find a setting/i);
if (await filter.count()) {
  await filter.fill('library');
  await ed.waitForTimeout(200);
  check('"library" in Find a setting finds the Character section', await section.isVisible());
  await filter.fill('');
}

// ---- command search -----------------------------------------------------------------------------
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 's1', layerId: 's1_base', blockId: null, blockIds: [] }));
await ed.keyboard.press('Control+k');
await ed.keyboard.type('saved character kim, red');
await ed.waitForTimeout(150);
check('command search lists each saved character', /Saved character: Kim, red hair/.test(await ed.locator('[role="dialog"]').innerText()));
await ed.keyboard.press('Enter');
await ed.waitForTimeout(800);
const one = await blocksOn(ed, 0);
eq('choosing it adds it to the current slide in one step', one.map((b) => [b.character?.parts.pose, b.character?.colors.hair]), [['sitting/Wheelchair', '#a0522d']]);
await ed.keyboard.press('Control+k');
await ed.keyboard.type('saved characters');
await ed.waitForTimeout(150);
await ed.keyboard.press('Enter');
dialog = ed.getByRole('dialog', { name: 'Character' });
await dialog.locator('.char-preview svg').waitFor();
eq('"Saved characters" opens the builder on the Saved tab', await dialog.getByRole('tab', { name: /^Saved/ }).getAttribute('aria-selected'), 'true');

// ---- rename and delete --------------------------------------------------------------------
await dialog.getByRole('button', { name: 'Rename Nurse Kim' }).click();
const renameBox = dialog.getByLabel('New name for Nurse Kim');
await renameBox.fill('Kim at work');
await renameBox.press('Enter');
await ed.waitForTimeout(150);
eq('rename', (await stored(ed)).map((c) => c.name), ['Kim at work', 'Kim, red hair']);
check('the card shows the new name', await dialog.getByRole('button', { name: 'Use Kim at work' }).isVisible());

// ---- export, then import -------------------------------------------------------------------
const [dl] = await Promise.all([ed.waitForEvent('download'), dialog.getByRole('button', { name: 'Export' }).click()]);
eq('Export names the file', dl.suggestedFilename(), 'midline-characters.json');
const file = JSON.parse(readFileSync(await dl.path(), 'utf8'));
eq('the file holds both characters', [file.format, file.characters.map((c) => c.name)], ['midline-characters', ['Kim at work', 'Kim, red hair']]);

await dialog.getByRole('button', { name: 'Delete Kim, red hair' }).click();
await ed.getByRole('dialog', { name: /^Delete/ }).getByRole('button', { name: 'Delete' }).click();
await ed.waitForTimeout(150);
eq('delete asks, then removes it', (await stored(ed)).map((c) => c.name), ['Kim at work']);
eq('pictures already on slides stay', (await blocksOn(ed, 0)).length, 1);

// An imported file is untrusted: bad colors and parts are dropped.
file.characters.push({ id: 'evil', name: 'Bad', generator: 'openPeeps', parts: { pose: 'standing/WalkingWB', face: '<img src=x onerror=alert(1)>' }, colors: { line: 'red"/><script>alert(1)</script>' } });
await dialog.getByLabel('Import saved characters').setInputFiles({ name: 'team.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
await ed.waitForTimeout(300);
lib = await stored(ed);
eq('Import brings them back, plus the new one', lib.map((c) => c.name).sort(), ['Bad', 'Kim at work', 'Kim, red hair']);
const evil = lib.find((c) => c.id === 'evil');
eq('with markup and bad colors dropped', [evil.parts, evil.colors], [{ pose: 'standing/WalkingWB' }, {}]);
check('and the builder draws no script', !(await dialog.locator('#char-panel').innerHTML()).includes('<script'));
await dialog.getByRole('button', { name: 'Cancel' }).click();

// ---- light theme ------------------------------------------------------------------------------
// A new browser context has its own storage: bring the library across.
const lt = await editorPage(browser, { width: 1280, height: 860 }, 'light');
await lt.evaluate((v) => localStorage.setItem('midline.characters', v), JSON.stringify(await stored(ed)));
await lt.reload({ waitUntil: 'domcontentloaded' });
await lt.waitForTimeout(1200);
await lt.keyboard.press('Escape');
await load(lt);
const ld = await openBuilder(lt);
await ld.getByRole('tab', { name: /^Saved/ }).click();
await ld.getByRole('button', { name: 'Use Kim at work' }).waitFor();
eq('the Saved tab passes axe in light', await axeViolations(lt, '[role="dialog"]'), []);
await ld.getByRole('button', { name: 'Use Kim at work' }).click();
await ld.getByRole('button', { name: 'Add to this slide' }).click();
const ltBlock = (await blocksOn(lt, 0))[0];
await lt.evaluate((id) => window.__forgeStore.getState().select({ slideId: 's1', layerId: 's1_base', blockId: id, blockIds: [id] }), ltBlock.id);
await lt.locator('[data-section="character"]').getByLabel('Character name').waitFor({ timeout: 8000 });
eq('the inspector save form passes axe in light', await axeViolations(lt, '[data-section="character"]'), []);

await browser.close();
finish();
