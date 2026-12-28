import type { Block, PathNode } from '../schema/types';
import { themeRef } from './theme';
import { ACCENT, DARK, DEEP, M, PALE, PAPER, type Kit, type Node, type Page, type SlideContent } from './slideDesigns';

// Change design: layouts that are a picture of an idea. Everything drawn here
// is an ordinary shape, so it can be edited and saved to Storyline.

type Pt = [x: number, y: number];

// A straight-sided shape through these slide points.
export function polygon(pts: Pt[]): { x: number; y: number; w: number; h: number; nodes: PathNode[] } {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x || 1, h = Math.max(...ys) - y || 1;
  return { x, y, w, h, nodes: pts.map(([px, py]) => ({ x: ((px - x) / w) * 100, y: ((py - y) / h) * 100 })) };
}

// A circle as a path, for shapes made of many dots.
const K = 0.5523;
export const ring = (cx: number, cy: number, rx: number, ry: number): PathNode[] => [
  { x: cx, y: cy - ry, h1: { x: cx - rx * K, y: cy - ry }, h2: { x: cx + rx * K, y: cy - ry } },
  { x: cx + rx, y: cy, h1: { x: cx + rx, y: cy - ry * K }, h2: { x: cx + rx, y: cy + ry * K } },
  { x: cx, y: cy + ry, h1: { x: cx + rx * K, y: cy + ry }, h2: { x: cx - rx * K, y: cy + ry } },
  { x: cx - rx, y: cy, h1: { x: cx - rx, y: cy + ry * K }, h2: { x: cx - rx, y: cy - ry * K } }
];

const drop = { color: '#000000', opacity: 0.25, blur: 12, distance: 5, angle: 90 };

export function drawIdea(id: string, c: SlideContent, pg: Page, kt: Kit): string {
  const { paper, accent, pale, deep, tone, head, words, onlyOwn, list, across, like, bottom, foot, frame } = kt;
  c.media.push(...c.items.flatMap((i) => i.pics ?? []));
  const n = c.items.length, full = 1280 - 2 * M;
  const media = c.media;
  const poly = (pts: Pt[], fill: string, more: { like?: Block; border?: number; line?: string } = {}) => {
    const p = polygon(pts);
    pg.shape(p.x, p.y, p.w, p.h, fill, { like: more.like, props: { nodes: p.nodes, ...(more.border ? { borderWidth: more.border, borderColor: more.line ?? DARK } : {}) } });
  };
  const number = (i: number, x: number, y: number, d: number, fill: string, ring = 0) => {
    const it = c.items[i], t = tone(fill);
    const own = it.mark && it.mark.type !== 'image' ? it.mark : undefined;
    pg.shape(x, y, d, d, fill, { kind: 'ellipse', like: like(it), ...(own ? {} : { role: `item-${i + 1}-number`, text: String(i + 1), ink: t.ink, size: Math.round(d * 0.44) }), props: ring ? { borderWidth: ring, borderColor: PAPER } : {} });
    if (own) pg.text(own, `item-${i + 1}-mark`, { size: d * 0.4, color: t.ink, bold: true, heading: true, center: true, middle: true, line: 1 }).put(x, y, d, d, 1);
    else if (it.mark) pg.picture({ ...it.mark, role: `item-${i + 1}-mark` }, d).put(x, y, d, d, 1);
  };

  if (id === 'poster') {
    pg.shape(820, -180, 640, 640, DEEP, { kind: 'ellipse' });
    pg.shape(1010, 330, 200, 200, PAPER, { kind: 'ellipse' });
    const low = n || media.length;
    const { title, ...rest } = c;
    const lowY = low ? 440 : 0;
    const w = 720; // clear of the circles
    // The title as large as it goes, everything else small.
    const big = title ? pg.text(title, 'title', { size: 118, color: accent.ink, bold: true, heading: true, line: 1 }) : pg.gap(0);
    const small: Node[] = [];
    if (rest.eyebrow) small.push(pg.text(rest.eyebrow, 'eyebrow', { size: 22, color: accent.ink, bold: true }));
    if (rest.lead) small.push(pg.text(rest.lead, 'lead', { size: 24, color: accent.ink }));
    for (const x of rest.extras) small.push(pg.text(x, 'extra', { size: 20, color: accent.ink }));
    if (rest.buttons.length) small.push(pg.buttons(rest.buttons, accent));
    const room = low ? lowY - 72 : bottom - 112;
    const foots = small.length ? pg.col(small, 12) : null;
    const smallH = foots ? Math.min(room * 0.45, foots.h(700, 1)) : 0;
    pg.region(big, M, 56, w, room - smallH - 24, 0, 1);
    if (foots) pg.region(foots, M, 56 + room - smallH, 700, smallH + 1, 0, 1);
    if (low) {
      pg.shape(0, lowY, 1280, 720 - lowY, DEEP);
      pg.region(pg.col([...(media.length ? [pg.media(media, 90)] : []), ...(n ? [across(deep)] : [])], 14), M, lowY + 28, full, bottom - lowY - 48, 0, 1.3);
    }
    foot(low ? deep : accent);
    return ACCENT;
  }

  if (id === 'notebook') {
    const px = 90, pw = 1060;
    for (let i = 0; i < 4; i++) pg.shape(px + pw - 14, 90 + i * 130, 60, 100, themeRef(`accent${i + 1}` as 'accent1'), { kind: 'roundedRectangle', radius: 10 });
    pg.shape(px, 36, pw, 648, PAPER, { radius: 10, look: { shadow: drop } });
    pg.shape(px + 96, 36, 3, 648, themeRef('accent2'));
    const holes = Array.from({ length: 12 }, (_, i) => ring(50, (i + 0.5) * (100 / 12), 50, 2.05));
    pg.shape(px + 34, 60, 24, 600, PALE, { props: { nodes: holes[0], rings: holes.slice(1) } });
    const x = px + 136, w = pw - 200, two = n > 0 || media.length > 0;
    const hh = two ? 190 : 540;
    const title = head(paper, two ? 42 : 58, { lead: 22 });
    const used = Math.min(hh, title.h(w, pg.fit(title, w, hh, 1)));
    pg.region(title, x, 72, w, two ? used + 1 : hh, two ? 0 : 0.4, two ? 1 : 1.2);
    const y = 72 + used + 26, low = c.footer ? 612 : 652;
    if (two) {
      const mw = media.length ? (n ? 300 : w) : 0;
      if (media.length) pg.region(pg.media(media), x + w - mw, y, mw, low - y);
      const lw = n ? w - (mw ? mw + 30 : 0) : 0;
      const rows = c.items.map((it, i) => pg.lead(
        { h: () => 34, put: (xx, yy) => { if (it.mark) kt.mark(it, i, paper, 26, () => {}).put(xx, yy, 40, 30, 1); else pg.shape(xx + 4, yy + 4, 26, 26, PAPER, { like: like(it), radius: 4, props: { borderWidth: 3, borderColor: ACCENT } }); } },
        44, 12, words(it, i, paper, { size: 23 })));
      if (n) pg.region(n > 4 && !mw ? pg.grid(rows, 2, 20, 0.3) : pg.col(rows, 20), x, y, lw, low - y, 0, 1.3);
    }
    if (c.footer) pg.region(pg.text(c.footer, 'footer', { size: 16, color: paper.ink }), x, 636, w, 30);
    return PALE;
  }

  // The rest are about the points. Pictures go beside the heading.
  const beside = media.length ? 300 : 0;
  const aside = (h: number) => { if (beside) pg.region(pg.media(media, 90), 1280 - M - 270, 36, 270, h); };

  if (id === 'sticky') {
    const { top, end } = frame(pale, { beside, tall: 170 });
    aside(top - 50);
    const cols = n <= 3 ? n : n === 4 ? 4 : n <= 6 ? 3 : n <= 8 ? 4 : Math.ceil(n / 2);
    const tilt = [-2, 1.5, -1, 2.2, -1.6, 1.2];
    const cells = c.items.map((it, i) => {
      const slot = (['accent3', 'accent1', 'accent2', 'accent5', 'accent4', 'accent6'] as const)[i % 6];
      const fill = themeRef(slot, 1), t = tone(fill);
      const say = pg.col([pg.gap(10), ...onlyOwn(it, i, t, 28), words(it, i, t, { size: 23 })], 8);
      return pg.turned({
        h: (w, k) => Math.max(say.h(w - 48, k) + 48, 150),
        put: (x, y, w, h, k) => {
          pg.shape(x, y, w, h, fill, { like: like(it), look: { shadow: drop } });
          pg.shape(x + w / 2 - 11, y + 10, 22, 22, themeRef(slot), { kind: 'ellipse', like: like(it), look: { shadow: { ...drop, blur: 3, distance: 2 } } });
          say.put(x + 24, y + 28, w - 48, h - 48, k);
        }
      }, tilt[i % 6]);
    });
    pg.region(pg.grid(cells, cols, 30, 1), M + 6, top, full - 12, end - top - 6, 0, 1.35);
    return PALE;
  }

  if (id === 'road') {
    const { end } = frame(paper, { beside, tall: 120, size: 38 });
    aside(140);
    const step = 1140 / (n - 1), x0 = 70;
    const yOf = (i: number) => (i % 2 ? 470 : 410);
    const stops: Pt[] = c.items.map((_, i) => [x0 + i * step, yOf(i)]);
    const pts: Pt[] = [[-60, 440], ...stops, [1340, yOf(n)]];
    const xs = pts.map((p) => p[0]), minX = Math.min(...xs), w = Math.max(...xs) - minX;
    // A filled band rather than a thick line, so Storyline draws it the same.
    const road = (fill: string, width: number) => {
      const top = 410 - width / 2, h = 60 + width;
      const at = (x: number, y: number) => ({ x: ((x - minX) / w) * 100, y: ((y - top) / h) * 100 });
      const edge = (list: Pt[], dy: number): PathNode[] => list.map(([x, y], i) => ({
        ...at(x, y + dy),
        ...(i ? { h1: at((x + list[i - 1][0]) / 2, y + dy) } : {}),
        ...(i < list.length - 1 ? { h2: at((x + list[i + 1][0]) / 2, y + dy) } : {})
      }));
      pg.shape(minX, top, w, h, fill, { props: { nodes: [...edge(pts, -width / 2), ...edge([...pts].reverse(), width / 2)] } });
    };
    road(DEEP, 46);
    road(PALE, 4);
    c.items.forEach((it, i) => {
      const [x, y] = stops[i];
      number(i, x - 31, y - 31, 62, ACCENT, 5);
      // Between the signs before and after it, so no words touch a sign.
      const l = i ? stops[i - 1][0] + 42 : M - 30, r = i < n - 1 ? stops[i + 1][0] - 42 : 1280 - M + 30;
      const ww = Math.min(r - l, 380);
      const wx = Math.max(l, Math.min(r - ww, x - ww / 2));
      const say = words(it, i, paper, { size: 22, center: i > 0 && i < n - 1 });
      if (i % 2) pg.region(say, wx, 176, ww, 200, 1, 1.15);
      else pg.region(say, wx, 504, ww, Math.max(80, end - 504), 0, 1.15);
    });
    return PAPER;
  }

  if (id === 'stairs') {
    const floor = c.footer ? 650 : 720;
    const sw = 1280 / n, low = floor - 250, high = 176;
    const tops = c.items.map((_, i) => low - ((low - high) * i) / (n - 1));
    // The heading has the space over the low steps.
    const clear = tops.findIndex((t) => t < 330);
    const hw = Math.min(900, Math.max(560, (clear < 0 ? n : clear) * sw - M - 30));
    // Only as deep as the steps under it leave.
    const under = Math.min(...tops.filter((_, i) => i * sw < M + hw));
    if (media.length && n > 2) pg.region(pg.media(media, 80), M, under - 110, 200, 96);
    else if (media.length) pg.region(pg.media(media, 80), M + hw + 20, 40, 1280 - M * 2 - hw - 20, Math.max(80, tops[n - 1] - 60));
    pg.region(head(paper, 42, { lead: 22 }), M, 44, hw, under - 44 - (media.length && n > 2 ? 126 : 24), 0, 1.1);
    c.items.forEach((it, i) => {
      const fill = i === n - 1 ? DEEP : i % 2 ? PALE : ACCENT, t = tone(fill);
      pg.shape(i * sw, tops[i], sw + (i < n - 1 ? 1 : 0), floor - tops[i], fill, { like: like(it) });
      const say = pg.col([...(it.mark ? onlyOwn(it, i, t, 34) : [kt.number(it, i, t, 40)]), words(it, i, t, { size: n > 4 ? 20 : 23 })], 8);
      pg.region(say, i * sw + 24, tops[i] + 22, sw - 44, floor - tops[i] - 40, 0, 1.15);
    });
    foot(paper);
    return PAPER;
  }

  if (id === 'hub') {
    const d = 336, cx = 640, cy = bottom / 2;
    const sides = [c.items.slice(0, Math.ceil(n / 2)), c.items.slice(Math.ceil(n / 2))];
    const cardW = 366, tall = bottom - 96;
    const cards: (() => void)[] = [];
    sides.forEach((some, s) => some.forEach((it, j) => {
      const i = s ? sides[0].length + j : j;
      const rh = (tall - 18 * (some.length - 1)) / some.length;
      const h = Math.min(rh, 210), x = s ? 1280 - 48 - cardW : 48, y = 48 + j * (rh + 18) + (rh - h) / 2;
      const ex = s ? x : x + cardW, ey = y + h / 2;
      const bx = Math.min(ex, cx), by = Math.min(ey, cy), bw = Math.abs(ex - cx), bh = Math.max(1, Math.abs(ey - cy));
      const falls = (ex - cx) * (ey - cy) > 0;
      pg.shape(bx, by, bw, bh, ACCENT, { like: like(it), props: { isLine: true, points: falls ? '0,0 100,100' : '0,100 100,0', borderWidth: 4, borderColor: ACCENT } });
      cards.push(() => {
        pg.shape(x, y, cardW, h, PALE, { like: like(it), radius: 14, panel: true });
        number(i, s ? x - 22 : x + cardW - 22, ey - 22, 44, ACCENT);
        pg.region(words(it, i, pale, { size: 21 }), x + (s ? 36 : 22), y + 14, cardW - 58, h - 28, 0.5, 1.15);
      });
    }));
    pg.shape(cx - d / 2 - 12, cy - d / 2 - 12, d + 24, d + 24, PAPER, { kind: 'ellipse' });
    pg.shape(cx - d / 2, cy - d / 2, d, d, DEEP, { kind: 'ellipse' });
    pg.region(head(deep, 34, { center: true, lead: 18 }), cx - 118, cy - 122, 236, 244, 0.5, 1.2);
    cards.forEach((f) => f());
    if (media.length) pg.region(pg.media(media, 60), cx - 120, cy + d / 2 + 20, 240, bottom - cy - d / 2 - 30);
    foot(paper);
    return PAPER;
  }

  if (id === 'chat') {
    pg.shape(0, 0, 420, 720, DEEP);
    pg.region(pg.col([head(deep, 40, { lead: 21 }), ...(media.length ? [pg.media(media, 160)] : [])], 24), 56, 56, 320, bottom - 112, 0.5);
    foot(deep, 56, 320);
    const x0 = 476, w = 748;
    const gap = n > 5 ? 10 : 18;
    // Speech bubbles take turns, one side and then the other.
    const cells = c.items.map((it, i): Node => {
      const right = i % 2 === 1, fill = right ? ACCENT : PALE, t = tone(fill);
      const say = pg.col([...(it.mark && it.mark.type !== 'image' && it.mark.role !== 'x' ? onlyOwn(it, i, t, 22) : it.mark ? onlyOwn(it, i, t, 26) : []), words(it, i, t, { size: 21 })], 4);
      return {
        h: (ww, k) => say.h(ww * 0.78 - 44, k) + 32,
        put: (x, y, ww, h, k) => {
          const bw = ww * 0.78, bx = right ? x + ww - bw - 60 : x + 60;
          pg.shape(right ? x + ww - 44 : x, y + h - 44, 44, 44, right ? DEEP : ACCENT, { kind: 'ellipse', like: like(it) });
          poly(right ? [[bx + bw - 24, y + h - 26], [bx + bw + 14, y + h - 4], [bx + bw - 24, y + h - 4]] : [[bx + 24, y + h - 26], [bx - 14, y + h - 4], [bx + 24, y + h - 4]], fill, { like: like(it) });
          pg.shape(bx, y, bw, h, fill, { kind: 'roundedRectangle', radius: 20, like: like(it) });
          say.put(bx + 22, y + (h - say.h(bw - 44, k)) / 2, bw - 44, h - 32, k);
        }
      };
    });
    pg.region(pg.grid(cells, 1, gap, 0.25), x0, 44, w, 632, 0.5, 1.25);
    return PAPER;
  }

  if (id === 'comic') {
    const { top, end } = frame(paper, { beside, tall: 130, size: 44 });
    aside(top - 50);
    const rows = n <= 2 ? [n] : n === 3 ? [1, 2] : n === 4 ? [2, 2] : n === 5 ? [2, 3] : [3, 3];
    const gap = 16, x0 = 48, x1 = 1232, rh = (end - top - gap * (rows.length - 1)) / rows.length;
    const fills = [themeRef('accent3', 1), PALE, ACCENT, themeRef('accent2', 1), DEEP, themeRef('accent5', 1)];
    let i = 0;
    rows.forEach((count, r) => {
      const y = top + r * (rh + gap), w = (x1 - x0 - gap * (count - 1)) / count;
      for (let j = 0; j < count; j++, i++) {
        const it = c.items[i], fill = fills[i % 6], t = tone(fill);
        const lean = (r + j) % 2 ? 22 : -22;
        const l = x0 + j * (w + gap), rr = l + w;
        const before = (r + j - 1) % 2 ? 22 : -22;
        // Panel edges lean, and neighbors lean the same way.
        poly([[j ? l + before : l, y], [j < count - 1 ? rr + lean : rr, y], [j < count - 1 ? rr - lean : rr, y + rh], [j ? l - before : l, y + rh]], fill, { like: like(it), border: 6 });
        number(i, l + (j ? 34 : 16), y + 16, 46, PAPER);
        pg.region(words(it, i, t, { size: 26 }), l + (j ? 94 : 76), y + 20, w - (j ? 94 : 76) - 36, rh - 40, 0.35, 1.35);
      }
    });
    return PAPER;
  }

  if (id === 'versus') {
    const { top, end } = frame(paper, { beside, tall: 150 });
    aside(top - 50);
    const mid = (top + 720) / 2, low = c.footer || c.buttons.length ? end : 720;
    poly([[0, top], [700, top], [580, low], [0, low]], ACCENT, { like: like(c.items[0]) });
    poly([[700, top], [1280, top], [1280, low], [580, low]], DEEP, { like: like(c.items[1]) });
    [accent, deep].forEach((t, i) => {
      const it = c.items[i];
      const say = pg.col([...onlyOwn(it, i, t, 40), words(it, i, t, { size: 32 })], 12);
      pg.region(say, i ? 770 : M, top + 36, i ? 1280 - M - 770 : 470, low - top - 72, 0.45, 1.3);
    });
    const cy = c.footer || c.buttons.length ? (top + low) / 2 : mid;
    pg.shape(640 - 50, cy - 50, 100, 100, PAPER, { kind: 'ellipse', look: { shadow: drop } });
    pg.shape(640 - 26, cy - 22, 52, 44, ACCENT, { kind: 'leftRightArrow' });
    return PAPER;
  }

  // Iceberg: the first point shows above the water, the rest are under it.
  const sea = 292;
  const sky = themeRef('accent1', 1), ts = tone(sky);
  pg.shape(0, sea, 1280, 720 - sea, DEEP);
  const [tip, ...under] = c.items;
  pg.region(pg.col([head(ts, 40, { lead: 21 }), ...(media.length ? [pg.media(media, 80)] : [])], 14), M, 40, 490, sea - 60, 0.4, 1.15);
  poly([[640, sea], [700, 150], [780, 96], [850, 40], [960, 62], [1050, 30], [1140, 130], [1210, sea]], PAPER, { like: like(tip) });
  poly([[90, sea], [1240, sea], [1190, 460], [1060, 610], [900, 690], [420, 700], [240, 600], [130, 440]], PALE);
  pg.shape(0, sea - 4, 1280, 8, ACCENT);
  pg.region(pg.col([...onlyOwn(tip, 0, paper, 26, true), words(tip, 0, paper, { size: 23, center: true })], 4), 762, 100, 340, sea - 114, 0.5, 1.2);
  const cols = under.length === 1 ? 1 : under.length <= 4 ? 2 : 3;
  const rows = under.map((it, i) => pg.col([...onlyOwn(it, i + 1, pale, 26), words(it, i + 1, pale, { size: 22 })], 4));
  pg.region(pg.grid(rows, cols, 26, 0.4), 260, sea + 32, 760, 660 - sea - 40, 0.3, 1.3);
  if (c.footer) pg.region(pg.text(c.footer, 'footer', { size: 16, color: deep.ink }), M, 690, 300, 26);
  return sky;
}
