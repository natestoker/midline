// Turn, square, triangle, trapezoid and curve motion paths, checked against
// the points Storyline 360 published for them (Dec 2026): a sample course with
// one path of each kind, a client course (the triangle) and the Defensive
// Driving course (turns in three directions). Published points are relative
// to the object, rounded to 0.1 px.
import { storylinePathShape, type Loc, type Pt } from '../src/publish/storyPathShapes';
import { motionPoints } from '../src/engine/motionPath';

let fails = 0;
const ok = (name: string, pass: boolean, info = '') => {
  if (!pass) fails++;
  console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : info);
};
const L = (l: number, t: number, r: number, b: number): Loc => ({ l, t, r, b });
const P = (pairs: number[][]): Pt[] => pairs.map(([x, y]) => ({ x, y }));

function matches(name: string, tag: string, kind: string, loc: Loc, rot: number, published: Pt[], pts: Pt[] = [], tol = 0.15) {
  const got = storylinePathShape(tag, kind, loc, rot, pts);
  const worst = got && got.points.length === published.length
    ? Math.max(...got.points.map((p, i) => Math.hypot(p.x - published[i].x, p.y - published[i].y)))
    : Infinity;
  ok(name, worst <= tol, JSON.stringify({ worst, got: got?.points }));
  return got;
}

matches('turn down: across, cut corner, down', 'turnPath', 'd', L(0, 0, 409.5, 164.75), -1,
  P([[204.7, 0], [317.8, 0], [409.5, 36.9], [409.5, 82.4], [409.5, 164.75]]));
// Turned turns: the same down turn turned 30 degrees, and a small one turned
// 135 degrees, published by Storyline 360 (Dec 2026). No import note.
const turned30 = matches('turn down, turned 30 degrees', 'turnPath', 'd', L(0, 0, 409.5, 164.75), 30,
  P([[177.3, 102.4], [275.2, 158.9], [336.2, 236.7], [313.5, 276.1], [272.3, 347.4]]));
ok('a turned turn path has no import note', !turned30?.note, String(turned30?.note));
matches('turn down, small, turned 135 degrees', 'turnPath', 'd', L(0, 0, 21, 69), 135,
  P([[-7.4, 7.4], [-11.5, 11.5], [-25.8, 3.9], [-39.2, -9.5], [-63.6, -33.9]]));
matches('turn down right: down first, then across', 'turnPath', 'dr', L(0, 0, 531.7096, 188.432983), -1,
  P([[0, 94.2], [0, 146.3], [119.0, 188.4], [265.9, 188.4], [531.7, 188.4]]));
matches('turn up right with a leftward box: up first, then left', 'turnPath', 'ur', L(0, -259, -430.991516, 0), -1,
  P([[0, -129.5], [0, -201.0], [-96.5, -259], [-215.5, -259], [-431, -259]]));
matches('square: clockwise from the top-left corner', 'shapePath', 'sq', L(0, 0, 320, 180), -1,
  P([[320, 0], [320, 180], [0, 180], [0, 0]]));
matches('trapezoid: top edge inset a sixth each side', 'shapePath', 'trapezoid', L(-66.666664, 0, 333.33334, 150), -1,
  P([[266.7, 0], [333.3, 150], [-66.7, 150], [0, 0]]));
matches('turned triangle: apex first, turned about the box centre', 'shapePath', 'triangle', L(-143.909485, -29.932251, 75.18854, 39.4438477), 82.11975,
  P([[-53.70142, 118.0262], [-83.74048, -99.00279], [0, 0]]), [], 0.05);

const curvePts = P([[0, 0.3234568], [0.24511546, 0.4691358], [0.6856128, 0], [0.5346359, 0.88148147], [0.8277087, 0.8962963], [0.9769094, 0.92839503], [1, 1]]);
const curve = matches('curve: through every point', 'customPath', 'curve', L(19.5, -132.5, 582.5, 272.5), -1,
  P([[138, 59], [386, -131], [301, 226], [466, 232], [550, 245], [563, 274]]), curvePts);
ok('a curve comes in as Midline\'s curve preset', curve?.preset === 'curve');
{
  // Storyline's first curve segment, as published: controls (23.0, 9.8) and
  // (73.7, 80.8). Midline's Catmull-Rom has the same controls, so its curve
  // passes through the published segment's midpoint.
  const bez = (t: number, a: number, b: number, c: number, d: number) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
  const mid = { x: bez(0.5, 0, 23.0, 73.7, 138), y: bez(0.5, 0, 9.8, 80.8, 59) };
  const drawn = motionPoints({ preset: 'curve', vector: curve!.vector, points: curve!.points, start: 0, duration: 1, ease: 'none' });
  const near = Math.min(...drawn.map((p) => Math.hypot(p.x - mid.x, p.y - mid.y)));
  ok('Midline draws the curve on Storyline\'s curve', near < 0.2, `miss ${near}`);
}

const free = storylinePathShape('customPath', 'free', L(-13, -28.5, 566, 252.5), -1, P([[0.01208981, 0.23487544], [0.0034542314, 0.25266904], [0.5, 0.5]]));
ok('freeform: straight lines from the object', free?.preset === 'freeform' && Math.abs(free.points[0].x - -5) < 0.01 && Math.abs(free.points[0].y - 5) < 0.01, JSON.stringify(free?.points));
ok('a freeform path drawn away from the object says so', /started 38 px from the object/.test(free?.note ?? ''), free?.note);
ok('an unknown path kind is left out', storylinePathShape('shapePath', 'star', L(0, 0, 10, 10), -1) === null);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log('all passed');
