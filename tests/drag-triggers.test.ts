import { Runtime } from '../src/engine/runtime';
import { slideTriggerIssues } from '../src/engine/validate';
import { runAutopilot } from '../src/engine/autopilot';

// Storyline's drag over / drop on triggers on any object.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const blk = (id: string, x: number, y: number, w = 100, h = 100, extra: any = {}) => ({ id, name: id, type: 'shape', x, y, w, h, props: {}, ...extra });
const mk = (drag: any = {}) => ({
  id: 'p', title: 't',
  variables: [{ id: 'v', name: 'Hits', type: 'number', defaultValue: 0 }],
  slides: [{
    id: 's1', name: 'Sort', width: 960, height: 540,
    layers: [{ id: 'base', name: 'Base', visibleByDefault: true, blocks: [blk('apple', 0, 0, 100, 100, { drag }), blk('basket', 500, 300, 200, 200), blk('bin', 800, 0), blk('plain', 300, 0)] }],
    triggers: [
      { id: 't1', event: 'onDropOn', sourceBlockId: 'apple', targetBlockId: 'basket', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v', delta: 1 }] },
      { id: 't2', event: 'onDragOver', sourceBlockId: 'apple', targetBlockId: 'bin', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v', delta: 10 }] }
    ]
  }, { id: 's2', name: 'Next', width: 960, height: 540, layers: [{ id: 'b2', name: 'Base', visibleByDefault: true, blocks: [] }], triggers: [] }]
}) as any;
const hits = (rt: Runtime) => rt.getSnapshot().variables.v;

const rt = new Runtime(mk());
eq('the dragged object is draggable, others are not', [rt.isDragSource('apple'), rt.isDragSource('basket'), rt.isDragSource('plain')], [true, false, false]);
eq('its targets, in slide order', rt.dragTargets('apple'), ['basket', 'bin']);
rt.dragMove('apple', { x: 40, y: 10 }, null);
eq('a move remembers where it is', rt.dragOffsetOf('apple'), { x: 40, y: 10 });
rt.dragMove('apple', { x: 790, y: 0 }, 'bin');
rt.dragMove('apple', { x: 795, y: 0 }, 'bin');
eq('drag over runs once on coming over the target', hits(rt), 10);
rt.dragMove('apple', { x: 500, y: 300 }, null);
rt.dragMove('apple', { x: 790, y: 0 }, 'bin');
eq('and again after leaving and coming back', hits(rt), 20);
rt.dropBlock('apple', 'basket');
eq('drop on the named target runs its trigger', hits(rt), 21);
eq('without snap the object stays where it was let go', rt.dragOffsetOf('apple'), { x: 790, y: 0 });
rt.dropBlock('apple', 'plain');
eq('a drop on another object runs nothing', hits(rt), 21);

const back = new Runtime(mk({ returnIfMissed: true }));
back.dragMove('apple', { x: 250, y: 0 }, 'plain');
back.dropBlock('apple', 'plain');
eq('return if missed sends it back', back.dragOffsetOf('apple'), null);
back.dragMove('apple', { x: 450, y: 290 }, 'basket');
back.dropBlock('apple', 'basket');
eq('but not when dropped on its target', back.dragOffsetOf('apple'), { x: 450, y: 290 });

const snap = new Runtime(mk({ snap: true }));
snap.dragMove('apple', { x: 520, y: 310 }, 'basket');
snap.dropBlock('apple', 'basket');
eq('snap centres it on the target', snap.dragOffsetOf('apple'), { x: 550, y: 350 });

// Leaving the slide and coming back starts fresh (reset), or keeps it (resume).
snap.enterSlide('s2'); snap.enterSlide('s1');
eq('reset: the object is back at the start', snap.dragOffsetOf('apple'), null);
const p2 = mk(); p2.slides[0].revisit = 'resume';
const keep = new Runtime(p2);
keep.dragMove('apple', { x: 30, y: 30 }, null); keep.dropBlock('apple', null);
keep.enterSlide('s2'); keep.enterSlide('s1');
eq('resume: it stays where it was', keep.dragOffsetOf('apple'), { x: 30, y: 30 });

// A disabled object can't be dragged.
const off = new Runtime(mk());
off.setBlockState('apple', 'disabled');
eq('disabled objects are not draggable', off.isDragSource('apple'), false);

// Checks
const s = mk().slides[0];
s.triggers.push({ id: 't3', event: 'onDropOn', sourceBlockId: 'apple', conditions: [], actions: [{ type: 'nextSlide' }] });
s.triggers.push({ id: 't4', event: 'onDropOn', sourceBlockId: 'apple', targetBlockId: 'gone', conditions: [], actions: [{ type: 'nextSlide' }] });
eq('a drop trigger needs a live target', slideTriggerIssues(s, mk()).map((i) => [i.triggerId, i.missing]), [['t3', 'unset'], ['t4', 'deleted']]);

// Test course drops objects to move on.
const auto = mk();
auto.slides[0].triggers[0].actions.push({ type: 'nextSlide' });
auto.slides[0].nav = { next: 'hide' };
const report = runAutopilot(auto);
eq('Test course drops the object onto its target to move on', report.runs.length > 0 && report.runs.every((r: any) => r.path.includes('s2')), true);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
