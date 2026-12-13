import type { Block, Model3dProps, Project, Slide } from '../schema/types';
import { hasPosition, lookOf } from '../blocks/model3d/shared';
import type { MidlineThreeEngine, ModelPart, SurfaceSpot, Vec3 } from '../three/engineApi';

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

type Engine = Pick<MidlineThreeEngine, 'surfaceSpots' | 'modelParts'>;

// As the engine compares part names: no case, spaces, underscores or dashes.
const partKey = (n: string) => n.toLowerCase().replace(/[\s_.-]+/g, '');
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const vec = (v: Vec3) => v.map(f2).join(', ');
// Part names come from inside the model file, which may be anyone's: only
// letters, digits, spaces, dots, dashes and underscores reach the AI, at
// most 48 characters, so a name cannot pose as Midline's own words.
export const safePartName = (n: string) => n.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 48);
// Most parts listed for the assistant; the rest are the smallest.
const MAX_PARTS = 30;

async function partsOf(p: Model3dProps, engine: Engine): Promise<(ModelPart & { label: string })[]> {
  if (!engine.modelParts) return [];
  try {
    return (await engine.modelParts(lookOf(p))).map((x) => ({ ...x, label: safePartName(x.name) })).filter((x) => x.label);
  } catch { return []; }
}

// Puts every hotspot marked snap on its model's surface and aims every
// view marked aim. Changes the project in place; returns lines for the
// assistant. Without the engine (a unit test, an old engine) the marks stay
// for the editor canvas to deal with.
export async function settleModels(project: Project, engine: Engine | null): Promise<string[]> {
  if (!engine?.surfaceSpots) return [];
  const lines: string[] = [];
  for (const block of modelsOf(project.slides)) {
    const p = block.props as Model3dProps;
    // A part without a place starts at the centre; one with neither is
    // left for the assistant to give a place (get_slide says which).
    for (const h of p.hotspots) if (h.part && !hasPosition(h)) h.position = [0, 0, 0];
    const todo = p.hotspots.filter((h) => (h.snap || h.part) && hasPosition(h));
    const aimed = p.views.filter((v) => v.aim);
    if (!todo.length && !aimed.length) continue;
    // Hotspots that name a part go on that part: from their position when
    // it is near the part, else from the part's own outward spot.
    const parts = todo.some((h) => h.part) ? await partsOf(p, engine) : [];
    const unknown: string[] = [];
    const onPart: (string | undefined)[] = todo.map((h) => {
      if (!h.part) return undefined;
      const part = parts.find((x) => partKey(x.label) === partKey(h.part!) || partKey(x.name) === partKey(h.part!));
      if (!part) { unknown.push(`"${h.title}" (${safePartName(h.part!)})`); return undefined; }
      const centred = h.position.every((n) => n === 0);
      if (centred || dist(h.position, part.centre) > part.size * 1.5 + 0.05) h.position = [...part.spot];
      return part.name;
    });
    const was0 = todo.map((h) => h.position);
    const spots = await engine.surfaceSpots(lookOf(p), todo.map((h) => h.position), undefined, onPart);
    const moved: string[] = [];
    const placed: string[] = [];
    todo.forEach((h, i) => {
      const s = spots[i];
      delete h.snap;
      delete h.part;
      if (!s) return;
      const was = was0[i];
      if (onPart[i]) {
        h.position = s.position;
        placed.push(`"${h.title}" on ${safePartName(onPart[i]!)}`);
      } else if (s.gap >= 0.005) {
        h.position = s.position;
        moved.push(`"${h.title}" (${f2(s.gap)} off)`);
      }
      // Views that looked at the old place follow the hotspot.
      for (const v of p.views) {
        if (v.aim === h.id || same(v.target, was)) { v.target = [...h.position]; v.aim = h.id; }
      }
    });
    if (placed.length) lines.push(`Put on their parts of ${name(block)}: ${placed.join(', ')}.`);
    if (unknown.length) lines.push(`${name(block)} has no part named ${unknown.join(', ')}; ${parts.length ? `its parts are ${parts.slice(0, MAX_PARTS).map((x) => x.label).join(', ')}` : 'it names no parts'}. Those went to the nearest point of the surface instead.`);
    if (todo.length > placed.length) {
      lines.push(moved.length
        ? `Moved onto the surface of ${name(block)}: ${moved.join(', ')}. ${todo.length - moved.length ? `${todo.length - moved.length} more were on it already.` : ''}`.trim()
        : `The ${todo.length - placed.length === 1 ? 'hotspot was' : `${todo.length - placed.length} hotspots were`} already on the surface of ${name(block)}.`);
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
    const lost = p.hotspots.filter((h) => !hasPosition(h));
    const placed = p.hotspots.filter((h) => hasPosition(h));
    const lostLine = lost.length ? ` ${lost.length} of ${p.hotspots.length} hotspots have no place on the model, so they are not shown: ${lost.map((h) => `${h.id} "${h.title}"`).join(', ')}. Give each one part: "<part name>" or position: [x, y, z] with update_block.` : '';
    if (!placed.length) { out.push(`${name(block)} (${block.id}):${lostLine}`); continue; }
    let spots: (SurfaceSpot | null)[];
    try { spots = await engine.surfaceSpots(lookOf(p), placed.map((h) => h.position)); } catch { continue; }
    const off = placed.filter((_, i) => (spots[i]?.gap ?? 0) > FLOAT_GAP);
    out.push((off.length
      ? `${name(block)} (${block.id}): ${off.length} of ${p.hotspots.length} hotspots float off the model: ${off.map((h) => `${h.id} "${h.title}" ${f2(spots[placed.indexOf(h)]!.gap)} off`).join(', ')}. put_hotspots_on_model fixes them.`
      : `${name(block)} (${block.id}): ${lost.length ? `the other ${placed.length}` : `all ${placed.length}`} hotspots are on the model's surface.`) + lostLine);
  }
  return out.length ? `Measured on the 3D model${out.length > 1 ? 's' : ''} (distances in model units; the model fits a ball of radius 1): ${out.join(' ')}` : '';
}

// The named parts of each 3D model on these slides, as a line for the
// assistant, so it can put hotspots on parts rather than guess positions.
// Empty when no model names its parts.
export async function partsReport(slides: Slide[], engine: Engine | null): Promise<string> {
  if (!engine?.modelParts) return '';
  const out: string[] = [];
  for (const block of modelsOf(slides)) {
    const parts = await partsOf(block.props as Model3dProps, engine);
    if (!parts.length) continue;
    const shown = parts.slice(0, MAX_PARTS);
    out.push(`${name(block)} (${block.id}) has ${parts.length} named parts${parts.length > shown.length ? ` (the ${shown.length} biggest)` : ''}: ${shown.map((x) => `${x.label} (centre ${vec(x.centre)}; size ${f2(x.size)})`).join('; ')}.`);
  }
  return out.length ? `Named parts, in model space (the model fits a ball of radius 1; +y up, +z towards the start view). Give a hotspot part: "<name>" to put it on that part: ${out.join(' ')}` : '';
}
