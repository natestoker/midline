// New trigger events and options: right-click, the mouse leaving the slide,
// swipes, "timeline reaches a time", send email, and a layer that resumes
// its timeline and turns seeking off.
import { check, eq, finish, launch, editorPage, axeViolations, playerPage, demoProject } from './harness.mjs';

const browser = await launch();

// ---- editor: build a right-click trigger that sends an email -------------
const ed = await editorPage(browser);
await ed.locator('.rtab', { hasText: 'Triggers' }).click();
await ed.locator('.tp-add').click();
await ed.locator('.tp-tray .tp-opt').filter({ hasText: /^Send email to$/ }).click();
await ed.getByLabel('Email to').fill('help@example.com');
await ed.getByLabel('Email subject').fill('Course question');
eq('axe: email tray', await axeViolations(ed, '.tp-tray'), []);
await ed.keyboard.press('Escape');
await ed.locator('.tp-card.open .tp-chip').nth(1).click();
await ed.locator('.tp-tray .tp-opt').filter({ hasText: /^is right-clicked$/ }).click();
const trg = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; const s = p.slides.find((x) => x.id === window.__forgeStore.getState().selection.slideId); return s.triggers[s.triggers.length - 1]; });
eq('the trigger is a right-click that sends an email', [trg.event, trg.actions[0].type, trg.actions[0].to, trg.actions[0].subject], ['onRightClick', 'sendEmail', 'help@example.com', 'Course question']);
check('the sentence reads well', (await ed.locator('.tp-card.open .tp-sentence').innerText()).startsWith('Start an email to help@example.com with the subject "Course question" when'));

// Timeline time and swipe choices on a slide trigger.
await ed.locator('.tp-card.open .tp-chip').first().click();
await ed.locator('.tp-tray .tp-opt').filter({ hasText: /^This slide$/ }).click();
await ed.locator('.tp-card.open .tp-chip').nth(1).click();
await ed.locator('.tp-tray .tp-opt').filter({ hasText: /^timeline reaches a time$/ }).click();
await ed.locator('.tp-card.open .tp-chip', { hasText: 'at 1.0s' }).click();
await ed.getByLabel('Seconds into the timeline').fill('2.5');
eq('axe: time tray', await axeViolations(ed, '.tp-tray'), []);
await ed.keyboard.press('Escape');
check('the time shows on the chip', await ed.locator('.tp-card.open .tp-chip', { hasText: 'at 2.5s' }).isVisible());
await ed.locator('.tp-card.open .tp-chip').nth(1).click();
await ed.locator('.tp-tray .tp-opt').filter({ hasText: /^is swiped \(touch\)$/ }).click();
await ed.locator('.tp-card.open .tp-chip', { hasText: 'Swipe left' }).click();
await ed.locator('.tp-tray .tp-opt').filter({ hasText: /^Swipe up$/ }).click();
const trg2 = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; const s = p.slides.find((x) => x.id === window.__forgeStore.getState().selection.slideId); return s.triggers[s.triggers.length - 1]; });
eq('the swipe trigger keeps its direction and drops the time', [trg2.event, trg2.swipeDir, trg2.time], ['onSwipe', 'up', undefined]);

// Layer options appear for a layer with its own timeline.
await ed.locator('.rtab', { hasText: 'Layers' }).click().catch(() => {});
await ed.evaluate(() => window.__forgeStore.getState().mutate((p) => {
  const s = p.slides.find((x) => x.id === window.__forgeStore.getState().selection.slideId);
  s.layers.push({ id: 'ly_t', name: 'Timed', visibleByDefault: false, blocks: [], timeline: { duration: 6, autoAdvance: false } });
}));
await ed.evaluate(() => window.__forgeStore.getState().select({ layerId: 'ly_t', blockId: null }));
await ed.waitForTimeout(200);
const resumeBox = ed.locator('.layer-opts label', { hasText: 'Resume where it stopped' }).locator('input');
if (await resumeBox.count()) {
  await resumeBox.check();
  await ed.locator('.layer-opts label', { hasText: 'Allow seeking' }).locator('input').uncheck();
  const ly = await ed.evaluate(() => { const p = window.__forgeStore.getState().project; return p.slides.find((x) => x.id === window.__forgeStore.getState().selection.slideId).layers.find((l) => l.id === 'ly_t'); });
  eq('layer resume and seeking switches', [ly.revisit, ly.allowSeek], ['resume', false]);
} else {
  check('layer options are visible in the Layers panel', false, 'no resume switch found');
}

// ---- player ----------------------------------------------------------------
const f = await (await import('./harness.mjs')).factory();
const box = (id, name, x, extra = {}) => ({ ...f.createBlock('shape', x, 40), id, name, w: 120, h: 80, ...extra });
const flag = (id, x) => box(id, id, x);
const show = (id) => ({ type: 'showBlock', blockId: id });
const project = await demoProject((p) => { p.player = { ...p.player, swipe: true, seekbar: 'drag' }; p.variables = []; });
project.slides = [{
    id: 's1', name: 'One', width: 1280, height: 720, timeline: { duration: 20, autoAdvance: false },
    layers: [
      { id: 'l0', name: 'Base', visibleByDefault: true, blocks: [
        box('target', 'Target', 40), box('open', 'Open layer', 200), box('mail', 'Mail', 360),
        flag('f_rc', 40), flag('f_ml', 200), flag('f_sw', 360), flag('f_tt', 520)
      ].map((b, i) => (i > 2 ? { ...b, y: 400 } : b)) },
      { id: 'ly', name: 'Timed', visibleByDefault: false, revisit: 'resume', allowSeek: false, timeline: { duration: 8, autoAdvance: false },
        blocks: [box('close', 'Close layer', 600, { y: 200 })] }
    ],
    triggers: [
      { id: 't0', event: 'onSlideLoad', conditions: [], actions: ['f_rc', 'f_ml', 'f_sw', 'f_tt'].map((blockId) => ({ type: 'hideBlock', blockId })) },
      { id: 't1', event: 'onRightClick', sourceBlockId: 'target', conditions: [], actions: [show('f_rc')] },
      { id: 't2', event: 'onMouseLeaveSlide', conditions: [], actions: [show('f_ml')] },
      { id: 't3', event: 'onSwipe', swipeDir: 'up', conditions: [], actions: [show('f_sw')] },
      { id: 't4', event: 'onTimelineTime', time: 0.5, conditions: [], actions: [show('f_tt')] },
      { id: 't5', event: 'onClick', sourceBlockId: 'open', conditions: [], actions: [{ type: 'showLayer', layerId: 'ly' }] },
      { id: 't6', event: 'onClick', sourceBlockId: 'close', conditions: [], actions: [{ type: 'hideLayer', layerId: 'ly' }] },
      { id: 't7', event: 'onClick', sourceBlockId: 'mail', conditions: [], actions: [{ type: 'sendEmail', to: 'help@example.com', subject: 'Hi there' }] }
    ]
  }];
const pg = await playerPage(browser, project);
const vis = (id) => pg.locator(`[data-block-id="${id}"]`).isVisible();
await pg.waitForTimeout(700);
check('"timeline reaches 0.5s" fired', await vis('f_tt'));

const menuShown = await pg.evaluate(() => new Promise((res) => {
  const el = document.querySelector('[data-block-id="target"]');
  const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
  el.dispatchEvent(ev);
  res(!ev.defaultPrevented);
}));
await pg.waitForTimeout(100);
check('right-click ran its trigger', await vis('f_rc'));
eq('and the browser menu was held back', menuShown, false);
const otherMenu = await pg.evaluate(() => { const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }); document.querySelector('[data-block-id="open"]').dispatchEvent(ev); return !ev.defaultPrevented; });
eq('a block with no right-click trigger keeps the browser menu', otherMenu, true);

await pg.mouse.move(300, 300);
await pg.mouse.move(1290, 790);
await pg.waitForTimeout(150);
check('mouse leaving the slide ran its trigger', await vis('f_ml'));

// Touch swipe up, sent as pointer events.
await pg.evaluate(() => {
  const area = document.querySelector('.player-stage-area');
  const r = area.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const fire = (type, dy) => area.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', clientX: x, clientY: y + dy, isPrimary: true }));
  fire('pointerdown', 0); fire('pointerup', -120);
});
await pg.waitForTimeout(150);
check('swipe up ran its trigger', await vis('f_sw'));
eq('the stage takes vertical swipes', await pg.locator('.player-stage-area').evaluate((el) => el.style.touchAction), 'none');

await pg.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
await pg.locator('[data-block-id="mail"]').click();
eq('send email opens a mailto link', await pg.evaluate(() => window.__opened), ['mailto:help@example.com?subject=Hi%20there']);

// Layer resume and seeking.
await pg.locator('[data-block-id="open"]').click();
await pg.waitForTimeout(1600);
check('seeking is off while the layer plays', await pg.locator('.player-seek').isDisabled());
await pg.locator('[data-block-id="close"]').click();
await pg.waitForTimeout(300);
check('seeking is back on the base timeline', !(await pg.locator('.player-seek').isDisabled()));
await pg.locator('[data-block-id="open"]').click();
await pg.waitForTimeout(150);
const shown = parseFloat((await pg.locator('.player-time').innerText()).split('s')[0]);
check('the layer resumes where it stopped', shown >= 1.3 && shown < 3, `layer time ${shown}`);

await browser.close();
finish();
