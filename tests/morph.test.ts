// Morph transition: which objects are the same on two slides, and the
// frames each one animates through.
import { moveFrames, planLayerMorph, planMorph } from '../src/engine/morph';
import { createBlock } from '../src/schema/factory';
import type { Block, Slide } from '../src/schema/types';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const blk = (type: Block['type'], id: string, at: Partial<Block> = {}): Block => ({ ...createBlock(type, 0, 0), id, w: 100, h: 50, ...at });
const slide = (id: string, blocks: Block[], more: Block[] = [], shown = false): Slide => ({
  id, name: id, width: 960, height: 540, triggers: [],
  layers: [{ id: `${id}_base`, name: 'Base layer', visibleByDefault: true, blocks }, ...(more.length ? [{ id: `${id}_l1`, name: 'Layer', visibleByDefault: shown, blocks: more }] : [])]
} as Slide);

// ---- a layer morphs from the base layer --------------------------------------------
{
  const s = slide('s', [blk('shape', 's1', { name: 'Card', x: 10, y: 10 })], [blk('shape', 's2', { name: 'Card', x: 500, y: 10 }), blk('text', 's3', { name: 'New' })]);
  const p = planLayerMorph(s, 's_l1');
  eq('its object moves from the matching one on the base layer', [p.moves.map((m) => [m.id, m.fromId]), p.fresh], [[['s2', 's1']], ['s3']]);
}

// ---- matching ---------------------------------------------------------------------
const a = slide('a', [blk('shape', 'a1', { name: 'Card', x: 10, y: 10 }), blk('text', 'a2', { x: 300, y: 40 }), blk('image', 'a3', { name: 'Logo', x: 800, y: 20 })]);
const b = slide('b', [
  blk('shape', 'b1', { name: 'card ', x: 400, y: 200, w: 300, h: 150, rotation: 15 }),
  blk('text', 'b2', { x: 300, y: 300 }),
  blk('image', 'b3', { name: 'Logo', x: 800, y: 20 }),
  blk('shape', 'b4', { name: 'New' })
]);
const plan = planMorph(a, b);
eq('a name match moves, whatever its case or spaces', plan.moves[0], { id: 'b1', fromId: 'a1', from: { x: 10, y: 10, w: 100, h: 50, rotation: 0 }, to: { x: 400, y: 200, w: 300, h: 150, rotation: 15 }, resize: true });
eq('an unnamed, unchanged copy matches too', plan.moves[1]?.fromId, 'a2');
eq('an object that did not change stays put', plan.same, ['b3']);
eq('an object only on the new slide fades in', plan.fresh, ['b4']);

eq('with no slide before, everything fades in', planMorph(null, b), { moves: [], fresh: ['b1', 'b2', 'b3', 'b4'], same: [] });
eq('a slide never morphs from itself', planMorph(b, b).moves.length, 0);
eq('the same name on a different kind of object is not a match', planMorph(slide('x', [blk('text', 'x1', { name: 'Card' })]), b).fresh.includes('b1'), true);
const edited = blk('text', 'c2', { x: 300, y: 300 });
(edited.props as { html?: string; text?: string }).html = '<p>Different words</p>';
(edited.props as { html?: string; text?: string }).text = 'Different words';
eq('an unnamed object whose content changed is not a match', planMorph(a, slide('c', [edited])).fresh, ['c2']);

// Twins pair in order, and each old object is used once.
const twinsA = slide('ta', [blk('shape', 'p', { name: 'Dot', x: 0 }), blk('shape', 'q', { name: 'Dot', x: 100 })]);
const twinsB = slide('tb', [blk('shape', 'r', { name: 'Dot', x: 0, y: 200 }), blk('shape', 's', { name: 'Dot', x: 100, y: 200 }), blk('shape', 't', { name: 'Dot', x: 200, y: 200 })]);
const twins = planMorph(twinsA, twinsB);
eq('twins pair first with first', twins.moves.map((m) => [m.fromId, m.id]), [['p', 'r'], ['q', 's']]);
eq('and a third with no partner fades in', twins.fresh, ['t']);

// What counts as on the slide when it opens.
const hidden = slide('h', [blk('shape', 'h1', { name: 'Card', x: 500 })], [blk('shape', 'h2', { name: 'Tip', x: 5 })]);
const shown = slide('s', [blk('shape', 's1', { name: 'Card', x: 0 })], [blk('shape', 's2', { name: 'Tip', x: 50 })], true);
eq('an object on a layer that starts hidden takes no part', planMorph(hidden, shown), { moves: [{ id: 's1', fromId: 'h1', from: { x: 500, y: 0, w: 100, h: 50, rotation: 0 }, to: { x: 0, y: 0, w: 100, h: 50, rotation: 0 }, resize: true }], fresh: ['s2'], same: [] });
eq('a layer shown from the start does', planMorph(shown, slide('s3', [], [blk('shape', 'z', { name: 'Tip', x: 90 })], true)).moves.map((m) => m.fromId), ['s2']);
const late = slide('late', [blk('shape', 'l1', { name: 'Card', x: 700, timing: { start: 2 } }), blk('shape', 'l2', { name: 'Logo', x: 9, timing: { start: 0, animIn: { type: 'fade', duration: 0.5 } } as Block['timing'] })]);
eq('objects that arrive later, or with their own entrance, are left to the timeline', planMorph(a, late), { moves: [], fresh: [], same: [] });

// ---- frames -----------------------------------------------------------------------
eq('a move animates place, size and the difference in rotation', moveFrames(plan.moves[0]), [
  { left: '10px', top: '10px', rotate: '-15deg', width: '100px', height: '50px' },
  { left: '400px', top: '200px', rotate: '0deg', width: '300px', height: '150px' }
]);
const g = planMorph(slide('g1', [blk('group', 'ga', { name: 'Set', x: 0, y: 0, w: 100, h: 100 })]), slide('g2', [blk('group', 'gb', { name: 'Set', x: 300, y: 100, w: 200, h: 200 })])).moves[0];
eq('a group is moved, not stretched: its middle travels from the old middle', [g.resize, moveFrames(g)], [false, [{ left: '-50px', top: '-50px', rotate: '0deg' }, { left: '300px', top: '100px', rotate: '0deg' }]]);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
