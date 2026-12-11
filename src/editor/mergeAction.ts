// Runs Merge shapes on the selection, as one undo step.
import { selectedIds, useProjectStore } from '../state/projectStore';
import { uid } from '../schema/factory';
import type { Block, ShapeProps } from '../schema/types';
import { mergeProblem, mergeShapes, type MergeOp } from './mergeShapes';

// The selected shapes, back to front, when they can be merged; or why not.
export function mergeTargets(): { blocks: Block[]; layerId: string } | { error: string } {
  const st = useProjectStore.getState();
  const ids = new Set(selectedIds(st.selection));
  const slide = st.project.slides.find((s) => s.id === st.selection.slideId);
  if (!slide || ids.size < 2) return { error: 'Select two or more shapes to merge.' };
  const layer = slide.layers.find((l) => l.blocks.some((b) => ids.has(b.id)));
  const blocks = layer ? layer.blocks.filter((b) => ids.has(b.id)) : [];
  if (!layer || blocks.length !== ids.size) return { error: 'Shapes inside a group or on different layers cannot be merged. Ungroup them or put them on one layer first.' };
  const problem = mergeProblem(blocks);
  return problem ? { error: problem } : { blocks, layerId: layer.id };
}

// Returns a message when nothing was merged, or null when it worked.
export function mergeSelected(op: MergeOp): string | null {
  const target = mergeTargets();
  if ('error' in target) return target.error;
  const res = mergeShapes(target.blocks, op);
  if (!res.ok) return res.error;
  const st = useProjectStore.getState();
  const slideId = st.selection.slideId;
  const base = target.blocks[0];
  const gone = new Set(target.blocks.map((b) => b.id));
  const madeIds: string[] = [];
  st.mutate((p) => {
    const layer = p.slides.find((s) => s.id === slideId)?.layers.find((l) => l.id === target.layerId);
    const from = layer?.blocks.find((b) => b.id === base.id);
    if (!layer || !from) return;
    const made = res.shapes.map((shape, i) => {
      const nb = structuredClone(JSON.parse(JSON.stringify(from))) as Block;
      nb.id = i === 0 ? from.id : uid('blk');
      if (i > 0) nb.name = `${from.name || 'Shape'} ${i + 1}`;
      nb.x = shape.x; nb.y = shape.y; nb.w = shape.w; nb.h = shape.h;
      nb.rotation = undefined;
      const sp = nb.props as ShapeProps;
      // A plain kind, so nothing but the outlines decides how it is drawn
      // or saved.
      sp.kind = 'rectangle';
      sp.nodes = shape.nodes;
      sp.rings = shape.rings.length ? shape.rings : undefined;
      sp.points = undefined;
      sp.smooth = undefined;
      sp.tail = undefined;
      madeIds.push(nb.id);
      return nb;
    });
    layer.blocks = layer.blocks.flatMap((b) => (b.id === base.id ? made : gone.has(b.id) ? [] : [b]));
  });
  if (madeIds.length) st.select({ blockId: madeIds[0], blockIds: madeIds.length > 1 ? madeIds : [] });
  return null;
}
