import type { Block, ButtonProps, FlashcardsProps, HotspotProps, ImageProps, LabeledGraphicProps, Layer, MatchingProps, Project, SequenceProps, Slide, StatementProps, TabsProps, TextProps, Trigger } from '../schema/types';
import { createBlock, createLayer, uid } from '../schema/factory';
import { htmlHasContent, textPropsOf } from './shapeText';
import { THEME_HEADING_FONT } from './theme';
import { ACCENT, DARK, DEEP, DRAWN, M, PALE, PAPER, isBold, namesOnSlide, plain, ungrouped, wordsOf, type Item, type Kit, type Node, type Page, type SlideContent, type Tone } from './slideDesigns';

// Interactions and Change design, both ways.
//
// plainSlide() takes simple interactions apart: tabs, flip cards, pins on a
// picture, matching, ordering, statements, and words on layers that open with
// a click. What is left is a slide with points on it, which any design can
// lay out. drawInteraction() goes the other way and puts the points behind
// clicks. Click to reveal, Topics and One at a time are ordinary buttons,
// layers and triggers, so authors can change every part of them.

export interface Plain { slide: Slide; items: Item[]; media: Block[]; buttons: Block[]; lead?: Block }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/gi, "'").replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
// The words with nothing else, for blocks that hold plain text.
export const bare = (html: string): string => unesc(html.replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
const same = (a: string, b: string) => a.toLowerCase().replace(/[\s.:!?]+/g, ' ').trim() === b.toLowerCase().replace(/[\s.:!?]+/g, ' ').trim();

function words(html: string, like: Block): Block {
  const b = createBlock('text', like.x, like.y);
  return { ...b, w: like.w, h: 60, ...(like.timing ? { timing: { start: like.timing.start, ...(like.timing.end !== undefined ? { end: like.timing.end } : {}) } } : {}), props: { ...(b.props as TextProps), html: /^\s*<(p|div|ul|ol|h\d)\b/i.test(html) ? html : `<p>${html}</p>` } };
}

// ---------------------------------------------------------------- taking apart

const PARTS = new Set(['tabs', 'flashcards', 'labeledGraphic', 'matching', 'sequence', 'statement']);
const changedLook = (b: Block) => !!b.motion || !!b.stateStyles || !!b.customStates || !!b.drag || !!b.locked;

// One entry of a card: the words it was made from while it still says them.
function entry(b: Block, i: number, title: string, body: string): Item {
  const was = b.madeFrom?.points[i];
  if (was && same(bare(was.title ?? was.body[0] ?? ''), title || body) && same(was.body.slice(was.title === undefined ? 1 : 0).map(bare).join(' '), title ? body : '')) {
    return { ...(was.title !== undefined ? { title: words(was.title, b) } : {}), body: was.body.map((h) => words(h, b)) };
  }
  if (was && title === String(i + 1) && same(was.body.map(bare).join(' ') || bare(was.title ?? ''), body)) {
    return { ...(was.title !== undefined ? { title: words(was.title, b) } : {}), body: was.body.map((h) => words(h, b)) };
  }
  const keepTitle = title && !(/^\d+$/.test(title) && body);
  return { ...(keepTitle && body ? { title: words(esc(title), b) } : {}), body: body ? [words(esc(body), b)] : [words(esc(title), b)] };
}

const DEFAULT_ASKS = new Set(['Match each item to its pair.', 'Put the steps in the correct order.', 'Put these in the correct order.', 'Match each heading to its words.']);

function takeApart(b: Block, out: Plain): void {
  const ask = (q: string) => { if (q.trim() && !DEFAULT_ASKS.has(q.trim()) && !out.lead) out.lead = words(esc(q), b); };
  if (b.type === 'tabs') {
    for (const [i, p] of (b.props as TabsProps).panels.entries()) {
      const label = p.label.trim();
      const body = htmlHasContent(p.html) ? [words(p.html, b)] : [];
      const own = b.madeFrom?.points[i];
      if (own && own.title === undefined && label === String(i + 1) && body.length) out.items.push({ body });
      else if (label || body.length) out.items.push({ ...(label ? { title: words(own?.title !== undefined && same(bare(own.title), label) ? own.title : esc(label), b) } : {}), body });
    }
  } else if (b.type === 'flashcards') {
    (b.props as FlashcardsProps).cards.forEach((c, i) => out.items.push(entry(b, i, c.front.trim(), c.back.trim())));
  } else if (b.type === 'labeledGraphic') {
    const p = b.props as LabeledGraphicProps;
    p.markers.forEach((m, i) => out.items.push(entry(b, i, m.title.trim(), m.body.trim())));
    if (p.src) {
      const was = b.madeFrom?.picture;
      const img = createBlock('image', b.x, b.y);
      const mine = was && was.props.src === p.src;
      out.media.push({ ...img, w: mine ? was.w : b.w, h: mine ? was.h : b.h, props: mine ? was.props : { ...(img.props as ImageProps), src: p.src, fit: p.fit, alt: b.accLabel ?? '' } });
    }
  } else if (b.type === 'matching') {
    const p = b.props as MatchingProps;
    p.pairs.forEach((x, i) => out.items.push(entry(b, i, x.left.trim(), x.right.trim())));
    ask(p.question);
  } else if (b.type === 'sequence') {
    const p = b.props as SequenceProps;
    p.items.forEach((x, i) => {
      const was = b.madeFrom?.points[i];
      const all = was && [was.title, ...was.body].filter((t): t is string => t !== undefined);
      out.items.push(was && all && same(all.map(bare).join(': '), x.text) ? { ...(was.title !== undefined ? { title: words(was.title, b) } : {}), body: was.body.map((h) => words(h, b)) } : { body: [words(esc(x.text), b)] });
    });
    ask(p.question);
  } else {
    const p = b.props as StatementProps;
    out.items.push({ ...(p.heading?.trim() ? { title: words(esc(p.heading), b) } : {}), body: p.body?.trim() ? [words(esc(p.body), b)] : [] });
  }
}

// Which layers only hold words that a click opens, and what opens them. Null
// when a layer does more than that: then all of them stay as they are.
function readReveals(slide: Slide): { openers: Map<string, Block>; nav: Set<string>; triggers: Set<string> } | null {
  const layers = slide.layers.slice(1);
  if (!layers.length) return null;
  const ids = new Set(layers.map((l) => l.id));
  const base = slide.layers[0].blocks;
  const onLayers = new Map(layers.flatMap((l) => l.blocks.map((b) => [b.id, l.id] as const)));
  const openers = new Map<string, Block>();
  const nav = new Set<string>();
  const triggers = new Set<string>();
  const shown = new Set(layers.filter((l) => l.visibleByDefault).map((l) => l.id));
  for (const t of slide.triggers) {
    if (![...ids].some((id) => JSON.stringify(t).includes(id))) continue;
    const plainly = t.enabled !== false && !t.conditions.length && !t.layerId && t.actions.every((a) => (a.type === 'showLayer' || a.type === 'hideLayer') && ids.has(a.layerId));
    if (!plainly) return null;
    const opens = t.actions.flatMap((a) => (a.type === 'showLayer' ? [a.layerId] : []));
    if (t.event === 'onSlideLoad' || t.event === 'onTimelineStart') opens.forEach((id) => shown.add(id));
    else if (t.event === 'onClick' && t.sourceBlockId) {
      if (onLayers.has(t.sourceBlockId)) { nav.add(t.sourceBlockId); opens.forEach((id) => shown.add(id)); }
      else {
        const b = base.find((x) => x.id === t.sourceBlockId);
        if (!b || opens.length !== 1 || !['button', 'hotspot', 'shape', 'text', 'image'].includes(b.type)) return null;
        if (!openers.has(opens[0])) openers.set(opens[0], b);
      }
    } else return null;
    triggers.add(t.id);
  }
  // Something else happens on the same click, or the object is used elsewhere.
  const others = JSON.stringify([slide.triggers.filter((t) => !triggers.has(t.id)), slide.nav ?? null]);
  if ([...openers.values()].some((b) => others.includes(b.id)) || [...nav].some((id) => others.includes(id))) return null;
  for (const l of layers) {
    if (!openers.has(l.id) && !shown.has(l.id)) return null;
    if (l.masterId || l.locked || l.timeline?.narrationSrc) return null;
    for (const b of ungrouped(l.blocks, () => false)) {
      if (!['text', 'shape', 'image', 'video', 'button', 'statement'].includes(b.type) || changedLook(b)) return null;
    }
  }
  return { openers, nav, triggers };
}

function openLayer(l: Layer, opener: Block | undefined, nav: Set<string>, others: (b: Block) => boolean, out: Plain): void {
  const it: Item = { body: [] };
  const texts: Block[] = [];
  for (const b of ungrouped(l.blocks, others)) {
    if (nav.has(b.id) || (DRAWN.test(b.role ?? '') && !others(b))) continue;
    if (b.type === 'statement') { const p: Plain = { slide: null as unknown as Slide, items: [], media: [], buttons: [] }; takeApart(b, p); for (const s of p.items) texts.push(...(s.title ? [s.title] : []), ...s.body); continue; }
    if (b.type === 'button') out.buttons.push(b);
    else if (textPropsOf(b)) { if (htmlHasContent(textPropsOf(b)!.html)) texts.push(b); }
    else if (b.type === 'image') { if (b.role !== 'slot' || (b.props as ImageProps).src) it.pics = [...(it.pics ?? []), b]; }
    else if (b.type === 'video') out.media.push(b);
  }
  texts.sort((a, b) => (Math.abs(a.y - b.y) > 12 ? a.y - b.y : a.x - b.x));
  const role = (r: string) => texts.find((b) => new RegExp(`^item-\\d+-${r}$`).test(b.role ?? ''));
  it.mark = role('mark');
  it.title = role('title') ?? (texts.some((b) => /^item-\d+-body$/.test(b.role ?? '')) ? undefined : texts.length > 1 ? texts.find(isBold) : undefined);
  it.body = texts.filter((b) => b !== it.mark && b !== it.title);
  if (!it.mark) delete it.mark;
  if (!it.title) delete it.title;
  if (opener?.type === 'image') it.pics = [...(it.pics ?? []), opener];
  // What the button said, unless the layer says it too.
  const said = opener && (opener.type === 'button' ? (opener.props as ButtonProps).label : opener.type === 'hotspot' ? (opener.props as HotspotProps).tooltip : bare(textPropsOf(opener)?.html ?? '')) || '';
  const mine = bare(said);
  const first = it.title ? wordsOf(it.title) : '';
  if (mine && !/^\d+$/.test(mine) && !(first && (same(unesc(first), mine) || unesc(first).toLowerCase().startsWith(mine.replace(/\.\.\.$/, '').toLowerCase())))) {
    const label = words(esc(mine), l.blocks[0] ?? opener!);
    if (it.title) it.body.unshift(it.title);
    it.title = label;
  }
  if (it.title || it.body.length || it.pics?.length) out.items.push(it);
}

const apart = new WeakMap<Slide, Plain>();
export function plainSlide(slide: Slide): Plain {
  const hit = apart.get(slide);
  if (hit) return { ...hit, items: hit.items.map((i) => ({ ...i, body: [...i.body] })), media: [...hit.media], buttons: [...hit.buttons] };
  const out: Plain = { slide, items: [], media: [], buttons: [] };
  if (slide.master || slide.question || !slide.layers.length) return out;
  const r = readReveals(slide);
  if (r) {
    const gone = new Set([...r.openers.values()].map((b) => b.id));
    const rest: Slide = { ...slide, layers: [{ ...slide.layers[0], blocks: slide.layers[0].blocks.filter((b) => !gone.has(b.id)) }], triggers: slide.triggers.filter((t) => !r.triggers.has(t.id)) };
    const others = namesOnSlide(rest);
    for (const l of slide.layers.slice(1)) openLayer(l, r.openers.get(l.id), r.nav, others, out);
    out.slide = rest;
  }
  const named = namesOnSlide(out.slide);
  const stay = out.slide.layers[0].blocks.filter((b) => {
    if (!PARTS.has(b.type) || named(b) || changedLook(b)) return true;
    takeApart(b, out);
    return false;
  });
  if (stay.length !== out.slide.layers[0].blocks.length) out.slide = { ...out.slide, layers: [{ ...out.slide.layers[0], blocks: stay }, ...out.slide.layers.slice(1)] };
  apart.set(slide, out);
  return plainSlide(slide);
}

// An interaction whose "all done" variable a trigger anywhere reads.
export function usedElsewhere(slide: Slide, project: Project): Block | undefined {
  const parts = slide.layers.flatMap((l) => l.blocks).filter((b) => PARTS.has(b.type));
  if (!parts.length) return undefined;
  const all = JSON.stringify([project.slides.map((s) => s.triggers)]);
  return parts.find((b) => project.variables.some((v) => v.name.includes(b.id) && all.includes(v.id)));
}

// ---------------------------------------------------------------- putting together

// What a button for a point says: its heading when there is more to open, or
// its number. Numbers read the same in every language.
const labelOf = (it: Item, i: number) => (it.title && (it.body.length || it.pics?.length) ? bare(textPropsOf(it.title)!.html) : String(i + 1));

const click = (id: string, ...actions: Trigger['actions']): Trigger => ({ id: uid('trg'), event: 'onClick', sourceBlockId: id, conditions: [], actions });

export function drawInteraction(id: string, c: SlideContent, pg: Page, kt: Kit): string {
  const { paper, accent, pale, deep, words: say, onlyOwn, like, frame } = kt;
  const n = c.items.length;
  let pool = [...c.media];
  // A picture for each point goes behind the click with it.
  const shots = pool.filter((m) => m.type === 'image');
  if (['reveal', 'topics', 'stepper'].includes(id) && shots.length === n && c.items.every((i) => !i.pics?.length)) {
    c = { ...c, items: c.items.map((it, i) => ({ ...it, pics: [shots[i]] })) };
    pool = pool.filter((m) => m.type !== 'image');
  }
  const full = 1280 - 2 * M;

  const button = (label: string, x: number, y: number, w: number, h: number, t: Tone, more: Partial<ButtonProps> = {}, look: Partial<Block> = {}): Block => {
    const b = createBlock('button', x, y);
    const st = pg.style;
    return {
      ...b, name: label, w, h, role: 'decor',
      // A shadow would show through an outlined button.
      ...(st?.shadow && more.variant !== 'outline' ? { shadow: { ...st.shadow } } : {}),
      props: { ...(b.props as ButtonProps), label, fill: t.fill, textColor: t.ink, fontSize: 22, fontFamily: THEME_HEADING_FONT, radius: st?.radius ?? 12, ...more }, ...look
    };
  };
  const inside = (it: Item, i: number, t: Tone, size: number): Node => pg.col([
    ...(it.pics?.length ? [pg.media(it.pics.map((p) => ({ ...p, role: `item-${i + 1}-media` })), 150)] : []),
    ...onlyOwn(it, i, t, size), say(it, i, t, { size })
  ], 10);
  // A picture keeps its point when it is put down by media(), which renames it.
  const withRole = (i: number, draw: () => void) => {
    const from = pg.out.length;
    draw();
    for (let j = from; j < pg.out.length; j++) if (pg.out[j].role === 'media') pg.out[j] = { ...pg.out[j], role: `item-${i + 1}-media` };
  };

  if (id === 'reveal' || id === 'topics' || id === 'stepper') {
    const { top, end } = frame();
    const side = pool.length ? 380 : 0;
    const w = full - (side ? side + 40 : 0), h = end - top;
    if (side) pg.region(pg.media(pool), M + w + 40, top, side, h);

    if (id === 'reveal') {
      const cols = side ? (n <= 3 ? 1 : 2) : n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : 3;
      const cells = c.items.map((it, i): Node => ({
        h: (ww, k) => Math.max(110, inside(it, i, pale, 22).h(ww - 48, k) + 44),
        put: (x, y, ww, hh, k) => {
          const layer: Layer = { ...createLayer(labelOf(it, i)), transition: 'fade', transitionSeconds: 0.3 };
          const label = labelOf(it, i);
          const b = button(label, x, y, ww, hh, accent, { fontSize: /^\d+$/.test(label) ? 44 : Math.round(26 * Math.min(k, 1.1)) });
          pg.out.push(it.title?.timing ?? it.body[0]?.timing ? { ...b, timing: { start: (it.title ?? it.body[0]).timing!.start } } : b);
          pg.onLayer(layer, () => withRole(i, () => pg.box(inside(it, i, pale, 22), PALE, 24, { radius: 12, like: like(it), middle: !it.pics?.length }).put(x, y, ww, hh, k)));
          pg.triggers.push(click(b.id, { type: 'showLayer', layerId: layer.id }));
        }
      }));
      pg.region(pg.grid(cells, cols, 20, 1.6), M, top, w, h, 0, 1.4);
    } else if (id === 'topics') {
      const gap = 12, bw = Math.min(360, w * 0.36);
      const bh = Math.min(84, (h - gap * (n - 1)) / n);
      const px = M + bw + 24, pw = w - bw - 24;
      const set = `Topics ${uid('set')}`;
      // Before a topic is picked, the panel is there and empty.
      pg.shape(px, top, pw, h, PALE, { radius: 12, panel: true });
      c.items.forEach((it, i) => {
        const layer: Layer = { ...createLayer(labelOf(it, i)), hideOthers: true, ...(i ? {} : { visibleByDefault: true }) };
        const b = button(labelOf(it, i), M, top + i * (bh + gap), bw, bh, accent, { fontSize: 21 }, {
          buttonSet: set, stateStyles: { selected: { fill: DEEP, borderColor: DEEP, textColor: deep.ink } }, ...(i ? {} : { initialState: 'selected' as const })
        });
        pg.out.push(b);
        pg.onLayer(layer, () => {
          pg.shape(px, top, pw, h, PALE, { radius: 12, panel: true });
          withRole(i, () => pg.region(inside(it, i, pale, 28), px + 36, top + 32, pw - 72, h - 64, 0, 1.2));
        });
        pg.triggers.push(click(b.id, { type: 'showLayer', layerId: layer.id }));
        if (!i) pg.triggers.push({ id: uid('trg'), event: 'onSlideLoad', conditions: [], actions: [{ type: 'showLayer', layerId: layer.id }] });
      });
    } else {
      const layers = c.items.map((it, i): Layer => ({ ...createLayer(it.title ? bare(textPropsOf(it.title)!.html) : String(i + 1)), hideOthers: true, transition: 'fade', transitionSeconds: 0.3, ...(i ? {} : { visibleByDefault: true }) }));
      const boxH = h - 84;
      c.items.forEach((it, i) => pg.onLayer(layers[i], () => {
        pg.shape(M, top, w, boxH, PALE, { radius: 16, panel: true });
        if (!it.mark) pg.shape(M + 40, top + (boxH - 110) / 2, 110, 110, ACCENT, { kind: 'ellipse', role: `item-${i + 1}-number`, text: String(i + 1), ink: accent.ink, size: 48 });
        else kt.mark(it, i, pale, 64, () => {}).put(M + 40, top + (boxH - 74) / 2, 110, 74, 1);
        const own = { ...it, mark: undefined };
        withRole(i, () => pg.region(inside(own, i, pale, 34), M + 190, top + 32, w - 230, boxH - 64, 0.5, 1.2));
        // Where the learner is, and the way on.
        const dot = 14, from = M + w / 2 - (n * dot + (n - 1) * 10) / 2;
        for (let d = 0; d < n; d++) pg.shape(from + d * (dot + 10), top + h - 34, dot, dot, d === i ? ACCENT : themeLine, { kind: 'ellipse' });
        if (i) { const b = button('Back', M, top + h - 56, 150, 56, paper, { variant: 'outline', fill: paper.accent, textColor: paper.accent, fontSize: 20 }); pg.out.push(b); pg.triggers.push(click(b.id, { type: 'showLayer', layerId: layers[i - 1].id })); }
        if (i < n - 1) { const b = button('Next', M + w - 150, top + h - 56, 150, 56, accent, { fontSize: 20 }); pg.out.push(b); pg.triggers.push(click(b.id, { type: 'showLayer', layerId: layers[i + 1].id })); }
      }));
      pg.triggers.push({ id: uid('trg'), event: 'onSlideLoad', conditions: [], actions: [{ type: 'showLayer', layerId: layers[0].id }] });
    }
    return PAPER;
  }

  // The rest are one block that holds the words itself.
  const pics = c.items.flatMap((i) => i.pics ?? []);
  const points = c.items.map((it) => ({ ...(it.title ? { title: textPropsOf(it.title)!.html } : {}), body: [...(it.mark && it.mark.type !== 'image' && !/^\d+$/.test(wordsOf(it.mark)) ? [textPropsOf(it.mark)!.html] : []), ...it.body.map((b) => textPropsOf(b)!.html)] }));
  const front = (i: number) => (points[i].title !== undefined && points[i].body.length ? bare(points[i].title!) : String(i + 1));
  const back = (i: number) => (points[i].body.length ? points[i].body : [points[i].title ?? '']).map(bare).join(' ');
  const make = (type: 'flashcards' | 'tabs' | 'labeledGraphic' | 'matching' | 'sequence', props: object, x: number, y: number, w: number, h: number, more: Partial<Block> = {}) => {
    const b = createBlock(type, x, y);
    pg.out.push({ ...b, w, h, props: { ...b.props, ...props } as Block['props'], madeFrom: { points }, ...more });
  };
  // On a light card, because these blocks have dark words of their own.
  const card = (x: number, y: number, w: number, h: number, fill = '#FFFFFF') => pg.shape(x, y, w, h, fill, { radius: 12, props: { borderColor: '#D5DCD6', borderWidth: fill === '#FFFFFF' ? 1 : 0 } });

  if (id === 'pins') {
    const at = pool.findIndex((m) => m.type === 'image' && (m.props as ImageProps).src);
    const pic = at >= 0 ? pool.splice(at, 1)[0] : undefined;
    const rest = [...pool, ...pics];
    const { top, end } = frame();
    const w = full - (rest.length ? 340 : 0);
    if (rest.length) pg.region(pg.media(rest), M + w + 32, top, 308, end - top);
    const p = pic?.props as ImageProps | undefined;
    // The picture keeps its shape, so nothing on it is cut off.
    const r = pic ? Math.min(w / pic.w, (end - top) / pic.h) : 0;
    const pw = pic ? pic.w * r : w, ph = pic ? pic.h * r : end - top;
    const s = 1.4;
    make('labeledGraphic', {
      src: p?.src ?? '', fit: 'cover',
      // Spread out for the author to drag into place.
      markers: c.items.map((_, i) => ({ id: uid('mk'), x: Math.round(((i + 0.5) / n) * 84 + 8), y: i % 2 ? 66 : 34, title: front(i), body: back(i) }))
    }, M + (w - pw) / 2, top, pw, ph, { scale: s, ...(p?.alt ? { accLabel: p.alt } : {}), madeFrom: { points, ...(pic ? { picture: { w: pic.w, h: pic.h, props: p! } } : {}) } });
    return PAPER;
  }
  const media = [...pool, ...pics];
  const { top, end } = frame();
  const w = full - (media.length ? 400 : 0), h = end - top;
  if (media.length) pg.region(pg.media(media), M + w + 40, top, 360, h);

  // These blocks set their own type sizes. The largest scale at which all of it
  // shows; the letters are about half an em wide.
  const scaled = (high: number, need: (s: number) => number): number => {
    let s = high;
    while (s > 0.9 && need(s) > h / s) s = Math.round((s - 0.05) * 100) / 100;
    if (need(s) > h / s) pg.smallest = 0;
    return s;
  };
  const lines = (t: string, em: number, wide: number) => Math.max(1, Math.ceil((t.length * em * 0.54) / wide));

  if (id === 'flip') {
    const cols = media.length ? 2 : n <= 4 ? Math.min(n, 4) : n <= 6 ? 3 : n <= 8 ? 4 : 3;
    // As large as the longest back allows: a card is 84 pixels high.
    const rows = Math.ceil(n / cols), most = Math.max(...c.items.map((_, i) => back(i).length));
    const roomy = (s: number) => rows * 94 - 10 <= h / s && Math.ceil((most * 7.4) / ((w / s - (cols - 1) * 10) / cols - 24)) * 18 + 20 <= 84;
    let scale = 2.4;
    while (scale > 1 && !roomy(scale)) scale = Math.round((scale - 0.1) * 10) / 10;
    if (!roomy(scale)) pg.smallest = 0;
    const tall = Math.min(h, (rows * 94 - 10) * scale + 8);
    make('flashcards', { columns: cols, cards: c.items.map((_, i) => ({ id: uid('fc'), front: front(i), back: back(i) })), ...(accent.ink === DARK ? { accent: ACCENT } : {}) }, M, top + (h - tall) * 0.3, w, tall, { scale });
  } else if (id === 'accordion') {
    card(M, top, w, h);
    make('tabs', { layout: 'accordion', fontSize: n > 5 ? 20 : 24, panels: points.map((p, i) => ({ id: uid('tab'), label: front(i), html: (p.body.length ? p.body : [p.title ?? '']).join('') })) }, M + 12, top + 8, w - 24, h - 16);
  } else if (id === 'match') {
    card(M, top, w, h, '#1B211D'); // its words are light
    const s = scaled(1.5, (z) => {
      const col = ((w - 16) / z - 48) / 2 - 26;
      const tall = (f: (i: number) => number) => c.items.reduce((sum, _, i) => sum + f(i) + 30, 0);
      // A matched heading also shows the words picked for it.
      return 108 + Math.max(tall((i) => lines(front(i), 13, col) * 18 + lines(back(i), 10, col) * 14), tall((i) => lines(back(i), 13, col) * 18));
    });
    make('matching', { question: 'Match each heading to its words.', pairs: c.items.map((_, i) => ({ id: uid('pair'), left: front(i), right: back(i) })) }, M + 8, top + 4, w - 16, h - 8, { scale: s });
  } else {
    const all = points.map((p) => [p.title, ...p.body].filter((t): t is string => t !== undefined).map(bare).join(': '));
    const s = scaled(1.6, (z) => 80 + all.reduce((sum, t) => sum + lines(t, 14, (w - 48) / z - 125) * 19 + 25, 0) + 40 / z);
    card(M, top, w, h);
    make('sequence', { question: 'Put these in the correct order.', items: all.map((t) => ({ id: uid('seq'), text: t })) }, M + 24, top + 20, w - 48, h - 40, { scale: s });
  }
  return PAPER;
}

const themeLine = 'theme:lt1/2';
