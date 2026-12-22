// The words typed into a shape. They live in the shape's own `text` prop, with
// the same settings a text box has, so everything that styles, reads or
// saves text asks here instead of checking for a text block.
import type { Block, ShapeProps, TextProps } from '../schema/types';
import { TEXT_ON_DARK, isDarkHex } from '../schema/buttonLooks';
import { CALLOUT_BODY } from '../blocks/shape/geometry';

// Lines and open paths have no inside to type in.
export const canHoldText = (b: Block): boolean =>
  b.type === 'shape' && !(b.props as ShapeProps).isLine && !(b.props as ShapeProps).openPath;

// The text settings of a text box or of a shape with words, for reading or
// for changing in place.
export function textPropsOf(b: Block): TextProps | undefined {
  if (b.type === 'text') return b.props as TextProps;
  // Older projects can carry a plain string here, which was never shown.
  const text = canHoldText(b) ? (b.props as ShapeProps).text : undefined;
  return typeof text?.html === 'string' ? text : undefined;
}

export const htmlHasContent = (html: string): boolean =>
  /<(img|math|svg|hr)\b/i.test(html) || html.replace(/<[^>]*>/g, '').replace(/&nbsp;|\u200B|\s/g, '') !== '';

// A callout's tail hangs below its body: the body, and so the words, fill the
// top 70% of the block.
export function wordsShare(p: ShapeProps): number {
  return CALLOUT_BODY[p.kind] && !p.points && !p.nodes?.length ? 0.7 : 1;
}

// The words as a text block in the shape's place, for the text renderers.
export function asTextBlock(b: Block, text: TextProps): Block {
  return { ...b, type: 'text', h: b.h * wordsShare(b.props as ShapeProps), props: text };
}

// How new words in a shape start: centered, with Storyline's margins, in a
// color that shows on the fill. `behind` is what an unfilled shape sits on.
export function newShapeText(p: ShapeProps, html = '', behind?: string): TextProps {
  const under = p.noFill || p.fill === 'transparent' ? behind : p.fill;
  return {
    html, fontSize: 18, align: 'center', valign: 'center',
    ...(under && isDarkHex(under) ? { color: TEXT_ON_DARK } : {}),
    inset: { top: 5, right: 10, bottom: 5, left: 10 }
  };
}
