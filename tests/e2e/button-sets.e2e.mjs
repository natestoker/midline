// Button sets and check box / radio button controls: in the player (mouse
// and keyboard, what screen readers hear), in the editor, and in the
// Storyline file.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const btn = (id, label, x, y, extra = {}, props = {}) => { const b = f.createBlock('button', x, y); return { ...b, id, name: label, w: 220, h: 48, ...extra, props: { ...b.props, label, ...props } }; };
const project = f.createDemoProject();
project.banks = [];
project.variables = [];
project.slides = [{
  id: 's1', name: 'Choose', width: 960, height: 540, triggers: [],
  layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
    btn('small', 'Small', 40, 40, { buttonSet: 'Size' }), btn('large', 'Large', 300, 40, { buttonSet: 'Size' }),
    btn('tea', 'Tea', 40, 160, { buttonSet: 'Drink' }, { control: 'radio', textColor: '#1c211d' }),
    btn('coffee', 'Coffee', 40, 220, { buttonSet: 'Drink' }, { control: 'radio', textColor: '#1c211d' }),
    btn('milk', 'Add milk', 40, 320, {}, { control: 'checkbox', textColor: '#1c211d' })
  ] }]
}];

// ---- the player ---------------------------------------------------------------------
const pl = await playerPage(browser, project);
const el = (id) => pl.locator(`[data-block-id="${id}"]`);
const attrs = async (id, a) => el(id).getAttribute(a);
eq('a radio button is a radio to screen readers, not checked yet', [await attrs('tea', 'role'), await attrs('tea', 'aria-checked')], ['radio', 'false']);
eq('a check box is a checkbox', [await attrs('milk', 'role'), await attrs('milk', 'aria-checked')], ['checkbox', 'false']);
eq('a button set member is a toggle button', [await attrs('small', 'role'), await attrs('small', 'aria-pressed')], ['button', 'false']);
await el('small').click();
await el('large').click();
eq('picking Large turns Small off', [await attrs('small', 'aria-pressed'), await attrs('large', 'aria-pressed')], ['false', 'true']);
check('the picked member shows an outline when it has no Selected look', await el('large').evaluate((n) => n.classList.contains('set-selected') && getComputedStyle(n).outlineStyle === 'solid'));
await el('tea').click();
await el('coffee').click();
eq('radio buttons in a set: Coffee on, Tea off', [await attrs('tea', 'aria-checked'), await attrs('coffee', 'aria-checked')], ['false', 'true']);
check('the radio draws its dot', await el('coffee').locator('.btn-block-ctl-dot').count() === 1 && await el('tea').locator('.btn-block-ctl-dot').count() === 0);
await el('milk').focus();
await pl.keyboard.press('Space');
eq('Space ticks the check box', await attrs('milk', 'aria-checked'), 'true');
check('which draws its tick', await el('milk').locator('.btn-block-ctl-mark svg').count() === 1);
await pl.keyboard.press('Enter');
eq('Enter unticks it', await attrs('milk', 'aria-checked'), 'false');
eq('the player has no axe violations', await axeViolations(pl, '.player-stage'), []);
await pl.context().close();

// ---- the editor ---------------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', blockId: 'milk' }); }, project);
await ed.waitForTimeout(300);
check('the canvas draws the check box', await ed.locator('.stage-block .btn-block-ctl-face.checkbox').count() === 1);
const drawAs = ed.getByLabel('Draw as');
eq('the button says it draws as a check box', await drawAs.inputValue(), 'checkbox');
await drawAs.selectOption('radio');
eq('choosing Radio button saves it', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[4].props.control), 'radio');
const setHead = ed.locator('[data-section="buttonset"] .insp-fold-head');
check('the object has a Button set section', await setHead.count() === 1);
if (await setHead.getAttribute('aria-expanded') !== 'true') await setHead.click();
await ed.waitForTimeout(200);
await ed.waitForTimeout(150);
await ed.locator('[data-section="buttonset"] select').selectOption('Drink');
eq('picking a set from the list puts it in the set', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[4].buttonSet), 'Drink');
eq('the button set options pass axe', await axeViolations(ed, '.panel-scroll'), []);
await ed.evaluate(() => { const s = window.__forgeStore.getState(); s.select({ slideId: 's1', blockId: 'small', blockIds: ['small', 'milk'] }); });
await ed.waitForTimeout(200);
await ed.getByRole('button', { name: 'Make a button set' }).click();
eq('several selected objects become a new set', await ed.evaluate(() => { const bs = window.__forgeStore.getState().project.slides[0].layers[0].blocks; return [bs[0].buttonSet, bs[4].buttonSet]; }), ['Set 3', 'Set 3']);

// ---- Storyline file -------------------------------------------------------------------
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), project);
await ed.getByRole('button', { name: /^File/ }).click();
const [download] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const file = await download.path();
await ed.waitForSelector('.story-report');
const report = await ed.locator('.story-report').textContent();
check('the report warns about neither sets nor controls', !report.includes('button sets were saved as click triggers') && !report.includes('saved as buttons'), report.slice(0, 400));
await ed.locator('.story-report .btn-accent').click();
const zip = await JSZip.loadAsync(readFileSync(file));
const xml = (await Promise.all(Object.keys(zip.files).filter((n) => /^story\/slides\/slide\w*\.xml$/.test(n)).map((n) => zip.file(n).async('string')))).join('');
const gOf = (name) => new RegExp(`<\\w+ g="([^"]+)"[^>]*name="${name}"`).exec(xml)?.[1];
check('each set member has a Selected state', ['Small', 'Large'].every((n) => new RegExp(`name="${n}"[\\s\\S]*?<state [^>]*name="Selected"`).test(xml)));
// Check boxes and radio buttons are Storyline's own controls, with Storyline's
// own five states.
check('the radios and check box are Storyline controls', ['Tea', 'Coffee'].every((n) => new RegExp(`<radio g="[^"]+"[^>]*name="${n}"`).test(xml)) && /<checkBox g="[^"]+"[^>]*name="Add milk"/.test(xml) && /<radioShapeState [^>]*name="Selected"/.test(xml) && /<checkShapeState [^>]*name="Selected"/.test(xml));
const headOf = (name) => new RegExp(`<\\w+ g="[^"]+"[^>]*name="${name}"[^>]*>`).exec(xml)?.[0] ?? '';
const grpOf = (name) => /grpId="([^"]*)"/.exec(headOf(name))?.[1];
// Storyline's timeline and trigger lists show typeName, not name.
check('objects keep their names in Storyline (typeName)', ['Small', 'Large', 'Tea', 'Coffee'].every((nm) => headOf(nm).includes(`typeName="${nm}"`)), headOf('Small').slice(0, 200));
check('set members are a Storyline button set (one grpId per set)', grpOf('Small') && grpOf('Small') === grpOf('Large') && grpOf('Tea') && grpOf('Tea') === grpOf('Coffee') && grpOf('Tea') !== grpOf('Small'), [grpOf('Small'), grpOf('Large'), grpOf('Tea'), grpOf('Coffee')]);
check('no click triggers stand in for the set any more', !xml.includes(`setStateG="${gOf('Small')}" setStateName="Normal"`));

await browser.close();
finish();
