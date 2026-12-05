// Preview's Why? panel: after a click it says which triggers ran and why the
// others didn't, links back to the trigger, and explains clicks that a
// blocking layer swallows. Also: Logic Guard findings reach the Issues pill.
import { check, eq, finish, launch, editorPage, factory, axeViolations } from './harness.mjs';

const f = await factory();
function course({ modal = false } = {}) {
  const p = f.createProject('Why test');
  p.variables = [{ id: 'v_score', name: 'Points', type: 'number', defaultValue: 40 }];
  const s = p.slides[0];
  const go = f.createBlock('button', 200, 200);
  go.id = 'b_go'; go.name = 'Go'; go.props = { ...go.props, label: 'Go' };
  s.layers[0].blocks = [go];
  const layer = f.createLayer('Cover', modal);
  layer.id = 'l_cover';
  layer.modal = true;
  const close = f.createBlock('button', 20, 20);
  close.id = 'b_close'; close.name = 'Close'; close.props = { ...close.props, label: 'Close' };
  layer.blocks = [close];
  s.layers.push(layer);
  s.triggers = [
    { id: 't_gate', event: 'onClick', sourceBlockId: 'b_go', conditions: [{ variableId: 'v_score', operator: 'gte', value: 80 }], actions: [{ type: 'showLayer', layerId: 'l_cover' }] },
    { id: 't_add', event: 'onClick', sourceBlockId: 'b_go', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v_score', delta: 50 }] },
    { id: 't_close', event: 'onClick', sourceBlockId: 'b_close', conditions: [], actions: [{ type: 'hideLayer', layerId: 'l_cover' }] }
  ];
  return p;
}

const browser = await launch();
const ed = await editorPage(browser);
const load = (p) => ed.evaluate((pr) => window.__forgeStore.getState().setProject(pr), p);
const openPreview = async () => {
  await ed.getByRole('button', { name: /Preview/ }).first().click();
  await ed.waitForTimeout(500);
  const fromStart = ed.locator('.menu button, .menu-item').first();
  if (await fromStart.count()) await fromStart.click();
  await ed.waitForSelector('.preview-overlay .player');
  await ed.waitForTimeout(600);
};

// ---- a held-back trigger, then the same trigger running
await load(course());
await openPreview();
const why = ed.locator('.player-why-btn');
eq('Preview shows a Why? button', await why.count(), 1);
const clash = await ed.evaluate(() => {
  const a = document.querySelector('.player-why-btn').getBoundingClientRect();
  return [...document.querySelectorAll('.player-inspector-btn, .player-info-tabs, .player-hamburger')].some((el) => {
    const b = el.getBoundingClientRect();
    return b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  });
});
check('the Why? button is clear of Live values and the menu', !clash);
const stageBefore = await ed.evaluate(() => document.querySelector('.preview-overlay .player-stage').getBoundingClientRect().width);
await why.click();
await ed.waitForTimeout(400);
const layout = await ed.evaluate(() => {
  const st = document.querySelector('.preview-overlay .player-stage').getBoundingClientRect();
  const dk = document.querySelector('.preview-overlay .player-dock').getBoundingClientRect();
  return { stageRight: st.right, dockLeft: dk.left, stageWidth: st.width };
});
check('the panel docks beside the slide instead of covering it', layout.stageRight <= layout.dockLeft + 1, JSON.stringify(layout));
check('the slide shrinks to make room', layout.stageWidth < stageBefore, `${stageBefore} -> ${layout.stageWidth}`);
check('the empty panel says what to do', (await ed.locator('.player-why .player-inspector-empty').textContent()).includes('Click something'));
await ed.locator('.preview-overlay [data-block-id="b_go"]').click();
await ed.waitForTimeout(300);
const latest = ed.locator('.player-why-event.latest');
eq('the click is named', (await latest.locator('.player-why-head').textContent()).trim(), 'You clicked Go');
const steps = await latest.locator('.player-why-step').evaluateAll((els) => els.map((e) => e.querySelector('.player-why-tag').textContent));
eq('one held back, one ran', steps, ["Didn't run", 'Ran']);
const reason = await latest.locator('.why-conditions .player-why-reason').first().textContent();
eq('the reason names the condition and the value seen', reason.trim(), 'Needed Points is at least 80, but it was 40.');
eq('axe: Why? panel', await axeViolations(ed, '.player-why'), []);
if (process.env.SHOT) await ed.screenshot({ path: process.env.SHOT });

// The second click runs the gate, which shows the blocking layer.
await ed.locator('.preview-overlay [data-block-id="b_go"]').click();
await ed.waitForTimeout(300);
const steps2 = await ed.locator('.player-why-event.latest .player-why-tag').allTextContents();
eq('now both ran', steps2, ['Ran', 'Ran']);

// ---- a click under the blocking layer
const box = await ed.locator('.preview-overlay [data-block-id="b_go"]').boundingBox();
await ed.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await ed.waitForTimeout(300);
const blocked = (await ed.locator('.player-why-event.latest .player-why-blocked').textContent()) ?? '';
check('a swallowed click is explained', blocked.includes('layer "Cover" covers the slide'), blocked);
if (process.env.SHOT2) await ed.screenshot({ path: process.env.SHOT2 });

// ---- Open trigger goes back to the editor with that trigger in focus
await ed.locator('.player-why-event').nth(1).locator('.player-why-open').first().click();
await ed.waitForTimeout(400);
eq('Preview closed', await ed.locator('.preview-overlay').count(), 0);
eq('the Triggers tab has the trigger', await ed.evaluate(() => window.__forgeStore.getState().selection.slideId) !== null, true);

// ---- Logic Guard in the Issues pill: a hidden layer nothing shows
const p2 = course();
p2.slides[0].triggers = p2.slides[0].triggers.filter((t) => t.id !== 't_gate');
await load(p2);
await ed.waitForTimeout(800);
const pill = ed.locator('button:has-text("issue")').first();
if (await pill.count()) {
  await pill.click();
  await ed.waitForTimeout(200);
  const text = await ed.locator('body').textContent();
  check('the pill lists the never-shown layer', text.includes('Layer "Cover" is never shown'));
} else {
  check('the Issues pill is on screen', false);
}

await browser.close();
finish();
