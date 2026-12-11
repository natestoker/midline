// Merge shapes: the geometry behind union, combine, fragment, intersect
// and subtract.
import { localRings, mergeProblem, mergeShapes, slideRings, type MergedShape } from '../src/editor/mergeShapes';
import { createBlock } from '../src/schema/factory';
import { pathFromRings } from '../src/blocks/shape/geometry';
import type { Block, PathNode, ShapeProps } from '../src/schema/types';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const yes = (name: string, ok: boolean, detail: unknown = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

const shape = (id: string, kind: ShapeProps['kind'], x: number, y: number, w: number, h: number, more: Partial<ShapeProps> = {}, rot?: number): Block => {
  const b = { ...createBlock('shape', x, y), id, name: id, w, h, rotation: rot };
  b.props = { ...(b.props as ShapeProps), kind, cornerRadius: 0, ...more };
  return b;
};
// The area a merged shape covers, by the even-odd rule, in px squared.
const ringArea = (r: PathNode[], w: number, h: number) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += ((r[j].x + r[i].x) / 100 * w) * ((r[j].y - r[i].y) / 100 * h);
  return Math.abs(a / 2);
};
const inside = (r: PathNode[], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i].y > y) !== (r[j].y > y) && x < ((r[j].x - r[i].x) * (y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) hit = !hit;
  }
  return hit;
};
// Is the slide point (x, y) filled?
const filled = (s: MergedShape, x: number, y: number) => {
  const lx = ((x - s.x) / s.w) * 100, ly = ((y - s.y) / s.h) * 100;
  return [s.nodes, ...s.rings].filter((r) => inside(r, lx, ly)).length % 2 === 1;
};
// Net area when outlines never cross: outer rings minus the holes in them.
const area = (s: MergedShape) => {
  const all = [s.nodes, ...s.rings];
  return all.reduce((sum, r, i) => {
    const depth = all.filter((o, k) => k !== i && inside(o, r[0].x + 1e-6, r[0].y + 1e-6) ).length;
    return sum + (depth % 2 ? -1 : 1) * ringArea(r, s.w, s.h);
  }, 0);
};
const one = (blocks: Block[], op: Parameters<typeof mergeShapes>[1]) => {
  const r = mergeShapes(blocks, op);
  if (!r.ok) throw new Error(r.error);
  return r.shapes;
};

// Two 100 by 100 squares that overlap in a 50 by 50 corner.
const A = shape('a', 'rectangle', 0, 0, 100, 100);
const B = shape('b', 'rectangle', 50, 50, 100, 100);

// ---- union --------------------------------------------------------------------
const u = one([A, B], 'union');
eq('union gives one shape', u.length, 1);
eq('covering both boxes', [u[0].x, u[0].y, u[0].w, u[0].h], [0, 0, 150, 150]);
eq('as one outline with eight corners and no holes', [u[0].nodes.length, u[0].rings.length], [8, 0]);
yes('its area is both squares less the overlap', near(area(u[0]), 17500, 1), area(u[0]));
eq('filled in each square and the overlap, empty in the far corners', [filled(u[0], 20, 20), filled(u[0], 75, 75), filled(u[0], 130, 130), filled(u[0], 130, 20), filled(u[0], 20, 130)], [true, true, true, false, false]);

// ---- combine ------------------------------------------------------------------
const c = one([A, B], 'combine');
eq('combine gives one shape', c.length, 1);
yes('with the overlap left out', near(area(c[0]), 15000, 1) || (!filled(c[0], 75, 75) && filled(c[0], 20, 20) && filled(c[0], 130, 130)), area(c[0]));
eq('the overlap is empty, the rest filled', [filled(c[0], 75, 75), filled(c[0], 20, 20), filled(c[0], 130, 130)], [false, true, true]);

// ---- intersect ----------------------------------------------------------------
const n = one([A, B], 'intersect');
eq('intersect keeps only the overlap', [n.length, n[0].x, n[0].y, n[0].w, n[0].h, n[0].nodes.length], [1, 50, 50, 50, 50, 4]);
const far = shape('far', 'rectangle', 400, 400, 50, 50);
eq('shapes that do not overlap leave nothing, and say so', mergeShapes([A, far], 'intersect'), { ok: false, error: 'These shapes do not all overlap, so nothing is left.' });

// ---- subtract -----------------------------------------------------------------
const s = one([A, B], 'subtract');
eq('subtract cuts the front shape out of the back one', [s.length, s[0].x, s[0].y, s[0].w, s[0].h, s[0].nodes.length], [1, 0, 0, 100, 100, 6]);
yes('three quarters of the back square are left', near(area(s[0]), 7500, 1), area(s[0]));
const s2 = one([B, A], 'subtract');
eq('the back shape is the one kept', [s2[0].x, s2[0].y], [50, 50]);
const cover = shape('cover', 'rectangle', -10, -10, 300, 300);
eq('a back shape that is fully covered leaves nothing, and says so', mergeShapes([A, cover], 'subtract'), { ok: false, error: 'The shapes in front cover the back one completely, so nothing is left.' });

// A small square punched out of the middle of a big one leaves a hole.
const hole = one([shape('big', 'rectangle', 0, 0, 200, 200), shape('small', 'rectangle', 50, 50, 100, 100)], 'subtract');
eq('a punched hole is a second outline', [hole[0].nodes.length, hole[0].rings.length, hole[0].rings[0].length], [4, 1, 4]);
eq('the hole is empty and the frame filled', [filled(hole[0], 100, 100), filled(hole[0], 20, 20)], [false, true]);
yes('the path draws both outlines', (pathFromRings(hole[0].nodes, hole[0].rings).match(/M /g) ?? []).length === 2 && (pathFromRings(hole[0].nodes, hole[0].rings).match(/Z/g) ?? []).length === 2);

// ---- fragment -----------------------------------------------------------------
const f = one([A, B], 'fragment');
eq('fragment gives the overlap and what is left of each square', f.length, 3);
eq('their areas', f.map((p) => Math.round(area(p))).sort((x, y) => x - y), [2500, 7500, 7500]);
const three = one([A, B, shape('c', 'rectangle', 25, 25, 50, 50)], 'fragment');
yes('three shapes are cut by every outline, with no area lost or doubled', near(three.reduce((sum, p) => sum + area(p), 0), 17500, 2), three.map((p) => Math.round(area(p))));
const apart = one([A, far], 'fragment');
eq('shapes that do not touch come back as they were', apart.map((p) => [p.x, p.y, p.w, p.h]), [[0, 0, 100, 100], [400, 400, 50, 50]]);

// ---- union of shapes apart: two pieces in one shape ----------------------------
const two = one([A, far], 'union');
eq('a union of shapes apart is one shape with two outlines', [two.length, two[0].rings.length, two[0].x, two[0].y, two[0].w, two[0].h], [1, 1, 0, 0, 450, 450]);
eq('both pieces are filled, the gap is not', [filled(two[0], 50, 50), filled(two[0], 425, 425), filled(two[0], 250, 250)], [true, true, false]);

// ---- curves, rotation, presets ---------------------------------------------------
const circle = shape('circle', 'ellipse', 0, 0, 200, 200);
const disc = one([circle, shape('dot', 'rectangle', 500, 500, 10, 10)], 'union')[0];
yes('a circle keeps its area to within half a percent', near(ringArea(disc.nodes, disc.w, disc.h), Math.PI * 100 * 100, Math.PI * 100 * 100 * 0.005), ringArea(disc.nodes, disc.w, disc.h));
yes('and is not a thousand points', disc.nodes.length >= 24 && disc.nodes.length <= 160, disc.nodes.length);
const lens = one([circle, shape('circle2', 'ellipse', 100, 0, 200, 200)], 'intersect')[0];
eq('two circles a radius apart overlap in a lens of the right size', [lens.x, lens.w, Math.round(lens.h)], [100, 100, 173]);

const diamond = slideRings(shape('d', 'rectangle', 0, 0, 100, 100, {}, 45))![0];
yes('rotation is applied about the center', near(Math.min(...diamond.map((p) => p[0])), 50 - Math.SQRT2 * 50, 0.02) && near(Math.max(...diamond.map((p) => p[1])), 50 + Math.SQRT2 * 50, 0.02), JSON.stringify(diamond));
const turned = one([shape('d', 'rectangle', 0, 0, 100, 100, {}, 45), shape('e', 'rectangle', 0, 0, 100, 100)], 'intersect')[0];
eq('a square and the same square turned 45 degrees meet in an octagon', turned.nodes.length, 8);

const round = localRings(shape('r', 'roundedRectangle', 0, 0, 200, 100, { cornerRadius: 20 }))![0];
yes('a rounded rectangle has rounded corners: no point in the very corner', !round.some((p) => p[0] < 1 && p[1] < 1) && round.length > 20, round.length);
eq('with no radius it is a plain rectangle', localRings(shape('r0', 'roundedRectangle', 0, 0, 200, 100, { cornerRadius: 0 }))![0].length, 4);
yes('a triangle and a star have outlines', !!localRings(shape('t', 'triangle', 0, 0, 100, 100)) && !!localRings(shape('st', 'star', 0, 0, 100, 100)));
const custom = shape('pen', 'rectangle', 0, 0, 100, 100, { nodes: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], rings: [[{ x: 25, y: 25 }, { x: 75, y: 25 }, { x: 75, y: 75 }, { x: 25, y: 75 }]] });
const again = one([custom, shape('plug', 'rectangle', 40, 40, 20, 20)], 'union')[0];
eq('a merged shape with a hole can be merged again, and keeps the hole', [again.rings.length >= 1, filled(again, 30, 30), filled(again, 50, 50), filled(again, 10, 10)], [true, false, true, true]);

// ---- what cannot be merged --------------------------------------------------------
const line = shape('line', 'rectangle', 0, 0, 100, 2, { isLine: true, points: '0,0 100,100' });
const text = { ...createBlock('text', 0, 0), id: 'txt' };
eq('one shape is not enough', mergeProblem([A]), 'Select two or more shapes to merge.');
eq('other objects are refused', mergeProblem([A, text]), 'Only shapes can be merged. Take the other objects out of the selection.');
eq('lines are refused', mergeProblem([A, line]), 'Lines and arrows have no area, so they cannot be merged.');
eq('locked shapes are refused', mergeProblem([A, { ...B, locked: true }]), 'One of the shapes is locked. Unlock it first.');
eq('two plain shapes are fine', mergeProblem([A, B]), null);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
