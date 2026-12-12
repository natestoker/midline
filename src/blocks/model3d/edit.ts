// Editor helpers for 3D model hotspots: the triggers a hotspot runs when it
// is clicked (onClick on the model block with Trigger.hotspotId), adding an
// action to them, and deleting a hotspot together with its triggers.
import type { Action, Block, ButtonProps, Model3dProps, Project, Slide, Trigger } from '../../schema/types';
import { createBlock, uid } from '../../schema/factory';
import { useProjectStore, walkBlocks } from '../../state/projectStore';

export function slideOfBlock(project: Project, blockId: string): Slide | undefined {
  return project.slides.find((s) => s.layers.some((l) => walkBlocks(l.blocks).some((b) => b.id === blockId)));
}

function blockIn(slide: Slide, blockId: string): Block | undefined {
  for (const l of slide.layers) for (const b of walkBlocks(l.blocks)) if (b.id === blockId) return b;
  return undefined;
}

export function hotspotTriggers(slide: Slide | undefined, blockId: string, hotspotId: string): Trigger[] {
  return slide?.triggers.filter((t) => t.event === 'onClick' && t.sourceBlockId === blockId && t.hotspotId === hotspotId) ?? [];
}

// Adds the action to the hotspot's first trigger, or to a new one. Returns
// the trigger's id.
export function addHotspotAction(blockId: string, hotspotId: string, action: Action): string {
  let id = '';
  useProjectStore.getState().mutate((p) => {
    const slide = slideOfBlock(p, blockId);
    if (!slide) return;
    const t = hotspotTriggers(slide, blockId, hotspotId)[0];
    if (t) { t.actions.push(action); id = t.id; return; }
    id = uid('t');
    slide.triggers.push({ id, event: 'onClick', sourceBlockId: blockId, hotspotId, conditions: [], actions: [action] });
  });
  return id;
}

export function removeHotspotAction(blockId: string, triggerId: string, index: number) {
  useProjectStore.getState().mutate((p) => {
    const slide = slideOfBlock(p, blockId);
    const t = slide?.triggers.find((x) => x.id === triggerId);
    if (!slide || !t) return;
    t.actions.splice(index, 1);
    // A hotspot trigger left with nothing to do goes too.
    if (!t.actions.length) slide.triggers.splice(slide.triggers.indexOf(t), 1);
  });
}

export function deleteHotspot(blockId: string, hotspotId: string): boolean {
  let done = false;
  useProjectStore.getState().mutate((p) => {
    const slide = slideOfBlock(p, blockId);
    const b = slide && blockIn(slide, blockId);
    if (!slide || !b || b.type !== 'model3d') return;
    const props = b.props as Model3dProps;
    const i = props.hotspots.findIndex((h) => h.id === hotspotId);
    if (i < 0) return;
    props.hotspots.splice(i, 1);
    slide.triggers = slide.triggers.filter((t) => !(t.sourceBlockId === blockId && t.hotspotId === hotspotId));
    done = true;
  });
  return done;
}

// "Make a button" beside a saved view: a button named after the view, on the
// model's own layer, just below the model (or above it when there is no room),
// whose click moves the camera to that view. Returns the new button's id.
export function addViewButton(blockId: string, viewId: string): string | null {
  let id: string | null = null;
  const store = useProjectStore.getState();
  store.mutate((p) => {
    const slide = slideOfBlock(p, blockId);
    if (!slide) return;
    const layer = slide.layers.find((l) => walkBlocks(l.blocks).some((b) => b.id === blockId));
    const model = blockIn(slide, blockId);
    if (!layer || !model || model.type !== 'model3d') return;
    const view = (model.props as Model3dProps).views.find((v) => v.id === viewId);
    if (!view) return;
    const btn = createBlock('button', 0, 0);
    (btn.props as ButtonProps).label = view.name;
    if (p.theme?.accent) (btn.props as ButtonProps).fill = p.theme.accent;
    btn.name = `${view.name} button`;
    // Buttons already made for this model's views sit side by side.
    const made = slide.triggers.filter((t) => t.event === 'onClick' && t.actions.some((a) => a.type === 'model3d' && a.blockId === blockId && a.op === 'goToView')).length;
    const gap = 12;
    const below = model.y + model.h + gap;
    btn.x = Math.max(0, Math.min(slide.width - btn.w, model.x + made * (btn.w + gap)));
    btn.y = below + btn.h <= slide.height ? below : Math.max(0, model.y - btn.h - gap);
    layer.blocks.push(btn);
    slide.triggers.push({ id: uid('t'), event: 'onClick', sourceBlockId: btn.id, conditions: [], actions: [{ type: 'model3d', blockId, op: 'goToView', viewId }] });
    id = btn.id;
  });
  if (id) store.select({ blockId: id, blockIds: [] });
  return id;
}
