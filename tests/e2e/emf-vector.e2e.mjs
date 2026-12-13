// Vector EMF pictures (Office icons pasted into Storyline): drawn record by
// record in the browser. A red square (a brush, a 16-bit polygon) on a 20 x 20
// frame comes out red in the middle and see-through at the edges.
import { check, eq, finish, launch } from './harness.mjs';
import { build } from 'esbuild';

const out = await build({ stdin: { contents: "import { emfToPng } from './src/publish/emfPicture'; window.emfToPng = emfToPng;", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'iife', write: false });
const browser = await launch();
const pg = await browser.newPage();
await pg.setContent('<html><body></body></html>');
await pg.addScriptTag({ content: out.outputFiles[0].text });

const px = await pg.evaluate(async () => {
  const parts = [];
  const rec = (type, fill) => { const body = new Uint8Array(fill.length * 4); const v = new DataView(body.buffer); fill.forEach((n, i) => v.setInt32(i * 4, n, true)); const r = new Uint8Array(8 + body.length); const rv = new DataView(r.buffer); rv.setUint32(0, type, true); rv.setUint32(4, r.length, true); r.set(body, 8); parts.push(r); };
  // Header: bounds 0,0,19,19 and the " EMF" signature at byte 40.
  const h = new Uint8Array(108); const hv = new DataView(h.buffer); hv.setUint32(0, 1, true); hv.setUint32(4, 108, true); hv.setInt32(16, 19, true); hv.setInt32(20, 19, true); hv.setUint32(40, 0x464d4520, true); parts.push(h);
  rec(39, [1, 0, 0x000000ff, 0]); // CREATEBRUSHINDIRECT 1: solid, red (0x00bbggrr)
  rec(37, [1]); // SELECTOBJECT brush
  rec(37, [0x80000008]); // stock NULL_PEN
  // POLYGON16: bounds, 4 points (5,5) (15,5) (15,15) (5,15)
  const poly = new Uint8Array(8 + 16 + 4 + 16); const pv = new DataView(poly.buffer); pv.setUint32(0, 86, true); pv.setUint32(4, poly.length, true); pv.setUint32(24, 4, true);
  [[5, 5], [15, 5], [15, 15], [5, 15]].forEach(([x, y], i) => { pv.setInt16(28 + i * 4, x, true); pv.setInt16(30 + i * 4, y, true); }); parts.push(poly);
  rec(14, [0, 0, 0]); // EOF
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  const url = await window.emfToPng(all);
  if (!url) return null;
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const at = (fx, fy) => Array.from(g.getImageData(Math.floor(img.width * fx), Math.floor(img.height * fy), 1, 1).data);
  return { size: [img.width, img.height], mid: at(0.5, 0.5), corner: at(0.05, 0.05) };
});
check('a vector EMF draws', !!px);
eq('it is drawn larger than its 20 px frame, to stay sharp', px && px.size[0] > 20, true);
eq('the polygon is filled with its brush', px && px.mid, [255, 0, 0, 255]);
eq('outside the polygon stays see-through', px && px.corner[3], 0);
await browser.close();
finish();
