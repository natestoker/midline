// The gallery of ready-made slides: Slides panel > Add a ready-made slide.
import { axeViolations, check, eq, finish, launch, editorPage, playerPage, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const p = f.createDemoProject();
p.banks = [];
p.variables = [];
p.slides = [{ ...f.createSlide('One'), id: 's1', width: 960, height: 540 }, { ...f.createSlide('Two'), id: 's2', width: 960, height: 540 }];
const ed = await editorPage(browser, { width: 1400, height: 900 });
const errors = [];
ed.on('pageerror', (e) => errors.push(String(e)));
await ed.evaluate((x) => { const s = window.__forgeStore.getState(); s.setProject(x); s.select({ slideId: 's1', layerId: x.slides[0].layers[0].id, blockId: null }); }, p);
const project = () => ed.evaluate(() => window.__forgeStore.getState().project);

await ed.getByRole('button', { name: 'Add a ready-made slide' }).click();
const dialog = ed.getByRole('dialog');
await dialog.waitFor();
await ed.waitForTimeout(600);
if (process.env.SHOTS) await ed.screenshot({ path: `${process.env.SHOTS}/gallery.png` });
eq('fourteen to pick from', await dialog.locator('.ns-card').count(), 14);
eq('axe: the gallery', await axeViolations(ed, '[role=dialog]'), []);
await dialog.locator('.ns-name', { hasText: 'Multiple choice' }).first().focus();
await ed.keyboard.press('Enter');
await dialog.waitFor({ state: 'hidden' });
const after = await project();
eq('it goes after the slide in hand', after.slides.map((s) => s.id === 's1' ? 'one' : s.id === 's2' ? 'two' : 'new'), ['one', 'new', 'two']);
eq('at the size of the course', [after.slides[1].width, after.slides[1].height], [960, 540]);
check('with its variable', after.variables.length > 0);
eq('and is selected', await ed.evaluate(() => { const s = window.__forgeStore.getState(); return s.selection.slideId === s.project.slides[1].id; }), true);
await ed.evaluate(() => window.__forgeStore.getState().undo());
eq('one undo takes it all back', await project().then((x) => [x.slides.length, x.variables.length]), [2, 0]);

// The click-to-reveal slides work as they are.
await ed.keyboard.press('Control+k');
await ed.waitForTimeout(300);
await ed.keyboard.type('slide from a template');
await ed.waitForTimeout(300);
await ed.keyboard.press('Enter');
await dialog.locator('.ns-name', { hasText: 'Pop-up' }).first().click();
const made = (await project());
const slide = made.slides[1];
const opens = slide.triggers.find((t) => t.actions.some((a) => a.type === 'showLayer'));
check('the popup slide has a trigger that opens its layer', !!opens);
const pl = await playerPage(browser, { ...made, slides: [slide] });
const layerBlock = slide.layers[1].blocks[0].id;
await pl.locator(`[data-block-id="${opens.sourceBlockId}"]`).click();
await pl.locator(`[data-block-id="${layerBlock}"]`).waitFor();
check('and it opens in the player', true);
eq('no page errors', errors, []);
await browser.close();
finish();
