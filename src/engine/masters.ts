import type { Block, Layer, Project, Slide } from '../schema/types';

// Slide masters.
//
// A master is a slide flagged `master: true`. It is kept in project.slides
// (always after the real slides, see keepMastersLast) so the editor can open
// and edit it like any other slide. A real slide points at one with
// `masterId` and then shows the master's objects under its own.
//
// The player, the checks, Test course and the exporters never see masters:
// they work on resolveMasters(project), where each slide already carries a
// private copy of its master's objects and the master slides are gone.

export function isMaster(slide: Slide | undefined): boolean {
  return !!slide?.master;
}

// The slides a learner can reach (everything except masters).
export function realSlides(project: Project): Slide[] {
  return project.slides.some((s) => s.master) ? project.slides.filter((s) => !s.master) : project.slides;
}

export function masterSlides(project: Project): Slide[] {
  return project.slides.filter((s) => s.master);
}

export function masterOf(project: Project, slide: Slide | undefined): Slide | undefined {
  if (!slide || slide.master || !slide.masterId) return undefined;
  const m = project.slides.find((s) => s.id === slide.masterId);
  return m?.master ? m : undefined;
}

export function masterUseCount(project: Project, masterId: string): number {
  let n = 0;
  for (const s of project.slides) if (!s.master && s.masterId === masterId) n++;
  return n;
}

// Stable partition: real slides first, masters last. Slide numbers are slide
// indexes all over the app, so masters must never sit between real slides.
export function keepMastersLast(project: Project): void {
  let seenMaster = false;
  let ok = true;
  for (const s of project.slides) {
    if (s.master) seenMaster = true;
    else if (seenMaster) { ok = false; break; }
  }
  if (ok) return;
  project.slides = [...project.slides.filter((s) => !s.master), ...project.slides.filter((s) => s.master)];
}

// The id a master's object or layer gets on one slide. Each slide needs its
// own copy (its own state, visibility and answers), so the slide id is part
// of it.
export function masterCopyId(id: string, slideId: string): string {
  return `${id}@${slideId}`;
}

function collectIds(master: Slide): Set<string> {
  const ids = new Set<string>();
  const walk = (blocks: Block[]) => {
    for (const b of blocks) {
      ids.add(b.id);
      const kids = b.type === 'group' ? (b.props as { blocks?: Block[] }).blocks : undefined;
      if (Array.isArray(kids)) walk(kids);
    }
  };
  for (const l of master.layers) { ids.add(l.id); walk(l.blocks); }
  return ids;
}

// Deep copy with every string that is exactly one of the master's own ids
// swapped for the slide's copy of it. Ids are generated and unique, so an
// exact match is a reference (a trigger's blockId, a group's child, a state
// condition), never learner text.
function remap<T>(value: T, ids: Set<string>, slideId: string): T {
  if (typeof value === 'string') return (ids.has(value) ? masterCopyId(value, slideId) : value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => remap(v, ids, slideId)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as object)) out[k] = remap((value as Record<string, unknown>)[k], ids, slideId);
    return out as T;
  }
  return value;
}

const composed = new WeakMap<Slide, { master: Slide; out: Slide }>();

// One slide with its master folded in: master objects under the slide's own
// on the base layer, the master's other layers after the slide's, the
// master's triggers after the slide's, and the master's background when the
// slide has none. Returns the slide itself when it has no master.
export function composeSlide(project: Project, slide: Slide): Slide {
  const master = masterOf(project, slide);
  if (!master) return slide;
  const hit = composed.get(slide);
  if (hit && hit.master === master) return hit.out;
  const ids = collectIds(master);
  const mLayers = remap(master.layers, ids, slide.id) as Layer[];
  const mTriggers = remap(master.triggers, ids, slide.id).map((t) => ({ ...t, id: masterCopyId(t.id, slide.id) }));
  const [base, ...rest] = slide.layers;
  const [mBase, ...mRest] = mLayers;
  const out: Slide = {
    ...slide,
    layers: [
      { ...base, blocks: [...(mBase?.blocks ?? []), ...base.blocks] },
      ...rest,
      ...mRest
    ],
    triggers: [...slide.triggers, ...mTriggers],
    background: slide.background ?? master.background
  };
  delete out.masterId;
  composed.set(slide, { master, out });
  return out;
}

// The ids of the objects a slide gets from its master (as they are on the
// master). The editor draws these but does not let the author select them.
export function masterBlocksFor(project: Project, slide: Slide): Block[] {
  return masterOf(project, slide)?.layers[0]?.blocks ?? [];
}

const resolved = new WeakMap<Project, Project>();

// The course as it plays: masters folded into the slides that use them and
// removed from the slide list. A project without masters comes back as is.
export function resolveMasters(project: Project): Project {
  if (!project.slides.some((s) => s.master || s.masterId)) return project;
  const hit = resolved.get(project);
  if (hit) return hit;
  const out: Project = {
    ...project,
    slides: project.slides.filter((s) => !s.master).map((s) => {
      const c = composeSlide(project, s);
      if (c !== s) return c;
      if (!s.masterId) return s;
      const { masterId: _gone, ...plain } = s;
      return plain as Slide;
    })
  };
  // A course that is nothing but masters still needs one slide to stand on.
  if (!out.slides.length) out.slides = project.slides.map((s) => ({ ...s, master: undefined }));
  resolved.set(project, out);
  resolved.set(out, out);
  return out;
}
