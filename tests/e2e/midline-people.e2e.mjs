// Midline people: Midline's own characters in the builder, with every pose
// and face placed as a state. A trigger changes the state in the player, and
// Save as Storyline writes a picture per state.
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
const errors = [];
ed.on('pageerror', (e) => errors.push(e.message));
await ed.evaluate((p) => { localStorage.removeItem('midline.characterSet'); const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: null, blockIds: [] }); }, make());
await ed.waitForTimeout(300);
const blocks = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.map((b) => ({ id: b.id, w: b.w, h: b.h, src: b.props.src, credit: b.props.credit, character: b.props.character, customStates: b.customStates, initialState: b.initialState })));
const svgOf = (src) => Buffer.from(src.split(',')[1], 'base64').toString('utf8');

// ---- the builder opens on Midline people ---------------------------------------------
await ed.locator('.ribbon-tab', { hasText: 'Insert' }).click();
await ed.locator('.rbn-mbtn', { hasText: 'Image' }).click();
await ed.getByRole('menuitem', { name: 'Character', exact: true }).click();
const dialog = ed.getByRole('dialog', { name: 'Character' });
await dialog.locator('.char-preview svg').waitFor({ timeout: 8000 });
eq('the builder opens on Midline people', await dialog.getByLabel('Characters from').inputValue(), 'midline');
eq('its parts', await dialog.getByRole('tab').allInnerTexts(), ['Pose', 'Face', 'Hair', 'Brows', 'Nose', 'Mouth', 'Top', 'Neckline', 'Bottom', 'Facial hair', 'Glasses', 'Saved']);
eq('thirty-seven poses', await dialog.locator('.char-opt').count(), 37);
check('poses and faces become states unless turned off', await dialog.getByLabel('Add every pose and face as a state').isChecked());
eq('the dialog passes axe', await axeViolations(ed, '[role="dialog"]'), []);
// Turned off, the option stays off through Random.
await dialog.getByLabel('Add every pose and face as a state').uncheck();
await dialog.getByRole('button', { name: 'Random' }).click();
check('Random keeps states turned off', !(await dialog.getByLabel('Add every pose and face as a state').isChecked()));
await dialog.getByLabel('Add every pose and face as a state').check();
await dialog.getByRole('button', { name: 'Random' }).click();
check('and turned on', await dialog.getByLabel('Add every pose and face as a state').isChecked());
await dialog.getByRole('tab', { name: 'Hair', exact: true }).click();
await dialog.getByRole('button', { name: 'Bun', exact: true }).click();
await dialog.getByRole('tab', { name: 'Pose', exact: true }).click();
await dialog.getByRole('button', { name: 'Standing', exact: true }).click();
await dialog.getByRole('tab', { name: 'Face', exact: true }).click();
await dialog.getByRole('button', { name: 'Happy', exact: true }).click();
await dialog.getByRole('button', { name: 'Top #662d91' }).click();
check('the preview uses the top color', (await dialog.locator('.char-preview').innerHTML()).includes('#662d91'));
if (process.env.CHAR_SHOT) await ed.screenshot({ path: process.env.CHAR_SHOT });
await dialog.getByRole('button', { name: 'Add to this slide' }).click();

// ---- placed with its states --------------------------------------------------------------
let [pic] = await blocks();
eq('it remembers the set and parts', [pic.character.generator, pic.character.parts.pose, pic.character.parts.hair, pic.character.colors.top], ['midline', 'standing', 'bun', '#662d91']);
check('it carries the Midline credit', /Midline people/.test(pic.credit));
const names = Object.keys(pic.customStates ?? {});
eq('every other pose and face is a state', names, ['Pointing', 'Waving', 'Thinking', 'Arms crossed', 'Presenting', 'Hands on hips', 'Thumbs up', 'Shrug', 'Raised hand', 'Hands clasped', 'Pointing left', 'Pointing up left', 'Pointing up', 'Pointing down', 'Celebrating', 'Holding a clipboard', 'Stop', 'Peace sign', 'OK sign', 'Thumbs down', 'Fist pump', 'One finger up', 'Pointing at self', 'Hand on heart', 'Facepalm', 'Shh', 'Hands up', 'Arms open', 'Two thumbs up', 'Pointing right', 'Hand on hip, pointing', 'Listening', 'Scratching head', 'Salute', 'Holding a mug', 'On the phone', 'Neutral', 'Surprised', 'Concerned', 'Confused', 'Angry', 'Laughing', 'Excited', 'Wink', 'Smirk', 'Sad']);
eq('and it remembers them', pic.character.states, names);
check('each state has its own picture', names.every((n) => pic.customStates[n].src?.startsWith('data:image/svg+xml;base64,') && pic.customStates[n].src !== pic.src));
check('in the same frame', names.every((n) => /viewBox="([^"]+)"/.exec(svgOf(pic.customStates[n].src))[1] === /viewBox="([^"]+)"/.exec(svgOf(pic.src))[1]));
check('the box is tall, like the figure', pic.h > pic.w * 2 && pic.h <= 540);

// ---- the inspector ----------------------------------------------------------------------
await ed.evaluate((id) => window.__forgeStore.getState().select({ slideId: 's1', layerId: 's1_base', blockId: id, blockIds: [id] }), pic.id);
const section = ed.locator('[data-section="character"]');
await section.getByLabel('Top color', { exact: true }).waitFor({ timeout: 8000 });
check('the inspector lists the states', /46 states: Pointing, Waving/.test(await section.innerText()));
const box = section.getByLabel('Top color (hex)');
await box.fill('#1f9d74');
await box.press('Enter');
await ed.waitForTimeout(250);
[pic] = await blocks();
check('a color change redraws the picture', svgOf(pic.src).includes('#1f9d74'));
check('and every state', names.every((n) => svgOf(pic.customStates[n].src).includes('#1f9d74') && !svgOf(pic.customStates[n].src).includes('#662d91')));
eq('the inspector passes axe', await axeViolations(ed, '[data-section="character"]'), []);

// ---- starts in a state ------------------------------------------------------------------
await ed.evaluate((id) => window.__forgeStore.getState().updateBlock(id, (b) => { b.initialState = 'custom:Waving'; }), pic.id);
await ed.waitForTimeout(200);
check('a character that starts Waving shows Waving on the slide', await ed.locator(`[data-block-id="${pic.id}"] img`).evaluate((i, src) => i.getAttribute('src') === src, pic.customStates.Waving.src));
await ed.evaluate((id) => window.__forgeStore.getState().updateBlock(id, (b) => { b.initialState = undefined; }), pic.id);

// ---- editing keeps the author's own states -----------------------------------------------
await ed.evaluate((id) => window.__forgeStore.getState().updateBlock(id, (b) => { b.customStates = { ...b.customStates, Mine: { opacity: 0.5 } }; }), pic.id);
await ed.locator(`[data-block-id="${pic.id}"]`).dblclick();
const edit = ed.getByRole('dialog', { name: 'Edit character' });
await edit.locator('.char-preview svg').waitFor();
eq('it reopens on Midline people', await edit.getByLabel('Characters from').inputValue(), 'midline');
await edit.getByRole('tab', { name: 'Face', exact: true }).click();
await edit.getByRole('button', { name: 'Neutral', exact: true }).click();
await ed.waitForTimeout(450);
await edit.getByRole('button', { name: 'Save changes' }).click();
[pic] = await blocks();
check('a new face makes Happy a state and drops Neutral', Boolean(pic.customStates.Happy?.src) && !pic.customStates.Neutral);
eq('the author\'s own state stays', pic.customStates.Mine, { opacity: 0.5 });

// ---- a trigger changes the pose in the player -----------------------------------------------
await ed.evaluate((id) => {
  const s = window.__forgeStore.getState();
  const p = structuredClone(s.project);
  p.slides[0].triggers = [{ id: 'tWave', event: 'onClick', sourceBlockId: id, conditions: [], actions: [{ type: 'setState', blockId: id, state: 'custom:Waving' }] }];
  s.setProject(p);
}, pic.id);
const project = await ed.evaluate(() => window.__forgeStore.getState().project);
const pl = await playerPage(browser, project);
const pimg = pl.locator(`[data-block-id="${pic.id}"] img`);
await pimg.waitFor();
check('the player shows the character', await pimg.evaluate((i) => i.complete && i.naturalWidth > 0));
eq('standing at first', await pimg.getAttribute('src'), pic.src);
await pl.locator(`[data-block-id="${pic.id}"]`).click();
await pl.waitForTimeout(200);
eq('a click sets Waving and shows the waving picture', await pimg.getAttribute('src'), pic.customStates.Waving.src);

// ---- Save as Storyline --------------------------------------------------------------------
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const zip = await JSZip.loadAsync(readFileSync(await dl.path()));
const all = await Promise.all(Object.keys(zip.files).filter((n) => /^story\/.*\.xml$/.test(n)).map((n) => zip.file(n).async('string')));
const xml = all.find((x) => x.includes('name="Waving"')) ?? '';
const stateNames = [...xml.matchAll(/<state [^>]*name="([^"]+)"/g)].map((m) => m[1]);
check('the picture keeps its states', ['Normal', 'Waving', 'Happy', 'Mine'].every((n) => stateNames.includes(n)), stateNames.join(','));
const assets = new Set([...xml.matchAll(/<pic [^>]*assetG="([^"]+)"/g)].map((m) => m[1]));
check('with a picture of its own for each pose and face', assets.size >= 12, `${assets.size} pictures`);
// The flags Storyline itself writes on a picture with states; the old ones
// made the character impossible to click in Storyline's editor.
eq('the picture has Storyline\'s flags for a picture with states', /<pic [^>]*? state="(\d+)"/.exec(xml)?.[1], '106583');
const copyFlags = [...xml.matchAll(/<state [^>]*><tmProps [^>]*\/><sz [^>]*\/><bg>(?:(?!<\/bg>).)*<\/bg><shapeLst><pic [^>]*? state="(\d+)"/g)].map((m) => m[1]);
check('each state copy has the state-copy flag', copyFlags.length >= 12 && copyFlags.every((v) => v === '98375'), copyFlags.join(','));
const stateFlags = [...xml.matchAll(/<state [^>]*? state="(\d+)"[^>]*? layoutG="7f817a98/g)].map((m) => m[1]);
check('and each state is marked as Storyline marks them', stateFlags.length >= 12 && stateFlags.every((v) => v === '2'), stateFlags.join(','));
const pngs = Object.keys(zip.files).filter((n) => /^story\/media\/.*\.png$/.test(n));
check('each drawn as a PNG', pngs.length >= 12, pngs.length);

// ---- light theme ------------------------------------------------------------------------------
// A saved Open Peeps character shows in the Saved tab while the builder is
// on Midline people, and using it switches the builder to Open Peeps.
const lt = await editorPage(browser, { width: 1280, height: 860 }, 'light');
await lt.evaluate(() => localStorage.setItem('midline.characters', JSON.stringify([
  { id: 'c1', name: 'Pat', generator: 'openPeeps', parts: { pose: 'standing/WalkingWB', face: 'Smile', hair: 'Short', facialHair: 'None', accessory: 'None' }, colors: { line: '#1b1b1b', fill: '#fde68a' }, savedAt: 1 }
])));
await lt.reload({ waitUntil: 'domcontentloaded' });
await lt.waitForTimeout(1200);
await lt.keyboard.press('Escape');
await lt.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: null, blockIds: [] }); }, make());
await lt.keyboard.press('Control+k');
await lt.keyboard.type('character');
await lt.keyboard.press('Enter');
const ld = lt.getByRole('dialog', { name: 'Character' });
await ld.locator('.char-preview svg').waitFor();
eq('the dialog passes axe in the light theme', await axeViolations(lt, '[role="dialog"]'), []);
await ld.getByRole('tab', { name: /^Saved/ }).click();
await ld.getByRole('button', { name: 'Use Pat' }).waitFor();
check('a saved Open Peeps character shows, named with its set', /Pat\s*Open Peeps/.test(await ld.locator('.char-saved-grid').innerText()));
eq('the Saved tab passes axe in light', await axeViolations(lt, '[role="dialog"]'), []);
await ld.getByRole('button', { name: 'Use Pat' }).click();
await lt.waitForFunction(() => document.querySelector('[role="dialog"] select')?.value === 'openPeeps');
await ld.getByRole('button', { name: 'Add to this slide' }).click();
const ltPic = await lt.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props.character);
eq('using it switches to Open Peeps and adds that character', [ltPic.generator, ltPic.parts.pose, ltPic.colors.fill], ['openPeeps', 'standing/WalkingWB', '#fde68a']);

// ---- theme colors: the top follows the course theme; skin never does -----------------------
await lt.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: null, blockIds: [] }); }, make());
await lt.keyboard.press('Control+k');
await lt.keyboard.type('character');
await lt.keyboard.press('Enter');
await ld.locator('.char-preview svg').waitFor();
await ld.locator('select').selectOption('midline');
await ld.getByRole('tab', { name: 'Pose', exact: true }).waitFor();
check('skin offers no theme colors', await ld.getByRole('group', { name: 'Skin, theme colors' }).count() === 0);
await ld.getByRole('button', { name: 'Top theme Accent 2' }).click();
const accent2 = await lt.evaluate(() => window.__forgeStore.getState().project.theme?.colors?.accent2 ?? '#C0504D');
check('the preview draws the theme color', (await ld.locator('.char-preview').innerHTML()).toLowerCase().includes(accent2.toLowerCase()));
await ld.getByRole('button', { name: 'Add to this slide' }).click();
const themedPic = () => lt.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props);
let tp = await themedPic();
eq('the character keeps the theme color, not a hex', tp.character.colors.top, 'theme:accent2');
await lt.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.theme = { ...p.theme, accent: '#00cc88', colors: { ...(p.theme?.colors ?? {}), accent2: '#00CC88' } }; }));
await lt.waitForFunction(() => atob(window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props.src.split(',')[1]).includes('#00cc88'), null, { timeout: 5000 }).catch(() => {});
tp = await themedPic();
check('a new theme color redraws the character', svgOf(tp.src).includes('#00cc88'));
check('and its pose and face states', Object.values((await lt.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].customStates)) ?? {}).every((st) => !st.src || svgOf(st.src).includes('#00cc88')));

eq('no page errors', errors, []);
await browser.close();
finish();
