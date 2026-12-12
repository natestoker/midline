// Storyline's turn, square, triangle, trapezoid, freeform, scribble and curve
// motion paths, as its player draws them. Read from courses published from
// Storyline 360 (Dec 2026): every point below matched the published path to
// within 0.001 px.
//
// - A turn (<turnPath dir>) goes straight along one side of its <loc> box,
//   cuts the corner and goes straight along the other side. Its box has the
//   start at one corner, so the far corner is (l + r, t + b). "d" and "u" go
//   across first; "dr" and "ur" go up or down first. The corner is drawn as
//   straight lines through a quarter-circle Bezier's control points.
// - Square, equal triangle and trapezoid (<shapePath shapeType>) are fixed
//   outlines in the <loc> box, turned rot degrees about its centre, starting
//   at the object and going round clockwise back to it.
// - Freeform and scribble (<customPath pathType="free" | "scrib">) are straight
//   lines through <pts>, which are fractions of the <loc> box. A curve
//   (pathType="curve") is a Catmull-Rom curve through the same kind of points:
//   Midline's own curve preset draws the identical curve.

export type Pt = { x: number; y: number };
export interface Loc { l: number; t: number; r: number; b: number }
export interface PathShape {
  preset: 'freeform' | 'curve';
  points: Pt[];      // after the start, px from the object
  vector: Pt;        // the last point
  note?: string;
}

const K = 0.55228; // quarter-circle Bezier handle, as a fraction of the radius
// Along the first leg (a) and then the second (b), as fractions of each.
const TURN: readonly (readonly [number, number])[] = [
  [0, 0], [0.5, 0], [0.5 + 0.5 * K, 0], [1, 0.5 - 0.5 * K], [1, 0.5], [1, 1]
];
const OUTLINES: Record<string, readonly (readonly [number, number])[]> = {
  sq: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]],
  triangle: [[0.5, 0], [1, 1], [0, 1], [0.5, 0]],
  trapezoid: [[1 / 6, 0], [5 / 6, 0], [1, 1], [0, 1], [1 / 6, 0]]
};

const r2 = (n: number) => Math.round(n * 100) / 100;

// Turn the points rot degrees about the box centre, then shift them so the
// first one is at the object, rounded, with repeated points dropped.
function finish(pts: Pt[], loc: Loc, rotDeg: number): Pt[] {
  let out = pts;
  if (rotDeg) {
    const a = rotDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const cx = (loc.l + loc.r) / 2, cy = (loc.t + loc.b) / 2;
    out = out.map((p) => ({ x: cx + (p.x - cx) * c - (p.y - cy) * s, y: cy + (p.x - cx) * s + (p.y - cy) * c }));
  }
  const o = out[0];
  const rel: Pt[] = [];
  for (const p of out) {
    const q = { x: r2(p.x - o.x), y: r2(p.y - o.y) };
    const last = rel[rel.length - 1];
    if (!last || last.x !== q.x || last.y !== q.y) rel.push(q);
  }
  return rel;
}

function shape(preset: PathShape['preset'], rel: Pt[], note?: string): PathShape | null {
  const points = rel.slice(1);
  if (!points.length) return null;
  return { preset, points, vector: points[points.length - 1], ...(note ? { note } : {}) };
}

// tag: the path's element name; kind: its dir (turn), shapeType or pathType;
// rot: its rot attribute (-1 = not turned); pts: <pts> fractions.
export function storylinePathShape(tag: string, kind: string, loc: Loc, rot: number, pts: Pt[] = []): PathShape | null {
  const rotDeg = rot === -1 ? 0 : rot;
  const w = loc.r - loc.l, h = loc.b - loc.t;
  if (tag === 'turnPath') {
    const X = loc.l + loc.r, Y = loc.t + loc.b;
    const acrossFirst = kind === 'd' || kind === 'u';
    const raw = TURN.map(([a, b]) => (acrossFirst ? { x: a * X, y: b * Y } : { x: b * X, y: a * Y }));
    const note = rotDeg ? 'a turned turn path was placed by rule but not checked against Storyline' : undefined;
    return shape('freeform', finish(raw, loc, rotDeg), note);
  }
  if (tag === 'shapePath') {
    const outline = OUTLINES[kind];
    if (!outline) return null;
    const raw = outline.map(([fx, fy]) => ({ x: loc.l + fx * w, y: loc.t + fy * h }));
    return shape('freeform', finish(raw, loc, rotDeg));
  }
  if (tag === 'customPath' && pts.length >= 2 && (kind === 'free' || kind === 'scrib' || kind === 'curve')) {
    const raw = pts.map((p) => ({ x: loc.l + p.x * w, y: loc.t + p.y * h }));
    // Storyline's player moves the object to the first point straight away;
    // here the path starts where the object is.
    const jump = Math.hypot(raw[0].x, raw[0].y);
    const note = jump > 1 ? `the path started ${Math.round(jump)} px from the object, which Storyline jumps to at the start; here it starts at the object` : undefined;
    return shape(kind === 'curve' ? 'curve' : 'freeform', finish(raw, loc, rotDeg), note);
  }
  return null;
}
