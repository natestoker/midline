// The Format tab: shows with a selection, holds what fits it, changes every
// selected object, and opens when an existing object is clicked.
import { axeViolations, check, eq, finish, launch, editorPage } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);
const project = async () => ed.evaluate(() => window.__forgeStore.getState().project);
// The sample course's title slide has no shapes of its own.
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { for (const [id, x] of [['box', 80], ['box2', 280]]) p.slides[0].layers[0].blocks.push({ id, name: id, type: 'shape', x, y: 540, w: 160, h: 100, props: { kind: 'hexagon', fill: '#3ddc97', borderColor: '#1fa871', borderWidth: 2, cornerRadius: 8 } }); }));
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

// Several objects: the tab stays and a change reaches all of them.
await ed.evaluate(({ l, id }) => window.__forgeStore.getState().mutate((p) => {
  const layer = p.slides[0].layers.find((x) => x.id === l);
  const src = layer.blocks.find((b) => b.id === id);
  const box = (n, y, props) => ({ ...structuredClone(src), id: `fmt-${n}`, name: `Box ${n}`, x: 700, y, w: 200, h: 50, start: 0, animIn: undefined, props: { ...structuredClone(src.props), ...props } });
  layer.blocks.push(
    box('a', 20, { html: '<div>Box A</div>', fontSize: 20, color: '#ff0000', align: 'left' }),
    box('b', 80, { html: '<div>Box B</div>', fontSize: 30, color: '#0000ff', align: 'left' })
  );
}), { l: baseId, id: textBlock.id });
const blockOf = async (id) => (await project()).slides[0].layers[0].blocks.find((b) => b.id === id);
const both = async (fn) => [fn(await blockOf('fmt-a')), fn(await blockOf('fmt-b'))];
const boxA = ed.locator('[data-block-id="fmt-a"]').first();
const boxB = ed.locator('[data-block-id="fmt-b"]').first();
await boxA.click();
await boxB.click({ modifiers: ['Shift'] });
check('Shift+click on a second text box keeps the Format tab open', (await formatTab.getAttribute('class')).includes('active'));
check('it says how many text boxes it changes', (await rb.innerText()).toLowerCase().includes('2 text boxes'), await rb.innerText());
eq('a size that differs shows as mixed', [await rb.getByLabel('Font size').inputValue(), await rb.getByLabel('Font size').getAttribute('placeholder')], ['', 'Mixed']);
eq('a color that differs shows as mixed', await rb.getByLabel('Text color (hex)').getAttribute('placeholder'), 'Mixed');
eq('an alignment they share shows as set', await rb.getByLabel('Align left').getAttribute('aria-pressed'), 'true');
eq('opening the tab changed nothing', await both((b) => [b.props.fontSize, b.props.color]), [[20, '#ff0000'], [30, '#0000ff']]);
await ed.waitForTimeout(450);
await rb.getByLabel('Text color (hex)').fill('#00aa55');
await rb.getByLabel('Text color (hex)').press('Enter');
eq('one color change reaches both text boxes', await both((b) => b.props.color), ['#00aa55', '#00aa55']);
eq('and both are drawn in it', await Promise.all([boxA, boxB].map((l) => l.getByText('Box').first().evaluate((e) => getComputedStyle(e).color))), ['rgb(0, 170, 85)', 'rgb(0, 170, 85)']);
eq('the other settings are left alone', await both((b) => b.props.fontSize), [20, 30]);
if (process.env.SHOT2) await ed.screenshot({ path: process.env.SHOT2 });
eq('the tab passes axe with several objects', await axeViolations(ed, '.ribbon'), []);
await ed.evaluate(() => window.__forgeStore.getState().undo());
eq('one undo takes it back from both', await both((b) => b.props.color), ['#ff0000', '#0000ff']);
await boxA.click();
await boxB.click({ modifiers: ['Shift'] });
await ed.waitForTimeout(450);
await rb.getByLabel('Text color', { exact: true }).fill('#123456');
await ed.waitForTimeout(200);
eq('the color picker reaches both too', await both((b) => b.props.color), ['#123456', '#123456']);
await rb.getByLabel('Theme colors for Text color').click();
await ed.locator('.theme-menu [data-theme-slot="accent1"][data-theme-row="0"]').click();
eq('a theme color reaches both', await both((b) => b.props.color), ['theme:accent1', 'theme:accent1']);
await rb.getByLabel('Font size').click();
await ed.keyboard.press('Control+A');
await ed.keyboard.type('48');
eq('a size typed digit by digit is the size they get', [await rb.getByLabel('Font size').inputValue(), ...await both((b) => b.props.fontSize)], ['48', 48, 48]);
await ed.keyboard.press('Control+A');
await ed.keyboard.type('4');
await ed.keyboard.press('Tab');
eq('a size below the smallest is not taken', [await rb.getByLabel('Font size').inputValue(), ...await both((b) => b.props.fontSize)], ['48', 48, 48]);
await rb.getByLabel('Font size').fill('24');
await rb.getByLabel('Bold').click();
await rb.getByLabel('Align center').click();
eq('size, bold and alignment reach both', await both((b) => [b.props.fontSize, b.props.fontWeight, b.props.align]), [[24, 700, 'center'], [24, 700, 'center']]);

// A text box and a shape: each group changes the objects it fits.
await ed.evaluate(({ s, l, b }) => window.__forgeStore.getState().select({ slideId: s, layerId: l, blockId: 'fmt-a', blockIds: ['fmt-a', b] }), { s: slideId, l: baseId, b: shapeBlock.id });
await ed.waitForTimeout(200);
eq('a text box and a shape show both sets of settings', [await rb.getByLabel('Text color', { exact: true }).count(), await rb.getByLabel('Fill color', { exact: true }).count()], [1, 1]);
await rb.getByLabel('Outline weight').fill('4');
eq('the outline goes to the shape only', [(await blockOf(shapeBlock.id)).props.borderWidth, 'borderWidth' in (await blockOf('fmt-a')).props], [4, false]);
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { const l = p.slides[0].layers[0]; l.blocks = l.blocks.filter((b) => !b.id.startsWith('fmt-')); }));

// Two shapes, one without a fill: No fill is neither on nor off.
const shapeIds = (await project()).slides[0].layers[0].blocks.filter((b) => b.type === 'shape').slice(0, 2).map((b) => b.id);
await ed.evaluate(({ l, ids }) => {
  const st = window.__forgeStore.getState();
  st.updateBlock(ids[0], (b) => { b.props.noFill = true; });
  st.select({ layerId: l, blockId: ids[0], blockIds: ids });
}, { l: baseId, ids: shapeIds });
const noFill = rb.getByLabel('No fill');
await noFill.waitFor();
const boxState = () => noFill.evaluate((e) => [e.checked, e.indeterminate]);
const noFills = async () => Promise.all(shapeIds.map(async (id) => !!(await blockOf(id)).props.noFill));
eq('No fill shows as mixed when the shapes differ', await boxState(), [false, true]);
await noFill.click();
eq('a click takes the fill off both', [await noFills(), await boxState()], [[true, true], [true, false]]);
await noFill.click();
eq('and another puts it back on both', [await noFills(), await boxState()], [[false, false], [false, false]]);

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
