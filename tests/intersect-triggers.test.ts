import { Runtime } from '../src/engine/runtime';
import { slideTriggerIssues } from '../src/engine/validate';
import { describeTrigger } from '../src/engine/describeTrigger';

// Storyline's "object intersects" and "object stops intersecting" triggers.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const blk = (id: string, x: number, y: number, w = 100, h = 100) => ({ id, name: id, type: 'shape', x, y, w, h, props: {} });
const add = (delta: number) => [{ type: 'adjustVariable', variableId: 'v', delta }];
const mk = () => ({
  id: 'p', title: 't',
  variables: [{ id: 'v', name: 'Hits', type: 'number', defaultValue: 0 }],
  slides: [{
    id: 's1', name: 'Game', width: 960, height: 540,
    layers: [
      { id: 'base', name: 'Base', visibleByDefault: true, blocks: [blk('car', 0, 0), blk('wall', 300, 0), blk('flag', 0, 400), blk('cone', 50, 50)] },
      { id: 'pop', name: 'Pop', visibleByDefault: false, blocks: [blk('ghost', 0, 0)] }
    ],
    triggers: [
      // The car can be dragged (a drop trigger names it).
      { id: 'td', event: 'onDropOn', sourceBlockId: 'car', targetBlockId: 'flag', conditions: [], actions: [] },
      { id: 'ti', event: 'onIntersect', sourceBlockId: 'car', targetBlockId: 'wall', conditions: [], actions: add(1) },
      { id: 'te', event: 'onIntersectEnd', sourceBlockId: 'car', targetBlockId: 'wall', conditions: [], actions: add(100) },
      { id: 'tg', event: 'onIntersect', sourceBlockId: 'ghost', targetBlockId: 'wall', conditions: [], actions: add(1000) }
    ]
  }, { id: 's2', name: 'Next', width: 960, height: 540, layers: [{ id: 'b2', name: 'Base', visibleByDefault: true, blocks: [] }], triggers: [] }]
}) as any;
const hits = (rt: Runtime) => rt.getSnapshot().variables.v;

const rt = new Runtime(mk());
eq('the slide watches overlaps', rt.hasIntersectTriggers(), true);
rt.updateIntersections();
eq('nothing overlaps at the start', hits(rt), 0);
rt.dragMove('car', { x: 150, y: 0 }, null);
eq('moving close but not touching runs nothing', hits(rt), 0);
rt.dragMove('car', { x: 200, y: 0 }, null);
eq('edges that only touch do not count', hits(rt), 0);
rt.dragMove('car', { x: 210, y: 0 }, null);
eq('overlapping runs "starts to overlap" once', hits(rt), 1);
rt.dragMove('car', { x: 250, y: 10 }, null);
eq('moving while still overlapping runs nothing more', hits(rt), 1);
rt.dragMove('car', { x: 0, y: 200 }, null);
eq('moving away runs "stops overlapping"', hits(rt), 101);
rt.dragMove('car', { x: 260, y: 0 }, null);
eq('coming back runs it again', hits(rt), 102);

// A hidden layer's objects, and hidden objects, overlap nothing.
const pg = mk(); pg.slides[0].layers[1].blocks[0].x = 300;
pg.slides[0].triggers.push({ id: 'show', event: 'onClick', sourceBlockId: 'flag', conditions: [], actions: [{ type: 'showLayer', layerId: 'pop' }] });
const g = new Runtime(pg);
g.updateIntersections();
eq('an object on a hidden layer does not overlap', hits(g), 0);
g.clickBlock('flag'); g.updateIntersections();
eq('once its layer shows, it does', hits(g), 1000);
const h = new Runtime(mk());
h.setBlockState('wall', 'hidden');
h.dragMove('car', { x: 260, y: 0 }, null);
eq('a hidden object does not overlap', hits(h), 0);

// Swapping in a measuring function (the player does this on screen).
const m = new Runtime(mk());
let carX = 0;
m.setRectSource((id) => (id === 'car' ? { x: carX, y: 0, w: 10, h: 10 } : id === 'wall' ? { x: 50, y: 0, w: 10, h: 10 } : null));
m.updateIntersections();
eq('measured: apart', hits(m), 0);
carX = 45; m.updateIntersections();
eq('measured: a motion path carries it into the wall', hits(m), 1);
carX = 100; m.updateIntersections();
eq('measured: and out again', hits(m), 101);

// Objects that already overlap when the slide starts count as starting then.
const p3 = mk(); p3.slides[0].layers[0].blocks[1].x = 50;
const on = new Runtime(p3);
on.updateIntersections();
eq('overlapping at the start runs it on the first check', hits(on), 1);
on.enterSlide('s2'); on.enterSlide('s1'); on.updateIntersections();
eq('and again on a fresh visit', hits(on), 2);

// Checks and wording
const s = mk().slides[0];
s.triggers.push({ id: 'x1', event: 'onIntersect', sourceBlockId: 'car', conditions: [], actions: add(1) });
s.triggers.push({ id: 'x2', event: 'onIntersectEnd', sourceBlockId: 'car', targetBlockId: 'gone', conditions: [], actions: add(1) });
s.triggers.push({ id: 'x3', event: 'onIntersect', sourceBlockId: 'car', targetBlockId: 'car', conditions: [], actions: add(1) });
eq('an intersect trigger needs another live object', slideTriggerIssues(s, mk()).filter((i) => i.triggerId.startsWith('x')).map((i) => [i.triggerId, i.missing]), [['x1', 'unset'], ['x2', 'deleted'], ['x3', 'unset']]);
const p = mk();
eq('the trigger reads as a sentence', describeTrigger(p.slides[0].triggers[1], p.slides[0], p), 'Add 1 to Hits when car starts to overlap wall.');
eq('and the stop one too', describeTrigger(p.slides[0].triggers[2], p.slides[0], p), 'Add 100 to Hits when car stops overlapping wall.');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
