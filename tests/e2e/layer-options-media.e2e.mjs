// Layer options (hide other layers, hide base objects, block base), media
// that plays to its end, a field losing focus, Set focus and variable math,
// in the real player.
import { check, eq, finish, launch, demoProject, playerPage, editorPage, factory, axeViolations } from './harness.mjs';

// A quarter second of silence as a WAV data URL: plays and ends quickly.
function silentWav(seconds = 0.25, rate = 8000) {
  const n = Math.round(seconds * rate);
  const buf = Buffer.alloc(44 + n);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate, 28); buf.writeUInt16LE(1, 32); buf.writeUInt16LE(8, 34); buf.write('data', 36); buf.writeUInt32LE(n, 40);
  buf.fill(128, 44);
  return `data:audio/wav;base64,${buf.toString('base64')}`;
}

const browser = await launch();
const project = await demoProject((p, f) => {
  const s = p.slides[0];
  const base = s.layers[0];
  const mkText = (name, x, y, html) => { const b = f.createBlock('text', x, y); b.name = name; b.props.html = `<p>${html}</p>`; return b; };
  const audio = f.createBlock('audio', 20, 400); audio.id = 'blk_audio'; audio.props.src = silentWav(); audio.props.controls = true; audio.props.autoplay = false;
  const field = f.createBlock('textEntry', 20, 300); field.id = 'blk_field';
  const baseMarker = mkText('Base marker', 600, 20, 'BASEMARK'); baseMarker.id = 'blk_basemark';
  const under = f.createBlock('button', 600, 120); under.id = 'blk_under'; under.name = 'Under';
  const readout = mkText('Readout', 600, 300, 'V:%n%|%ended%|%blurred%|%clicks%'); readout.id = 'blk_readout'; readout.w = 340;
  base.blocks.push(audio, field, baseMarker, under, readout);
  const layer = (id, name, extra) => { const l = f.createLayer(name, false); l.id = id; Object.assign(l, extra); return l; };
  const a = layer('lay_a', 'A', {}); a.blocks.push(mkText('A text', 20, 20, 'LAYER A'));
  const b = layer('lay_b', 'B', { hideOthers: true, hideBase: true }); b.blocks.push(mkText('B text', 20, 60, 'LAYER B'));
  const c = layer('lay_c', 'C', { blockBase: true }); c.blocks.push(mkText('C text', 20, 100, 'LAYER C'));
  s.layers.push(a, b, c);
  p.variables.push(
    { id: 'v_n', name: 'n', type: 'number', defaultValue: 6 },
    { id: 'v_ended', name: 'ended', type: 'boolean', defaultValue: false },
    { id: 'v_blurred', name: 'blurred', type: 'boolean', defaultValue: false },
    { id: 'v_clicks', name: 'clicks', type: 'number', defaultValue: 0 }
  );
  s.triggers = [
    { id: 'k1', event: 'onKeyPress', key: '1', conditions: [], actions: [{ type: 'showLayer', layerId: 'lay_a' }] },
    { id: 'k2', event: 'onKeyPress', key: '2', conditions: [], actions: [{ type: 'showLayer', layerId: 'lay_b' }] },
    { id: 'k3', event: 'onKeyPress', key: '3', conditions: [], actions: [{ type: 'hideLayer', layerId: 'lay_b' }, { type: 'showLayer', layerId: 'lay_c' }] },
    { id: 'k4', event: 'onKeyPress', key: '4', conditions: [], actions: [{ type: 'hideLayer', layerId: 'lay_c' }] },
    { id: 'kp', event: 'onKeyPress', key: 'p', conditions: [], actions: [{ type: 'playAudio', blockId: 'blk_audio' }] },
    { id: 'kf', event: 'onKeyPress', key: 'f', conditions: [], actions: [{ type: 'setFocus', blockId: 'blk_field' }] },
    { id: 'km', event: 'onKeyPress', key: 'm', conditions: [], actions: [{ type: 'mathVariable', variableId: 'v_n', op: 'multiply', value: 7 }] },
    { id: 'end', event: 'onMediaEnd', sourceBlockId: 'blk_audio', conditions: [], actions: [{ type: 'setVariable', variableId: 'v_ended', value: true }] },
    { id: 'blur', event: 'onLoseFocus', sourceBlockId: 'blk_field', conditions: [], actions: [{ type: 'setVariable', variableId: 'v_blurred', value: true }] },
    { id: 'click', event: 'onClick', sourceBlockId: 'blk_under', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v_clicks', delta: 1 }] }
  ];
});
const page = await playerPage(browser, project);
// n | ended | blurred | clicks, from a text block that shows them.
const vars = async () => {
  const t = (await page.locator('[data-block-id="blk_readout"]').innerText()).trim().replace(/^V:/, '');
  const [n, ended, blurred, clicks] = t.split('|');
  return { v_n: Number(n), v_ended: ended === 'true', v_blurred: blurred === 'true', v_clicks: Number(clicks) };
};
const shown = (text) => page.locator('.player-stage').getByText(text, { exact: true }).isVisible().catch(() => false);
const press = async (k) => { await page.locator('body').focus().catch(() => {}); await page.keyboard.press(k); await page.waitForTimeout(250); };
// Keys go to the page body, not the text field.
await page.locator('main.player-main').click({ position: { x: 5, y: 5 } }).catch(() => {});

await press('1');
check('layer A shows', await shown('LAYER A'));
await press('2');
check('a hide-others layer hides layer A', !(await shown('LAYER A')));
check('it shows itself', await shown('LAYER B'));
check('hide base objects hides the base text', !(await shown('BASEMARK')));
await press('3');
check('the base comes back when that layer hides', await shown('BASEMARK'));
check('a block-base layer does not dim the slide', (await page.locator('.player-modal-backdrop').count()) === 0);
await page.locator('[data-block-id="blk_under"]').click({ force: true, timeout: 1500 }).catch(() => {});
await page.waitForTimeout(200);
eq('clicks under a block-base layer do not land', (await vars()).v_clicks, 0);
await press('4');
await page.locator('[data-block-id="blk_under"] button, [data-block-id="blk_under"]').first().click();
await page.waitForTimeout(200);

await press('p');
await page.waitForTimeout(900);
await press('f');
const focusedIn = await page.evaluate(() => !!document.activeElement?.closest('[data-block-id="blk_field"]'));
check('Set focus moved focus into the text field', focusedIn);
await page.locator('main.player-main').click({ position: { x: 5, y: 5 } });
await page.waitForTimeout(200);
await press('m');

// Read the variables back through text that shows them.
const values = await vars();
eq('media end trigger ran', values.v_ended, true);
eq('lose focus trigger ran', values.v_blurred, true);
eq('multiply ran', values.v_n, 42);
eq('a click lands once the block-base layer is gone', values.v_clicks, 1);

// ---- Editor: the variable math tray and the layer switches, in both themes
const f = await factory();
for (const theme of ['dark', 'light']) {
  const p = f.createProject('Editor');
  const s1 = f.createSlide('One');
  p.slides = [s1];
  p.variables.push({ id: 'v_n', name: 'n', type: 'number', defaultValue: 6 });
  s1.layers.push({ id: 'popL', name: 'Popup', visibleByDefault: false, blocks: [] });
  s1.triggers = [{ id: 't1', event: 'onKeyPress', key: 'm', conditions: [], actions: [{ type: 'mathVariable', variableId: 'v_n', op: 'multiply', value: 7 }] }];
  const ed = await editorPage(browser, undefined, theme);
  await ed.evaluate((pr) => window.__forgeStore.getState().setProject(pr), p);
  await ed.waitForTimeout(500);
  await ed.locator('.rtab', { hasText: 'Triggers' }).click();
  await ed.waitForTimeout(200);
  await ed.locator('.tp-card').first().locator('.tp-summary').click();
  await ed.waitForTimeout(200);
  await ed.locator('.tp-chip', { hasText: 'times 7' }).click();
  await ed.waitForTimeout(200);
  await ed.locator('select[aria-label="Operation"]').selectOption('random');
  await ed.waitForTimeout(200);
  check(`${theme}: the sentence follows the operation`, (await ed.locator('.tp-card').first().innerText()).includes('Set n to a random whole number from 1 to 10'));
  eq(`${theme}: no axe violations in the trigger card`, (await axeViolations(ed, '.tp-card')).map((v) => v.id ?? v), []);
  await ed.locator('.layer-item', { hasText: 'Popup' }).click();
  await ed.waitForTimeout(200);
  await ed.locator('.layer-item', { hasText: 'Popup' }).locator('label', { hasText: 'Block clicks underneath' }).locator('input').check();
  await ed.waitForTimeout(200);
  eq(`${theme}: the layer switch is saved`, await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[1].blockBase), true);
  eq(`${theme}: no axe violations in the layers panel`, (await axeViolations(ed, '.layers-list')).map((v) => v.id ?? v), []);
  await ed.context().close();
}

await browser.close();
finish();
