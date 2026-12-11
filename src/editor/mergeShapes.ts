// Merge shapes: union, combine, fragment, intersect and subtract, as in
// PowerPoint and Storyline. Each shape's outline is turned into polygons in
// slide pixels (curves are sampled), the polygons are combined, and the
// answer comes back as outlines in the 0..100 space custom shapes use.
// Editor only: the player just draws the result.
import polygonClipping from 'polygon-clipping';
import type { Block, PathNode, ShapeProps } from '../schema/types';
import { CALLOUT_BODY, DEFAULT_TAIL, SHAPE_PATHS, SHAPE_POINTS, calloutPath, nodesFromPoints } from '../blocks/shape/geometry';
import { parsePathData } from '../blocks/shape/pathTools';
import { flattenNodes } from '../engine/hotspotShape';

export type MergeOp = 'union' | 'combine' | 'fragment' | 'intersect' | 'subtract';
export const MERGE_OPS: { op: MergeOp; label: string; hint: string }[] = [
  { op: 'union', label: 'Union', hint: 'One shape covering everything the selected shapes cover' },
  { op: 'combine', label: 'Combine', hint: 'One shape with the overlaps cut out' },
  { op: 'fragment', label: 'Fragment', hint: 'A separate shape for every piece the outlines cut' },
  { op: 'intersect', label: 'Intersect', hint: 'Only the part where all the shapes overlap' },
  { op: 'subtract', label: 'Subtract', hint: 'The shape at the back, with the shapes in front cut out of it' }
];

type Pt = [number, number];
type Ring = Pt[];
type Poly = Ring[];       // outer ring, then holes
type Multi = Poly[];

export interface MergedShape {
  x: number; y: number; w: number; h: number;
  nodes: PathNode[];       // the largest outline
  rings: PathNode[][];     // every other outline: holes and separate pieces
}

const CURVE_STEPS = 24;

function parsePoints(points: string): Ring {
  return points.trim().split(/\s+/).map((p) => p.split(',').map(Number) as Pt).filter((p) => p.length === 2 && isFinite(p[0]) && isFinite(p[1]));
}

function fromPath(d: string): Ring[] {
  return parsePathData(d).filter((s) => s.closed && s.nodes.length >= 3).map((s) => flattenNodes(s.nodes, CURVE_STEPS));
}

function ellipse(cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): Ring {
  const out: Ring = [];
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}

// A shape's outlines in its own 0..100 box. null = it has no area to merge
// (a line), or is not a shape.
export function localRings(block: Block): Ring[] | null {
  if (block.type !== 'shape') return null;
  const p = block.props as ShapeProps;
  if (p.isLine) return null;
  if (p.nodes && p.nodes.length >= 3) {
    return [p.nodes, ...(p.rings ?? [])].filter((r) => r.length >= 3).map((r) => flattenNodes(r, CURVE_STEPS));
  }
  if (p.points) {
    const ring = p.smooth ? flattenNodes(nodesFromPoints(p.points, true), CURVE_STEPS) : parsePoints(p.points);
    return ring.length >= 3 ? [ring] : null;
  }
  if (p.kind === 'rectangle') return [[[0, 0], [100, 0], [100, 100], [0, 100]]];
  if (p.kind === 'roundedRectangle') {
    const r = Math.max(0, Math.min(p.cornerRadius || 0, block.w / 2, block.h / 2));
    if (r < 0.5) return [[[0, 0], [100, 0], [100, 100], [0, 100]]];
    const rx = (r / Math.max(1, block.w)) * 100, ry = (r / Math.max(1, block.h)) * 100;
    const n = Math.max(6, Math.min(24, Math.ceil(r / 2)));
    const q = Math.PI / 2;
    return [[
      ...ellipse(100 - rx, ry, rx, ry, -q, 0, n),
      ...ellipse(100 - rx, 100 - ry, rx, ry, 0, q, n),
      ...ellipse(rx, 100 - ry, rx, ry, q, 2 * q, n),
      ...ellipse(rx, ry, rx, ry, 2 * q, 3 * q, n)
    ]];
  }
  if (p.kind === 'ellipse') {
    // A multiple of four, so the four outermost points are on the outline.
    const n = Math.ceil(Math.max(48, Math.min(240, (block.w + block.h) / 3)) / 4) * 4;
    return [ellipse(50, 50, 50, 50, 0, 2 * Math.PI, n).slice(0, -1)];
  }
  if (CALLOUT_BODY[p.kind]) return fromPath(calloutPath(p.kind, p.tail ?? DEFAULT_TAIL));
  const poly = SHAPE_POINTS[p.kind];
  if (poly) return [parsePoints(poly)];
  const path = SHAPE_PATHS[p.kind];
  if (path) { const rings = fromPath(path); return rings.length ? rings : null; }
  return null;
}

const round = (v: number) => Math.round(v * 100) / 100;

// The same outlines on the slide, in pixels, with the block's rotation.
export function slideRings(block: Block): Ring[] | null {
  const local = localRings(block);
  if (!local) return null;
  const cx = block.x + block.w / 2, cy = block.y + block.h / 2;
  const a = ((block.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  return local.map((ring) => ring.map(([lx, ly]) => {
    const x = block.x + (lx / 100) * block.w - cx, y = block.y + (ly / 100) * block.h - cy;
    return [round(cx + x * cos - y * sin), round(cy + x * sin + y * cos)] as Pt;
  }));
}

// Why these blocks cannot be merged, or null when they can.
export function mergeProblem(blocks: Block[]): string | null {
  if (blocks.length < 2) return 'Select two or more shapes to merge.';
  if (blocks.some((b) => b.type !== 'shape')) return 'Only shapes can be merged. Take the other objects out of the selection.';
  if (blocks.some((b) => (b.props as ShapeProps).isLine)) return 'Lines and arrows have no area, so they cannot be merged.';
  if (blocks.some((b) => b.locked)) return 'One of the shapes is locked. Unlock it first.';
  if (blocks.some((b) => !localRings(b))) return 'One of the shapes has no outline to merge.';
  return null;
}

// Rings filled by the even-odd rule (what the shape renderer uses) as clean
// polygons with holes.
function evenOdd(rings: Ring[]): Multi {
  const polys = rings.filter((r) => r.length >= 3).map((r) => [r] as Poly);
  if (!polys.length) return [];
  return polys.length === 1 ? polygonClipping.union(polys[0]) : polygonClipping.xor(polys[0], ...polys.slice(1));
}

const ringArea = (r: Ring) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return Math.abs(a / 2);
};
const polyArea = (p: Poly) => ringArea(p[0]) - p.slice(1).reduce((s, h) => s + ringArea(h), 0);
export const multiArea = (m: Multi) => m.reduce((s, p) => s + polyArea(p), 0);

// Ramer-Douglas-Peucker on an open run of points: nothing kept strays more
// than eps from the original line.
function rdp(pts: Ring, eps: number): Ring {
  if (pts.length < 3) return pts.slice();
  const keep = new Array(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const A = pts[a], B = pts[b];
    const dx = B[0] - A[0], dy = B[1] - A[1], len = Math.hypot(dx, dy);
    let far = -1, fd = 0;
    for (let k = a + 1; k < b; k++) {
      const P = pts[k];
      const d = len === 0 ? Math.hypot(P[0] - A[0], P[1] - A[1]) : Math.abs(dy * P[0] - dx * P[1] + B[0] * A[1] - B[1] * A[0]) / len;
      if (d > fd) { fd = d; far = k; }
    }
    if (far >= 0 && fd > eps) { keep[far] = true; stack.push([a, far], [far, b]); }
  }
  return pts.filter((_, k) => keep[k]);
}

const KEEP_WITHIN = 0.05; // px: how far a tidied outline may stray

// Drops the repeated closing point and the points a straight line already
// covers (sampled curves and shared edges leave many). The ring is split at
// its first point and the point farthest from it, so both halves are open.
function tidy(ring: Ring): Ring {
  let pts = ring.slice();
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts = pts.slice(0, -1);
  if (pts.length < 4) return pts;
  let far = 1, fd = -1;
  for (let k = 1; k < pts.length; k++) {
    const d = Math.hypot(pts[k][0] - pts[0][0], pts[k][1] - pts[0][1]);
    if (d > fd) { fd = d; far = k; }
  }
  const a = rdp(pts.slice(0, far + 1), KEEP_WITHIN);
  const b = rdp([...pts.slice(far), pts[0]], KEEP_WITHIN);
  const out = [...a.slice(0, -1), ...b.slice(0, -1)];
  return out.length >= 3 ? out : pts;
}

const SLIVER = 0.5; // px squared: smaller pieces are rounding dust

function clean(m: Multi): Multi {
  return m
    .map((poly) => poly.map(tidy).filter((r, i) => r.length >= 3 && (i === 0 || ringArea(r) >= SLIVER)))
    .filter((poly) => poly.length > 0 && poly[0].length >= 3 && polyArea(poly) >= SLIVER);
}

// One block-sized shape from a set of polygons.
export function toShape(m: Multi): MergedShape | null {
  const rings = m.flat();
  if (!rings.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of rings) for (const [x, y] of r) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const w = Math.max(1, maxX - minX), h = Math.max(1, maxY - minY);
  const local = (r: Ring): PathNode[] => r.map(([x, y]) => ({ x: Math.round(((x - minX) / w) * 100000) / 1000, y: Math.round(((y - minY) / h) * 100000) / 1000 }));
  const sorted = rings.slice().sort((a, b) => ringArea(b) - ringArea(a));
  return { x: round(minX), y: round(minY), w: round(w), h: round(h), nodes: local(sorted[0]), rings: sorted.slice(1).map(local) };
}

export type MergeResult = { ok: true; shapes: MergedShape[] } | { ok: false; error: string };

// blocks: back to front. The one at the back is the base: Subtract cuts the
// others out of it, and the result takes its look.
export function mergeShapes(blocks: Block[], op: MergeOp): MergeResult {
  const problem = mergeProblem(blocks);
  if (problem) return { ok: false, error: problem };
  try {
    const parts = blocks.map((b) => evenOdd(slideRings(b)!));
    if (parts.some((p) => !p.length)) return { ok: false, error: 'One of the shapes has no area to merge.' };
    const [first, ...rest] = parts;
    if (op === 'fragment') {
      let pieces: Multi[] = [first];
      for (const next of rest) {
        const cut: Multi[] = [];
        for (const piece of pieces) {
          cut.push(polygonClipping.intersection(piece, next));
          cut.push(polygonClipping.difference(piece, next));
        }
        const covered = pieces.length === 1 ? pieces[0] : polygonClipping.union(pieces[0], ...pieces.slice(1));
        cut.push(polygonClipping.difference(next, covered));
        pieces = cut.map(clean).filter((m) => m.length > 0);
      }
      // Every separate island becomes its own shape.
      const shapes = pieces.flatMap((m) => m.map((poly) => toShape([poly]))).filter((s): s is MergedShape => !!s);
      if (!shapes.length) return { ok: false, error: 'Nothing was left after fragmenting.' };
      return { ok: true, shapes };
    }
    const raw = op === 'union' ? polygonClipping.union(first, ...rest)
      : op === 'combine' ? polygonClipping.xor(first, ...rest)
      : op === 'intersect' ? polygonClipping.intersection(first, ...rest)
      : polygonClipping.difference(first, ...rest);
    const shape = toShape(clean(raw));
    if (!shape) {
      return { ok: false, error: op === 'intersect' ? 'These shapes do not all overlap, so nothing is left.'
        : op === 'subtract' ? 'The shapes in front cover the back one completely, so nothing is left.'
        : 'Nothing is left after merging.' };
    }
    return { ok: true, shapes: [shape] };
  } catch {
    return { ok: false, error: 'These outlines could not be merged. Move one of the shapes a little and try again.' };
  }
}
