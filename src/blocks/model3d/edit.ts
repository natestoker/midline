// Editor helpers for 3D model hotspots: the triggers a hotspot runs when it
// is clicked (onClick on the model block with Trigger.hotspotId), adding an
// action to them, and deleting a hotspot together with its triggers.
import type { Action, Block, Model3dProps, Project, Slide, Trigger } from '../../schema/types';
import { uid } from '../../schema/factory';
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
