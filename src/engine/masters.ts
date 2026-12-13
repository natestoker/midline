import type { Block, Layer, Project, Slide } from '../schema/types';
import { resolveSymbols } from './symbols';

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

// Slide and feedback masters (symbols are masters too, listed on their own).
export function masterSlides(project: Project): Slide[] {
  return project.slides.filter((s) => s.master && s.masterKind !== 'symbol');
}

// Feedback masters.
//
// A master flagged `masterKind: 'feedback'` is the shared design of feedback
// layers (Correct, Incorrect, Try again): a panel, a button, a logo. A LAYER
// points at one with `masterId` and shows the master's base-layer objects
// under its own. A slide can't use one as its slide master.
//
// On a feedback master a text box named "Feedback text" only marks where
// each layer's own words go. It is never copied onto a layer.
export const FEEDBACK_SLOT_NAME = 'Feedback text';

export function isFeedbackMaster(slide: Slide | undefined): boolean {
  return !!slide?.master && slide.masterKind === 'feedback';
}

export function slideMasters(project: Project): Slide[] {
  return project.slides.filter((s) => s.master && !s.masterKind);
}

export function feedbackMasters(project: Project): Slide[] {
  return project.slides.filter(isFeedbackMaster);
}

export function feedbackMasterOf(project: Project, layer: Layer | undefined): Slide | undefined {
  if (!layer?.masterId) return undefined;
  const m = project.slides.find((s) => s.id === layer.masterId);
  return isFeedbackMaster(m) ? m : undefined;
}

const isSlot = (b: Block) => b.type === 'text' && (b.name ?? '').trim().toLowerCase() === FEEDBACK_SLOT_NAME.toLowerCase();

// The master's objects a layer shows (everything but the text marker).
export function feedbackBlocksFor(master: Slide): Block[] {
  return (master.layers[0]?.blocks ?? []).filter((b) => !isSlot(b));
}

// Where a layer's own text goes on this master, when it marks a place.
export function feedbackSlot(master: Slide): Block | undefined {
  return (master.layers[0]?.blocks ?? []).find(isSlot);
}

export function masterOf(project: Project, slide: Slide | undefined): Slide | undefined {
  if (!slide || slide.master || !slide.masterId) return undefined;
  const m = project.slides.find((s) => s.id === slide.masterId);
  return m?.master && !m.masterKind ? m : undefined;
}

// The slides that use a master: as their slide master, or on a layer.
export function masterUsers(project: Project, masterId: string): Slide[] {
  return project.slides.filter((s) => !s.master && (s.masterId === masterId || s.layers.some((l) => l.masterId === masterId)));
}

export function masterUseCount(project: Project, masterId: string): number {
  return masterUsers(project, masterId).length;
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

const composed = new WeakMap<Slide, { deps: Slide[]; out: Slide }>();

// A layer with its feedback master folded in. The master's own base layer
// becomes this layer, so "hide layer: base layer" on the master closes
// whichever feedback layer shows it.
function composeFeedback(master: Slide, layer: Layer): { layer: Layer; triggers: Slide['triggers'] } {
  const ids = collectIds(master);
  const baseId = master.layers[0]?.id;
  const own = (v: unknown): unknown => {
    if (typeof v === 'string') return v === baseId ? layer.id : ids.has(v) ? masterCopyId(v, layer.id) : v;
    if (Array.isArray(v)) return v.map(own);
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v as object)) out[k] = own((v as Record<string, unknown>)[k]);
      return out;
    }
    return v;
  };
  const blocks = own(feedbackBlocksFor(master)) as Block[];
  const kept = new Set<string>();
  const walk = (list: Block[]) => { for (const b of list) { kept.add(b.id); if (b.type === 'group') walk((b.props as { blocks?: Block[] }).blocks ?? []); } };
  walk(blocks);
  // Only the master's triggers that belong to objects the layer shows.
  const triggers = (own(master.triggers) as Slide['triggers'])
    .filter((t) => t.sourceBlockId && kept.has(t.sourceBlockId))
    .map((t) => ({ ...t, id: masterCopyId(t.id, layer.id) }));
  const { masterId: _gone, ...plain } = layer;
  return { layer: { ...plain, blocks: [...blocks, ...layer.blocks] } as Layer, triggers };
}

// One slide with its master folded in: master objects under the slide's own
// on the base layer, the master's other layers after the slide's, the
// master's triggers after the slide's, and the master's background when the
// slide has none. Returns the slide itself when it has no master.
export function composeSlide(project: Project, slide: Slide): Slide {
  if (slide.master) return slide;
  const master = masterOf(project, slide);
  const fb = slide.layers.map((l, i) => (i > 0 ? feedbackMasterOf(project, l) : undefined));
  const deps = [master, ...fb].filter((m): m is Slide => !!m);
  if (!deps.length) return slide;
  const hit = composed.get(slide);
  if (hit && hit.deps.length === deps.length && hit.deps.every((d, i) => d === deps[i])) return hit.out;

  // Feedback masters first, layer by layer.
  let layers = slide.layers;
  let triggers = slide.triggers;
  if (fb.some(Boolean)) {
    const extra: Slide['triggers'] = [];
    layers = slide.layers.map((l, i) => {
      const m = fb[i];
      if (!m) return l;
      const c = composeFeedback(m, l);
      extra.push(...c.triggers);
      return c.layer;
    });
    triggers = [...slide.triggers, ...extra];
  }
  let out: Slide = { ...slide, layers, triggers };

  if (master) {
    const ids = collectIds(master);
    const mLayers = remap(master.layers, ids, slide.id) as Layer[];
    const mTriggers = remap(master.triggers, ids, slide.id).map((t) => ({ ...t, id: masterCopyId(t.id, slide.id) }));
    const [base, ...rest] = layers;
    const [mBase, ...mRest] = mLayers;
    out = {
      ...out,
      layers: [
        { ...base, blocks: [...(mBase?.blocks ?? []), ...base.blocks] },
        ...rest,
        ...mRest
      ],
      triggers: [...triggers, ...mTriggers],
      background: slide.background ?? master.background
    };
  }
  delete out.masterId;
  composed.set(slide, { deps, out });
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
export function resolveMasters(authored: Project): Project {
  // Symbol copies become plain objects first, so a copy on a master is
  // folded into each slide like the master's other objects.
  const project = resolveSymbols(authored);
  if (!project.slides.some((s) => s.master || s.masterId || s.layers.some((l) => l.masterId))) return project;
  const hit = resolved.get(project);
  if (hit) return hit;
  const out: Project = {
    ...project,
    slides: project.slides.filter((s) => !s.master).map((s) => {
      const c = composeSlide(project, s);
      if (c !== s) return c;
      // A pointer at a master that is gone is dropped.
      const stale = s.layers.some((l) => l.masterId);
      if (!s.masterId && !stale) return s;
      const { masterId: _gone, ...plain } = s;
      return (stale ? { ...plain, layers: s.layers.map((l) => { if (!l.masterId) return l; const { masterId: _m, ...rest } = l; return rest as Layer; }) } : plain) as Slide;
    })
  };
  // A course that is nothing but masters still needs one slide to stand on.
  if (!out.slides.length) out.slides = project.slides.map((s) => ({ ...s, master: undefined }));
  resolved.set(project, out);
  resolved.set(out, out);
  return out;
}
