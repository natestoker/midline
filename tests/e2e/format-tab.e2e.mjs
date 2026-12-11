// The Format tab: shows with one selected object, holds what fits that
// object, and opens when an existing object is clicked.
import { axeViolations, check, eq, finish, launch, editorPage } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);
const project = async () => ed.evaluate(() => window.__forgeStore.getState().project);
const slideId = (await project()).slides[0].id;
const baseId = (await project()).slides[0].layers[0].id;
const first = (await project()).slides[0].layers[0].blocks;
const textBlock = first.find((b) => b.type === 'text');
const shapeBlock = first.find((b) => b.type === 'shape');
const rb = ed.locator('.ribbon');
const formatTab = ed.locator('.ribbon-tab', { hasText: 'Format' });

eq('no Format tab with nothing selected', await formatTab.count(), 0);

// A click on a text object opens Format.
await ed.locator(`[data-block-id="${textBlock.id}"]`).first().click();
await formatTab.waitFor();
check('the Format tab is the active tab after clicking text', (await formatTab.getAttribute('class')).includes('active'));
check('text gets font, size and alignment', (await rb.getByLabel('Font', { exact: true }).count()) === 1 && (await rb.getByLabel('Font size').count()) === 1 && (await rb.getByLabel('Align center').count()) === 1);
await rb.getByLabel('Font size').fill('52');
await rb.getByLabel('Align center').click();
const wasBold = ((await project()).slides[0].layers[0].blocks.find((b) => b.id === textBlock.id).props.fontWeight ?? 400) >= 600;
await rb.getByLabel('Bold').click();
let t = (await project()).slides[0].layers[0].blocks.find((b) => b.id === textBlock.id).props;
eq('the controls change the text', [t.fontSize, t.align, (t.fontWeight ?? 400) >= 600], [52, 'center', !wasBold]);
await rb.getByLabel('Width').fill('777');
eq('size and position are here too', (await project()).slides[0].layers[0].blocks.find((b) => b.id === textBlock.id).w, 777);
if (process.env.SHOT) await ed.screenshot({ path: process.env.SHOT });
eq('the Format tab passes axe', await axeViolations(ed, '.ribbon'), []);

// A shape gets fill and outline.
await ed.locator(`[data-block-id="${shapeBlock.id}"]`).first().click();
check('a shape has fill, outline and corners', (await rb.getByLabel('Fill color').count()) >= 1 && (await rb.getByLabel('Outline weight').count()) === 1, JSON.stringify([await rb.getByLabel('Fill color').count(), await rb.getByLabel('Outline weight').count(), (await project()).slides[0].layers[0].blocks.length]));
await rb.getByLabel('Outline weight').fill('9');
eq('outline weight changes', (await project()).slides[0].layers[0].blocks.find((b) => b.id === shapeBlock.id).props.borderWidth, 9);

// Two objects: the tab goes away.
await ed.evaluate(({ s, l, a, b }) => window.__forgeStore.getState().select({ slideId: s, layerId: l, blockId: a, blockIds: [a, b] }), { s: slideId, l: baseId, a: textBlock.id, b: shapeBlock.id });
await ed.waitForTimeout(200);
eq('no Format tab with two objects selected', await formatTab.count(), 0);
check('and the Arrange tab shows instead', (await ed.locator('.ribbon-tab.active').innerText()).trim() === 'Arrange');

// Adding an object from Insert stays on Insert.
await ed.evaluate(() => window.__forgeStore.getState().select({ blockId: null, blockIds: [] }));
await ed.locator('.ribbon-tab', { hasText: 'Insert' }).click();
const before = (await project()).slides[0].layers[0].blocks.length;
await ed.getByRole('button', { name: 'Button', exact: true }).first().click();
await ed.waitForTimeout(300);
check('an object was added', (await project()).slides[0].layers[0].blocks.length === before + 1);
check('and the ribbon stayed on Insert', (await ed.locator('.ribbon-tab.active').innerText()).trim() === 'Insert');
check('the new object still offers a Format tab', (await formatTab.count()) === 1);

// A new text box from Insert opens on Format, ready to type in.
await ed.evaluate(() => window.__forgeStore.getState().select({ blockId: null, blockIds: [] }));
await ed.locator('.ribbon-tab', { hasText: 'Insert' }).click();
const beforeText = (await project()).slides[0].layers[0].blocks.length;
await ed.getByRole('button', { name: 'Text', exact: true }).first().click();
await ed.waitForTimeout(400);
check('a text box was added', (await project()).slides[0].layers[0].blocks.length === beforeText + 1);
check('the ribbon moved to Format for it', (await ed.locator('.ribbon-tab.active').innerText()).trim() === 'Format');
check('with font and size in reach', (await rb.getByLabel('Font size').count()) === 1);
check('and the box is open for typing', (await ed.locator('.text-block.editing[contenteditable]').count()) === 1);
await ed.keyboard.press('Control+A');
await ed.keyboard.type('Hello there');
await ed.locator('.stage').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
await ed.waitForTimeout(300);
check('typing lands in the box', (await project()).slides[0].layers[0].blocks.some((b) => b.type === 'text' && String(b.props.html).includes('Hello there')));

await browser.close();
finish();
