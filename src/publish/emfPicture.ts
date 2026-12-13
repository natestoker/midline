// Windows EMF pictures in a .story (pasted from Office, mostly). Browsers
// can't draw EMF, so Midline reads the common kind: an EMF that only wraps a
// bitmap (EMR_STRETCHDIBITS), sometimes as a pair, a 1-bit mask drawn with
// SRCPAINT and then the picture drawn with SRCAND, which leaves the picture
// opaque where the mask is white. That bitmap becomes a PNG. An EMF that is
// a real vector drawing (paths, curves) returns null: the caller says so.

const EMR_STRETCHDIBITS = 81;
const EMR_EOF = 14;
// Records that draw shapes (lines, curves, paths, polygons). A bitmap that
// sits among these is only part of the picture.
const VECTOR = new Set([2, 3, 4, 5, 6, 7, 8, 42, 43, 44, 45, 46, 47, 54, 55, 56, 57, 59, 62, 63, 64, 85, 87, 88, 89, 90]);
const SRCPAINT = 0x00ee0086;
const SRCAND = 0x008800c6;

interface Dib { x: number; y: number; w: number; h: number; rop: number; bmp: Uint8Array<ArrayBuffer> }

export function isEmf(bytes: Uint8Array): boolean {
  if (bytes.length < 88) return false;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return v.getUint32(0, true) === 1 && v.getUint32(40, true) === 0x464d4520; // EMR_HEADER, " EMF"
}

// The bitmaps an EMF draws, and whether it draws anything else.
export function readEmf(bytes: Uint8Array): { bounds: [number, number, number, number]; dibs: Dib[]; vector: boolean } | null {
  if (!isEmf(bytes)) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bounds: [number, number, number, number] = [v.getInt32(8, true), v.getInt32(12, true), v.getInt32(16, true), v.getInt32(20, true)];
  const dibs: Dib[] = [];
  let vector = false;
  let off = 0;
  for (let n = 0; off + 8 <= bytes.length && n < 100000; n++) {
    const type = v.getUint32(off, true);
    const size = v.getUint32(off + 4, true);
    if (size < 8 || off + size > bytes.length) break;
    if (type === EMR_STRETCHDIBITS && size >= 80) {
      const x = v.getInt32(off + 24, true), y = v.getInt32(off + 28, true);
      const offBmi = v.getUint32(off + 48, true), cbBmi = v.getUint32(off + 52, true);
      const offBits = v.getUint32(off + 56, true), cbBits = v.getUint32(off + 60, true);
      const rop = v.getUint32(off + 68, true);
      const w = v.getInt32(off + 72, true), h = v.getInt32(off + 76, true);
      if (cbBmi >= 40 && offBmi + cbBmi <= size && offBits + cbBits <= size && w > 0 && h > 0) {
        // A BMP file is the bitmap info and bits after a 14-byte header.
        const bmp = new Uint8Array(14 + cbBmi + cbBits);
        const bv = new DataView(bmp.buffer);
        bmp[0] = 0x42; bmp[1] = 0x4d;
        bv.setUint32(2, bmp.length, true);
        bv.setUint32(10, 14 + cbBmi, true);
        bmp.set(bytes.subarray(off + offBmi, off + offBmi + cbBmi), 14);
        bmp.set(bytes.subarray(off + offBits, off + offBits + cbBits), 14 + cbBmi);
        dibs.push({ x, y, w, h, rop, bmp });
      }
    } else if (VECTOR.has(type)) vector = true;
    if (type === EMR_EOF) break;
    off += size;
  }
  return { bounds, dibs, vector };
}

async function decode(bmp: Uint8Array<ArrayBuffer>): Promise<ImageBitmap | null> {
  try { return await createImageBitmap(new Blob([bmp], { type: 'image/bmp' })); } catch { return null; }
}

// A PNG data URL of an EMF that wraps a bitmap, or null.
export async function emfToPng(bytes: Uint8Array): Promise<string | null> {
  const emf = readEmf(bytes);
  if (!emf) return null;
  // A vector drawing: drawn record by record.
  if (emf.vector || !emf.dibs.length) return drawVectorEmf(bytes, emf.dibs);
  const [l, t, r, b] = emf.bounds;
  const bw = Math.max(1, r - l + 1), bh = Math.max(1, b - t + 1);
  // The largest bitmap is the picture; it has to fill most of the frame. On
  // a tie the later one wins: a masked picture comes after its mask.
  const main = emf.dibs.reduce((a, d) => (d.w * d.h >= a.w * a.h ? d : a));
  if ((main.w * main.h) / (bw * bh) < 0.6) return null;
  const pic = await decode(main.bmp);
  if (!pic) return null;
  // Keep the bitmap's own pixels when the frame is larger (Office scales up).
  const scale = Math.min(1, pic.width / main.w);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bw * scale)); c.height = Math.max(1, Math.round(bh * scale));
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(pic, (main.x - l) * scale, (main.y - t) * scale, main.w * scale, main.h * scale);
  // A mask drawn just before an SRCAND picture, at the same place: the
  // picture shows where the mask is white.
  const i = emf.dibs.indexOf(main);
  const mask = main.rop === SRCAND && i > 0 && emf.dibs[i - 1].rop === SRCPAINT ? emf.dibs[i - 1] : null;
  if (mask && mask.x === main.x && mask.y === main.y && mask.w === main.w && mask.h === main.h) {
    const m = await decode(mask.bmp);
    if (m) {
      const mc = document.createElement('canvas');
      mc.width = c.width; mc.height = c.height;
      const mg = mc.getContext('2d')!;
      mg.drawImage(m, (main.x - l) * scale, (main.y - t) * scale, main.w * scale, main.h * scale);
      const md = mg.getImageData(0, 0, mc.width, mc.height).data;
      const img = g.getImageData(0, 0, c.width, c.height);
      for (let p = 0; p < md.length; p += 4) img.data[p + 3] = Math.min(img.data[p + 3], md[p]);
      g.putImageData(img, 0, 0);
    }
  }
  return c.toDataURL('image/png');
}

// ---- vector EMF ----------------------------------------------------------
// Draws the GDI records Office writes for shapes and icons: world and page
// transforms, pens and brushes, paths of lines and Bezier curves, polygons,
// fills and strokes, and the bitmaps among them (a masked pair drawn as one
// picture with see-through parts). Clipping and text are skipped. Null when
// nothing could be drawn.

type Mat = [number, number, number, number, number, number]; // eM11 eM12 eM21 eM22 eDx eDy
const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];
const mul = (a: Mat, b: Mat): Mat => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]
];
interface Pen { color: string | null; width: number }
interface Brush { color: string | null }
interface Dc {
  world: Mat; mapMode: number; winOrg: [number, number]; winExt: [number, number]; vpOrg: [number, number]; vpExt: [number, number];
  pen: Pen; brush: Brush; fillRule: CanvasFillRule;
}
const rgb = (v: DataView, at: number) => `rgb(${v.getUint8(at)},${v.getUint8(at + 1)},${v.getUint8(at + 2)})`;
const STOCK: Record<number, Pen | Brush> = {
  0: { color: 'rgb(255,255,255)' }, 1: { color: 'rgb(192,192,192)' }, 2: { color: 'rgb(128,128,128)' }, 3: { color: 'rgb(64,64,64)' },
  4: { color: 'rgb(0,0,0)' }, 5: { color: null }, 6: { color: 'rgb(255,255,255)', width: 1 }, 7: { color: 'rgb(0,0,0)', width: 1 }, 8: { color: null, width: 1 }
};

async function drawVectorEmf(bytes: Uint8Array, dibs: Dib[]): Promise<string | null> {
  if (!isEmf(bytes)) return null;
  const pics = await Promise.all(dibs.map((d) => decode(d.bmp)));
  let dibAt = 0;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const [l, t, r, b] = [v.getInt32(8, true), v.getInt32(12, true), v.getInt32(16, true), v.getInt32(20, true)];
  const bw = Math.max(1, r - l + 1), bh = Math.max(1, b - t + 1);
  // Drawn larger than its device size so a small icon stays sharp.
  const scale = Math.max(1, Math.min(8, 512 / Math.max(bw, bh)));
  const c = document.createElement('canvas');
  c.width = Math.round(bw * scale); c.height = Math.round(bh * scale);
  const g = c.getContext('2d');
  if (!g) return null;
  let dc: Dc = { world: IDENTITY, mapMode: 1, winOrg: [0, 0], winExt: [1, 1], vpOrg: [0, 0], vpExt: [1, 1], pen: { color: 'rgb(0,0,0)', width: 1 }, brush: { color: 'rgb(255,255,255)' }, fillRule: 'evenodd' };
  const saved: Dc[] = [];
  const objects = new Map<number, Pen | Brush | { kind: 'other' }>();
  let path: Path2D | null = null;
  let pos: [number, number] = [0, 0];
  let drew = false;
  // Logical point -> canvas point.
  const toCanvas = (x: number, y: number): [number, number] => {
    const m = dc.world;
    let px = x * m[0] + y * m[2] + m[4], py = x * m[1] + y * m[3] + m[5];
    const iso = dc.mapMode === 7 || dc.mapMode === 8;
    const sx = iso && dc.winExt[0] ? dc.vpExt[0] / dc.winExt[0] : 1, sy = iso && dc.winExt[1] ? dc.vpExt[1] / dc.winExt[1] : 1;
    px = (px - dc.winOrg[0]) * sx + dc.vpOrg[0]; py = (py - dc.winOrg[1]) * sy + dc.vpOrg[1];
    return [(px - l) * scale, (py - t) * scale];
  };
  const lineScale = () => {
    const m = dc.world;
    const iso = dc.mapMode === 7 || dc.mapMode === 8;
    const sx = iso && dc.winExt[0] ? Math.abs(dc.vpExt[0] / dc.winExt[0]) : 1;
    return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) * sx * scale;
  };
  const paint = (p: Path2D, fill: boolean, stroke: boolean) => {
    if (fill && dc.brush.color) { g.fillStyle = dc.brush.color; g.fill(p, dc.fillRule); drew = true; }
    if (stroke && dc.pen.color) { g.strokeStyle = dc.pen.color; g.lineWidth = Math.max(scale * 0.5, dc.pen.width * lineScale()); g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(p); drew = true; }
  };
  const points16 = (at: number, n: number) => Array.from({ length: n }, (_, i) => [v.getInt16(at + i * 4, true), v.getInt16(at + i * 4 + 2, true)] as [number, number]);
  let off = 0;
  for (let count = 0; off + 8 <= bytes.length && count < 200000; count++) {
    const type = v.getUint32(off, true), size = v.getUint32(off + 4, true);
    if (size < 8 || off + size > bytes.length) break;
    const d = off + 8;
    const target = path ?? new Path2D();
    switch (type) {
      case 9: dc = { ...dc, winExt: [v.getInt32(d, true), v.getInt32(d + 4, true)] }; break;
      case 10: dc = { ...dc, winOrg: [v.getInt32(d, true), v.getInt32(d + 4, true)] }; break;
      case 11: dc = { ...dc, vpExt: [v.getInt32(d, true), v.getInt32(d + 4, true)] }; break;
      case 12: dc = { ...dc, vpOrg: [v.getInt32(d, true), v.getInt32(d + 4, true)] }; break;
      case 17: dc = { ...dc, mapMode: v.getUint32(d, true) }; break;
      case 19: dc = { ...dc, fillRule: v.getUint32(d, true) === 2 ? 'nonzero' : 'evenodd' }; break;
      case 27: pos = [v.getInt32(d, true), v.getInt32(d + 4, true)]; if (path) path.moveTo(...toCanvas(...pos)); break;
      case 54: {
        const p: [number, number] = [v.getInt32(d, true), v.getInt32(d + 4, true)];
        if (path) path.lineTo(...toCanvas(...p));
        else { const q = new Path2D(); q.moveTo(...toCanvas(...pos)); q.lineTo(...toCanvas(...p)); paint(q, false, true); }
        pos = p; break;
      }
      case 33: saved.push(dc); break;
      case 34: { const rel = v.getInt32(d, true); const i = rel < 0 ? saved.length + rel : rel - 1; if (i >= 0 && i < saved.length) { dc = saved[i]; saved.length = i; } break; }
      case 35: dc = { ...dc, world: [v.getFloat32(d, true), v.getFloat32(d + 4, true), v.getFloat32(d + 8, true), v.getFloat32(d + 12, true), v.getFloat32(d + 16, true), v.getFloat32(d + 20, true)] }; break;
      case 36: {
        const x: Mat = [v.getFloat32(d, true), v.getFloat32(d + 4, true), v.getFloat32(d + 8, true), v.getFloat32(d + 12, true), v.getFloat32(d + 16, true), v.getFloat32(d + 20, true)];
        const mode = v.getUint32(d + 24, true);
        dc = { ...dc, world: mode === 1 ? IDENTITY : mode === 2 ? mul(x, dc.world) : mode === 3 ? mul(dc.world, x) : x };
        break;
      }
      case 37: {
        const ih = v.getUint32(d, true);
        const o = ih & 0x80000000 ? STOCK[ih & 0x7fffffff] : objects.get(ih);
        if (o && 'width' in o) dc = { ...dc, pen: o as Pen };
        else if (o && 'color' in o) dc = { ...dc, brush: o as Brush };
        break;
      }
      case 38: objects.set(v.getUint32(d, true), { color: v.getUint32(d + 4, true) % 16 === 5 ? null : rgb(v, d + 16), width: v.getInt32(d + 8, true) || 1 }); break;
      case 39: objects.set(v.getUint32(d, true), { color: v.getUint32(d + 4, true) === 1 ? null : rgb(v, d + 8) }); break;
      case 95: {
        // EXTCREATEPEN: ihPen, offBmi, cbBmi, offBits, cbBits, then the pen.
        const style = v.getUint32(d + 20, true), width = v.getUint32(d + 24, true), brushStyle = v.getUint32(d + 28, true);
        objects.set(v.getUint32(d, true), { color: (style & 0xf) === 5 || brushStyle === 1 ? null : rgb(v, d + 32), width: width || 1 });
        break;
      }
      case 40: objects.delete(v.getUint32(d, true)); break;
      case EMR_STRETCHDIBITS: {
        const k = dibAt++;
        const dib = dibs[k], pic = pics[k];
        if (!dib || !pic) break;
        const next = dibs[k + 1];
        // A mask (SRCPAINT) then its picture (SRCAND) at the same place: one
        // picture, opaque where the mask is white. Drawn when the picture comes.
        if (dib.rop === SRCPAINT && next && next.rop === SRCAND && next.x === dib.x && next.y === dib.y && next.w === dib.w && next.h === dib.h) break;
        const prev = k > 0 ? dibs[k - 1] : null;
        const mask = dib.rop === SRCAND && prev && prev.rop === SRCPAINT && prev.x === dib.x && prev.y === dib.y && prev.w === dib.w && prev.h === dib.h ? pics[k - 1] : null;
        const [x0, y0] = toCanvas(dib.x, dib.y), [x1, y1] = toCanvas(dib.x + dib.w, dib.y + dib.h);
        const w = Math.max(1, Math.round(Math.abs(x1 - x0))), h = Math.max(1, Math.round(Math.abs(y1 - y0)));
        const layer = document.createElement('canvas');
        layer.width = w; layer.height = h;
        const lg = layer.getContext('2d')!;
        lg.drawImage(pic, 0, 0, w, h);
        if (mask) {
          const mc = document.createElement('canvas');
          mc.width = w; mc.height = h;
          const mg = mc.getContext('2d')!;
          mg.drawImage(mask, 0, 0, w, h);
          const md = mg.getImageData(0, 0, w, h).data;
          const img = lg.getImageData(0, 0, w, h);
          for (let q = 0; q < md.length; q += 4) img.data[q + 3] = Math.min(img.data[q + 3], md[q]);
          lg.putImageData(img, 0, 0);
        }
        g.save();
        // A 1-bit masked picture is Office's dithered stand-in for a soft
        // shadow or glow (the real one is in EMF+ records Midline doesn't
        // read), so its dots are blurred back into a shade.
        if (mask && dib.bmp[28] === 1) g.filter = `blur(${((w / dib.w) * 1.4).toFixed(2)}px)`;
        // A lone SRCAND darkens what is under it; SRCPAINT lightens it.
        g.globalCompositeOperation = mask ? 'source-over' : dib.rop === SRCAND ? 'multiply' : dib.rop === SRCPAINT ? 'lighten' : 'source-over';
        g.drawImage(layer, Math.min(x0, x1), Math.min(y0, y1), w, h);
        g.restore();
        drew = true;
        break;
      }
      case 59: path = new Path2D(); break;
      case 60: break;
      case 61: path?.closePath(); break;
      case 62: case 63: case 64: if (path) paint(path, type !== 64, type !== 62); path = null; break;
      case 85: case 86: case 87: case 88: case 89: {
        // POLYBEZIER16, POLYGON16, POLYLINE16, POLYBEZIERTO16, POLYLINETO16
        const n = v.getUint32(d + 16, true);
        if (d + 20 + n * 4 > off + size) break;
        const pts = points16(d + 20, n);
        const to = type === 88 || type === 89;
        let i = 0;
        if (!to && pts.length) { target.moveTo(...toCanvas(...pts[0])); i = 1; }
        if (type === 85 || type === 88) {
          for (; i + 2 < pts.length + (to ? 0 : 0) && i + 2 <= pts.length - 1; i += 3) target.bezierCurveTo(...toCanvas(...pts[i]), ...toCanvas(...pts[i + 1]), ...toCanvas(...pts[i + 2]));
        } else for (; i < pts.length; i++) target.lineTo(...toCanvas(...pts[i]));
        if (pts.length) pos = pts[pts.length - 1];
        if (type === 86) target.closePath();
        if (!path) paint(target, type === 86, true);
        break;
      }
      case 90: case 91: {
        // POLYPOLYLINE16, POLYPOLYGON16
        const polys = v.getUint32(d + 16, true), total = v.getUint32(d + 20, true);
        if (polys > 10000 || d + 24 + polys * 4 + total * 4 > off + size) break;
        let at = d + 24 + polys * 4;
        for (let k = 0; k < polys; k++) {
          const cnt = v.getUint32(d + 24 + k * 4, true);
          const pts = points16(at, cnt); at += cnt * 4;
          pts.forEach((p, i) => (i ? target.lineTo(...toCanvas(...p)) : target.moveTo(...toCanvas(...p))));
          if (type === 91) target.closePath();
        }
        if (!path) paint(target, type === 91, true);
        break;
      }
      default: break;
    }
    if (type === EMR_EOF) break;
    off += size;
  }
  return drew ? c.toDataURL('image/png') : null;
}
