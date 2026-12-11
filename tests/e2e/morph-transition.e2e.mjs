// The Morph transition: objects on both slides glide to their new place
// and size, the rest fade in, and nothing is left behind afterward.
import { axeViolations, check, eq, finish, launch, editorPage, playerPage, factory } from './harness.mjs';

const browser = await launch();
const f = await factory();
const blk = (type, id, at = {}) => ({ ...f.createBlock(type, 0, 0), id, w: 200, h: 100, ...at });
const slide = (id, blocks, extra = {}) => ({ id, name: id, width: 960, height: 540, triggers: [], layers: [{ id: `${id}_base`, name: 'Base layer', visibleByDefault: true, blocks }], ...extra });
const make = (mutate) => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  p.slideTransition = 'morph';
  p.slides = [
    slide('m1', [blk('shape', 'card1', { name: 'Card', x: 50, y: 50 }), blk('text', 'note1', { x: 600, y: 60 }), blk('shape', 'logo1', { name: 'Logo', x: 800, y: 420, w: 100, h: 60 })]),
    slide('m2', [
      blk('shape', 'card2', { name: 'Card', x: 500, y: 300, w: 300, h: 200, rotation: 20 }),
      blk('text', 'note2', { x: 100, y: 60 }),
      blk('shape', 'logo2', { name: 'Logo', x: 800, y: 420, w: 100, h: 60 }),
      blk('shape', 'new2', { name: 'Fresh', x: 100, y: 300 }),
      blk('shape', 'late2', { name: 'Late', x: 300, y: 300, timing: { start: 1.5 } })
    ], { timeline: { duration: 4, autoAdvance: false } }),
    slide('m3', [blk('shape', 'card3', { name: 'Card', x: 0, y: 0 })])
  ];
  mutate?.(p);
  return p;
};
// Freeze the morph the moment it starts and read each object at a point in it.
const freeze = (page) => page.evaluate(() => {
  const all = document.getAnimations().filter((a) => a.id === 'morph-move' || a.id === 'morph-in');
  all.forEach((a) => a.pause());
  window.__morph = all;
  return all.map((a) => [a.effect.target.dataset.blockId, a.id]).sort();
});
const at = (page, ms, id) => page.evaluate(([t, bid]) => {
  window.__morph.forEach((a) => { a.currentTime = t; });
  const el = document.querySelector(`.player-block[data-block-id="${bid}"]`);
  const s = getComputedStyle(el);
  return { left: parseFloat(s.left), top: parseFloat(s.top), width: parseFloat(s.width), height: parseFloat(s.height), rotate: s.rotate, opacity: Number(s.opacity) };
}, [ms, id]);
const done = (page) => page.evaluate(async () => {
  window.__morph.forEach((a) => a.finish());
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const blocks = [...document.querySelectorAll('.player-stage .player-block')];
  return { running: document.getAnimations().filter((a) => a.id.startsWith('morph')).length, residue: blocks.filter((b) => b.style.rotate || b.getAttribute('style')?.includes('morph')).length };
});
const next = (page) => page.getByRole('button', { name: 'Next', exact: true }).click();

// ---- the player -------------------------------------------------------------------
const pg = await playerPage(browser, make());
await pg.waitForTimeout(300);
await next(pg);
eq('matching objects move, new ones fade in, unchanged and late ones are left alone', await freeze(pg), [['card2', 'morph-move'], ['new2', 'morph-in'], ['note2', 'morph-move']]);
eq('a moving object starts where it was on the slide before', await at(pg, 0, 'card2'), { left: 50, top: 50, width: 200, height: 100, rotate: '-20deg', opacity: 1 });
const mid = await at(pg, 300, 'card2');
check('part way, it is between the two places and sizes', mid.left > 150 && mid.left < 400 && mid.width > 210 && mid.width < 290 && mid.top > 100 && mid.top < 250, JSON.stringify(mid));
eq('an unnamed copy moves too', (await at(pg, 0, 'note2')).left, 600);
check('a new object starts invisible and fades in', (await at(pg, 0, 'new2')).opacity === 0 && (await at(pg, 300, 'new2')).opacity > 0.2);
eq('nothing is left on the objects when it ends', await done(pg), { running: 0, residue: 0 });
const end = await pg.evaluate(() => { const s = getComputedStyle(document.querySelector('.player-block[data-block-id="card2"]')); return [parseFloat(s.left), parseFloat(s.top), parseFloat(s.width), parseFloat(s.height), s.rotate]; });
eq('the object ends where the new slide puts it', end, [500, 300, 300, 200, 'none']);
await pg.waitForTimeout(1900);
check('the late object still arrives on its own time', await pg.evaluate(() => getComputedStyle(document.querySelector('.player-block[data-block-id="late2"]')).visibility !== 'hidden'));

// Going back morphs the other way.
await pg.getByRole('button', { name: /^(Back|Previous|Prev)$/ }).first().click();
const back = await freeze(pg);
check('going back morphs too', back.some(([id, kind]) => id === 'card1' && kind === 'morph-move'), JSON.stringify(back));
eq('from the place it had on the slide just left', await at(pg, 0, 'card1'), { left: 500, top: 300, width: 300, height: 200, rotate: '20deg', opacity: 1 });
await done(pg);
await pg.context().close();

// Only the slide that asks for it.
const one = await playerPage(browser, make((p) => { p.slideTransition = undefined; p.slides[1].transition = 'morph'; }));
await next(one);
check('a slide can ask for Morph by itself', (await freeze(one)).length === 3);
await done(one);
await one.waitForTimeout(700);
await next(one);
await one.waitForTimeout(60);
eq('and the next slide, with no transition, does not morph', await one.evaluate(() => document.getAnimations().filter((a) => a.id.startsWith('morph')).length), 0);
await one.context().close();

// Reduce motion: no morph.
const calm = await playerPage(browser, make());
await calm.emulateMedia({ reducedMotion: 'reduce' });
await calm.waitForTimeout(300);
await next(calm);
await calm.waitForTimeout(60);
eq('with reduce motion on, slides change at once', await calm.evaluate(() => document.getAnimations().filter((a) => a.id.startsWith('morph')).length), 0);
await calm.context().close();

// ---- the editor -------------------------------------------------------------------
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 'm2' }); window.__uiStore?.getState().setInspectScope?.('slide'); }, make((p) => { p.slideTransition = undefined; }));
await ed.waitForTimeout(500);
const picker = ed.locator('.sidebar-right label.field:has(.field-label:text-is("Transition")) select');
await picker.scrollIntoViewIfNeeded();
eq('no hint until Morph is chosen', await ed.locator('.morph-hint').count(), 0);
await picker.selectOption('morph');
const hint = () => ed.locator('.morph-hint').innerText();
check('the slide panel says what will morph', (await hint()).startsWith('Coming from "m1", 2 objects move to their new place, 1 stays put and the rest fade in.'), await hint());
eq('the hint passes axe', await axeViolations(ed, '.morph-hint'), []);
await ed.evaluate(() => window.__forgeStore.getState().select({ slideId: 'm1' }));
await ed.waitForTimeout(300);
await ed.locator('.sidebar-right label.field:has(.field-label:text-is("Transition")) select').selectOption('morph');
check('the first slide is told it has nothing to morph from', (await hint()).startsWith('Morph needs a slide before this one.'), await hint());
await ed.context().close();

await finish(browser);
