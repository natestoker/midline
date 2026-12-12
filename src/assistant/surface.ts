import type { Block, Model3dProps, Project, Slide } from '../schema/types';
import { lookOf } from '../blocks/model3d/shared';
import type { MidlineThreeEngine, SurfaceSpot, Vec3 } from '../three/engineApi';

// The assistant cannot see a 3D model, so where it puts a hotspot is a guess.
// These run between its tool calls, in the editor, where the 3D engine is:
// they put marked hotspots on the model's surface, aim views that face a
// hotspot so the model does not block them, and measure how far hotspots
// sit off the surface, so the assistant can tell and fix it. All of it is
// one undo step with the tool call that asked for it.

// Further off the surface than this (model units; the model fits a ball of
// radius 1) and a hotspot is said to float.
export const FLOAT_GAP = 0.02;

const walk = (blocks: Block[]): Block[] => blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));
const modelsOf = (slides: Slide[]) => slides.flatMap((s) => s.layers.flatMap((l) => walk(l.blocks))).filter((b) => b.type === 'model3d' && (b.props as Model3dProps).src);
const same = (a: Vec3 | undefined, b: Vec3) => !!a && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.002;
const name = (b: Block) => b.name || '3D model';
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

type Engine = Pick<MidlineThreeEngine, 'surfaceSpots'>;

// Puts every hotspot marked snap on its model's surface and aims every
// view marked aim. Changes the project in place; returns lines for the
// assistant. Without the engine (a unit test, an old engine) the marks stay
// for the editor canvas to deal with.
export async function settleModels(project: Project, engine: Engine | null): Promise<string[]> {
  if (!engine?.surfaceSpots) return [];
  const lines: string[] = [];
  for (const block of modelsOf(project.slides)) {
    const p = block.props as Model3dProps;
    const todo = p.hotspots.filter((h) => h.snap);
    const aimed = p.views.filter((v) => v.aim);
    if (!todo.length && !aimed.length) continue;
    const spots = await engine.surfaceSpots(lookOf(p), todo.map((h) => h.position));
    const moved: string[] = [];
    todo.forEach((h, i) => {
      const s = spots[i];
      delete h.snap;
      if (!s) return;
      const was = h.position;
      if (s.gap >= 0.005) {
        h.position = s.position;
        moved.push(`"${h.title}" (${f2(s.gap)} off)`);
      }
      // Views that looked at the old place follow the hotspot.
      for (const v of p.views) {
        if (v.aim === h.id || same(v.target, was)) { v.target = [...h.position]; v.aim = h.id; }
      }
    });
    if (todo.length) {
      lines.push(moved.length
        ? `Moved onto the surface of ${name(block)}: ${moved.join(', ')}. ${todo.length - moved.length ? `${todo.length - moved.length} more were on it already.` : ''}`.trim()
        : `The ${todo.length === 1 ? 'hotspot was' : `${todo.length} hotspots were`} already on the surface of ${name(block)}.`);
    }
    // A clear angle for each view that faces a hotspot, at its own zoom.
    const views = p.views.filter((v) => v.aim);
    for (const v of views) {
      const h = p.hotspots.find((x) => x.id === v.aim);
      delete v.aim;
      if (!h) continue;
      const [s] = await engine.surfaceSpots(lookOf(p), [h.position], v.zoom);
      v.target = [...h.position];
      if (s) { v.yaw = s.aim.yaw; v.pitch = s.aim.pitch; }
    }
    if (views.length) lines.push(`${views.length === 1 ? `The view "${views[0].name}" looks` : `${views.length} views look`} at ${views.length === 1 ? 'its hotspot' : 'their hotspots'} from an angle the model does not block.`);
  }
  return lines;
}

// How far each hotspot on these slides sits from its model's surface, as a
// line for the assistant. Empty when there are no models with hotspots.
export async function surfaceReport(slides: Slide[], engine: Engine | null): Promise<string> {
  if (!engine?.surfaceSpots) return '';
  const out: string[] = [];
  for (const block of modelsOf(slides)) {
    const p = block.props as Model3dProps;
    if (!p.hotspots.length) continue;
    let spots: (SurfaceSpot | null)[];
    try { spots = await engine.surfaceSpots(lookOf(p), p.hotspots.map((h) => h.position)); } catch { continue; }
    const off = p.hotspots.filter((_, i) => (spots[i]?.gap ?? 0) > FLOAT_GAP);
    out.push(off.length
      ? `${name(block)} (${block.id}): ${off.length} of ${p.hotspots.length} hotspots float off the model: ${off.map((h) => `${h.id} "${h.title}" ${f2(spots[p.hotspots.indexOf(h)]!.gap)} off`).join(', ')}. put_hotspots_on_model fixes them.`
      : `${name(block)} (${block.id}): all ${p.hotspots.length} hotspots are on the model's surface.`);
  }
  return out.length ? `Measured on the 3D model${out.length > 1 ? 's' : ''} (distances in model units; the model fits a ball of radius 1): ${out.join(' ')}` : '';
}
