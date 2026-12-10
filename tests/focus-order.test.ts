// Custom focus order: sorting a layer's blocks, and keeping the order when a
// slide is duplicated.
import { focusSorted } from '../src/shared/focusOrder';
import { cloneSlideFresh } from '../src/schema/factory';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const b = (id: string): any => ({ id, type: 'shape', x: 0, y: 0, w: 10, h: 10, props: { kind: 'rectangle', fill: '#000', borderColor: 'transparent', borderWidth: 0 } });
const blocks = [b('a'), b('b'), b('c'), b('d')];
const ids = (list: any[]) => list.map((x) => x.id);

eq('no custom order keeps stacking order', ids(focusSorted(blocks, undefined)), ['a', 'b', 'c', 'd']);
eq('the listed order comes first', ids(focusSorted(blocks, ['c', 'a', 'd', 'b'])), ['c', 'a', 'd', 'b']);
eq('blocks the order does not name follow in stacking order', ids(focusSorted(blocks, ['d', 'b'])), ['d', 'b', 'a', 'c']);
eq('ids of deleted blocks are ignored', ids(focusSorted(blocks, ['zz', 'b', 'a'])), ['b', 'a', 'c', 'd']);
eq('the blocks themselves are not changed', ids(blocks), ['a', 'b', 'c', 'd']);

const project: any = { variables: [], slides: [] };
const slide: any = { id: 's', name: 's', width: 960, height: 540, triggers: [], focusOrder: ['y', 'x'], layers: [{ id: 'l', name: 'Base', visibleByDefault: true, blocks: [b('x'), b('y')] }] };
const { slide: copy } = cloneSlideFresh(slide, project.variables);
const [nx, ny] = copy.layers[0].blocks.map((x: any) => x.id);
eq('a duplicated slide keeps its focus order with the new ids', copy.focusOrder, [ny, nx]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
