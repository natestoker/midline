// Right-click, swipe, mouse leaving the slide and "timeline reaches a time"
// trigger events, the send email action, and swipe direction detection.
import { Runtime } from '../src/engine/runtime';
import { mailtoHref } from '../src/engine/mailto';
import { swipeDirection } from '../src/runtime/swipe';
import { slideTriggerIssues } from '../src/engine/validate';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const add = (n: number) => [{ type: 'adjustVariable', variableId: 'n', delta: n }];
const trig = (id: string, event: string, actions: any[], extra: any = {}) => ({ id, event, conditions: [], actions, ...extra });
const project: any = {
  id: 'p', title: 't',
  variables: [{ id: 'n', name: 'n', type: 'number', defaultValue: 0 }, { id: 'ok', name: 'ok', type: 'boolean', defaultValue: false }],
  slides: [
    {
      id: 's1', name: 'One', width: 1, height: 1, timeline: { duration: 10 },
      layers: [{ id: 'l0', name: 'Base', visibleByDefault: true, blocks: [{ id: 'b1', type: 'shape', name: 'Box', x: 0, y: 0, w: 1, h: 1, props: {} }] }],
      triggers: [
        trig('rc', 'onRightClick', add(1), { sourceBlockId: 'b1' }),
        trig('ml', 'onMouseLeaveSlide', add(10)),
        trig('sl', 'onSwipe', add(100), { swipeDir: 'left' }),
        trig('su', 'onSwipe', add(1000), { swipeDir: 'up', conditions: [{ variableId: 'ok', operator: 'eq', value: true }] }),
        trig('tt', 'onTimelineTime', add(10000), { time: 2 }),
        trig('t0', 'onTimelineTime', add(100000), { time: 0 }),
        // Codex on #35: disabled triggers never claim the event.
        trig('rcOff', 'onRightClick', add(5), { sourceBlockId: 'b2', enabled: false }),
        trig('sdOff', 'onSwipe', add(5), { swipeDir: 'down', enabled: false })
      ]
    },
    { id: 's2', name: 'Two', width: 1, height: 1, layers: [{ id: 'l2', name: 'Base', visibleByDefault: true, blocks: [] }], triggers: [] }
  ]
};
const rt = new Runtime(project);
const n = () => rt.getSnapshot().variables.n;

eq('a right-click trigger runs and reports it was handled', [rt.rightClickBlock('b1'), n()], [true, 1]);
eq('a block with no right-click trigger keeps the browser menu', [rt.hasRightClickTrigger('zz'), rt.rightClickBlock('zz')], [false, false]);
rt.mouseLeftSlide();
eq('mouse leaving the slide', n(), 11);
eq('a swipe left trigger replaces swipe navigation', [rt.swipe('left'), n()], [true, 111]);
eq('a swipe with no trigger falls back to navigation', [rt.swipe('right'), n()], [false, 111]);
eq('a swipe up trigger whose condition fails does not count as handled', [rt.swipe('up'), n()], [false, 111]);
eq('a disabled right-click trigger keeps the browser menu', [rt.hasRightClickTrigger('b2'), rt.rightClickBlock('b2'), n()], [false, false, 111]);
eq('a disabled swipe trigger does not stop swipe navigation', [rt.swipe('down'), n()], [false, 111]);
eq('swipe listeners by direction', [rt.hasSwipeTriggers(), rt.hasSwipeTriggers(['up', 'down']), rt.hasSwipeTriggers(['down'])], [true, true, false]);

rt.timelineCrossings([], [], [], [0, 0.05]);
eq('a time of 0 fires on the first tick', n(), 100111);
rt.timelineCrossings([], [], [], [0.05, 1.9]);
eq('not yet at 2 s', n(), 100111);
rt.timelineCrossings([], [], [], [1.9, 2.1]);
eq('crossing 2 s fires once', n(), 110111);
rt.timelineCrossings([], [], [], [2.1, 3]);
eq('and not again on later ticks', n(), 110111);

// Validation: a right-click trigger needs its source block.
const bad: any = { ...project.slides[0], triggers: [trig('x', 'onRightClick', add(1))] };
eq('right-click with no source is flagged', slideTriggerIssues(bad, project).map((i) => i.part), ['source']);

eq('mailto with subject and body', mailtoHref({ to: 'help@example.com', subject: 'A question & more', body: 'Line 1\nLine 2' }),
  'mailto:help@example.com?subject=A%20question%20%26%20more&body=Line%201%0ALine%202');
eq('several addresses and a pasted mailto: prefix', mailtoHref({ to: 'mailto:a@b.co; c@d.co' }), 'mailto:a@b.co,c@d.co');
eq('no address gives nothing', mailtoHref({ to: '  ' }), '');

eq('swipe directions', [swipeDirection(-80, 10), swipeDirection(90, -20), swipeDirection(5, -70), swipeDirection(-10, 100), swipeDirection(40, 5), swipeDirection(70, 70)],
  ['left', 'right', 'up', 'down', null, null]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
