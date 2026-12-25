// Text that comes in one paragraph at a time (Storyline's "By Paragraph").
// BlockTiming.paragraphs holds when each paragraph with words starts, in
// seconds after the object does, so moving the object moves them all.
// Everything here is a pure function of the clock, so seeking either way
// shows the right paragraphs.
import type { Block, BlockTiming } from '../schema/types';
import { entranceStyle } from '../engine/timeline';
import { textPropsOf } from './shapeText';

// When each paragraph starts, or null when the text comes in as one.
export function paragraphStarts(b: Block): number[] | null {
  const t = b.timing;
  return t?.paragraphs?.length && t.animIn && t.animIn.type !== 'none' && textPropsOf(b) ? t.paragraphs : null;
}
// A paragraph added after the list was made comes in with the last one.
export const startOfParagraph = (starts: number[], i: number): number => starts[Math.min(i, starts.length - 1)] ?? 0;

// The timing the object itself plays. A text box brings its words in by
// paragraph and has nothing else to bring in; a shape still comes in first.
export function ownTiming(b: Block): BlockTiming | undefined {
  if (!paragraphStarts(b)) return b.timing;
  const p = b.props as { noFill?: boolean; borderWidth?: number };
  const unseen = b.type === 'text' || (!!p.noFill && !(p.borderWidth ?? 0));
  return unseen ? { ...b.timing!, animIn: undefined, animInStack: undefined } : b.timing;
}

const BLOCK_TAGS = /^(P|LI|H[1-6]|DIV|BLOCKQUOTE|UL|OL)$/;
const isBlock = (n: Node) => BLOCK_TAGS.test((n as Element).tagName ?? '');
const hasWords = (n: Node) => (n.textContent ?? '').replace(/[\s\u200B]/g, '') !== '' || !!(n as Element).querySelector?.('img, math, svg') || /^(IMG|MATH|SVG)$/i.test((n as Element).tagName ?? '');

// The paragraphs with words, in reading order. Words that sit beside a block
// (a list item with a list inside it) are wrapped, to move on their own.
export function paragraphElements(root: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  const visit = (el: HTMLElement) => {
    const nodes = Array.from(el.childNodes);
    if (!nodes.some(isBlock)) { if (hasWords(el)) out.push(el); return; }
    let run: Node[] = [];
    const flush = () => {
      if (run.some(hasWords)) {
        const wrap = el.ownerDocument.createElement('div');
        run[0].parentNode!.insertBefore(wrap, run[0]);
        run.forEach((n) => wrap.appendChild(n));
        out.push(wrap);
      }
      run = [];
    };
    for (const n of nodes) { if (isBlock(n)) { flush(); visit(n as HTMLElement); } else run.push(n); }
    flush();
  };
  visit(root);
  return out;
}

export function paragraphWords(html: string): string[] {
  const root = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body.firstElementChild as HTMLElement;
  return paragraphElements(root).map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim());
}

const MOVED = ['opacity', 'transform', 'filter', 'clipPath', 'visibility'] as const;
// Shows the paragraphs as they are at `t` (null: all of them, at rest).
export function showParagraphs(els: HTMLElement[], b: Block, t: number | null, reduced = false): void {
  const starts = t === null ? null : paragraphStarts(b);
  els.forEach((el, i) => {
    const style = starts ? entranceStyle(b.timing!, t! - (b.timing!.start ?? 0) - startOfParagraph(starts, i), reduced) : {};
    for (const k of MOVED) el.style[k] = String(style[k] ?? '');
  });
}
