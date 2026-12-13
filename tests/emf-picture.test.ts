// EMF pictures: the bitmap one wraps is found, with its place and raster
// operation; one that draws paths is marked as a vector drawing.
import { isEmf, readEmf } from '../src/publish/emfPicture';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

function record(type: number, body: Uint8Array): Uint8Array {
  const r = new Uint8Array(8 + body.length);
  const v = new DataView(r.buffer);
  v.setUint32(0, type, true); v.setUint32(4, r.length, true);
  r.set(body, 8);
  return r;
}
function header(): Uint8Array {
  const b = new Uint8Array(80);
  const v = new DataView(b.buffer);
  v.setInt32(0, 0, true); v.setInt32(4, 0, true); v.setInt32(8, 3, true); v.setInt32(12, 1, true); // bounds 0,0,3,1
  v.setUint32(32, 0x464d4520, true); // " EMF" at offset 40 of the record
  return record(1, b);
}
// A 4 x 2, 24-bit bitmap drawn at (0,0) size 4 x 2 with the given ROP.
function stretch(rop: number): Uint8Array {
  const bmi = new Uint8Array(40), bits = new Uint8Array(4 * 3 * 2);
  const bv = new DataView(bmi.buffer);
  bv.setUint32(0, 40, true); bv.setInt32(4, 4, true); bv.setInt32(8, 2, true); bv.setUint16(12, 1, true); bv.setUint16(14, 24, true);
  const fixed = new Uint8Array(72); // the record after its 8-byte type/size: 80 - 8
  const v = new DataView(fixed.buffer);
  v.setInt32(16, 0, true); v.setInt32(20, 0, true);              // xDest, yDest (record offsets 24, 28)
  v.setUint32(40, 80, true); v.setUint32(44, 40, true);          // offBmi, cbBmi (48, 52)
  v.setUint32(48, 120, true); v.setUint32(52, bits.length, true); // offBits, cbBits (56, 60)
  v.setUint32(60, rop, true);                                    // rop (68)
  v.setInt32(64, 4, true); v.setInt32(68, 2, true);              // cxDest, cyDest (72, 76)
  const body = new Uint8Array(72 + 40 + bits.length);
  body.set(fixed, 0); body.set(bmi, 72); body.set(bits, 112);
  return record(81, body);
}
const cat = (...parts: Uint8Array[]) => { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
const eof = record(14, new Uint8Array(12));

const bitmapOnly = cat(header(), stretch(0x00cc0020), eof);
eq('an EMF is recognized by its header', [isEmf(bitmapOnly), isEmf(new Uint8Array(100))], [true, false]);
const r = readEmf(bitmapOnly)!;
eq('its bitmap is found, as a BMP, with its place and ROP', [r.bounds, r.vector, r.dibs.length, r.dibs[0].w, r.dibs[0].h, r.dibs[0].rop.toString(16), String.fromCharCode(r.dibs[0].bmp[0], r.dibs[0].bmp[1])], [[0, 0, 3, 1], false, 1, 4, 2, 'cc0020', 'BM']);
const masked = readEmf(cat(header(), stretch(0x00ee0086), stretch(0x008800c6), eof))!;
eq('a mask and its picture come in order', masked.dibs.map((d) => d.rop.toString(16)), ['ee0086', '8800c6']);
const vector = readEmf(cat(header(), record(59, new Uint8Array(0)), stretch(0x00cc0020), eof))!;
eq('a path makes it a vector drawing', vector.vector, true);
eq('a broken record stops the reading safely', readEmf(cat(header(), new Uint8Array([81, 0, 0, 0, 4, 0, 0, 0])))!.dibs.length, 0);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
