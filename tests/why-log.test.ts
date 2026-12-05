import { Runtime } from '../src/engine/runtime';
import { describeCondition } from '../src/engine/describeTrigger';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const blk = (id: string, extra: any = {}) => ({ id, type: 'button', props: { label: id }, x: 0, y: 0, w: 1, h: 1, ...extra }) as any;
const mk = (slides: any[], variables: any[] = []) => ({ id: 'p', title: 't', variables, slides }) as any;
const slide = (id: string, blocks: any[], triggers: any[] = [], layers: any[] = []) => ({ id, name: id, width: 1, height: 1, triggers,
  layers: [{ id: 'base_' + id, name: 'base', visibleByDefault: true, blocks }, ...layers] });
const vars = [{ id: 'v', name: 'Score', type: 'number', defaultValue: 40 }];
const project = mk([slide('s', [blk('go'), blk('idle')], [
  { id: 'gate', event: 'onClick', sourceBlockId: 'go', conditions: [{ variableId: 'v', operator: 'gte', value: 80 }], actions: [{ type: 'showLayer', layerId: 'L' }] },
  { id: 'off', event: 'onClick', sourceBlockId: 'go', enabled: false, conditions: [], actions: [{ type: 'setVariable', variableId: 'v', value: 1 }] },
  { id: 'add', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v', delta: 50 }] },
  { id: 'shown', event: 'onLayerShown', layerId: 'L', conditions: [], actions: [] }
], [{ id: 'L', name: 'Done', visibleByDefault: false, blocks: [] }])], vars);

let rt = new Runtime(project);
rt.clickBlock('go');
eq('off by default: nothing logged', rt.getWhy().length, 0);

rt = new Runtime(project);
rt.enableWhy();
rt.clickBlock('go');
const first = rt.getWhy()[0];
eq('a click is logged with its block', [first.what, first.blockId], ['click', 'go']);
eq('each trigger gets a result', first.steps.map((s) => [s.triggerId, s.result]), [['gate', 'conditions'], ['off', 'off'], ['add', 'ran']]);
eq('the failed condition and the value it saw', first.steps[0].failed, [{ index: 0, saw: 40 }]);
eq('the condition reads as words', describeCondition(project.slides[0].triggers[0].conditions[0], project.slides[0], project), 'Score is at least 80');

rt.clickBlock('go');
const second = rt.getWhy()[0];
eq('newest first', rt.getWhy().length, 2);
eq('now the gate runs, and the layer trigger it fires is in the same event',
  second.steps.map((s) => [s.triggerId, s.result]), [['gate', 'ran'], ['shown', 'ran'], ['off', 'off'], ['add', 'ran']]);

rt.clickBlock('idle');
eq('a click with no trigger says so', rt.getWhy()[0].blocked, { reason: 'noTrigger' });

rt.noteBlockedClick('go', 'layer', 'L');
eq('a click under a blocking layer', rt.getWhy()[0].blocked, { reason: 'layer', layerId: 'L' });

rt.clearWhy();
eq('clear empties the log', rt.getWhy().length, 0);

// Leaving the slide ends the event (Storyline's rule, v6.52).
const jumpProject = mk([
  slide('one', [blk('go')], [
    { id: 'j_go', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'nextSlide' }, { type: 'adjustVariable', variableId: 'v', delta: 1 }] },
    { id: 'j_later', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v', delta: 10 }] },
    { id: 'j_restart', event: 'onKeyPress', key: 'r', conditions: [], actions: [{ type: 'restartSlide' }, { type: 'adjustVariable', variableId: 'v', delta: 100 }] },
    { id: 'j_stay', event: 'onKeyPress', key: 's', conditions: [], actions: [{ type: 'prevSlide' }, { type: 'adjustVariable', variableId: 'v', delta: 1000 }] }
  ]),
  slide('two', [], [
    { id: 'j_load', event: 'onSlideLoad', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v', delta: 5 }] }
  ])
], vars);
let jr = new Runtime(jumpProject);
jr.enableWhy();
jr.keyPress('r');
eq('actions after Restart slide still run', jr.getSnapshot().variables.v, 140);
jr.keyPress('s');
eq('Back on the first slide moves nowhere, so the event goes on', jr.getSnapshot().variables.v, 1140);
jr.clickBlock('go');
eq('the jump lands on slide two', jr.getSnapshot().slideId, 'two');
eq('only the new slide\'s load trigger ran after the jump', jr.getSnapshot().variables.v, 1145);
eq('the Why? log shows the dropped trigger as skipped',
  jr.getWhy()[0].steps.map((st) => [st.triggerId, st.result]), [['j_go', 'ran'], ['j_load', 'ran'], ['j_later', 'left']]);

// Go to slide aimed at the slide you are on is still a jump (Codex, #10).
const selfJump = mk([slide('one', [blk('go')], [
  { id: 'sj', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'goToSlide', slideId: 'one' }, { type: 'adjustVariable', variableId: 'v', delta: 1 }] },
  { id: 'sj_later', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'v', delta: 10 }] }
])], vars);
jr = new Runtime(selfJump);
jr.clickBlock('go');
eq('Go to slide (this slide) drops the rest of the event', jr.getSnapshot().variables.v, 40);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
