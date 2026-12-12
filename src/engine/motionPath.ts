import type { MotionPath } from '../schema/types';

// Motion paths move a block along a curve over the slide timeline. Presets
// are stored as one control vector (the draggable handle); curve and freeform
// paths keep their points. The polyline is generated on demand so it stays
// scrub-friendly and small in the project JSON.

type Pt = { x: number; y: number };

// Catmull-Rom through the points, sampled: a smooth line that passes through
// every point the author placed.
function smooth(pts: Pt[], per = 12): Pt[] {
  if (pts.length < 3) return pts;
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < per; s++) {
      const t = s / per, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// Storyline's arc path, exactly as its player draws it: 8 straight segments
// with a flat top, the same shape whatever the depth. Taken from published
// courses (Dec 2026): every one of 26 arcs, at depths from 0.006 to 0.2 of the
// chord and bowing either way, sat on these points to within 0.0001. u runs
// along the chord (0 = start, 1 = end), v across it (1 = the full depth).
export const ARC_DEPTH = 0.2;
export const ARC_SHAPE: readonly (readonly [number, number])[] = [
  [0, 0], [0.26806, 0.74234], [0.3243, 0.90966], [0.40417, 1], [0.5, 1],
  [0.59583, 1], [0.6757, 0.90966], [0.73194, 0.74234], [1, 0]
];

// An arc from the origin to (x, y) bowing depth x chord to the clockwise side
// of travel (negative depth: the other side).
export function arcPoints(x: number, y: number, depth: number): Pt[] {
  const px = -y, py = x; // the chord turned a quarter clockwise, chord long
  return ARC_SHAPE.map(([u, v]) => ({ x: u * x + v * depth * px, y: u * y + v * depth * py }));
}

// The points a curve or freeform path goes through, origin first.
export function pathNodes(m: MotionPath): Pt[] {
  const rest = m.points && m.points.length ? m.points : [m.vector];
  return [{ x: 0, y: 0 }, ...rest];
}

// The path as drawn, as a polyline of px offsets from the block's authored
// position. points[0] is always {0,0} (the path starts where the block is).
export function motionPoints(m: MotionPath): Pt[] {
  const { x, y } = m.vector;
  if (m.preset === 'line') return [{ x: 0, y: 0 }, { x, y }];
  if (m.preset === 'freeform') return pathNodes(m);
  if (m.preset === 'curve') return smooth(pathNodes(m));

  if (m.preset === 'arc') return arcPoints(x, y, m.depth ?? ARC_DEPTH);

  // circle: the handle marks the far side; center is the midpoint, radius
  // half the handle distance. Travels a full loop back to the start.
  const cx = x / 2, cy = y / 2;
  const r = Math.hypot(cx, cy) || 1;
  const a0 = Math.atan2(0 - cy, 0 - cx); // angle of the start point (origin)
  const out: Pt[] = [];
  for (let i = 0; i <= 32; i++) {
    const a = a0 + (2 * Math.PI * i) / 32;
    out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return out;
}

// The polyline in the order the block travels it (reverse runs end to start).
function travelPoints(m: MotionPath): Pt[] {
  const pts = motionPoints(m);
  return m.reverse ? [...pts].reverse() : pts;
}

// Point and direction (degrees) at arc-length fraction f (0..1).
function sampleAt(pts: Pt[], f: number): { x: number; y: number; dir: number } {
  if (pts.length < 2) return { ...(pts[0] ?? { x: 0, y: 0 }), dir: 0 };
  const segLen: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    segLen.push(d);
    total += d;
  }
  const dirOf = (i: number) => Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x) * 180 / Math.PI;
  if (total === 0) return { ...pts[0], dir: 0 };
  let target = Math.max(0, Math.min(1, f)) * total;
  for (let i = 0; i < segLen.length; i++) {
    if (target <= segLen[i] || i === segLen.length - 1) {
      const t = segLen[i] === 0 ? 0 : Math.min(1, target / segLen[i]);
      return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t, dir: dirOf(i) };
    }
    target -= segLen[i];
  }
  const last = pts.length - 2;
  return { ...pts[pts.length - 1], dir: dirOf(last) };
}

// Where along the path (0..1) the block is at time t, before easing. Auto
// reverse goes there and back in twice the time.
function progressAt(m: MotionPath, t: number): number {
  if (t < m.start) return 0;
  const span = m.autoReverse ? 2 : 1;
  let p = m.duration > 0 ? (t - m.start) / m.duration : span;
  if (m.loop) p = p - Math.floor(p / span) * span;
  else p = Math.min(span, p);
  return p;
}

export interface MotionOffset { x: number; y: number; angle: number }

// The block's motion offset at time t (px), and the turn to apply when it
// follows the path (degrees, 0 at the start). Before start = where the path
// starts; after the end = where it ends (unless looping).
export function motionOffsetAt(m: MotionPath, t: number, easedProgress: (p: number) => number): MotionOffset {
  const pts = travelPoints(m);
  const raw = progressAt(m, t);
  const back = raw > 1;
  const f = easedProgress(back ? 2 - raw : raw);
  const s = sampleAt(pts, f);
  const start = sampleAt(pts, 0);
  // Coming back, the object faces the other way.
  const angle = m.orient ? normalize(s.dir - start.dir + (back ? 180 : 0)) : 0;
  return { x: s.x, y: s.y, angle };
}

function normalize(deg: number): number {
  const d = ((deg + 180) % 360 + 360) % 360 - 180;
  return Math.abs(d) < 1e-9 ? 0 : d;
}

// Where the block is when the path has finished (a looping or auto-reversing
// path ends back where it started).
export function motionEnd(m: MotionPath): MotionOffset {
  return motionOffsetAt({ ...m, loop: false }, m.start + m.duration * (m.autoReverse ? 2 : 1), (p) => p);
}

// Total play time of one run, in seconds.
export function motionRunTime(m: MotionPath): number {
  return m.duration * (m.autoReverse ? 2 : 1);
}
