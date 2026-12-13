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
  if (!emf || emf.vector || !emf.dibs.length) return null;
  const [l, t, r, b] = emf.bounds;
  const bw = Math.max(1, r - l + 1), bh = Math.max(1, b - t + 1);
  // The largest bitmap is the picture; it has to fill most of the frame.
  const main = emf.dibs.reduce((a, d) => (d.w * d.h > a.w * a.h ? d : a));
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
