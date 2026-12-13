// A block's starting state (Storyline's initState): applied each time its
// slide starts, and in a lightbox each time it opens.
import { Runtime } from '../src/engine/runtime';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const box = (id: string, more: any = {}) => ({ id, type: 'shape', name: id, x: 0, y: 0, w: 10, h: 10, props: {}, ...more });
const project: any = {
  id: 'p', title: 't', variables: [],
  slides: [
    { id: 's1', name: 'One', width: 960, height: 540, timeline: { duration: 5, autoAdvance: false },
      triggers: [{ id: 't1', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'setState', blockId: 'gauge', state: 'normal' }] }],
      layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [
        box('gauge', { initialState: 'disabled', stateStyles: { disabled: { opacity: 0.5 } } }),
        box('light', { initialState: 'custom:Fill 35', customStates: { 'Fill 35': { fill: '#ff0000' } } }),
        box('plain'), box('go')] }] },
    { id: 's2', name: 'Two', width: 960, height: 540, timeline: { duration: 5, autoAdvance: false }, triggers: [],
      layers: [{ id: 'b2', name: 'Base layer', visibleByDefault: true, blocks: [box('x')] }] }
  ]
};
const rt = new Runtime(project);
rt.enterSlide('s1');
eq('blocks start in their starting states', ['gauge', 'light', 'plain'].map((id) => rt.getBlockState(id)), ['disabled', 'custom:Fill 35', 'normal']);
rt.clickBlock('go');
eq('a trigger can still change it', rt.getBlockState('gauge'), 'normal');
rt.enterSlide('s2');
rt.enterSlide('s1');
eq('coming back to the slide starts it in its starting state again', rt.getBlockState('gauge'), 'disabled');

if (fails) { console.log(`${fails} failed`); process.exit(1); }
