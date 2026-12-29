import type { Block, ShapeProps, Slide } from '../schema/types';
import type { CSSProperties } from 'react';
import { contrast, parseHex } from '../shared/accent';
import { textPropsOf } from '../shared/shapeText';

// How a slide is shown on a phone held upright.
//   reflow: its blocks become one scrolling column at real text sizes.
//   fit:    the 16:9 stage is scaled to the screen, as on a desktop. Used when
//           the slide's meaning depends on where things are.
// Authors can force either per slide (Slide inspector > Phone layout).

export type PhoneMode = 'reflow' | 'fit';
export interface PhoneDecision { mode: PhoneMode; reason: string }

const POSITIONAL = new Set(['hotspot', 'labeledGraphic']);

const flat = (blocks: Block[]): Block[] =>
  blocks.flatMap((b) => (b.type === 'group' ? [b, ...flat((b.props as { blocks: Block[] }).blocks)] : [b]));

// A shape with nothing to click and nothing to read is decoration: it is left
// out of the reflowed column and ignored when looking for overlaps.
// A picture or shape that covers (nearly) the whole slide and does nothing
// is the slide's backdrop. The phone column paints it behind the column
// instead of stacking it as a strip at the top.
export function isBackdrop(block: Block, slide: Slide): boolean {
  if (block.type !== 'image' && block.type !== 'shape') return false;
  if (textPropsOf(block)) return false;
  if (block.stateStyles && Object.keys(block.stateStyles).length) return false;
  if (slide.triggers.some((t) => t.sourceBlockId === block.id)) return false;
  const w = Math.min(block.x + block.w, slide.width) - Math.max(block.x, 0);
  const h = Math.min(block.y + block.h, slide.height) - Math.max(block.y, 0);
  return w > 0 && h > 0 && (w * h) / (slide.width * slide.height) >= 0.85;
}

export function isDecorative(block: Block, slide: Slide): boolean {
  if (block.type === 'image') return isBackdrop(block, slide);
  if (block.type !== 'shape' || textPropsOf(block)) return false;
  if (block.stateStyles && Object.keys(block.stateStyles).length) return false;
  return !slide.triggers.some((t) => t.sourceBlockId === block.id);
}

function overlapShare(a: Block, b: Block): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.max(1, Math.min(a.w * a.h, b.w * b.h));
}

export function phoneLayoutFor(slide: Slide): PhoneDecision {
  if (slide.phoneLayout === 'reflow') return { mode: 'reflow', reason: 'set by the author' };
  if (slide.phoneLayout === 'fit') return { mode: 'fit', reason: 'set by the author' };
  for (const layer of slide.layers) {
    const all = flat(layer.blocks);
    const positional = all.find((b) => POSITIONAL.has(b.type));
    if (positional) return { mode: 'fit', reason: positional.type === 'hotspot' ? 'it has a hotspot' : 'it has a labeled graphic' };
    if (all.some((b) => b.motion && !isDecorative(b, slide))) return { mode: 'fit', reason: 'a block moves along a path' };
    if (layer.blocks.some((b) => b.type === 'group')) return { mode: 'fit', reason: 'it has grouped objects' };
    const real = layer.blocks.filter((b) => !b.editorHidden && !isDecorative(b, slide));
    for (let i = 0; i < real.length; i++) {
      for (let j = i + 1; j < real.length; j++) {
        if (overlapShare(real[i], real[j]) > 0.25) return { mode: 'fit', reason: 'blocks overlap' };
      }
    }
  }
  return { mode: 'reflow', reason: 'nothing depends on position' };
}

// A slide's own "Continue" button that only goes to the next slide duplicates
// the player's Next. In the column it is left out, so there is one way forward.
export function isPlainNextButton(block: Block, slide: Slide, nextSlideId: string | null): boolean {
  if (block.type !== 'button') return false;
  const mine = slide.triggers.filter((t) => t.sourceBlockId === block.id && t.enabled !== false);
  if (mine.length !== 1) return false;
  const t = mine[0];
  if (t.event !== 'onClick' || t.conditions.length || t.actions.length !== 1) return false;
  const a = t.actions[0];
  return a.type === 'nextSlide' || (a.type === 'goToSlide' && nextSlideId !== null && a.slideId === nextSlideId);
}

// Reading order for the column: top to bottom, and left to right within a row
// (blocks whose tops are within 32px count as one row).
export function reflowOrder(blocks: Block[]): Block[] {
  const row = (a: Block, b: Block) => (Math.abs(a.y - b.y) > 32 ? a.y - b.y : a.x - b.x);
  // A point made by Change design stays in one piece: its number, its heading
  // and its words, then the next point.
  const point = (b: Block) => /^item-(\d+)-/.exec(b.role ?? '')?.[1];
  const first = new Map<string, Block>();
  for (const b of [...blocks].sort(row)) { const n = point(b); if (n && !first.has(n)) first.set(n, b); }
  const at = (b: Block) => first.get(point(b) ?? '') ?? b;
  return [...blocks].sort((a, b) => (at(a) === at(b) ? row(a, b) : row(at(a), at(b))));
}

// What one layer puts in the column, in order: the author's own order when
// there is one. An object the author has not placed (added since) follows the
// one it follows on the slide. `nextSlideId`: where the player's Next button
// goes, or undefined when it is not shown.
export function phoneColumn(blocks: Block[], slide: Slide, nextSlideId: string | null | undefined): Block[] {
  const auto = reflowOrder(blocks).filter((b) => !isDecorative(b, slide) && !(nextSlideId !== undefined && isPlainNextButton(b, slide, nextSlideId)));
  return placed(auto, slide.phoneOrder).filter((b) => !slide.phoneHidden?.includes(b.id));
}
export function placed(auto: Block[], order: string[] | undefined): Block[] {
  if (!order?.length) return auto;
  const at = new Map(order.map((id, i) => [id, i]));
  const out = auto.filter((b) => at.has(b.id)).sort((a, b) => at.get(a.id)! - at.get(b.id)!);
  auto.forEach((b, i) => { if (!at.has(b.id)) out.splice(i ? out.indexOf(auto[i - 1]) + 1 : 0, 0, b); });
  return out;
}

// How one object is drawn in the column, shared by the player and the
// editor's phone view: full width, natural height, readable type.
export function phoneBlockStyle(block: Block, slide: Slide): CSSProperties {
  const text = textPropsOf(block);
  const panel = reflowPanel(block, slide, inkOn);
  return {
    ...(block.type === 'image' || block.type === 'video' ? { aspectRatio: `${block.w} / ${block.h}` } : {}),
    // These fill their box and have no height of their own.
    ...(block.type === 'model3d' || block.type === 'panorama' ? { '--box-ratio': `${block.w} / ${block.h}` } as CSSProperties : {}),
    ...(text ? { zoom: reflowFontScale(text.fontSize ?? 16) } : {}),
    ...(panel ? { background: panel, padding: 12, borderRadius: 8 } : {}),
    ...(block.type === 'button' ? { minHeight: 48 } : {})
  };
}
const inkOn = (ink: string, on: string): number => {
  const a = parseHex(ink), b = parseHex(on);
  return a && b ? contrast(a, b) : 21;
};

// A picture that covers the whole slide is left out of the column, so it is
// painted behind the column instead. Keeps white text readable.
export function reflowBackdrop(slide: Slide): CSSProperties {
  const pic = slide.layers[0]?.blocks.find((b) => b.type === 'image' && isBackdrop(b, slide));
  const src = pic ? (pic.props as { src?: string }).src : undefined;
  if (!src) return {};
  return { backgroundImage: `url("${src.replace(/"/g, '%22')}")`, backgroundSize: 'cover', backgroundPosition: 'center' };
}

// The column leaves decoration out, and with it a panel that made light words
// readable. The panel's color for the words that need it, else undefined.
export function reflowPanel(block: Block, slide: Slide, readable: (ink: string, on: string) => number): string | undefined {
  const text = textPropsOf(block);
  const bg = slide.background;
  if (!text?.color || bg?.type !== 'color' || !bg.color) return undefined;
  if (block.type === 'shape' && !(block.props as ShapeProps).noFill) return undefined;
  if (readable(text.color, bg.color) >= 3) return undefined;
  const layer = slide.layers.find((l) => l.blocks.includes(block));
  const under = (layer?.blocks ?? []).slice(0, layer?.blocks.indexOf(block)).reverse().find((b) =>
    isDecorative(b, slide) && !(b.props as ShapeProps).noFill && overlapShare(b, block) > 0.9);
  const fill = under && (under.props as ShapeProps).fill;
  return fill && readable(text.color, fill) >= 3 ? fill : undefined;
}

// Text sized for a 1280px slide is too big or too small at phone width: keep
// body text at 16px or more and pull headings in.
export function reflowFontScale(fontSize: number): number {
  const fs = fontSize || 16;
  const target = fs <= 20 ? Math.max(16, fs) : Math.min(30, 20 + (fs - 20) * 0.3);
  return target / fs;
}
