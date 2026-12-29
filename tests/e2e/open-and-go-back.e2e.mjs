// Opening another course keeps the one that was open, a file that won't open
// says so in plain words, and a few places an author gets stuck: a trigger
// with no action, the layer switches, and command search in everyday words.
import { check, eq, finish, launch, editorPage, expectFailure, noticeText, axeViolations } from './harness.mjs';

const browser = await launch();
const ed = await editorPage(browser);
// No file pickers: the hidden inputs are used, as in Firefox and Safari.
await ed.evaluate(() => { delete window.showOpenFilePicker; delete window.showSaveFilePicker; });
const title = () => ed.evaluate(() => window.__forgeStore.getState().project.title);
const file = () => ed.locator('.toolbar button', { hasText: 'File' });
const json = ed.locator('input[accept=".json,application/json"]');
const blank = (t) => ed.evaluate((t) => { const p = structuredClone(window.__forgeStore.getState().project); p.id = `prj_${t}`; p.title = t; return JSON.stringify(p); }, t);

const mine = JSON.parse(await blank('My course'));
await ed.evaluate((p) => window.__forgeStore.getState().setProject(p), mine);
await file().click();
eq('the sample course nobody touched is not kept', await ed.locator('.menu-item', { hasText: 'Go back to' }).count(), 0);
await ed.keyboard.press('Escape');
await ed.mouse.click(700, 5);

const other = JSON.stringify({ ...mine, id: 'prj_other', title: 'Other course' });
await json.setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(other) });
await ed.waitForTimeout(500);
eq('the file opens', await title(), 'Other course');
check('and says the last course is kept', /Opened Other course.*My course is in My courses/.test(await ed.locator('.toast').innerText()));
await ed.locator('.toast-action').click();
await ed.locator('.toast', { hasText: 'Back in My course' }).waitFor();
eq('Go back brings it back', await title(), 'My course');
await ed.waitForTimeout(1500);
await ed.reload(); await ed.waitForTimeout(1500);
await file().click();
await ed.locator('.menu-item', { hasText: 'Go back to Other course' }).click();
await ed.locator('.toast', { hasText: 'Back in Other course' }).waitFor();
eq('it works after a reload, and in the other direction', await title(), 'Other course');

for (const [name, sel, body, want] of [
  ['notes.json', 'input[accept=".json,application/json"]', '{oops', /notes\.json could not be opened[\s\S]*not a Midline project/],
  ['deck.pptx', 'input[accept=".pptx"]', 'not a zip', /deck\.pptx could not be opened[\s\S]*not a PowerPoint file/],
  ['course.story', 'input[aria-label="Storyline file"]', 'not a zip', /course\.story could not be opened[\s\S]*not a Storyline file/]
]) {
  expectFailure(ed);
  await ed.locator(sel).setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(body) });
  await ed.waitForSelector('.notice');
  if (name === 'notes.json') eq('axe: message window', (await axeViolations(ed, '.modal-content')).filter((v) => /^(serious|critical)/.test(v)), []);
  const text = await noticeText(ed);
  check(`${name}: a broken file is explained`, want.test(text), text);
  eq(`${name}: and the open course stays`, await title(), 'Other course');
}

// Files dropped on the window never take the editor away.
const drop = (sel, name, body = 'x') => ed.evaluate(([sel, name, body]) => {
  const dt = new DataTransfer(); dt.items.add(new File([body], name));
  const el = document.querySelector(sel);
  const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
  el.dispatchEvent(ev); return ev.defaultPrevented;
}, [sel, name, body]);
eq('a PDF dropped on the slide is not opened by the browser', await drop('.canvas-area', 'notes.pdf'), true);
check('and Midline says what it takes', /notes\.pdf can't go on a slide/.test(await noticeText(ed)));
eq('nor one dropped on a panel', await drop('.sidebar-left', 'notes.pdf'), true);
await drop('.canvas-area', 'dropped.json', JSON.stringify({ ...mine, id: 'prj_dropped', title: 'Dropped course' }));
await ed.waitForTimeout(500);
eq('a project dropped on the slide opens', await title(), 'Dropped course');

// Layers: the recipe picks the only layer there is, and each switch works.
await ed.evaluate(() => {
  const st = window.__forgeStore.getState();
  const p = structuredClone(st.project);
  p.id = 'prj_layers'; p.slides = [p.slides[0]]; p.slides[0].triggers = []; p.slides[0].layers = [{ ...p.slides[0].layers[0], blocks: [] }];
  st.setProject(p);
  window.__forgeStore.getState().addBlock('button');
  window.__forgeStore.getState().addLayer(p.slides[0].id);
});
const slide = () => ed.evaluate(() => window.__forgeStore.getState().project.slides[0]);
await ed.locator('.right-tabs button, [role="tab"]', { hasText: 'Triggers' }).first().click();
await ed.getByRole('button', { name: /Click .* show layer/ }).click();
const s = await slide();
eq('the show layer recipe picks the only layer', s.triggers[0].actions, [{ type: 'showLayer', layerId: s.layers[1].id }]);
await ed.locator('.layer-item', { hasText: 'Layer 1' }).click();
for (const [label, key] of [['Shown at the start', 'visibleByDefault'], ['Dim the slide behind', 'modal'], ['Hide other layers', 'hideOthers'], ['Hide the base layer', 'hideBase'], ['Block clicks underneath', 'blockBase']]) {
  await ed.locator('.layer-opts').getByLabel(label).check();
  eq(`layer switch: ${label}`, (await slide()).layers[1][key], true);
}
const inside = await ed.evaluate(() => { const c = document.querySelector('.layer-item.active').getBoundingClientRect(); return [...document.querySelectorAll('.layer-item.active button, .layer-item.active label, .layer-item.active select')].every((e) => e.getBoundingClientRect().right <= c.right + 1); });
check('nothing in the layer row spills out of it', inside);

// New objects find a clear place.
await ed.evaluate(() => { const st = window.__forgeStore.getState(); st.select({ layerId: st.project.slides[0].layers[0].id, blockId: null, blockIds: [] }); ['multipleChoice', 'tabs', 'image'].forEach((t) => window.__forgeStore.getState().addBlock(t)); });
const boxes = (await slide()).layers[0].blocks.map((b) => [b.x, b.y, b.w, b.h]);
const hits = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3])).length;
check('a button, a question, tabs and a picture do not land on each other', hits === 0, JSON.stringify(boxes));

// A trigger nobody finished.
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => { p.slides[0].triggers[0].actions = []; }));
await ed.locator('.issues-pill, button:has-text("issue")').first().click();
check('a trigger with no action is listed', (await ed.locator('body').innerText()).includes('A trigger does nothing'));
await ed.keyboard.press('Escape');

// Command search in everyday words.
await ed.evaluate(() => { const st = window.__forgeStore.getState(); const b = st.project.slides[0].layers[0].blocks[0]; st.select({ layerId: st.project.slides[0].layers[0].id, blockId: b.id, blockIds: [b.id] }); });
const top = async (q) => { await ed.keyboard.press('Control+k'); await ed.locator('.cmdk-input').fill(q); await ed.waitForTimeout(150); const t = await ed.locator('.cmdk-item').first().innerText().catch(() => ''); await ed.keyboard.press('Escape'); return t; };
check('"make the text bigger"', /Text size, font and color/.test(await top('make the text bigger')));
check('"how do I add a picture"', /image|picture/i.test(await top('how do I add a picture')));
check('"qui" offers a question first', /multiple choice|question/i.test(await top('qui')));

// A slide can be dragged past what the list shows.
await ed.evaluate(() => { for (let i = 0; i < 14; i++) window.__forgeStore.getState().addSlide(); const p = window.__forgeStore.getState().project; window.__forgeStore.getState().select({ slideId: p.slides[0].id, layerId: p.slides[0].layers[0].id, blockId: null }); });
await ed.waitForTimeout(400);
const firstId = (await slide()).id;
const grab = await ed.locator('.slide-item').first().boundingBox();
const listEnd = await ed.locator('.slide-item').first().evaluate((e) => { let l = e.parentElement; while (l && !(l.scrollHeight > l.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(l).overflowY))) l = l.parentElement; return l.getBoundingClientRect().bottom; });
await ed.mouse.move(grab.x + 60, grab.y + 40); await ed.mouse.down();
await ed.mouse.move(grab.x + 60, listEnd - 60, { steps: 5 }); await ed.mouse.move(grab.x + 60, listEnd - 4, { steps: 3 });
await ed.waitForTimeout(3500); await ed.mouse.up();
const at = await ed.evaluate((id) => window.__forgeStore.getState().project.slides.findIndex((s) => s.id === id), firstId);
check('dragging a slide to the edge scrolls the list', at >= 10, String(at));

await browser.close();
finish();
