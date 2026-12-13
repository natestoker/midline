// Builds src/editor/characters/openPeepsFills.json: filled shapes for the
// hands, bare feet and shoes of every Open Peeps body. In the original art
// those are outlines with nothing inside, so they can't take a color.
//
// How: each body's ink path is drawn on a canvas, small gaps in the outline
// are closed, and every enclosed area becomes a numbered region. The regions
// that are hands, feet or shoes were picked by eye and are listed in
// scripts/open-peeps-fill-labels.json ({ "standing/ShirtWB": { "skin": [3, 7],
// "shoes": [12, 13] } }). Each picked region is traced back into a path in
// the ink path's own coordinates, grown a little so its edge tucks under the
// line, and written out.
//
//   node scripts/build-open-peeps-fills.mjs            writes the JSON
//   node scripts/build-open-peeps-fills.mjs --sheet DIR writes numbered
//                                                       sheets for picking
//   node scripts/build-open-peeps-fills.mjs --check DIR writes sheets of the
//                                                       result
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const parts = JSON.parse(fs.readFileSync(path.join(root, 'src/editor/characters/openPeepsParts.json'), 'utf8'));
const labelsFile = path.join(root, 'scripts/open-peeps-fill-labels.json');
const labels = fs.existsSync(labelsFile) ? JSON.parse(fs.readFileSync(labelsFile, 'utf8')) : {};
const outFile = path.join(root, 'src/editor/characters/openPeepsFills.json');

const args = process.argv.slice(2);
const mode = args[0] === '--sheet' ? 'sheet' : args[0] === '--check' ? 'check' : 'build';
const outDir = args[1] ? path.resolve(args[1]) : null;
const only = args.find((a) => a.startsWith('--only='))?.slice(7);

const poses = [];
for (const [kind, items] of Object.entries(parts.pose)) {
  for (const [name, svg] of Object.entries(items)) {
    const id = `${kind}/${name}`;
    if (only && !id.includes(only)) continue;
    const ink = svg.match(/<path d="([^"]*)"(?: transform="([^"]*)")? fill="\{S\}"/);
    if (!ink) throw new Error(`No ink path in ${id}`);
    poses.push({ id, d: ink[1], transform: ink[2] ?? '', svg });
  }
}

// Runs in the page. Returns the regions of one ink path.
function regionsInPage({ d, target, gap }) {
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const pe = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  pe.setAttribute('d', d);
  probe.appendChild(pe);
  document.body.appendChild(probe);
  const bb = pe.getBBox();
  probe.remove();
  const pad = 8;
  const s = target / Math.max(bb.width, bb.height);
  const W = Math.ceil(bb.width * s) + pad * 2;
  const H = Math.ceil(bb.height * s) + pad * 2;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.setTransform(s, 0, 0, s, pad - bb.x * s, pad - bb.y * s);
  ctx.fill(new Path2D(d), 'evenodd');
  const px = ctx.getImageData(0, 0, W, H).data;
  const N = W * H;
  // Distance (in pixels, chamfer 3-4 / 3) from each pixel to the nearest ink.
  const dist = new Float32Array(N);
  for (let i = 0; i < N; i++) dist[i] = px[i * 4 + 3] > 127 ? 0 : 1e9;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let v = dist[i];
    if (x > 0) v = Math.min(v, dist[i - 1] + 3);
    if (y > 0) { v = Math.min(v, dist[i - W] + 3); if (x > 0) v = Math.min(v, dist[i - W - 1] + 4); if (x < W - 1) v = Math.min(v, dist[i - W + 1] + 4); }
    dist[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; let v = dist[i];
    if (x < W - 1) v = Math.min(v, dist[i + 1] + 3);
    if (y < H - 1) { v = Math.min(v, dist[i + W] + 3); if (x < W - 1) v = Math.min(v, dist[i + W + 1] + 4); if (x > 0) v = Math.min(v, dist[i + W - 1] + 4); }
    dist[i] = v;
  }
  // Ink grown by `gap` pixels closes small breaks in the outline.
  const blocked = new Uint8Array(N);
  for (let i = 0; i < N; i++) blocked[i] = dist[i] / 3 <= gap ? 1 : 0;
  const label = new Int32Array(N).fill(-1);
  const comps = [];
  const stack = new Int32Array(N);
  for (let i0 = 0; i0 < N; i0++) {
    if (blocked[i0] || label[i0] !== -1) continue;
    const c = comps.length;
    let sp = 0; stack[sp++] = i0; label[i0] = c;
    let area = 0, edge = false, best = -1, bx = 0, by = 0, minx = W, miny = H, maxx = 0, maxy = 0, sx = 0, sy = 0;
    while (sp) {
      const i = stack[--sp];
      const x = i % W, y = (i / W) | 0;
      area++; sx += x; sy += y;
      if (dist[i] > best) { best = dist[i]; bx = x; by = y; }
      if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
      for (const j of nb) if (j >= 0 && !blocked[j] && label[j] === -1) { label[j] = c; stack[sp++] = j; }
    }
    comps.push({ area, edge, minx, miny, maxx, maxy, cx: bx, cy: by });
  }
  // Stable numbering: by top edge, then left edge.
  const keep = comps.map((c, i) => ({ ...c, i })).filter((c) => !c.edge && c.area >= 40);
  keep.sort((a, b) => (a.miny - b.miny) || (a.minx - b.minx));
  const regions = keep.map((c, n) => ({ n: n + 1, i: c.i, area: c.area, cx: c.cx, cy: c.cy, box: [c.minx, c.miny, c.maxx, c.maxy] }));
  window.__last = { W, H, s, pad, bb: { x: bb.x, y: bb.y }, label, dist, gap, inkPx: px };
  return { W, H, regions, total: W * H };
}

// Runs in the page after regionsInPage. Traces the given regions (by
// number) into one path in the ink's coordinates.
function traceInPage({ numbers, regions, grow }) {
  const { W, H, s, pad, bb, label, dist, gap } = window.__last;
  const ids = new Set(regions.filter((r) => numbers.includes(r.n)).map((r) => r.i));
  if (!ids.size) return '';
  // The region, grown back over the gap and a little under the line.
  const inR = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (ids.has(label[i])) inR[i] = 1;
  const reach = gap + grow;
  // Grow by BFS distance limited to `reach`, only into ink-or-gap pixels.
  let frontier = [];
  for (let i = 0; i < W * H; i++) if (inR[i]) frontier.push(i);
  for (let step = 0; step < reach; step++) {
    const next = [];
    for (const i of frontier) {
      const x = i % W;
      const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W];
      for (const j of nb) if (j >= 0 && j < W * H && !inR[j] && label[j] === -1) { inR[j] = 1; next.push(j); }
    }
    frontier = next;
  }
  // Boundary edges with the region on the left, chained into loops.
  const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? inR[y * W + x] : 0);
  const edges = new Map();
  const key = (x, y) => y * (W + 1) + x;
  const add = (x1, y1, x2, y2) => { const k = key(x1, y1); if (!edges.has(k)) edges.set(k, []); edges.get(k).push([x2, y2]); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!at(x, y)) continue;
    if (!at(x, y - 1)) add(x, y, x + 1, y);
    if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!at(x - 1, y)) add(x, y + 1, x, y);
  }
  const loops = [];
  for (const [k0] of edges) {
    while (edges.get(k0)?.length) {
      const sx = k0 % (W + 1), sy = (k0 / (W + 1)) | 0;
      const loop = [[sx, sy]];
      let [cx, cy] = edges.get(k0).pop();
      let guard = 0;
      while (!(cx === sx && cy === sy) && guard++ < 1e7) {
        loop.push([cx, cy]);
        const list = edges.get(key(cx, cy));
        if (!list || !list.length) break;
        [cx, cy] = list.pop();
      }
      if (loop.length > 3) loops.push(loop);
    }
  }
  // Douglas-Peucker on a closed loop.
  const rdp = (pts, eps) => {
    if (pts.length < 3) return pts;
    const keepIdx = new Uint8Array(pts.length); keepIdx[0] = keepIdx[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop();
      let md = 0, mi = -1;
      const [ax, ay] = pts[a], [bx, by] = pts[b];
      const L = Math.hypot(bx - ax, by - ay) || 1;
      for (let i = a + 1; i < b; i++) {
        const dd = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L;
        if (dd > md) { md = dd; mi = i; }
      }
      if (md > eps && mi > 0) { keepIdx[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return pts.filter((_, i) => keepIdx[i]);
  };
  const toLocal = ([x, y]) => [(bb.x + (x - pad) / s).toFixed(0), (bb.y + (y - pad) / s).toFixed(0)];
  return loops.map((lp) => {
    const half = Math.floor(lp.length / 2);
    const pts = [...rdp(lp.slice(0, half + 1), 1.3), ...rdp(lp.slice(half), 1.3).slice(1, -1)];
    return 'M' + pts.map((p) => toLocal(p).join(' ')).join('L') + 'Z';
  }).join('');
}

const TARGET = 1400;
const GAP = 3;
const GROW = 3;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');

const results = {};
const info = [];
for (const p of poses) {
  const lab = labels[p.id] ?? {};
  const gap = lab.gap ?? GAP;
  const r = await page.evaluate(regionsInPage, { d: p.d, target: TARGET, gap });
  const entry = {};
  for (const kind of ['skin', 'shoes']) {
    if (lab[kind]?.length) entry[kind] = await page.evaluate(traceInPage, { numbers: lab[kind], regions: r.regions, grow: GROW });
  }
  if (Object.keys(entry).length) results[p.id] = { transform: p.transform, ...entry };
  info.push({ p, r });
  if (mode === 'sheet') {
    // A numbered picture of this body's small regions.
    const png = await page.evaluate(({ regions, total }) => {
      const { W, H, label, inkPx } = window.__last;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      const img = ctx.createImageData(W, H);
      const small = new Map(regions.filter((x) => x.area < total * 0.05).map((x, k) => [x.i, k]));
      const big = new Set(regions.filter((x) => x.area >= total * 0.05).map((x) => x.i));
      const hue = (k) => `hsl(${(k * 67) % 360} 85% 70%)`;
      const cols = new Map();
      for (const [i, k] of small) { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = hue(k); c.fillRect(0, 0, 1, 1); cols.set(i, c.getImageData(0, 0, 1, 1).data); }
      for (let i = 0; i < W * H; i++) {
        const o = i * 4;
        if (inkPx[o + 3] > 127) { img.data[o] = img.data[o + 1] = img.data[o + 2] = 30; img.data[o + 3] = 255; continue; }
        const c = cols.get(label[i]);
        if (c) { img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255; }
        else if (big.has(label[i])) { img.data[o] = img.data[o + 1] = img.data[o + 2] = 225; img.data[o + 3] = 255; }
        else { img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = 255; }
      }
      ctx.putImageData(img, 0, 0);
      ctx.font = `bold ${Math.round(W / 40 + 14)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const x of regions) {
        if (!small.has(x.i) && !big.has(x.i)) continue;
        ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.strokeText(String(x.n), x.cx, x.cy);
        ctx.fillStyle = '#c00'; ctx.fillText(String(x.n), x.cx, x.cy);
      }
      return cv.toDataURL('image/png');
    }, r);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, p.id.replace('/', '__') + '.png'), Buffer.from(png.split(',')[1], 'base64'));
  }
}

if (mode === 'build') {
  fs.writeFileSync(outFile, JSON.stringify(results) + '\n');
  const missing = poses.filter((p) => !labels[p.id]).map((p) => p.id);
  console.log(`Wrote ${Object.keys(results).length} bodies to ${path.relative(root, outFile)}.`);
  if (missing.length) console.log(`No labels yet: ${missing.join(', ')}`);
}

if (mode === 'check') {
  // Each body with the new shapes painted: skin orange, shoes blue, the
  // color block light gray, on a dark slide so see-through areas show.
  fs.mkdirSync(outDir, { recursive: true });
  for (const { p } of info) {
    const f = results[p.id] ?? {};
    const t = p.transform ? ` transform="${p.transform}"` : '';
    const extra = (f.skin ? `<path d="${f.skin}"${t} fill="#f59e0b" fill-rule="nonzero"/>` : '') + (f.shoes ? `<path d="${f.shoes}"${t} fill="#3b82f6" fill-rule="nonzero"/>` : '');
    const svg = p.svg.replace(/<path d="[^"]*"(?: transform="[^"]*")? fill="\{S\}"/, (m) => extra + m).split('{S}').join('#111').split('{B}').join('#cbd5e1');
    const view = { standing: '-220 -130 1510 3130', sitting: '-1040 -130 3330 3360', bust: '-240 -130 1320 1330' }[p.id.split('/')[0]];
    const [, , vw, vh] = view.split(' ').map(Number);
    await page.setContent(`<html><body style="margin:0;background:#334155"><svg id=s xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="${Math.round(700 * vw / vh)}" height="700">${svg}</svg></body></html>`);
    await page.locator('#s').screenshot({ path: path.join(outDir, p.id.replace('/', '__') + '.png') });
  }
}

await browser.close();
