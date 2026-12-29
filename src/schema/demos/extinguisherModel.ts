// The fire extinguisher in the sample course, built here from simple shapes
// and written out as a GLB, so the course carries no model file. Units are
// about a centimeter; y is up and the label faces +z.

type V3 = [number, number, number];
interface Mesh { pos: number[]; nor: number[]; idx: number[] }
interface Paint { color: V3; metal?: number; rough?: number }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// A profile of [radius, height] points turned about the y axis. from and to
// (in turns) leave part of it open, for the label.
function lathe(profile: [number, number][], from = 0, to = 1, steps = 40): Mesh {
  const m: Mesh = { pos: [], nor: [], idx: [] };
  for (let p = 0; p < profile.length - 1; p++) {
    const [r0, y0] = profile[p], [r1, y1] = profile[p + 1];
    const slope = unit([y1 - y0, r0 - r1, 0]);
    for (let i = 0; i <= steps; i++) {
      const a = (from + ((to - from) * i) / steps) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      m.pos.push(r0 * s, y0, r0 * c, r1 * s, y1, r1 * c);
      m.nor.push(slope[0] * s, slope[1], slope[0] * c, slope[0] * s, slope[1], slope[0] * c);
    }
    const o = p * (steps + 1) * 2;
    for (let i = 0; i < steps; i++) { const k = o + i * 2; m.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  return m;
}

// A round tube along a line of points.
function tube(path: V3[], radius: (t: number) => number, sides = 14, capped = true): Mesh {
  const m: Mesh = { pos: [], nor: [], idx: [] };
  let side: V3 = [0, 0, 1];
  path.forEach((at, i) => {
    const dir = unit(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]));
    if (Math.abs(dir[0] * side[0] + dir[1] * side[1] + dir[2] * side[2]) > 0.95) side = [1, 0, 0];
    const u = unit(cross(dir, side)), v = cross(dir, u);
    side = unit(cross(u, dir));
    const r = radius(i / (path.length - 1));
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2, n: V3 = [0, 1, 2].map((j) => u[j] * Math.cos(a) + v[j] * Math.sin(a)) as V3;
      m.pos.push(at[0] + n[0] * r, at[1] + n[1] * r, at[2] + n[2] * r);
      m.nor.push(...n);
    }
  });
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides);
    m.idx.push(a, b, a + sides, b, b + sides, a + sides);
  }
  if (capped) for (const [ring, flip] of [[0, true], [path.length - 1, false]] as const) {
    const dir = unit(sub(path[ring], path[ring ? ring - 1 : 1])), o = m.pos.length / 3;
    m.pos.push(...path[ring]); m.nor.push(...dir);
    for (let k = 0; k < sides; k++) { const q = (ring * sides + k) * 3; m.pos.push(m.pos[q], m.pos[q + 1], m.pos[q + 2]); m.nor.push(...dir); }
    for (let k = 0; k < sides; k++) { const a = o + 1 + k, b = o + 1 + ((k + 1) % sides); m.idx.push(o, ...(flip ? [b, a] : [a, b])); }
  }
  return m;
}

// A flat-sided bar: a side view (x, y) given a width in z.
function slab(outline: [number, number][], width: number): Mesh {
  const m: Mesh = { pos: [], nor: [], idx: [] };
  const quad = (a: V3, b: V3, c: V3, d: V3) => {
    const n = unit(cross(sub(b, a), sub(c, a))), o = m.pos.length / 3;
    m.pos.push(...a, ...b, ...c, ...d);
    m.nor.push(...n, ...n, ...n, ...n);
    m.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  const z = width / 2, n = outline.length;
  for (let i = 0; i < n; i++) { const [x0, y0] = outline[i], [x1, y1] = outline[(i + 1) % n]; quad([x0, y0, z], [x0, y0, -z], [x1, y1, -z], [x1, y1, z]); }
  // Four corners each, so two triangles close a side.
  const [a, b, c, d] = outline;
  quad([...a, z], [...b, z], [...c, z], [...d, z]);
  quad([...d, -z], [...c, -z], [...b, -z], [...a, -z]);
  return m;
}

const moved = (m: Mesh, [x, y, z]: V3): Mesh => ({ ...m, pos: m.pos.map((v, i) => v + [x, y, z][i % 3]) });
// Turned to face the front (+y becomes +z).
const facing = (m: Mesh): Mesh => { const t = (l: number[]) => l.flatMap((_, i) => (i % 3 ? [] : [l[i], -l[i + 2], l[i + 1]])); return { ...m, pos: t(m.pos), nor: t(m.nor) }; };
const curve = (pts: V3[], per = 8): V3[] => {
  const out: V3[] = [];
  for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < per; s++) {
    const p = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]], t = s / per;
    out.push([0, 1, 2].map((k) => 0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t ** 3)) as V3);
  }
  return [...out, pts[pts.length - 1]];
};
const circle = (r: number, n = 28): V3[] => Array.from({ length: n + 1 }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r, 0]);

const RED: Paint = { color: [0.62, 0.012, 0.012], rough: 0.28 };
const BLACK: Paint = { color: [0.012, 0.012, 0.014], rough: 0.55 };
const STEEL: Paint = { color: [0.62, 0.64, 0.67], metal: 0.85, rough: 0.35 };
const WHITE: Paint = { color: [0.9, 0.9, 0.88], rough: 0.6 };
const YELLOW: Paint = { color: [0.95, 0.6, 0.02], rough: 0.5 };
const GREEN: Paint = { color: [0.03, 0.42, 0.12], rough: 0.5 };

function parts(): { name: string; paint: Paint; mesh: Mesh }[] {
  const dome: [number, number][] = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * (Math.PI / 2); return [2 + 5 * Math.cos(a), 34 + 4.5 * Math.sin(a)]; });
  const GAUGE: V3 = [0, 42.2, 2];
  const ring = 7.06;
  const dial = (from: number, to: number) => moved(facing(lathe([[1.35, 0], [0.7, 0.001]], from, to, 12)), [GAUGE[0], GAUGE[1], GAUGE[2] + 1.34]);
  return [
    { name: 'Tank', paint: RED, mesh: lathe([[0.01, 1], [6.3, 1], [7, 1.8], [7, 34], ...dome.slice(1)]) },
    { name: 'Base', paint: BLACK, mesh: lathe([[6.4, 0], [7.2, 0], [7.2, 2.4], [7, 2.6]]) },
    { name: 'Label', paint: WHITE, mesh: lathe([[ring, 9], [ring, 29]], -0.19, 0.19, 24) },
    { name: 'Label band', paint: YELLOW, mesh: lathe([[ring + 0.03, 25.4], [ring + 0.03, 29]], -0.19, 0.19, 24) },
    // Four steps, one box each.
    ...[0, 1, 2, 3].map((i) => ({ name: `Step ${i + 1}`, paint: BLACK, mesh: lathe([[ring + 0.03, 15.6], [ring + 0.03, 23.4]], -0.165 + i * 0.085, -0.165 + i * 0.085 + 0.073, 6) })),
    ...[0, 1, 2].map((i) => ({ name: `Line ${i + 1}`, paint: STEEL, mesh: lathe([[ring + 0.03, 10.4 + i * 1.5], [ring + 0.03, 11 + i * 1.5]], -0.165, 0.165 - (i ? 0 : 0.09), 18) })),
    { name: 'Neck', paint: STEEL, mesh: lathe([[2.3, 38], [2.3, 40], [1.7, 40], [1.7, 45], [0.01, 45]]) },
    { name: 'Carry handle', paint: BLACK, mesh: slab([[-1.6, 43], [-1.6, 41.4], [11, 40], [11, 41.2]], 2.2) },
    { name: 'Lever', paint: BLACK, mesh: slab([[-2.2, 46], [-2.2, 44.4], [11.6, 47.4], [11.6, 48.8]], 2.2) },
    { name: 'Gauge', paint: STEEL, mesh: moved(facing(lathe([[0.01, -1], [1.7, -1], [1.7, 1.3], [1.45, 1.3]])), GAUGE) },
    { name: 'Gauge face', paint: WHITE, mesh: moved(facing(lathe([[1.5, 1.2], [0.01, 1.201]])), GAUGE) },
    { name: 'Gauge green', paint: GREEN, mesh: dial(-0.09, 0.09) },
    { name: 'Gauge low', paint: RED, mesh: dial(-0.3, -0.1) },
    { name: 'Gauge high', paint: RED, mesh: dial(0.1, 0.3) },
    { name: 'Needle', paint: BLACK, mesh: tube([[0, 41.9, 3.42], [0.12, 43.4, 3.42]], () => 0.1, 6) },
    { name: 'Pin', paint: STEEL, mesh: tube([[2.6, 44.1, -2], [2.6, 44.1, 2.2]], () => 0.28, 8) },
    { name: 'Pin ring', paint: STEEL, mesh: moved(tube(circle(1.5).map(([x, y]) => [x, y, 0]), () => 0.2, 8, false), [2.6, 42.7, 2.6]) },
    { name: 'Hose', paint: BLACK, mesh: tube(curve([[-1.4, 42.6, 0], [-5, 43.4, 0.4], [-8.6, 40, 1], [-9.4, 33, 1.4], [-9.3, 24, 1.6], [-9.2, 17, 1.7]]), () => 0.8) },
    { name: 'Nozzle', paint: BLACK, mesh: tube([[-9.2, 17.4, 1.7], [-9.15, 15, 1.7], [-9.1, 9.5, 1.8]], (t) => 1 + t * 0.9, 18) },
    { name: 'Hose clip', paint: STEEL, mesh: slab([[-10.4, 21], [-10.4, 19.8], [-6.6, 19.8], [-6.6, 21]], 0.9) }
  ];
}

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

// The model as a data URL, and at(), which turns a place on it into the
// position a hotspot is saved with (centered, scaled to radius 1).
export function extinguisherModel(): { src: string; at: (x: number, y: number, z: number) => V3 } {
  const list = parts();
  const chunks: Uint8Array[] = [];
  let off = 0;
  const bufferViews: object[] = [], accessors: object[] = [], materials: object[] = [], meshes: object[] = [];
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  const put = (data: Float32Array | Uint16Array, extra: object): number => {
    const size = data.byteLength + ((4 - (data.byteLength % 4)) % 4), bytes = new Uint8Array(size);
    bytes.set(new Uint8Array(data.buffer));
    bufferViews.push({ buffer: 0, byteOffset: off, byteLength: data.byteLength });
    accessors.push({ bufferView: bufferViews.length - 1, ...extra });
    chunks.push(bytes); off += size;
    return accessors.length - 1;
  };
  const paints: Paint[] = [];
  for (const { mesh, paint } of list) {
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    const pos = new Float32Array(mesh.pos);
    pos.forEach((v, i) => { const k = i % 3; min[k] = Math.min(min[k], v); max[k] = Math.max(max[k], v); lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
    if (!paints.includes(paint)) {
      paints.push(paint);
      materials.push({ doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [...paint.color, 1], metallicFactor: paint.metal ?? 0, roughnessFactor: paint.rough ?? 0.5 } });
    }
    const POSITION = put(pos, { componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max });
    const NORMAL = put(new Float32Array(mesh.nor), { componentType: 5126, count: pos.length / 3, type: 'VEC3' });
    const indices = put(new Uint16Array(mesh.idx), { componentType: 5123, count: mesh.idx.length, type: 'SCALAR' });
    meshes.push({ primitives: [{ attributes: { POSITION, NORMAL }, indices, material: paints.indexOf(paint) }] });
  }
  const json = JSON.stringify({
    asset: { version: '2.0', generator: 'Midline sample course' }, scene: 0,
    scenes: [{ nodes: list.map((_, i) => i) }], nodes: list.map((p, i) => ({ name: p.name, mesh: i })),
    meshes, materials, accessors, bufferViews, buffers: [{ byteLength: off }]
  });
  const text = new TextEncoder().encode(json + ' '.repeat((4 - (json.length % 4)) % 4));
  const out = new Uint8Array(12 + 8 + text.length + 8 + off), view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, text.length, 0x4e4f534a].forEach((v, i) => view.setUint32(i * 4, v, true));
  out.set(text, 20);
  view.setUint32(20 + text.length, off, true);
  view.setUint32(24 + text.length, 0x004e4942, true);
  let at = 28 + text.length;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  const mid = lo.map((v, i) => (v + hi[i]) / 2), r = Math.hypot(...sub(hi, lo)) / 2;
  return { src: `data:model/gltf-binary;base64,${base64(out)}`, at: (x, y, z) => [(x - mid[0]) / r, (y - mid[1]) / r, (z - mid[2]) / r] };
}
