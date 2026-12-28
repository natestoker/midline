import type { Block, ButtonProps, GroupProps, ImageProps, ShapeKind, ShapeProps, Slide, TextProps } from '../schema/types';
import { createBlock, uid } from '../schema/factory';
import { contrast, parseHex } from './accent';
import { htmlHasContent, textPropsOf } from './shapeText';
import { THEME_BODY_FONT, THEME_HEADING_FONT, resolveThemeRefs, themeRef } from './theme';
import type { Layer, Project, Trigger } from '../schema/types';
import { artFor, type DesignStyle } from './slideLooks';
import { drawPictures } from './slidePictures';
import { drawIdea } from './slideIdeas';
import { drawInteraction, plainSlide, usedElsewhere } from './slideInteractions';

// Change design: lays out the words, pictures and buttons already on a slide
// in another way. The idea is ScormCraft's (github.com/jasonsutter87/scormcraft,
// MIT); the code is Midline's own.
//
// 1. readSlide() sorts the slide's objects by role: title, lead, points,
//    pictures, buttons. A slide a design made says so in Block.role. Any other
//    slide is read by its look.
// 2. A design stacks them into regions of a 1280 by 720 slide, and each region
//    shrinks its type until it fits.
//
// Every text, picture and button keeps its id, its words and its triggers.
// Plain shapes are decoration and are drawn again.

export type DesignFamily = 'title' | 'content' | 'picture' | 'idea' | 'interactive';
// points: how many it needs at least (absent = none). most: how many it has
// room for. about: a line under the name in the gallery.
export interface DesignInfo { id: string; name: string; family: DesignFamily; points?: number; most?: number; about?: string }
export const SLIDE_DESIGNS: readonly DesignInfo[] = [
  { id: 'split', name: 'Split', family: 'title' },
  { id: 'centered', name: 'Centered', family: 'title' },
  { id: 'minimal', name: 'Minimal', family: 'title' },
  { id: 'card', name: 'Color card', family: 'title' },
  { id: 'reversed', name: 'Reversed split', family: 'title' },
  { id: 'dark', name: 'Dark panel', family: 'title' },
  { id: 'strip', name: 'Bottom strip', family: 'title' },
  { id: 'editorial', name: 'Editorial', family: 'title' },
  { id: 'numbers', name: 'Numbered grid', family: 'content', points: 2 },
  { id: 'cards', name: 'Cards', family: 'content', points: 2 },
  { id: 'list', name: 'Numbered list', family: 'content', points: 2 },
  { id: 'checklist', name: 'Checklist', family: 'content', points: 2 },
  { id: 'bento', name: 'Mixed tiles', family: 'content', points: 2 },
  { id: 'feature', name: 'One big, rest small', family: 'content', points: 2 },
  { id: 'steps', name: 'Steps', family: 'content', points: 2 },
  { id: 'bands', name: 'Full-width bands', family: 'content', points: 2 },
  { id: 'photo-full', name: 'Full-slide photo', family: 'picture' },
  { id: 'photo-half', name: 'Half photo', family: 'picture' },
  { id: 'photo-round', name: 'Round photo', family: 'picture' },
  { id: 'photo-strip', name: 'Photo strip', family: 'picture' },
  { id: 'collage', name: 'Collage', family: 'picture' },
  { id: 'photo-cards', name: 'Photo cards', family: 'picture', points: 2, most: 8 },
  { id: 'polaroids', name: 'Instant photos', family: 'picture', points: 2, most: 6 },
  { id: 'zigzag', name: 'Side to side', family: 'picture', points: 2, most: 4 },
  { id: 'poster', name: 'Poster', family: 'idea' },
  { id: 'notebook', name: 'Notebook', family: 'idea' },
  { id: 'sticky', name: 'Sticky notes', family: 'idea', points: 2 },
  { id: 'road', name: 'Winding road', family: 'idea', points: 3, most: 6 },
  { id: 'stairs', name: 'Stairs', family: 'idea', points: 2, most: 6 },
  { id: 'hub', name: 'Hub and spokes', family: 'idea', points: 2, most: 8 },
  { id: 'chat', name: 'Chat messages', family: 'idea', points: 2, most: 7 },
  { id: 'comic', name: 'Comic page', family: 'idea', points: 2, most: 6 },
  { id: 'iceberg', name: 'Iceberg', family: 'idea', points: 2, most: 7, about: 'The first point is the tip' },
  { id: 'versus', name: 'Face-off', family: 'idea', points: 2, most: 2, about: 'For two points' },
  { id: 'reveal', name: 'Click to reveal', family: 'interactive', points: 2, most: 9, about: 'Each card opens to show its words' },
  { id: 'topics', name: 'Topics and a panel', family: 'interactive', points: 2, most: 7, about: 'Pick a topic, read it beside the list' },
  { id: 'stepper', name: 'One at a time', family: 'interactive', points: 2, most: 9, about: 'Next and Back buttons on the slide' },
  { id: 'flip', name: 'Flip cards', family: 'interactive', points: 2, most: 9, about: 'Heading in front, words on the back' },
  { id: 'accordion', name: 'Accordion', family: 'interactive', points: 2, most: 8, about: 'Headings that open and close' },
  { id: 'pins', name: 'Points on a picture', family: 'interactive', points: 2, most: 9, about: 'Numbered pins that open a card' },
  { id: 'match', name: 'Match them up', family: 'interactive', points: 2, most: 6, about: 'A question: headings and their words' },
  { id: 'order', name: 'Put in order', family: 'interactive', points: 3, most: 8, about: 'A question: your order is the right one' }
];

// How tall these words are at this width, in px.
export type Measure = (html: string, props: TextProps, width: number) => number;

// pics: the pictures that belong to this point.
export interface Item { mark?: Block; title?: Block; body: Block[]; pics?: Block[] }
export interface SlideContent {
  eyebrow?: Block; title?: Block; lead?: Block; extras: Block[];
  items: Item[]; media: Block[]; buttons: Block[]; footer?: Block;
  kept: Block[]; // sounds: they have no place in a layout
}

// ---------------------------------------------------------------- reading

const HEADING_EM: Record<string, number> = { h1: 2, h2: 1.6, h3: 1.3, h4: 1.1, h5: 1, h6: 0.85 };
const headingOf = (html: string) => /^\s*<(h[1-6])\b/i.exec(html)?.[1].toLowerCase();
const emOf = (html: string) => HEADING_EM[headingOf(html) ?? ''] ?? 1;
export const plain = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z#0-9]+;/gi, 'x').replace(/\s+/g, ' ').trim();
export const wordsOf = (b: Block) => plain(textPropsOf(b)?.html ?? '');
const sizeOf = (b: Block) => { const t = textPropsOf(b)!; return t.fontSize * emOf(t.html); };
export const isBold = (b: Block) => {
  const t = textPropsOf(b)!;
  return !!headingOf(t.html) || !!t.bold || (t.fontWeight ?? 400) >= 600 || /^\s*(<(p|div|span)\b[^>]*>\s*)*<(strong|b)\b[^>]*>[^<]*<\/(strong|b)>\s*(<\/(p|div|span)>\s*)*$/i.test(t.html);
};

// What else on the slide names an object: triggers, the player buttons.
export function namesOnSlide(slide: Slide): (b: Block) => boolean {
  const text = JSON.stringify([slide.triggers, slide.nav ?? null, slide.layers.map((l) => ({ ...l, blocks: null }))]);
  return (b) => text.includes(b.id) || (!!b.storyId && text.includes(b.storyId));
}

const hasLook = (b: Block) => !!b.motion || !!b.stateStyles || !!b.customStates;
const label = (b: Block) => (b.name ? `"${b.name}"` : `a ${b.type}`);

// Groups that only hold things together come apart; the objects keep their
// place, and the time the group came in.
export function ungrouped(blocks: Block[], named: (b: Block) => boolean): Block[] {
  return blocks.flatMap((b) => {
    if (b.type !== 'group') return [b];
    const g = b.props as GroupProps;
    if (b.locked || g.scroll || named(b) || hasLook(b)) return [b];
    return ungrouped(g.blocks, named).map((k) => ({ ...k, x: k.x + b.x, y: k.y + b.y, ...(!k.timing && b.timing ? { timing: b.timing } : {}) }));
  });
}

// Why this slide can't be laid out again; null when it can.
export function whyNoDesign(own: Slide, project?: Project): string | null {
  if (own.master) return 'This is a master. Pick one of your slides to change its design.';
  if (own.question) return 'This slide is a question, and its answers need to stay where they are.';
  if (own.layers[0]?.locked) return 'The base layer is locked. Unlock it to change the design.';
  if (own.drawAgain) return 'This slide stands for questions drawn from a bank.';
  const used = project && usedElsewhere(own, project);
  if (used) return `A trigger waits for ${label(used)} to be finished, so it needs to stay as it is.`;
  const { slide, items } = plainSlide(own);
  const named = namesOnSlide(slide);
  const blocks = ungrouped(slide.layers[0]?.blocks ?? [], named);
  for (const b of blocks) {
    if (b.locked) return `${label(b)} is locked. Unlock it to change the design.`;
    if (b.drag) return `Learners can drag ${label(b)}, so objects need to stay where they are.`;
    if (b.type === 'group') return `The group ${label(b)} scrolls, moves or has a trigger. Ungroup it to change the design.`;
    if (b.type === 'shape' && !textPropsOf(b) && named(b)) return `A trigger uses the shape ${label(b)}, so it needs to stay where it is.`;
    if (!['text', 'image', 'video', 'button', 'shape', 'audio', 'model3d', 'panorama'].includes(b.type)) return `Change design works on slides made of text, pictures, buttons and simple interactions. This one has ${label(b)} on it.`;
  }
  if (!items.length && !blocks.some((b) => htmlHasContent(textPropsOf(b)?.html ?? ''))) return 'There are no words on this slide yet.';
  return null;
}

// What a design adds of its own: panels, lines, numbers.
export const DRAWN = /^(decor|art|item-\d+-number)$/;
const ROLE = /^item-(\d+)-(mark|title|body|media)$/;

export function readSlide(own: Slide, opts: { splitLists?: boolean } = {}): SlideContent {
  // Tabs, flip cards, words behind a click: points like any others.
  const { slide, items: opened, media: shown, buttons: inside, lead } = plainSlide(own);
  const named = namesOnSlide(slide);
  const c: SlideContent = { extras: [], items: [], media: [], buttons: [], kept: [] };
  const s = Math.min(slide.width / 1280, slide.height / 720);
  const texts: Block[] = [];
  for (const b of ungrouped(slide.layers[0].blocks, named)) {
    const t = textPropsOf(b);
    if (DRAWN.test(b.role ?? '') && !named(b)) continue;
    // A picture spot nobody filled.
    if (b.role === 'slot' && b.type === 'image' && !(b.props as ImageProps).src && !named(b)) continue;
    if (b.type === 'button' || (b.type === 'shape' && t && slide.triggers.some((x) => x.sourceBlockId === b.id))) c.buttons.push(b);
    else if (t) { if (htmlHasContent(t.html) || named(b)) texts.push(b); }
    else if (b.type === 'audio') c.kept.push(b);
    else if (b.type !== 'shape') c.media.push(b);
  }
  const byPlace = (a: Block, b: Block) => (Math.abs(a.y - b.y) > 12 * s ? a.y - b.y : a.x - b.x);
  c.buttons.sort(byPlace);
  c.buttons.push(...inside);
  c.media.sort(byPlace);
  c.media.push(...shown);
  // A design made this slide and it hasn't been rebuilt since.
  if ((texts.some((b) => b.role === 'title') || opened.length) && texts.some((b) => b.role) && texts.filter((b) => b.role).length * 2 >= texts.length) readRoles(texts, c);
  else readLook(texts.sort(byPlace), slide, s, c);
  if (lead) { if (c.lead) c.extras.push(lead); else c.lead = lead; }
  c.items.push(...opened);
  if (!c.items.length && opts.splitLists !== false) splitList(c, named);
  // One small picture for each point is its icon.
  const icons = c.media.filter((m) => m.type === 'image' && Math.max(m.w, m.h) <= 140 * s);
  if (icons.length && icons.length === c.items.length && c.items.every((i) => !i.mark)) {
    const left = [...icons];
    const mid = (b: Block) => [b.x + b.w / 2, b.y + b.h / 2];
    for (const it of c.items) {
      const at = mid(it.title ?? it.body[0]);
      left.sort((a, b) => Math.hypot(mid(a)[0] - at[0], mid(a)[1] - at[1]) - Math.hypot(mid(b)[0] - at[0], mid(b)[1] - at[1]));
      it.mark = left.shift();
    }
    c.media = c.media.filter((m) => !icons.includes(m));
  }
  // A design put a picture with this point.
  c.media = c.media.filter((m) => {
    const n = /^item-(\d+)-media$/.exec(m.role ?? '')?.[1];
    const it = n ? c.items[Number(n) - 1] : undefined;
    if (it) it.pics = [...(it.pics ?? []), m];
    return !it;
  });
  return c;
}

function readRoles(texts: Block[], c: SlideContent): void {
  const items = new Map<number, Item>();
  for (const b of texts) {
    const m = ROLE.exec(b.role ?? '');
    if (m) {
      const n = Number(m[1]);
      const it = items.get(n) ?? { body: [] };
      items.set(n, it);
      if (m[2] === 'mark' && !it.mark) it.mark = b;
      else if (m[2] === 'title' && !it.title) it.title = b;
      else it.body.push(b);
    } else if ((b.role === 'eyebrow' || b.role === 'title' || b.role === 'lead' || b.role === 'footer') && !c[b.role]) c[b.role] = b;
    else c.extras.push(b);
  }
  c.items = [...items].sort((a, b) => a[0] - b[0]).map(([, it]) => it);
}

function readLook(texts: Block[], slide: Slide, s: number, c: SlideContent): void {
  if (!texts.length) return;
  const biggest = (list: Block[]) => list.reduce((a, b) => (sizeOf(b) > sizeOf(a) ? b : a));
  // A main heading, else the largest words that aren't just a number.
  const main = texts.filter((b) => /^h[12]$/.test(headingOf(textPropsOf(b)!.html) ?? ''));
  const wordy = texts.filter((b) => wordsOf(b).length > 6);
  const title = biggest(main.length ? main : wordy.length ? wordy : texts);
  c.title = title;
  let rest = texts.filter((b) => b !== title);
  const over = rest.filter((b) => b.y + b.h / 2 < title.y + title.h / 2 && b.y < title.y && wordsOf(b).length <= 60);
  if (over.length && !over.some((b) => b.x > title.x + title.w)) { c.eyebrow = over[over.length - 1]; rest = rest.filter((b) => b !== c.eyebrow); }
  const last = rest[rest.length - 1];
  if (last && sizeOf(last) <= 17 * s && last.y > slide.height * 0.86) { c.footer = last; rest = rest.filter((b) => b !== last); }

  const marks = rest.filter((b) => wordsOf(b).length <= 3);
  let bodies = rest.filter((b) => !marks.includes(b));
  const overlap = (a: Block, b: Block) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  let heads = bodies.filter(isBold);
  // With no bold headings, points are texts of one size, in a row or a column.
  if (heads.length < 2) {
    const same = bodies.filter((b) => bodies.filter((o) => Math.abs(sizeOf(o) - sizeOf(b)) < 1 && (Math.abs(o.x - b.x) < 8 * s || Math.abs(o.y - b.y) < 8 * s)).length >= (marks.length >= 2 ? 2 : 3));
    const row = bodies.filter((b) => bodies.filter((o) => Math.abs(o.y - b.y) < 8 * s && Math.abs(o.w - b.w) < 24 * s).length >= 2);
    heads = same.length >= 2 ? same : row;
    if (heads.length < 2) heads = [];
  }
  c.items = heads.map((b) => (isBold(b) ? { title: b, body: [] } : { body: [b] }));
  bodies = bodies.filter((b) => !heads.includes(b));
  for (const b of bodies) {
    // The words under a heading, in its column, belong to it.
    let best = -1;
    heads.forEach((h, i) => { if (h.y <= b.y + 4 * s && overlap(h, b) > Math.min(h.w, b.w) * 0.4 && (best < 0 || h.y > heads[best].y)) best = i; });
    // Or beside it, in the same row.
    if (best < 0) best = heads.findIndex((h) => Math.abs(h.y - b.y) < 16 * s && b.x > h.x);
    if (best >= 0) c.items[best].body.push(b);
    else if (!c.lead) c.lead = b;
    else c.extras.push(b);
  }
  for (const m of marks) {
    const free = heads.map((h, i) => ({ i, d: Math.hypot(h.x - m.x, h.y - m.y) })).filter(({ i }) => !c.items[i].mark).sort((a, b) => a.d - b.d)[0];
    if (free) c.items[free.i].mark = m; else c.extras.push(m);
  }
}

// A heading over one list: each line of the list is a point of its own. The
// first keeps the list's id.
function splitList(c: SlideContent, named: (b: Block) => boolean): void {
  const lists = [c.lead, ...c.extras].filter((b): b is Block => !!b && /<li\b/i.test(textPropsOf(b)!.html));
  const b = lists[0];
  if (lists.length !== 1 || b.type !== 'text' || named(b) || b.timing?.paragraphs) return;
  const p = b.props as TextProps;
  if (p.textAnim && p.textAnim !== 'none') return;
  const m = /^\s*<(ul|ol)\b[^>]*>([\s\S]*)<\/\1>\s*$/i.exec(p.html);
  if (!m || /<(ul|ol)\b/i.test(m[2])) return;
  const lines = [...m[2].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((x) => x[1].trim()).filter(htmlHasContent);
  if (lines.length < 2 || lines.length > 9) return;
  // Only the first is the object scripts know and the one its sound plays from.
  // A label written for the whole list fits none of them.
  c.items = lines.map((html, i) => ({ body: [{ ...structuredClone(b), accLabel: undefined, ...(i ? { id: uid('blk'), storyId: undefined, audio: undefined } : {}), name: undefined, props: { ...p, html: /^<(p|div|h\d)\b/i.test(html) ? html : `<p>${html}</p>` } }] }));
  if (c.lead === b) c.lead = c.extras.shift(); else c.extras = c.extras.filter((x) => x !== b);
}

export const suggestedFamily = (slide: Slide): DesignFamily => {
  const c = readSlide(slide);
  return c.items.length >= 2 ? 'content' : c.media.some((m) => m.type === 'image') ? 'picture' : 'title';
};

// ---------------------------------------------------------------- colors

export const DARK = themeRef('dk1');
export const PAPER = themeRef('lt1');
export const ACCENT = themeRef('accent1');
export const PALE = themeRef('lt2');
export const DEEP = themeRef('dk2');

// What sits on a fill: the words, and the accent where it can still be read.
export interface Tone { fill: string; ink: string; accent: string; big: string; onBig: string }

function tones(theme: Project['theme']): (fill: string) => Tone {
  const hex = (c: string) => parseHex(resolveThemeRefs({ c }, theme).c) ?? [0, 0, 0];
  return (fill) => {
    const on = (c: string, under = fill) => contrast(hex(c), hex(under));
    const inkOn = (under: string) => (on(DARK, under) >= on(PAPER, under) ? DARK : PAPER);
    const ink = inkOn(fill);
    const big = on(ACCENT) >= 3 ? ACCENT : ink;
    return { fill, ink, accent: on(ACCENT) >= 4.5 ? ACCENT : ink, big, onBig: inkOn(big) };
  };
}

// ---------------------------------------------------------------- layout

// A picture as it was before a design cropped it to fill a place.
export function uncropped(b: Block): Block {
  if (!b.uncropped || b.type !== 'image') return b;
  const { uncropped: was, ...rest } = b;
  const { clipKind: _c, ...p } = b.props as ImageProps;
  return { ...rest, rotation: undefined, w: was.w, h: was.h, props: { ...p, fit: was.fit, ...(was.clipKind ? { clipKind: was.clipKind } : {}) } };
}

// A piece of a layout: how tall it is at a width, and how to put it there.
// k is the type scale of the region it is in.
export interface Node { h(w: number, k: number): number; put(x: number, y: number, w: number, h: number, k: number): void; grow?: boolean }

export interface Style { size: number; color: string; bold?: boolean; heading?: boolean; center?: boolean; middle?: boolean; line?: number }

const MIN_TYPE = 15; // on a 1280 slide

// Colors, sizes and fonts typed into the words would fight the design's own.
export const cleanHtml = (html: string): string =>
  html.replace(/\sstyle="([^"]*)"/gi, (_m, css: string) => {
    const kept = css.replace(/&quot;/g, "'").split(';').filter((d) => d.trim() && !/^\s*(color|background(-color)?|font-size|font-family|line-height|text-align)\s*:/i.test(d)).join(';');
    return kept ? ` style="${kept}"` : '';
  }).replace(/\s(color|size|face)="[^"]*"(?=[^<>]*>)/gi, (m, _a, at: number, all: string) => (/<font\b[^<>]*$/i.test(all.slice(0, at)) ? '' : m));

export class Page {
  out: Block[] = [];
  smallest = 1;
  layers: Layer[] = [];
  triggers: Trigger[] = [];
  constructor(private measure: Measure, private theme: Project['theme'], readonly style?: DesignStyle) {}

  // What `draw` puts down goes on this layer instead of the slide.
  onLayer(layer: Layer, draw: () => void): void {
    const base = this.out;
    this.out = layer.blocks;
    draw();
    this.out = base;
    this.layers.push(layer);
  }

  private styled(b: Block, st: Style, k: number): TextProps {
    const t = textPropsOf(b)!;
    const html = cleanHtml(t.html);
    const { bold: _b, letterSpacing: _l, autofit: _a, columns: _c, columnGap: _g, direction: _d, scroll: _s, ...more } = t;
    const flip = st.center ? 'center' : t.rtl ? 'right' : 'left';
    return {
      ...more, html, align: flip, valign: st.middle ? 'center' : 'top', color: st.color,
      fontSize: Math.round((Math.max(MIN_TYPE, st.size * k) / emOf(html)) * 10) / 10,
      fontWeight: st.bold ? 700 : 400, fontFamily: st.heading ? THEME_HEADING_FONT : THEME_BODY_FONT,
      lineHeight: st.line ?? 1.35, inset: { top: 0, right: 0, bottom: 0, left: 0 }
    };
  }

  text(b: Block, role: string, st: Style): Node {
    const h = (w: number, k: number) => {
      const p = this.styled(b, st, k);
      return Math.ceil(this.measure(p.html, resolveThemeRefs(p, this.theme), w)) + 2;
    };
    return {
      h,
      put: (x, y, w, hh, k) => {
        const p = this.styled(b, st, k);
        const next: Block = { ...b, role, x, y, w, h: st.middle ? hh : h(w, k), rotation: undefined, scale: undefined };
        // A shape's words stay in the shape, without its fill.
        next.props = b.type === 'shape' ? { ...(b.props as ShapeProps), kind: 'rectangle', nodes: undefined, points: undefined, noFill: true, borderWidth: 0, text: p } : p;
        if (b.type === 'shape') { delete next.shadow; delete next.glow; delete next.reflection; }
        this.out.push(next);
      }
    };
  }

  // Decoration comes in with the words it belongs to.
  shape(x: number, y: number, w: number, h: number, fill: string, more: { kind?: ShapeKind; radius?: number; like?: Block; text?: string; ink?: string; size?: number; role?: string; panel?: boolean; props?: Partial<ShapeProps>; look?: Partial<Block> } = {}): void {
    const b = createBlock('shape', x, y);
    const { paragraphs: _p, ...timing } = more.like?.timing ?? { start: 0 };
    // A look draws its panels its own way: rounder, outlined, with a shadow.
    const st = more.panel ? this.style : undefined;
    const radius = st?.radius ?? more.radius ?? 0;
    this.out.push({
      ...b, name: more.text ? 'Number' : 'Panel', role: more.role ?? 'decor', w, h, aria: 'exclude',
      ...(more.like?.timing ? { timing } : {}),
      props: {
        ...(b.props as ShapeProps), kind: more.kind ?? (radius ? 'roundedRectangle' : 'rectangle'), fill, borderColor: st?.border?.color ?? fill, borderWidth: st?.border?.width ?? 0, cornerRadius: radius,
        ...(fill === 'transparent' ? { noFill: true } : {}),
        ...(more.text ? { text: { html: `<p>${more.text}</p>`, fontSize: more.size ?? 22, align: 'center' as const, valign: 'center' as const, color: more.ink, fontWeight: 700, fontFamily: THEME_HEADING_FONT, lineHeight: 1, inset: { top: 0, right: 0, bottom: 0, left: 0 } } } : {}),
        ...more.props
      },
      ...(st?.shadow ? { shadow: { ...st.shadow } } : {}), ...(st?.glow ? { glow: { ...st.glow } } : {}),
      ...more.look
    });
  }

  gap = (n: number): Node => ({ h: (_w, k) => n * k, put: () => {} });

  col(nodes: Node[], gap = 0): Node {
    const list = nodes.flatMap((n, i) => (i && gap ? [this.gap(gap), n] : [n]));
    return {
      grow: list.some((n) => n.grow),
      h: (w, k) => list.reduce((sum, n) => sum + n.h(w, k), 0),
      put: (x, y, w, h, k) => {
        const hs = list.map((n) => n.h(w, k));
        const spare = Math.max(0, h - hs.reduce((a, b) => a + b, 0));
        const growers = list.filter((n) => n.grow).length;
        list.forEach((n, i) => {
          const hh = hs[i] + (n.grow ? spare / growers : 0);
          n.put(x, y, w, hh, k);
          y += hh;
        });
      }
    };
  }

  // Side by side. shares: how the width is split.
  row(nodes: Node[], gap: number, shares: number[] = nodes.map(() => 1)): Node {
    const widths = (w: number) => { const t = shares.reduce((a, b) => a + b, 0); return shares.map((s) => ((w - gap * (nodes.length - 1)) * s) / t); };
    return {
      grow: nodes.some((n) => n.grow),
      h: (w, k) => Math.max(...widths(w).map((ww, i) => nodes[i].h(ww, k))),
      put: (x, y, w, h, k) => widths(w).forEach((ww, i) => { nodes[i].put(x, y, ww, h, k); x += ww + gap; })
    };
  }

  // A fixed-width piece, then the rest.
  lead(first: Node, width: number, gap: number, rest: Node): Node {
    return {
      h: (w, k) => Math.max(first.h(width, k), rest.h(w - width - gap, k)),
      put: (x, y, w, h, k) => { first.put(x, y, width, h, k); rest.put(x + width + gap, y, w - width - gap, h, k); }
    };
  }

  // Rows of up to `cols`, each row as tall as its tallest cell. The cells take
  // up some of the space that is left, so a few points don't look lost.
  grid(cells: Node[], cols: number, gap: number, roomy = 0.5): Node {
    const rows: Node[] = [];
    for (let i = 0; i < cells.length; i += cols) {
      const some = cells.slice(i, i + cols);
      while (some.length < cols) some.push({ h: () => 0, put: () => {} });
      rows.push(this.row(some, gap));
    }
    const cellW = (w: number) => w;
    return {
      grow: true,
      h: (w, k) => rows.reduce((sum, r) => sum + r.h(cellW(w), k), 0) + gap * (rows.length - 1),
      put: (x, y, w, h, k) => {
        const hs = rows.map((r) => r.h(w, k));
        const spare = Math.max(0, h - gap * (rows.length - 1) - hs.reduce((a, b) => a + b, 0)) / rows.length;
        rows.forEach((r, i) => { const hh = hs[i] + Math.min(spare, hs[i] * roomy); r.put(x, y, w, hh, k); y += hh + gap; });
      }
    };
  }

  box(child: Node, fill: string, pad: number, more: { radius?: number; like?: Block; bar?: string; middle?: boolean; look?: Partial<Block> } = {}): Node {
    return {
      grow: child.grow,
      h: (w, k) => child.h(w - pad * 2, k) + pad * 2,
      put: (x, y, w, h, k) => {
        this.shape(x, y, w, h, fill, { radius: more.radius ?? 12, like: more.like, panel: true, look: more.look });
        if (more.bar) this.shape(x, y, w, 8, more.bar, { like: more.like });
        const ch = child.h(w - pad * 2, k);
        child.put(x + pad, more.middle ? y + (h - ch) / 2 : y + pad, w - pad * 2, h - pad * 2, k);
      }
    };
  }

  // Pictures side by side or stacked, as big as fits without cropping. A
  // picture placeholder fills the space.
  media(list: Block[], min = 150): Node {
    return {
      grow: true,
      h: () => min,
      put: (x, y, w, h) => {
        const gap = 16;
        const across = w > h * 1.2 ? list.length : 1;
        const down = Math.ceil(list.length / across);
        const cw = (w - gap * (across - 1)) / across;
        const ch = (h - gap * (down - 1)) / down;
        list.forEach((b, i) => {
          const cx = x + (i % across) * (cw + gap);
          const cy = y + Math.floor(i / across) * (ch + gap);
          const own = uncropped(b);
          const r = b.type === 'image' && (b.props as ImageProps).placeholder ? 0 : Math.min(cw / own.w, ch / own.h);
          const ww = r ? own.w * r : cw, hh = r ? own.h * r : ch;
          this.out.push({ ...own, role: 'media', x: cx + (cw - ww) / 2, y: cy + (ch - hh) / 2, w: ww, h: hh });
        });
      }
    };
  }

  // A picture that fills its place, cropped where it has to be. Its own shape
  // is kept, so the next design can show all of it again.
  photo(b: Block, x: number, y: number, w: number, h: number, more: { oval?: boolean; like?: Block; look?: Partial<Block> } = {}): void {
    const own = uncropped(b);
    const p = own.props as ImageProps;
    this.out.push({
      ...own, role: b.role === 'slot' && !p.src ? 'slot' : b.role ?? 'media', x, y, w, h, ...more.look,
      ...(more.like?.timing && !b.timing ? { timing: { start: more.like.timing.start } } : {}),
      uncropped: { w: own.w, h: own.h, fit: p.fit, ...(p.clipKind ? { clipKind: p.clipKind } : {}) },
      props: { ...p, fit: 'cover', ...(more.oval ? { clipKind: 'ellipse' as const } : {}) }
    });
  }

  // Turns what `put` draws a few degrees, around the middle of its box.
  turned(node: Node, deg: number): Node {
    return {
      grow: node.grow, h: node.h,
      put: (x, y, w, h, k) => {
        const from = this.out.length;
        node.put(x, y, w, h, k);
        const cx = x + w / 2, cy = y + h / 2, a = (deg * Math.PI) / 180;
        this.out = Object.assign(this.out, this.out.slice(from).reduce<Record<number, Block>>((all, b, i) => {
          const dx = b.x + b.w / 2 - cx, dy = b.y + b.h / 2 - cy;
          all[from + i] = { ...b, rotation: deg, x: cx + dx * Math.cos(a) - dy * Math.sin(a) - b.w / 2, y: cy + dx * Math.sin(a) + dy * Math.cos(a) - b.h / 2 };
          return all;
        }, {}));
      }
    };
  }

  picture(b: Block, size: number, center = false): Node {
    return { h: () => size, put: (x, y, w) => { const r = Math.min(size / b.w, size / b.h); this.out.push({ ...b, x: center ? x + (w - b.w * r) / 2 : x, y, w: b.w * r, h: b.h * r }); } };
  }

  buttons(list: Block[], tone: Tone, center = false): Node {
    const fit = (b: Block, w: number) => { const r = Math.min(1, w / b.w, 72 / b.h); return [b.w * r, b.h * r, r]; };
    const lines = (w: number) => {
      const out: Block[][] = [[]];
      let used = 0;
      for (const b of list) {
        const bw = fit(b, w)[0];
        if (used && used + 16 + bw > w) { out.push([]); used = 0; }
        out[out.length - 1].push(b);
        used += (used ? 16 : 0) + bw;
      }
      return out;
    };
    const tall = (row: Block[], w: number) => Math.max(...row.map((b) => fit(b, w)[1]));
    return {
      h: (w) => lines(w).reduce((sum, r) => sum + tall(r, w), 0) + 12 * (lines(w).length - 1),
      put: (x0, y, w) => {
        for (const r of lines(w)) {
          let x = center ? x0 + (w - r.reduce((sum, b) => sum + fit(b, w)[0], 0) - 16 * (r.length - 1)) / 2 : x0;
          for (const b of r) {
            const [bw, bh, s] = fit(b, w);
            const next: Block = { ...b, x, y, w: bw, h: bh };
            if (b.type === 'button') {
              const p = b.props as ButtonProps;
              // Midline's own buttons take the slide's colors. A styled one
              // from Storyline keeps its look.
              const own = !p.decor?.length && !p.control;
              const solid = p.variant !== 'outline';
              next.props = { ...p, fontSize: Math.max(MIN_TYPE, Math.round(p.fontSize * s)), ...(own ? (solid ? { fill: tone.big, textColor: tone.onBig } : { fill: tone.big, textColor: tone.accent }) : {}) };
            } else {
              const p = b.props as ShapeProps;
              if (p.text && s < 1) next.props = { ...p, text: { ...p.text, fontSize: Math.max(12, Math.round(p.text.fontSize * s)) } };
            }
            this.out.push(next);
            x += bw + 16;
          }
          y += tall(r, w) + 12;
        }
      }
    };
  }

  // The type scale that makes a piece fit a box.
  fit(node: Node, w: number, h: number, most = 1.2): number {
    let k = most;
    while (k > 1 && node.h(w, k) > h * 0.6) k -= 0.05;
    k = Math.max(k, 1);
    while (k > 0.5 && node.h(w, k) > h) k -= 0.05;
    return k;
  }

  // Fills a region, at the largest type that fits, up to `most`. at: where the spare
  // height goes (0 = all of it below).
  region(node: Node, x: number, y: number, w: number, h: number, at = 0, most = 1.2): void {
    // A few words get larger type, as long as they leave the slide some air.
    const k = this.fit(node, w, h, most);
    if (node.h(w, k) > h + 1) this.smallest = 0;
    else this.smallest = Math.min(this.smallest, k);
    const need = node.h(w, k);
    if (node.grow) node.put(x, y, w, h, k);
    else node.put(x, y + Math.max(0, h - need) * at, w, need, k);
  }
}

// ---------------------------------------------------------------- designs

export const M = 72;

// The pieces every design is put together from.
export type Kit = ReturnType<typeof kit>;
function kit(c: SlideContent, pg: Page, tone: (fill: string) => Tone) {
  const paper = tone(PAPER), accent = tone(ACCENT), pale = tone(PALE), deep = tone(DEEP);

  const head = (t: Tone, size: number, o: { center?: boolean; buttons?: boolean; lead?: number; eyebrow?: boolean } = {}): Node => {
    const center = o.center;
    const parts: Node[] = [];
    if (c.eyebrow && o.eyebrow !== false) parts.push(pg.text(c.eyebrow, 'eyebrow', { size: 20, color: t.accent, bold: true, center }));
    if (c.title) parts.push(pg.text(c.title, 'title', { size, color: t.ink, bold: true, heading: true, center, line: 1.15 }));
    if (c.lead) parts.push(pg.text(c.lead, 'lead', { size: o.lead ?? 24, color: t.ink, center }));
    for (const x of c.extras) parts.push(pg.text(x, 'extra', { size: 20, color: t.ink, center }));
    if (c.buttons.length && o.buttons !== false) parts.push(pg.col([pg.gap(6), pg.buttons(c.buttons, t, center)]));
    return pg.col(parts, 16);
  };

  const words = (it: Item, i: number, t: Tone, o: { size?: number; center?: boolean } = {}): Node => {
    const size = o.size ?? 24;
    const parts: Node[] = [];
    if (it.title) parts.push(pg.text(it.title, `item-${i + 1}-title`, { size, color: t.ink, bold: true, heading: true, center: o.center, line: 1.2 }));
    for (const b of it.body) parts.push(pg.text(b, `item-${i + 1}-body`, { size: it.title ? size * 0.82 : size * 0.92, color: t.ink, center: o.center }));
    return pg.col(parts, 8);
  };
  const like = (it: Item) => it.title ?? it.body[0] ?? it.mark;
  // The point's own number, symbol or icon, or one the design draws.
  const mark = (it: Item, i: number, t: Tone, size: number, drawn: (x: number, y: number, w: number, k: number) => void, o: { center?: boolean } = {}): Node => {
    if (it.mark?.type === 'image') return pg.picture({ ...it.mark, role: `item-${i + 1}-mark` }, size * 1.3, o.center);
    if (it.mark) return pg.text(it.mark, `item-${i + 1}-mark`, { size, color: t.big, bold: true, heading: true, center: o.center, line: 1.1 });
    return { h: (_w, k) => size * 1.15 * k, put: (x, y, w, _h, k) => drawn(x, y, w, k) };
  };
  const number = (it: Item, i: number, t: Tone, size: number) =>
    mark(it, i, t, size, (x, y, _w, k) => pg.shape(x, y, size * 0.75 * k * String(i + 1).length, size * 1.15 * k, 'transparent', { like: like(it), role: `item-${i + 1}-number`, text: String(i + 1), ink: t.big, size: Math.round(size * k) }));
  const onlyOwn = (it: Item, i: number, t: Tone, size: number, center = false): Node[] => (it.mark ? [mark(it, i, t, size, () => {}, { center })] : []);

  const list = (t: Tone): Node => pg.col(c.items.map((it, i) => (it.mark
    ? pg.lead(mark(it, i, t, 28, () => {}), 48, 16, words(it, i, t, { size: 23 }))
    : words(it, i, t, { size: 23 }))), 22);
  const across = (t: Tone, center = false): Node =>
    pg.grid(c.items.map((it, i) => pg.col([...onlyOwn(it, i, t, 28, center), words(it, i, t, { size: 21, center })], 6)), c.items.length <= 4 ? c.items.length : Math.ceil(c.items.length / 2), 28, 0);
  const aside = (t: Tone): Node | null => {
    const parts = [...(c.media.length ? [pg.media(c.media, 220)] : []), ...(c.items.length ? [list(t)] : [])];
    return parts.length ? pg.col(parts, 28) : null;
  };
  const bottom = c.footer ? 648 : 720;
  const foot = (t: Tone, x = M, w = 1280 - 2 * M) => { if (c.footer) pg.region(pg.text(c.footer, 'footer', { size: 16, color: t.ink }), x, 664, w, 36); };

  // The heading across the top, buttons and footer below: what is left between
  // them is for the points. beside: width to leave free next to the heading.
  const frame = (t: Tone = paper, o: { beside?: number; size?: number; tall?: number; x?: number } = {}): { top: number; end: number } => {
    const x = o.x ?? M, w = 1280 - M - x - (o.beside ?? 0), tall = o.tall ?? 230;
    const node = head(t, o.size ?? 42, { buttons: false, lead: 22 });
    let k = 1;
    while (k > 0.5 && node.h(w, k) > tall) k -= 0.05;
    const h = Math.min(tall, node.h(w, k));
    if (h) pg.region(node, x, 52, w, h + 1, 0, 1);
    const room = c.buttons.length ? pg.buttons(c.buttons, t).h(w, 1) + 24 : 0;
    const end = bottom - (c.footer ? 24 : 52) - room;
    if (c.buttons.length) pg.region(pg.buttons(c.buttons, t), x, end + 24, 1280 - M - x, room);
    foot(t, x, 1280 - M - x);
    return { top: h ? 52 + h + 32 : 60, end };
  };
  return { frame, paper, accent, pale, deep, tone, head, words, like, mark, number, onlyOwn, list, across, aside, bottom, foot };
}

function draw(id: string, c: SlideContent, pg: Page, tone: (fill: string) => Tone): string {
  const kt = kit(c, pg, tone);
  const family = SLIDE_DESIGNS.find((d) => d.id === id)?.family;
  if (family === 'picture') return drawPictures(id, c, pg, kt);
  if (family === 'idea') return drawIdea(id, c, pg, kt);
  if (family === 'interactive') return drawInteraction(id, c, pg, kt);
  const { paper, accent, pale, deep, head, words, like, mark, number, onlyOwn, across, aside, bottom, foot } = kt;
  // These have one place for pictures.
  c.media.push(...c.items.flatMap((i) => i.pics ?? []));

  // ---- title slides
  if (id === 'split' || id === 'reversed' || id === 'dark') {
    const flip = id === 'reversed';
    const t = id === 'dark' ? paper : flip ? accent : pale;
    const main = id === 'dark' ? deep : paper;
    const side = aside(t);
    // With nothing to go beside the words, the panel is color alone.
    const px = flip ? 0 : side ? 640 : 860, pw = flip ? (side ? 600 : 380) : 1280 - px;
    if (id === 'dark') pg.shape(0, 0, px, 720, DEEP);
    else pg.shape(px, 0, pw, 720, side || flip ? t.fill : ACCENT);
    if (id === 'dark' && !side) pg.shape(px, 0, pw, 720, ACCENT);
    const hx = flip ? pw + 64 : M;
    const hw = (flip ? 1280 - M : px - 56) - hx;
    pg.region(head(main, 54), hx, 64, hw, bottom - 128, 0.5);
    if (side) pg.region(side, px + 56, 64, pw - 56 - (flip ? 56 : M), 592, 0.5, 1.4);
    foot(main, hx, hw);
    return PAPER;
  }
  if (id === 'centered') {
    const below = c.items.length || c.media.length;
    pg.region(head(paper, 60, { center: true }), 140, 56, 1000, below ? 300 : bottom - 112, below ? 0.7 : 0.5);
    if (below) {
      pg.shape(610, 376, 60, 5, ACCENT);
      const parts = [...(c.media.length ? [pg.media(c.media)] : []), ...(c.items.length ? [across(paper, true)] : [])];
      pg.region(pg.col(parts, 20), M, 404, 1280 - 2 * M, bottom - 404 - 32, 0, 1.4);
    }
    foot(paper);
    return PAPER;
  }
  if (id === 'minimal') {
    const right = c.media.length > 0;
    const w = right ? 660 : 1040;
    const items = c.items.length > 0;
    pg.shape(M, 72, 72, 8, ACCENT);
    pg.region(head(paper, 64), M, 104, w, (items ? 420 : bottom - 56) - 104, items ? 0 : 0.35);
    if (items) pg.region(across(paper), M, 448, right ? w : 1280 - 2 * M, bottom - 448 - 40, 0, 1.4);
    if (right) pg.region(pg.media(c.media), 796, 104, 412, bottom - 160);
    foot(paper);
    return PAPER;
  }
  if (id === 'card') {
    const side = aside(paper);
    pg.shape(80, 64, 1120, bottom - 128, PAPER, { radius: 20, panel: true });
    pg.region(head(paper, 52), 144, 112, side ? 480 : 992, bottom - 224, 0.5);
    if (side) { pg.shape(660, 128, 3, bottom - 256, PALE); pg.region(side, 700, 112, 436, bottom - 224, 0.5, 1.4); }
    foot(accent, 80, 1120);
    return ACCENT;
  }
  if (id === 'strip') {
    const strip = c.items.length > 0;
    const top = strip ? 440 : bottom - 24;
    const w = c.media.length ? 620 : 1000;
    pg.region(head(paper, 58), M, 56, w, top - 104, 0.5);
    if (c.media.length) pg.region(pg.media(c.media), M + w + 56, 56, 1280 - 2 * M - w - 56, top - 104);
    if (strip) {
      pg.shape(0, 440, 1280, 280, DEEP);
      pg.region(across(deep), M, 476, 1280 - 2 * M, bottom - 476 - 32, 0, 1.4);
      foot(deep);
    } else {
      if (!c.footer) pg.shape(0, 696, 1280, 24, ACCENT);
      foot(paper);
    }
    return PAPER;
  }
  if (id === 'editorial') {
    const side = aside(paper);
    pg.shape(M, 64, 1280 - 2 * M, 4, paper.ink);
    if (c.eyebrow) pg.region(pg.text(c.eyebrow, 'eyebrow', { size: 20, color: paper.accent, bold: true }), M, 92, 250, 160);
    else pg.shape(M, 96, 56, 56, ACCENT, { kind: 'ellipse' });
    pg.region(c.title ? pg.text(c.title, 'title', { size: 62, color: paper.ink, bold: true, heading: true, line: 1.1 }) : pg.gap(0), 360, 88, 848, 232);
    const { title: _t, eyebrow: _e, ...rest } = c;
    const body = [
      ...(rest.lead ? [pg.text(rest.lead, 'lead', { size: 24, color: paper.ink })] : []),
      ...rest.extras.map((x) => pg.text(x, 'extra', { size: 20, color: paper.ink })),
      ...(rest.buttons.length ? [pg.buttons(rest.buttons, paper)] : [])
    ];
    const split = side && body.length;
    if (body.length) pg.region(pg.col(body, 16), 360, 344, split ? 400 : 700, bottom - 344 - 40);
    if (side) pg.region(side, split ? 800 : 360, 344, split ? 408 : 848, bottom - 344 - 40);
    foot(paper);
    return PAPER;
  }

  // ---- slides with points
  const n = c.items.length;
  const media = c.media.length > 0 && id !== 'bands';
  const full = 1280 - 2 * M;
  const bodyW = media ? 760 : full;
  // The heading takes what it needs, up to a third of the slide.
  const { top, end } = kt.frame();
  const bodyH = end - top;
  if (media) pg.region(pg.media(c.media), M + bodyW + 40, top, full - bodyW - 40, bodyH);
  const cols = media ? (n <= 3 ? 1 : 2) : n <= 4 && n !== 4 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : 3;
  const body = (node: Node, at = 0) => pg.region(node, M, top, bodyW, bodyH, at, 1.5);
  const twoCols = (rows: Node[], gap: number): Node => (n > 4 && !media
    ? pg.grid(rows, 2, gap, 0.3)
    : pg.col(rows, gap));

  if (id === 'numbers') {
    body(pg.grid(c.items.map((it, i) => (cols === 1
      ? pg.lead(number(it, i, paper, 48), 60, 20, words(it, i, paper))
      : pg.col([number(it, i, paper, 56), words(it, i, paper)], 10))), cols, 36, 0.3));
  } else if (id === 'cards') {
    body(pg.grid(c.items.map((it, i) => pg.box(pg.col([...onlyOwn(it, i, pale, 32), words(it, i, pale)], 10), PALE, 28, { like: like(it), radius: 0, bar: ACCENT })), cols, 24, 1));
  } else if (id === 'list') {
    body(twoCols(c.items.map((it, i) => pg.lead(number(it, i, paper, 34), 56, 16, words(it, i, paper))), 26), 0.3);
  } else if (id === 'checklist') {
    body(twoCols(c.items.map((it, i) => pg.lead(
      mark(it, i, paper, 28, (x, y) => pg.shape(x, y, 34, 34, ACCENT, { kind: 'ellipse', like: like(it), role: `item-${i + 1}-number`, text: '&#10003;', ink: accent.ink, size: 20 })),
      44, 16, words(it, i, paper))), 26), 0.3);
  } else if (id === 'steps') {
    const line = n <= 5 && !media;
    body(line
      ? pg.row(c.items.map((it, i) => pg.col([
        { h: () => 76, put: (x, y, w) => {
          if (i < n - 1) pg.shape(x + 56, y + 26, w - 56 + 28, 4, PALE, { like: like(c.items[i + 1]) });
          if (it.mark?.type === 'image') pg.picture({ ...it.mark, role: `item-${i + 1}-mark` }, 56).put(x, y, 56, 56, 1);
          else {
            pg.shape(x, y, 56, 56, ACCENT, { kind: 'ellipse', like: like(it), ...(it.mark ? {} : { role: `item-${i + 1}-number`, text: String(i + 1), ink: accent.ink, size: 24 }) });
            if (it.mark) pg.text(it.mark, `item-${i + 1}-mark`, { size: 22, color: accent.ink, bold: true, heading: true, center: true, middle: true, line: 1 }).put(x, y, 56, 56, 1);
          }
        } },
        words(it, i, paper, { size: 23 })
      ])), 28)
      : pg.grid(c.items.map((it, i) => pg.lead(number(it, i, paper, 40), 52, 12, words(it, i, paper, { size: 22 }))), Math.min(cols, 3), 28, 0.3), line ? 0.3 : 0);
  } else if (id === 'feature') {
    const cell = (i: number, t: Tone, size: number, pad: number, middle = false) => {
      const it = c.items[i];
      return pg.box(pg.col([...onlyOwn(it, i, t, size), words(it, i, t, { size })], 10), t.fill, pad, { like: like(it), middle });
    };
    const rest = c.items.slice(1).map((_, i) => cell(i + 1, pale, 21, 22, true));
    body({ ...pg.row([cell(0, accent, 34, 40, true), pg.grid(rest, n > 5 ? 2 : 1, 16, 2)], 24, media ? [1, 1] : [1, n > 5 ? 1.5 : 1.1]), grow: true });
  } else if (id === 'bento') {
    const fills = [accent, pale, deep, pale];
    const cell = (i: number, big = false) => {
      const it = c.items[i], t = fills[i % 4];
      return pg.box(pg.col([...onlyOwn(it, i, t, 30), words(it, i, t, { size: big ? 28 : 22 })], 10), t.fill, 26, { like: like(it), radius: 16 });
    };
    const lines: Node[] = [];
    // Wide and narrow, then narrow and wide; an odd one gets a row of its own.
    for (let i = 0, r = 0; i < n; r++) {
      const three = !media && n - i >= 3 && r > 0 && (n - i) % 2 === 1;
      if (three) { lines.push(pg.row([cell(i), cell(i + 1), cell(i + 2)], 20)); i += 3; }
      else if (n - i >= 2) { lines.push(pg.row([cell(i, r % 2 === 0), cell(i + 1, r % 2 === 1)], 20, r % 2 ? [1, 1.6] : [1.6, 1])); i += 2; }
      else { lines.push(cell(i, true)); i += 1; }
    }
    body(pg.grid(lines, 1, 20, 1));
  } else {
    // Bands run edge to edge.
    const band = (it: Item, i: number): Node => {
      const t = i % 2 ? paper : pale;
      const w = it.title && it.body.length
        ? pg.row([pg.text(it.title, `item-${i + 1}-title`, { size: 25, color: t.ink, bold: true, heading: true, line: 1.2 }), pg.col(it.body.map((b) => pg.text(b, `item-${i + 1}-body`, { size: 20, color: t.ink })), 6)], 40, [1, 2])
        : words(it, i, t);
      const inner = it.mark ? pg.lead(mark(it, i, t, 30, () => {}), 52, 20, w) : w;
      return {
        h: (ww, k) => inner.h(ww - 2 * M, k) + 32 * k,
        put: (x, y, ww, h, k) => { pg.shape(x, y, ww, h, t.fill, { like: like(it) }); inner.put(x + M, y + (h - inner.h(ww - 2 * M, k)) / 2, ww - 2 * M, inner.h(ww - 2 * M, k), k); }
      };
    };
    const strip = c.media.length ? 190 : 0;
    pg.region(pg.grid(c.items.map(band), 1, 0, 1), 0, top, 1280, bodyH - strip, 0, 1.4);
    if (strip) pg.region(pg.media(c.media), M, end - strip + 20, full, strip - 20);
  }
  return PAPER;
}

function sizedProps(b: Block, s: number): Block['props'] {
  const p = structuredClone(b.props) as { fontSize?: number; cornerRadius?: number; radius?: number; text?: TextProps };
  const by = (v: number) => Math.round(v * s * 10) / 10;
  if (p.fontSize) p.fontSize = by(p.fontSize);
  if (p.text) p.text.fontSize = by(p.text.fontSize);
  if (p.cornerRadius && b.type === 'shape') p.cornerRadius = by(p.cornerRadius);
  if (p.radius && b.type === 'button') p.radius = by(p.radius);
  return p as Block['props'];
}

export interface Designed { slide: Slide; fits: boolean }

// The slide in a design, or null when the design needs points and the slide
// has none. The slide passed in is not changed.
export function designSlide(slide: Slide, id: string, theme: Project['theme'], measure: Measure, opts: { splitLists?: boolean; style?: DesignStyle } = {}): Designed | null {
  const info = SLIDE_DESIGNS.find((d) => d.id === id);
  if (!info || whyNoDesign(slide)) return null;
  const c = readSlide(slide, opts);
  const plainOne = plainSlide(slide).slide;
  if (noRoomFor(info, c)) return null;
  // Buttons keep their size, so they go to the 1280 slide and back.
  const s = Math.min(slide.width / 1280, slide.height / 720);
  c.buttons = c.buttons.map((b) => ({ ...b, w: b.w / s, h: b.h / s, props: sizedProps(b, 1 / s) }));
  const pg = new Page(measure, theme, opts.style);
  const fill = draw(id, c, pg, tones(theme));
  // Designed at 1280 by 720, then sized to the slide.
  const ox = (slide.width - 1280 * s) / 2, oy = (slide.height - 720 * s) / 2;
  const edge = (v: number, max: number, off: number, size: number) => (v <= 0 ? 0 : v >= max ? size : off + v * s);
  const placed = (list: Block[]) => list.map((b): Block => {
    // Turned objects and ones that hang over the edge keep their shape.
    if (b.rotation || b.x < 0 || b.y < 0 || b.x + b.w > 1280 || b.y + b.h > 720) {
      return { ...b, x: Math.round(ox + b.x * s), y: Math.round(oy + b.y * s), w: Math.round(b.w * s), h: Math.round(b.h * s), props: sizedProps(b, s), ...(b.scale || SCALED.has(b.type) ? { scale: (b.scale ?? 1) * s } : {}) };
    }
    const x = Math.round(edge(b.x, 1280, ox, slide.width)), y = Math.round(edge(b.y, 720, oy, slide.height));
    const right = Math.round(edge(b.x + b.w, 1280, ox, slide.width)), low = Math.round(edge(b.y + b.h, 720, oy, slide.height));
    return { ...b, x, y, w: right - x, h: low - y, props: sizedProps(b, s), ...(SCALED.has(b.type) ? { scale: (b.scale ?? 1) * s } : {}) };
  });
  const art = artFor(opts.style, slide);
  const next: Slide = {
    ...plainOne,
    background: { type: 'color', color: fill },
    layers: [{ ...plainOne.layers[0], blocks: [...c.kept, ...(fill === PAPER || fill === PALE ? art : []), ...placed(pg.out)] }, ...plainOne.layers.slice(1), ...pg.layers.map((l) => ({ ...l, blocks: placed(l.blocks) }))],
    triggers: [...plainOne.triggers, ...pg.triggers]
  };
  if (slide.focusOrder) {
    const here = new Set(next.layers.flatMap((l) => l.blocks.map((b) => b.id)));
    next.focusOrder = slide.focusOrder.filter((x) => here.has(x));
  }
  return { slide: next, fits: pg.smallest > 0 };
}

// Blocks whose type is a fixed size: they are zoomed to the slide instead.
const SCALED = new Set(['flashcards', 'labeledGraphic', 'matching', 'sequence']);

// Why this slide's points don't suit a design; null when they do.
export function noRoomFor(info: DesignInfo, c: SlideContent): string | null {
  const n = c.items.length;
  if (info.points && n < info.points) return `Needs ${info.points} points`;
  if (info.most && n > info.most) return info.most === 2 ? 'For slides with two points' : `Room for up to ${info.most} points`;
  if (info.id === 'match' && !c.items.every((i) => i.title && i.body.length)) return 'Every point needs a heading and words';
  return null;
}
