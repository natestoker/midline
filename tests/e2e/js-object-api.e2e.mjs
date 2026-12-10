// Storyline's JavaScript API in Execute JavaScript and code blocks:
// object() properties and handlers, getVar / setVar, GetPlayer, layers,
// slide jumps, update() and keydown() stopping when the slide changes.
import { check, eq, finish, launch, playerPage, axeViolations, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();

const shape = (id, name, x, y, fill) => ({ id, type: 'shape', name, x, y, w: 100, h: 100, props: { kind: 'rectangle', fill, borderColor: 'transparent', borderWidth: 0, cornerRadius: 0 } });
const readout = { ...f.createBlock('varDisplay', 600, 20), id: 'readout', x: 600, y: 20, w: 240, h: 60, props: { ...f.createBlock('varDisplay', 0, 0).props, reference: 'Count', label: '' } };
const code = { ...f.createBlock('code', 600, 120), id: 'code1', name: 'Code', x: 600, y: 120, w: 240, h: 60, props: { html: '<p id="cb"></p>', css: 'p { color: #1c211d; margin: 0; }', js: "root.querySelector('#cb').textContent = 'count ' + getVar('Count') + ' of ' + slideWidth();" } };
const js = (id, event, code, extra = {}) => ({ id, event, conditions: [], actions: [{ type: 'executeJs', code }], ...extra });

const project = f.createDemoProject();
project.banks = [];
project.variables = [{ id: 'vc', name: 'Count', type: 'number', defaultValue: 2 }];
project.slides = [
  {
    id: 's1', name: 'First', width: 960, height: 540,
    triggers: [
      js('load', 'onSlideLoad', `
        window.__ticks = 0;
        update(function () { window.__ticks++; });
        keydown(function (e) { if (e.key === 'k') setVar('Count', 99); });
        object('Go').click(function () { jumpToSlide('Second'); });`),
      js('boxClick', 'onClick', `
        var o = object('Box');
        o.x = 300; o.rotation = 45; o.opacity = 50; o.state = 'Selected';
        setVar('Count', getVar('Count') + 1);
        showLayer('Popup');
        window.__sl = { x: o.x, y: o.y, rot: o.rotation, op: o.opacity, w: o.width, state: o.state, trig: triggerObject.name,
          gp: GetPlayer().GetVar('Count'), builtIn: getVar('Project.TotalSlides'), sw: slideWidth(), sh: slideHeight() };`, { sourceBlockId: 'box' })
    ],
    layers: [
      { id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [shape('box', 'Box', 100, 100, '#336699'), shape('go', 'Go', 100, 300, '#993333'), readout, code] },
      { id: 'pop', name: 'Popup', visibleByDefault: false, blocks: [shape('popBox', 'Popup box', 400, 300, '#339966')] }
    ]
  },
  { id: 's2', name: 'Second', width: 960, height: 540, triggers: [], layers: [{ id: 'base2', name: 'Base layer', visibleByDefault: true, blocks: [shape('there', 'There', 50, 50, '#999999')] }] }
];

const pl = await playerPage(browser, project);
await pl.waitForTimeout(300);
check('a code block sees getVar and slideWidth', (await pl.locator('#cb').innerText()) === 'count 2 of 960', await pl.locator('#cb').innerText());
eq('a block given a click handler by script is a named, focusable button', await pl.locator('[data-block-id="go"]').evaluate((el) => [el.getAttribute('role'), el.tabIndex, el.getAttribute('aria-label')]), ['button', 0, 'Go']);
eq('axe: scripted slide', await axeViolations(pl, '.player-stage'), []);
const before = await pl.locator('[data-block-id="box"]').boundingBox();
await pl.locator('[data-block-id="box"]').click();
await pl.waitForTimeout(300);
const got = await pl.evaluate(() => window.__sl);
eq('object() reads back what it set, in slide pixels and percent', [got.x, got.y, got.rot, got.op, got.w, got.state], [300, 100, 45, 50, 100, 'Selected']);
eq('triggerObject is the clicked object; GetPlayer and built-ins work', [got.trig, got.gp, got.builtIn, got.sw, got.sh], ['Box', 3, 2, 960, 540]);
const fx = await pl.locator('[data-block-id="box"] .block-fx').boundingBox();
const k = before.width / 100;
check('the object really moved 200 slide pixels to the right', Math.abs((fx.x + fx.width / 2) - (before.x + before.width / 2) - 200 * k) < 3, JSON.stringify([before, fx]));
check('setVar shows in a variable readout', (await pl.locator('[data-block-id="readout"]').innerText()).includes('3'));
check('showLayer by name shows the layer', await pl.locator('[data-block-id="popBox"]').isVisible());
const t1 = await pl.evaluate(() => window.__ticks);
await pl.waitForTimeout(300);
check('update() runs every frame', (await pl.evaluate(() => window.__ticks)) > t1 + 5);
await pl.keyboard.press('k');
await pl.waitForTimeout(150);
check('keydown() handler runs', (await pl.locator('[data-block-id="readout"]').innerText()).includes('99'));
await pl.locator('[data-block-id="go"]').click();
await pl.waitForTimeout(400);
check('a click handler set with object().click() jumps by slide title', await pl.locator('[data-block-id="there"]').isVisible());
const t2 = await pl.evaluate(() => window.__ticks);
await pl.waitForTimeout(300);
eq('update() stops when the learner leaves the slide', await pl.evaluate(() => window.__ticks), t2);
await pl.context().close();

await browser.close();
finish();
