// Custom focus order (Storyline's Focus Order): the order Tab and screen
// readers move through a slide's objects. Slide.focusOrder lists top-level
// block ids; it applies within each layer, and blocks it does not name
// (added later) keep their stacking order after the named ones.
import type { Block } from '../schema/types';

export function focusSorted(blocks: Block[], order: string[] | undefined): Block[] {
  if (!order?.length) return blocks;
  const at = new Map(order.map((id, i) => [id, i]));
  return blocks
    .map((b, i) => ({ b, i, k: at.get(b.id) }))
    .sort((x, y) => (x.k ?? order.length + x.i) - (y.k ?? order.length + y.i))
    .map((x) => x.b);
}
