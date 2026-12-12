// Arc motion paths drawn the way Storyline's player draws them. The numbers
// below are from a real course published by Storyline 360 (build 3.131, Dec
// 2026): an arcPath with rot="231.365692" and <loc l="-563.861633"
// t="-180.540527" r="85.591" b="-273.7181" />, on an object at (496, 545.4).
import { arcPoints, motionPoints, ARC_DEPTH } from '../src/engine/motionPath';
import { arcBox } from '../src/publish/storyExport';

let fails = 0;
const ok = (name: string, pass: boolean, info = '') => {
  if (!pass) fails++;
  console.log(pass ? 'ok  ' : 'FAIL', name, pass ? '' : info);
};

const published = [
  [495.99945, 545.4418], [333.27237, 452.63718], [298.28253, 433.83673], [259.32947, 398.57443], [220.4719, 349.9582],
  [181.61435, 301.34195], [155.80344, 255.57547], [145.17624, 217.30261], [90.515045, 38.124115]
];
{
  const w = 85.591 - -563.861633, h = -273.7181 - -180.540527;
  const rot = 231.365692 * Math.PI / 180;
  const pts = arcPoints(w * Math.cos(rot), w * Math.sin(rot), h / w);
  const [x0, y0] = published[0];
  const worst = Math.max(...pts.map((p, i) => Math.hypot(x0 + p.x - published[i][0], y0 + p.y - published[i][1])));
  ok('the arc lands on every point Storyline published', worst < 0.05, `worst miss ${worst}`);
}
{
  const pts = motionPoints({ preset: 'arc', vector: { x: 100, y: 0 }, start: 0, duration: 1, ease: 'none' });
  ok('a default arc bows a fifth of the chord, to the clockwise side (down for a move right)', Math.abs(Math.max(...pts.map((p) => p.y)) - 100 * ARC_DEPTH) < 1e-9);
  const neg = motionPoints({ preset: 'arc', vector: { x: 100, y: 0 }, depth: -0.1, start: 0, duration: 1, ease: 'none' });
  ok('a negative depth bows the other way', Math.abs(Math.min(...neg.map((p) => p.y)) + 10) < 1e-9);
  ok('it ends at the vector', neg[neg.length - 1].x === 100 && Math.abs(neg[neg.length - 1].y) < 1e-9);
}
{
  const b = arcBox(150, -130, -0.1);
  const chord = Math.hypot(150, -130);
  ok('the saved box is the chord long', Math.abs(b.r - b.l - chord) < 1e-9);
  ok('and as deep as the depth, signed (b < t for the other side)', Math.abs(b.b - b.t + 0.1 * chord) < 1e-9);
  // The box's top-left corner, turned about its centre, stays on the object.
  const cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2, a = b.rot * Math.PI / 180;
  const corner = { x: cx + (b.l - cx) * Math.cos(a) - (b.t - cy) * Math.sin(a), y: cy + (b.l - cx) * Math.sin(a) + (b.t - cy) * Math.cos(a) };
  ok('its turned top-left corner is the object', Math.hypot(corner.x, corner.y) < 1e-9, JSON.stringify(corner));
}

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
