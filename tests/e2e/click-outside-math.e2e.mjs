// "Clicks outside an object" in the player, and "add another variable" in
// the trigger editor.
import { check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const browser = await launch();
const box = (id, name, x, y) => ({ id, type: 'shape', name, x, y, w: 200, h: 100, props: { kind: 'rectangle', fill: '#336699' } });
const project = {
  id: 'p', title: 'Outside', variables: [{ id: 'n', name: 'Outs', type: 'number', defaultValue: 0 }, { id: 'b', name: 'Bonus', type: 'number', defaultValue: 5 }],
  slides: [{
    id: 's1', name: 'One', width: 960, height: 540, timeline: { duration: 5, autoAdvance: false },
    triggers: [
      { id: 't1', event: 'onClick', sourceBlockId: 'open', conditions: [], actions: [{ type: 'showLayer', layerId: 'pop' }] },
      { id: 't2', event: 'onClickOutside', sourceBlockId: 'panel', conditions: [], actions: [{ type: 'mathVariable', variableId: 'n', op: 'add', fromVariableId: 'b' }, { type: 'hideLayer', layerId: 'pop' }] }
    ],
    layers: [
      { id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [box('open', 'Open', 40, 40), { id: 'tx', type: 'text', name: 'Shows', x: 40, y: 300, w: 400, h: 50, props: { html: '<p>Outs: %Outs%</p>' } }] },
      { id: 'pop', name: 'Pop', visibleByDefault: false, blocks: [box('panel', 'Panel', 500, 200)] }
    ]
  }]
};
const pg = await playerPage(browser, project);
const outs = async () => (await pg.locator('[data-block-id="tx"]').innerText()).trim();
await pg.locator('[data-block-id="open"]').click();
await pg.waitForTimeout(300);
check('the layer opens', await pg.locator('[data-block-id="panel"]').isVisible());
eq('the click that opened the layer is not counted as outside the panel', await outs(), 'Outs: 0');
// The panel has no triggers of its own, so clicks pass through it to the
// slide: click its middle by position, as a learner would.
const pb = await pg.locator('[data-block-id="panel"]').boundingBox();
await pg.mouse.click(pb.x + pb.width / 2, pb.y + pb.height / 2);
await pg.waitForTimeout(200);
eq('a click on the panel is not outside it', [await outs(), await pg.locator('[data-block-id="panel"]').isVisible()], ['Outs: 0', true]);
const st = await pg.locator('.player-stage').boundingBox();
await pg.mouse.click(st.x + st.width * 0.9, st.y + st.height * 0.9);
await pg.waitForTimeout(300);
eq('a click off the panel adds Bonus and closes the layer', [await outs(), await pg.locator('[data-block-id="panel"]').isVisible()], ['Outs: 5', false]);

// ---- editor: "Add" with "By what" set to a variable ----------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), { ...project, slides: [{ ...project.slides[0], triggers: [{ id: 't9', event: 'onClick', sourceBlockId: 'open', conditions: [], actions: [{ type: 'mathVariable', variableId: 'n', op: 'add', value: 1 }] }] }] });
await ed.locator('.rtab', { hasText: 'Triggers' }).click();
await ed.locator('.tp-card').first().click();
await ed.locator('.tp-card.open .tp-chip', { hasText: 'plus 1' }).click();
await ed.getByLabel('By what').selectOption({ label: 'Bonus' });
const a = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].triggers[0].actions[0]);
eq('the action adds the Bonus variable', [a.op, a.fromVariableId], ['add', 'b']);
check('the By number box hides', !(await ed.getByLabel('By', { exact: true }).isVisible().catch(() => false)));
await ed.keyboard.press('Escape');
check('the chip says plus Bonus', await ed.locator('.tp-card.open .tp-chip', { hasText: 'plus Bonus' }).isVisible());

await browser.close();
finish();
