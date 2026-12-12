// Picture placeholders: double-click an image block on the canvas (empty, or
// holding a grey stand-in) to pick a picture, or drop a picture file on it.
// The new picture keeps the block's size, position and clip shape, a clipped
// image switches to "cover" so the photo fills the shape, and the swap is one
// undo step.
import zlib from 'node:zlib';
import { check, eq, finish, launch, editorPage, factory } from './harness.mjs';

function png(w, h, [r, g, b]) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) { row[1 + x * 3] = r; row[2 + x * 3] = g; row[3 + x * 3] = b; }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const GREY = `data:image/png;base64,${png(40, 40, [150, 150, 150]).toString('base64')}`;
const PHOTO = png(300, 200, [200, 60, 40]);
const PHOTO2 = png(200, 300, [40, 90, 200]);

const browser = await launch();
const f = await factory();
const make = () => {
  const p = f.createDemoProject();
  p.banks = [];
  p.variables = [];
  const circle = f.createBlock('image', 100, 80);
  Object.assign(circle, { id: 'circle', w: 240, h: 240 });
  Object.assign(circle.props, { src: GREY, fit: 'contain', alt: 'stand-in', clipKind: 'ellipse', placeholder: true });
  const empty = f.createBlock('image', 500, 80);
  Object.assign(empty, { id: 'empty', w: 300, h: 200 });
  p.slides = [{ id: 's1', name: 'People', width: 960, height: 540, triggers: [], layers: [{ id: 's1_base', name: 'Base layer', visibleByDefault: true, blocks: [circle, empty] }] }];
  return p;
};

const ed = await editorPage(browser, { width: 1400, height: 900 });
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); s.setProject(p); s.select({ slideId: 's1', layerId: 's1_base', blockId: null, blockIds: [] }); }, make());
await ed.waitForTimeout(300);
const block = (id) => ed.evaluate((bid) => {
  const b = window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((x) => x.id === bid);
  return { x: b.x, y: b.y, w: b.w, h: b.h, clipKind: b.props.clipKind ?? null, fit: b.props.fit, alt: b.props.alt, src: String(b.props.src).slice(0, 22), placeholder: b.props.placeholder ?? null };
}, id);
const past = () => ed.evaluate(() => window.__forgeStore.getState().past.length);

// The empty image tells the author what to do.
eq('an empty image says how to fill it', (await ed.locator('[data-block-id="empty"] .image-placeholder-sub').textContent()).trim(), 'Double-click or drop an image');

// Double-click the grey circle, choose a file.
const before = await past();
const [chooser] = await Promise.all([
  ed.waitForEvent('filechooser'),
  ed.locator('[data-block-id="circle"]').dblclick()
]);
check('double-click opens a picture-only file dialog', !chooser.isMultiple());
await chooser.setFiles({ name: 'team-photo.png', mimeType: 'image/png', buffer: PHOTO });
await ed.waitForFunction(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props.src.startsWith('data:image/png') && window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props.alt === 'team-photo');
eq('the chosen picture fills the circle, size, place and clip kept, fit set to cover', await block('circle'),
  { x: 100, y: 80, w: 240, h: 240, clipKind: 'ellipse', fit: 'cover', alt: 'team-photo', src: 'data:image/png;base64,', placeholder: true });
check('the picture really changed', await ed.evaluate((g) => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props.src !== g, GREY));
check('the swap records an undo step', (await past()) > before);
eq('the canvas shows the new picture clipped to the ellipse', await ed.locator('[data-block-id="circle"] img').evaluate((img) => [img.src.startsWith('data:image/png'), getComputedStyle(img).clipPath !== 'none', getComputedStyle(img).objectFit]), [true, true, 'cover']);

await ed.evaluate(() => window.__forgeStore.getState().undo());
eq('one undo puts the grey stand-in back', await ed.evaluate((g) => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props.src === g, GREY), true);
eq('undo restores the old fit too', (await block('circle')).fit, 'contain');

// Cancel the dialog: nothing changes.
const [chooser2] = await Promise.all([ed.waitForEvent('filechooser'), ed.locator('[data-block-id="circle"]').dblclick()]);
await chooser2.setFiles([]);
await ed.waitForTimeout(200);
eq('choosing nothing leaves the block alone', [(await block('circle')).alt, (await block('circle')).fit], ['stand-in', 'contain']);

// Drop a picture file on the empty (unclipped) image.
const box = await ed.locator('[data-block-id="empty"]').boundingBox();
await ed.waitForTimeout(450); // past the undo-coalescing window
await ed.evaluate(async ({ bytes, x, y }) => {
  const file = new File([new Uint8Array(bytes)], 'harbor.png', { type: 'image/png' });
  const dt = new DataTransfer();
  dt.items.add(file);
  const target = document.querySelector('[data-block-id="empty"]');
  for (const type of ['dragenter', 'dragover', 'drop']) {
    target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
  }
}, { bytes: [...PHOTO2], x: box.x + box.width / 2, y: box.y + box.height / 2 });
await ed.waitForFunction(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[1].props.src.startsWith('data:image/png'));
eq('a dropped picture fills the empty block in place, fit left alone when not clipped', await block('empty'),
  { x: 500, y: 80, w: 300, h: 200, clipKind: null, fit: 'contain', alt: 'harbor', src: 'data:image/png;base64,', placeholder: null });
await ed.evaluate(() => window.__forgeStore.getState().undo());
eq('one undo empties the dropped-on block again', (await block('empty')).src, '');
await ed.evaluate(() => window.__forgeStore.getState().redo());
eq('no new block was added', await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.length), 2);

// The placeholder flag shows in the panel.
await ed.evaluate(() => window.__forgeStore.getState().select({ blockId: 'circle', blockIds: [] }));
await ed.waitForTimeout(200);
check('the panel shows the picture placeholder box, ticked', await ed.locator('label.checkbox:has-text("Picture placeholder") input').isChecked());

await browser.close();
finish();
