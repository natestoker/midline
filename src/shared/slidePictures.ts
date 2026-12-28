import type { Block, ImageProps } from '../schema/types';
import { createBlock } from '../schema/factory';
import { ACCENT, DEEP, M, PALE, PAPER, type Item, type Kit, type Node, type Page, type SlideContent } from './slideDesigns';

// Change design: layouts led by pictures. A slide's own pictures fill the
// spots first. Spots with nothing in them are picture placeholders, which take
// a double-click or a dropped file, and go away again with the next design if
// nobody filled them.

export function spot(role = 'slot'): Block {
  const b = createBlock('image', 0, 0);
  return { ...b, name: 'Picture spot', role, w: 640, h: 480, props: { ...(b.props as ImageProps), fit: 'cover', placeholder: true } };
}

export function drawPictures(id: string, c: SlideContent, pg: Page, kt: Kit): string {
  const { paper, pale, deep, head, words, onlyOwn, list, like, bottom, foot, frame } = kt;
  const byPoint = id === 'photo-cards' || id === 'polaroids' || id === 'zigzag';
  if (!byPoint) c.media.push(...c.items.flatMap((i) => i.pics ?? []));
  const photos = c.media.filter((m) => m.type === 'image');
  const others = c.media.filter((m) => m.type !== 'image');
  const next = () => photos.shift() ?? spot();
  // Pictures there was no spot for, and videos.
  const left = () => [...photos, ...others];
  const items = c.items.length > 0;
  const footer: Node[] = c.footer ? [pg.text(c.footer, 'footer', { size: 16, color: paper.ink })] : [];

  if (id === 'photo-full') {
    pg.photo(next(), 0, 0, 1280, 720);
    const rest = left();
    const inks = footer.length ? [pg.text(c.footer!, 'footer', { size: 16, color: deep.ink })] : [];
    const col = pg.col([head(deep, items ? 42 : 52), ...(items ? [list(deep)] : []), ...(rest.length ? [pg.media(rest, 140)] : []), ...inks], 24);
    const w = items ? 660 : 600, pad = 40;
    const k = pg.fit(col, w - pad * 2, 608 - pad * 2, 1.15);
    const h = Math.min(608, col.h(w - pad * 2, k) + pad * 2);
    pg.shape(56, 664 - h, w, h, DEEP, { panel: true });
    pg.region(col, 56 + pad, 664 - h + pad, w - pad * 2, h - pad * 2 + 1, 0, k);
    return PAPER;
  }
  if (id === 'photo-half') {
    pg.photo(next(), 660, 0, 620, 720);
    pg.shape(648, 0, 12, 720, ACCENT);
    const rest = left();
    pg.region(pg.col([head(paper, items ? 42 : 54), ...(items ? [list(paper)] : []), ...(rest.length ? [pg.media(rest, 150)] : [])], 28), M, 56, 520, bottom - 112, 0.5);
    foot(paper, M, 520);
    return PAPER;
  }
  if (id === 'photo-round') {
    pg.shape(752, 92, 560, 560, ACCENT, { kind: 'ellipse' });
    pg.photo(next(), 700, 64, 560, 560, { oval: true });
    if (photos.length) { pg.shape(620, 470, 216, 216, PAPER, { kind: 'ellipse' }); pg.photo(photos.shift()!, 628, 478, 200, 200, { oval: true }); }
    const rest = left();
    pg.region(pg.col([head(paper, items ? 42 : 54), ...(items ? [list(paper)] : []), ...(rest.length ? [pg.media(rest, 150)] : [])], 28), M, 56, 520, bottom - 112, 0.5);
    foot(paper, M, 520);
    return PAPER;
  }
  if (id === 'photo-strip') {
    const n = Math.max(3, Math.min(5, photos.length));
    const w = (1280 - 10 * (n - 1)) / n;
    for (let i = 0; i < n; i++) pg.photo(next(), i * (w + 10), 0, w, 280);
    pg.shape(0, 280, 1280, 10, ACCENT);
    const rest = left();
    const side = items || rest.length;
    pg.region(head(paper, side ? 40 : 52), M, 326, side ? 440 : 1136, bottom - 326 - 36);
    if (side) pg.region(pg.col([...(items ? [list(paper)] : []), ...(rest.length ? [pg.media(rest, 120)] : [])], 20), M + 500, 326, 636, bottom - 326 - 36);
    foot(paper);
    return PAPER;
  }
  if (id === 'collage') {
    const four = photos.length > 3;
    pg.photo(next(), 640, 0, 390, 430);
    pg.photo(next(), 1042, 0, 238, 270);
    pg.photo(next(), 1042, 282, 238, 438);
    if (four) pg.photo(next(), 640, 442, 390, 278);
    else {
      pg.shape(640, 442, 390, 278, ACCENT);
      pg.shape(700, 492, 178, 178, PAPER, { kind: 'ellipse' });
      pg.shape(790, 492, 178, 178, DEEP, { kind: 'ellipse' });
    }
    const rest = left();
    pg.region(pg.col([head(paper, items ? 42 : 52), ...(items ? [list(paper)] : []), ...(rest.length ? [pg.media(rest, 150)] : [])], 28), M, 56, 510, bottom - 112, 0.5);
    foot(paper, M, 510);
    return PAPER;
  }

  // ---- a picture for each point
  const n = c.items.length;
  const mine: Block[] = c.items.map((it: Item, i) => {
    const own = it.pics?.[0] ?? photos.shift();
    return own ? { ...own, role: `item-${i + 1}-media` } : spot();
  });
  others.push(...c.items.flatMap((it) => it.pics?.slice(1) ?? []));
  const rest = left();
  const ground = id === 'polaroids' ? pale : paper;
  const { top, end } = frame(ground, { beside: rest.length ? 260 : 0, tall: 170 });
  if (rest.length) pg.region(pg.media(rest, 100), 1280 - M - 220, 40, 220, top - 60);
  const h = end - top, full = 1280 - 2 * M;

  if (id === 'photo-cards') {
    const cols = n <= 4 ? n : Math.ceil(n / 2);
    const rows = Math.ceil(n / cols);
    const ph = rows > 1 ? 96 : n === 2 ? 230 : 200;
    pg.region(pg.grid(c.items.map((it, i): Node => {
      const say = pg.col([...onlyOwn(it, i, pale, 26), words(it, i, pale, { size: 22 })], 8);
      return {
        h: (w, k) => ph + say.h(w - 40, k) + 40,
        put: (x, y, w, hh, k) => {
          pg.shape(x, y, w, hh, PALE, { like: like(it), panel: true, radius: 0 });
          const tall = Math.max(ph, Math.min(hh - say.h(w - 40, k) - 40, w * 0.75));
          pg.photo(mine[i], x, y, w, tall, { like: like(it) });
          say.put(x + 20, y + tall + 20, w - 40, hh - tall - 40, k);
        }
      };
    }), cols, 24, 1), M, top, full, h, 0, 1.3);
    return PAPER;
  }
  if (id === 'polaroids') {
    const cols = n <= 4 ? n : 3;
    const rows = Math.ceil(n / cols);
    const tilt = [-2.5, 2, -1.5, 2.5, -2, 1.5];
    const cells = c.items.map((it, i): Node => {
      const say = pg.col([...onlyOwn(it, i, paper, 24, true), words(it, i, paper, { size: 20, center: true })], 6);
      const ph = (w: number) => Math.min(rows > 1 ? 90 : 230, (w - 28) * 0.8);
      return pg.turned({
        h: (w, k) => 14 + ph(w) + 14 + say.h(w - 36, k) + 18,
        put: (x, y, w, hh, k) => {
          pg.shape(x, y, w, hh, PAPER, { like: like(it), look: { shadow: { color: '#000000', opacity: 0.28, blur: 14, distance: 6, angle: 90 } } });
          const tall = hh - 46 - say.h(w - 36, k);
          pg.photo(mine[i], x + 14, y + 14, w - 28, tall, { like: like(it) });
          say.put(x + 18, y + 28 + tall, w - 36, say.h(w - 36, k), k);
        }
      }, tilt[i % 6]);
    });
    pg.region(pg.grid(cells, cols, 34, 0.5), M + 10, top, full - 20, h - 8, 0, 1.2);
    return PALE;
  }
  // Side to side: the picture swaps sides with every point.
  const gap = 14, rh = (h - gap * (n - 1)) / n;
  c.items.forEach((it, i) => {
    const y = top + i * (rh + gap), pw = Math.min(440, rh * 1.9), flip = i % 2 === 1;
    pg.shape(M, y, full, rh, PALE, { like: like(it), panel: true, radius: 0 });
    pg.photo(mine[i], flip ? M + full - pw : M, y, pw, rh, { like: like(it) });
    pg.region(pg.col([...onlyOwn(it, i, pale, 26), words(it, i, pale, { size: 24 })], 6), flip ? M + 36 : M + pw + 36, y + 12, full - pw - 72, rh - 24, 0.5, 1.3);
  });
  return PAPER;
}
