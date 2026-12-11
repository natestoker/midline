import { blockContains, flattenNodes, pointInPolygon } from '../src/engine/hotspotShape';
import { Runtime } from '../src/engine/runtime';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const hot = (props: any, x = 100, y = 100, w = 200, h = 100) => ({ id: 'h', type: 'hotspot', x, y, w, h, props: { showHint: false, tooltip: '', ...props } }) as any;

// A triangle with its point at the top middle.
const tri = [{ x: 50, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
eq('straight sides stay as their corners', flattenNodes(tri).length, 3);
eq('inside the triangle', pointInPolygon(flattenNodes(tri), 50, 60), true);
eq('the top corners of its box are outside', [pointInPolygon(flattenNodes(tri), 5, 5), pointInPolygon(flattenNodes(tri), 95, 5)], [false, false]);

// Slide coordinates: the block is 200 by 100 at (100, 100).
const t = hot({ shape: 'freeform', nodes: tri });
eq('freeform: the middle is a hit', blockContains(t, 200, 170), true);
eq('freeform: the top left of the box is a miss', blockContains(t, 110, 105), false);
eq('freeform: outside the box is a miss', blockContains(t, 50, 150), false);
eq('oval: the middle hits and the corner misses', [blockContains(hot({ shape: 'oval' }), 200, 150), blockContains(hot({ shape: 'oval' }), 104, 103)], [true, false]);
eq('rectangle: the corner hits', blockContains(hot({}), 104, 103), true);
eq('freeform with too few points is the whole box', blockContains(hot({ shape: 'freeform', nodes: tri.slice(0, 2) }), 104, 103), true);
eq('any other object is its whole box', blockContains({ ...hot({}), type: 'image' }, 104, 103), true);

// A curved side: a quarter circle bulging to the top right.
const k = 100 * 0.5523;
const quarter = [{ x: 0, y: 0, h2: { x: k, y: 0 } }, { x: 100, y: 100, h1: { x: 100, y: 100 - k } }, { x: 0, y: 100 }];
const poly = flattenNodes(quarter);
eq('a curved side is sampled', poly.length > 10, true);
eq('a point under the curve is inside, one past it is not', [pointInPolygon(poly, 60, 40), pointInPolygon(poly, 95, 10)], [true, false]);

// A hotspot question picks a freeform area only inside its outline.
const slide = {
  id: 's', name: 's', width: 1000, height: 600, triggers: [],
  question: { kind: 'hotspot', choices: [{ blockId: 'h', correct: true }] },
  layers: [{ id: 'base', name: 'base', visibleByDefault: true, blocks: [t] }]
} as any;
const rt = new Runtime({ id: 'p', title: 't', variables: [], slides: [slide] } as any);
rt.hotspotClick(110, 105);
eq('a click in the box but outside the outline picks nothing', rt.getBlockState('h'), 'normal');
rt.hotspotClick(200, 170);
eq('a click inside the outline picks the area', rt.getBlockState('h'), 'selected');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
