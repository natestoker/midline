// "When the state of these objects is all / any / none of <state>"
// (Storyline's stateInclude all, any and none on OnStateChange). Each state
// change of a watched object checks the trigger again; checked against
// Storyline's published player.
import { Runtime } from '../src/engine/runtime';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const add = (v: string) => ({ type: 'adjustVariable', variableId: v, delta: 1 });
const box = (id: string) => ({ id, type: 'shape', name: id, x: 0, y: 0, w: 10, h: 10, props: {} });
const project: any = {
  id: 'p', title: 't',
  variables: ['all', 'any', 'none'].map((id) => ({ id, name: id, type: 'number', defaultValue: 0 })),
  slides: [{
    id: 's1', name: 'One', width: 960, height: 540, timeline: { duration: 5, autoAdvance: false },
    triggers: [
      { id: 't1', event: 'onStateAll', watchBlockIds: ['a', 'b'], watchState: 'visited', conditions: [], actions: [add('all')] },
      { id: 't2', event: 'onStateAll', watchBlockIds: ['a', 'b'], watchState: 'visited', watchMode: 'any', conditions: [], actions: [add('any')] },
      { id: 't3', event: 'onStateAll', watchBlockIds: ['a', 'b'], watchState: 'visited', watchMode: 'none', conditions: [], actions: [add('none')] }
    ],
    layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [box('a'), box('b'), box('c')] }]
  }]
};
const rt = new Runtime(project);
const v = () => { const s = rt.getSnapshot().variables; return [s.all, s.any, s.none]; };
rt.setBlockState('c', 'visited');
eq('an unwatched object changing fires none of them', v(), [0, 0, 0]);
rt.setBlockState('a', 'visited');
eq('one becomes Visited: "any" fires, "all" waits', v(), [0, 1, 0]);
rt.setBlockState('b', 'visited');
eq('both Visited: "all" fires and "any" fires again', v(), [1, 2, 0]);
rt.setBlockState('a', 'normal');
eq('one leaves Visited while the other is still Visited: "any" fires again (as Storyline does)', v(), [1, 3, 0]);
rt.setBlockState('b', 'normal');
eq('none is Visited any more: "none" fires', v(), [1, 3, 1]);
rt.setBlockState('a', 'visited'); rt.setBlockState('b', 'visited');
const before = v();
rt.setBlockState('c', 'normal');
eq('a change on an object it does not watch does not check it again', v(), before);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
