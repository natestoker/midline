import type { Block, HotspotProps, PathNode } from '../schema/types';

// Hit testing for hotspot shapes, in the block's own 0..100 space.

type Pt = [number, number];

// A closed outline of anchors and Bezier handles as a polygon: each curved
// segment is sampled, each straight one kept as it is.
export function flattenNodes(nodes: PathNode[], steps = 12): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i], b = nodes[(i + 1) % nodes.length];
    out.push([a.x, a.y]);
    if (!a.h2 && !b.h1) continue;
    const c1 = a.h2 ?? { x: a.x, y: a.y };
    const c2 = b.h1 ?? { x: b.x, y: b.y };
    for (let s = 1; s < steps; s++) {
      const t = s / steps, u = 1 - t;
      out.push([
        u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
        u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y
      ]);
    }
  }
  return out;
}

// Even-odd rule, the same one the SVG outline is filled with.
export function pointInPolygon(poly: Pt[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const isFreeformHotspot = (props: HotspotProps): boolean =>
  props.shape === 'freeform' && (props.nodes?.length ?? 0) >= 3;

// Whether a point in slide coordinates is inside the block's click area.
// Any block that is not a shaped hotspot is its whole box.
export function blockContains(block: Block, x: number, y: number): boolean {
  if (x < block.x || x > block.x + block.w || y < block.y || y > block.y + block.h) return false;
  if (block.type !== 'hotspot') return true;
  const props = block.props as HotspotProps;
  const px = ((x - block.x) / Math.max(1, block.w)) * 100;
  const py = ((y - block.y) / Math.max(1, block.h)) * 100;
  if (props.shape === 'oval') return ((px - 50) / 50) ** 2 + ((py - 50) / 50) ** 2 <= 1;
  if (isFreeformHotspot(props)) return pointInPolygon(flattenNodes(props.nodes!), px, py);
  return true;
}
