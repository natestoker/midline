import { carryBlock } from './languages';
import { textPropsOf } from '../shared/shapeText';
import type { Action, Block, GroupProps, Project, Slide, SymbolOverride, SymbolProps, Trigger } from '../schema/types';

// Symbols (Flash's symbols, Figma's components).
//
// A symbol is a slide flagged `master: true, masterKind: 'symbol'`. Like a
// slide master it sits after the real slides and opens in the editor like
// any slide, so it has states, triggers and timing for free. Its base-layer
// objects are the symbol; its triggers that belong to them come with them.
//
// A copy is a block of type 'symbol' (SymbolProps) placed on any slide. The
// player, the checks, Test course and the exporters never see one:
// resolveSymbols (called by resolveMasters) turns every copy into a plain
// group whose objects and triggers carry ids of their own, so each copy has
// its own state, visibility and answers, and a trigger in the symbol acts on
// the objects of its own copy.

export const SYMBOL_DEPTH = 6;

export function isSymbolSlide(slide: Slide | undefined): boolean {
  return !!slide?.master && slide.masterKind === 'symbol';
}

export function symbolSlides(project: Project): Slide[] {
  return project.slides.filter(isSymbolSlide);
}

export function symbolOf(project: Project, block: Block | undefined): Slide | undefined {
  if (!block || block.type !== 'symbol') return undefined;
  const id = (block.props as SymbolProps).symbolId;
  const s = project.slides.find((x) => x.id === id);
  return isSymbolSlide(s) ? s : undefined;
}

// The id an object of the symbol gets in one copy.
export function symbolCopyId(instanceId: string, id: string): string {
  return `${instanceId}__${id}`;
}

const kidsOf = (b: Block): Block[] => (b.type === 'group' ? ((b.props as GroupProps).blocks ?? []) : []);

function deepBlocks(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => [b, ...deepBlocks(kidsOf(b))]);
}

// The box around the symbol's objects, in its slide's pixels.
export function symbolBounds(symbol: Slide): { x: number; y: number; w: number; h: number } {
  const bs = symbol.layers[0]?.blocks ?? [];
  if (!bs.length) return { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.min(...bs.map((b) => b.x));
  const y = Math.min(...bs.map((b) => b.y));
  const r = Math.max(...bs.map((b) => b.x + b.w));
  const btm = Math.max(...bs.map((b) => b.y + b.h));
  return { x, y, w: Math.max(1, r - x), h: Math.max(1, btm - y) };
}

// The objects of a symbol whose words a copy can change, in symbol order.
export const OVERRIDE_KEYS = ['html', 'label', 'text'] as const;
export function overridableObjects(symbol: Slide): { block: Block; key: typeof OVERRIDE_KEYS[number]; value: string }[] {
  const out: { block: Block; key: typeof OVERRIDE_KEYS[number]; value: string }[] = [];
  for (const b of deepBlocks(symbol.layers[0]?.blocks ?? [])) {
    if (b.type === 'symbol' || b.type === 'group') continue;
    const props = b.props as unknown as Record<string, unknown>;
    const key = OVERRIDE_KEYS.find((k) => typeof props[k] === 'string');
    if (key) out.push({ block: b, key, value: props[key] as string });
    else if (textPropsOf(b)) out.push({ block: b, key: 'html', value: textPropsOf(b)!.html });
  }
  return out;
}

// Every copy of a symbol in the course: on slides, masters and other symbols,
// at any depth of groups.
export function symbolInstances(project: Project, symbolId: string): { slide: Slide; block: Block }[] {
  const out: { slide: Slide; block: Block }[] = [];
  for (const slide of project.slides) {
    for (const l of slide.layers) {
      for (const b of deepBlocks(l.blocks)) {
        if (b.type === 'symbol' && (b.props as SymbolProps).symbolId === symbolId) out.push({ slide, block: b });
      }
    }
  }
  return out;
}

// Deep copy with each string that is exactly one of `ids` swapped by `to`.
// Ids are generated and unique, so an exact match is a reference (a
// trigger's blockId, a state condition), never learner text.
function remap<T>(value: T, ids: Set<string>, to: (id: string) => string): T {
  if (typeof value === 'string') return (ids.has(value) ? to(value) : value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => remap(v, ids, to)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as object)) out[k] = remap((value as Record<string, unknown>)[k], ids, to);
    return out as T;
  }
  return value;
}

function applyOverride(b: Block, o: SymbolOverride | undefined): Block {
  if (!o) return b;
  const props = { ...(b.props as unknown as Record<string, unknown>) };
  for (const k of OVERRIDE_KEYS) if (typeof o[k] === 'string' && typeof props[k] === 'string') props[k] = o[k];
  if (typeof o.html === 'string' && b.type === 'shape' && textPropsOf(b)) props.text = { ...textPropsOf(b), html: o.html };
  return { ...b, props: props as unknown as Block['props'] };
}

function scaleBlock(b: Block, sx: number, sy: number, dx: number, dy: number): Block {
  const out: Block = { ...b, x: (b.x - dx) * sx, y: (b.y - dy) * sy, w: b.w * sx, h: b.h * sy };
  if (b.type === 'group' && (sx !== 1 || sy !== 1)) {
    out.props = { ...(b.props as GroupProps), blocks: kidsOf(b).map((k) => scaleBlock(k, sx, sy, 0, 0)) } as Block['props'];
  }
  return out;
}

// The symbol's triggers a copy takes: the symbol's other layers do not come
// along, so triggers on them, and actions that show or hide them, are left.
function copyTriggers(symbol: Slide): Trigger[] {
  const layerIds = new Set(symbol.layers.map((l) => l.id));
  const otherIds = new Set(deepBlocks(symbol.layers.slice(1).flatMap((l) => l.blocks)).map((b) => b.id));
  const touchesLayer = (a: Action) => {
    const x = a as unknown as Record<string, unknown>;
    return (typeof x.layerId === 'string' && layerIds.has(x.layerId)) || (typeof x.blockId === 'string' && otherIds.has(x.blockId));
  };
  const out: Trigger[] = [];
  for (const t of symbol.triggers ?? []) {
    if (t.layerId && layerIds.has(t.layerId) && t.layerId !== symbol.layers[0]?.id) continue;
    if (t.sourceBlockId && otherIds.has(t.sourceBlockId)) continue;
    const actions = t.actions.filter((a) => !touchesLayer(a));
    if (t.actions.length && !actions.length) continue;
    out.push(actions.length === t.actions.length ? t : { ...t, actions });
  }
  return out;
}

export interface ExpandedCopy { group: Block; triggers: Trigger[] }

// One copy as plain objects: a group in the copy's place, holding the
// symbol's objects scaled to the copy's size, with this copy's words, and
// the triggers that go with them. Ids get the copy's id in front. Undefined
// when its symbol is gone.
export function expandInstance(project: Project, inst: Block, depth = 0, seen: string[] = []): ExpandedCopy | undefined {
  const symbol = symbolOf(project, inst);
  if (!symbol || depth > SYMBOL_DEPTH || seen.includes(symbol.id)) return undefined;
  const props = inst.props as SymbolProps;
  const box = symbolBounds(symbol);
  const sx = props.baseW > 0 ? inst.w / props.baseW : 1;
  const sy = props.baseH > 0 ? inst.h / props.baseH : 1;
  const own = symbol.layers[0]?.blocks ?? [];
  const ids = new Set(deepBlocks(own).map((b) => b.id));
  const to = (id: string) => symbolCopyId(inst.id, id);

  // Words first (keyed by the symbol's own ids), then size, then nested
  // copies, then ids.
  const withWords = (list: Block[]): Block[] => list.map((b) => {
    const o = applyOverride(b, props.overrides?.[b.id]);
    return o.type === 'group' ? { ...o, props: { ...(o.props as GroupProps), blocks: withWords(kidsOf(o)) } as Block['props'] } : o;
  });
  const extra: Trigger[] = [];
  const nested = (list: Block[]): Block[] => list.flatMap((b) => {
    if (b.type === 'symbol') {
      const inner = expandInstance(project, b, depth + 1, [...seen, symbol.id]);
      if (!inner) return [];
      extra.push(...inner.triggers);
      inner.group.id = b.id;
      return [inner.group];
    }
    return b.type === 'group' ? [{ ...b, props: { ...(b.props as GroupProps), blocks: nested(kidsOf(b)) } as Block['props'] }] : [b];
  });
  let children = nested(withWords(own).map((b) => scaleBlock(b, sx, sy, box.x, box.y)));
  // Nested copies brought their own objects; their ids join the ones to
  // rename so this copy's objects stay apart from another copy's.
  for (const b of deepBlocks(children)) ids.add(b.id);
  children = remap(children, ids, to);
  const triggers = remap([...copyTriggers(symbol), ...extra], ids, to).map((t) => ({ ...t, id: to(t.id) }));
  const { props: _p, ...rest } = inst;
  const group: Block = { ...rest, type: 'group', name: inst.name || symbol.name, props: { blocks: children } as Block['props'] };
  return { group, triggers };
}

function expandList(project: Project, list: Block[], triggers: Trigger[]): { list: Block[]; changed: boolean } {
  let changed = false;
  const out = list.flatMap((b) => {
    if (b.type === 'symbol') {
      changed = true;
      const e = expandInstance(project, b);
      if (!e) return [];
      triggers.push(...e.triggers);
      return [e.group];
    }
    if (b.type === 'group') {
      const inner = expandList(project, kidsOf(b), triggers);
      if (inner.changed) { changed = true; return [{ ...b, props: { ...(b.props as GroupProps), blocks: inner.list } as Block['props'] }]; }
    }
    return [b];
  });
  return { list: changed ? out : list, changed };
}

export function hasSymbols(project: Project): boolean {
  return project.slides.some((s) => isSymbolSlide(s) || s.layers.some((l) => deepBlocks(l.blocks).some((b) => b.type === 'symbol')));
}

const resolved = new WeakMap<Project, Project>();

// The course with every copy turned into plain objects. Symbol slides stay in
// the list (resolveMasters drops them with the other masters). A project
// without symbols comes back as is.
export function resolveSymbols(project: Project): Project {
  const hit = resolved.get(project);
  if (hit) return hit;
  if (!hasSymbols(project)) { resolved.set(project, project); return project; }
  const slides = project.slides.map((s) => {
    if (isSymbolSlide(s)) return s;
    const extra: Trigger[] = [];
    let changed = false;
    const layers = s.layers.map((l) => {
      const r = expandList(project, l.blocks, extra);
      if (!r.changed) return l;
      changed = true;
      return { ...l, blocks: r.list };
    });
    return changed ? { ...s, layers, triggers: [...s.triggers, ...extra] } : s;
  });
  const out: Project = { ...project, slides };
  resolved.set(project, out);
  resolved.set(out, out);
  return out;
}

// After the symbol changed size, each copy keeps its scale: its box grows or
// shrinks with the symbol. Runs on every edit (projectStore.mutate).
export function syncSymbolSizes(project: Project): void {
  if (!project.slides.some(isSymbolSlide)) return;
  const boxes = new Map<string, { w: number; h: number }>();
  for (const s of project.slides) if (isSymbolSlide(s)) boxes.set(s.id, symbolBounds(s));
  for (const s of project.slides) for (const l of s.layers) for (const b of deepBlocks(l.blocks)) {
    if (b.type !== 'symbol') continue;
    const p = b.props as SymbolProps;
    const box = boxes.get(p.symbolId);
    if (!box || (p.baseW === box.w && p.baseH === box.h)) continue;
    if (p.baseW > 0) b.w = Math.max(1, Math.round((b.w * box.w) / p.baseW));
    if (p.baseH > 0) b.h = Math.max(1, Math.round((b.h * box.h) / p.baseH));
    p.baseW = box.w;
    p.baseH = box.h;
  }
}

// Find a block's list (its layer or its group) so it can be replaced in place.
function findHome(project: Project, id: string): { slide: Slide; list: Block[]; index: number } | undefined {
  for (const slide of project.slides) {
    const look = (list: Block[]): { list: Block[]; index: number } | undefined => {
      const i = list.findIndex((b) => b.id === id);
      if (i >= 0) return { list, index: i };
      for (const b of list) { const r = b.type === 'group' ? look(kidsOf(b)) : undefined; if (r) return r; }
      return undefined;
    };
    for (const l of slide.layers) { const r = look(l.blocks); if (r) return { slide, ...r }; }
  }
  return undefined;
}

// Detach: the copy becomes plain objects of its own, no longer linked. Its
// symbol's triggers move onto its slide. A one-object symbol comes back as
// that object; more come back as a group. Works on a draft. Returns the ids
// of what took its place.
export function detachInstance(project: Project, instanceId: string, freshId: (prefix: string) => string): string[] {
  const home = findHome(project, instanceId);
  if (!home) return [];
  const inst = home.list[home.index];
  const e = expandInstance(project, inst);
  if (!e) { home.list.splice(home.index, 1); return []; }
  // Fresh ids for everything the copy made, so detaching twice never clashes.
  const made = new Set<string>([...deepBlocks(kidsOf(e.group)).map((b) => b.id), ...e.triggers.map((t) => t.id)]);
  const trigIds = new Set(e.triggers.map((t) => t.id));
  const fresh = new Map<string, string>();
  const to = (id: string) => { let v = fresh.get(id); if (!v) { v = freshId(trigIds.has(id) ? 'trg' : 'blk'); fresh.set(id, v); } return v; };
  const kids = remap(kidsOf(e.group), made, to);
  const triggers = remap(e.triggers, made, to);
  let put: Block[];
  if (kids.length === 1 && !inst.timing && !inst.rotation) {
    const only = kids[0];
    put = [{ ...only, x: inst.x + only.x, y: inst.y + only.y }];
    // Triggers on the copy as a whole now aim at that object.
    for (const s of project.slides) s.triggers = remap(s.triggers, new Set([inst.id]), () => only.id);
    triggers.splice(0, triggers.length, ...remap(triggers, new Set([inst.id]), () => only.id));
  } else {
    put = [{ ...e.group, props: { blocks: kids } as Block['props'] }];
  }
  home.list.splice(home.index, 1, ...put);
  home.slide.triggers = [...home.slide.triggers, ...triggers];
  return put.map((b) => b.id);
}

// Turn objects on a slide into a new symbol and put one copy in their place.
// The triggers that belong to them (clicks on them, state watches on them
// only) move into the symbol; the slide's other triggers that named one of
// them now name the copy. Works on a draft. Returns the new copy's id.
export function makeSymbol(project: Project, slideId: string, layerId: string, ids: string[], name: string, symbol: Slide, instanceId: string): string | undefined {
  const slide = project.slides.find((s) => s.id === slideId);
  const layer = slide?.layers.find((l) => l.id === layerId) ?? slide?.layers[0];
  if (!slide || !layer) return undefined;
  const pick = new Set(ids);
  const targets = layer.blocks.filter((b) => pick.has(b.id));
  if (!targets.length) return undefined;
  const moved = new Set(deepBlocks(targets).map((b) => b.id));
  const belongs = (t: Trigger) =>
    (!!t.sourceBlockId && moved.has(t.sourceBlockId)) ||
    (t.event === 'onStateAll' && !!t.watchBlockIds?.length && t.watchBlockIds.every((w) => moved.has(w)));
  symbol.name = name;
  symbol.master = true;
  symbol.masterKind = 'symbol';
  symbol.width = slide.width;
  symbol.height = slide.height;
  symbol.layers[0].blocks = structuredClone(targets);
  symbol.triggers = structuredClone(slide.triggers.filter(belongs));
  const box = symbolBounds(symbol);
  const inst: Block = {
    id: instanceId, type: 'symbol', name, x: box.x, y: box.y, w: box.w, h: box.h,
    props: { symbolId: symbol.id, baseW: box.w, baseH: box.h } as Block['props']
  };
  const at = layer.blocks.findIndex((b) => pick.has(b.id));
  layer.blocks = layer.blocks.filter((b) => !pick.has(b.id));
  layer.blocks.splice(Math.min(at, layer.blocks.length), 0, inst);
  slide.triggers = remap(slide.triggers.filter((t) => !belongs(t)), moved, () => instanceId);
  project.slides.push(symbol);
  for (const b of symbol.layers[0].blocks) carryBlock(project, slideId, b, symbol.id, b);
  return instanceId;
}

// A new copy of a symbol, where the symbol's objects sit on its own slide.
export function newInstance(symbol: Slide, id: string): Block {
  const box = symbolBounds(symbol);
  return {
    id, type: 'symbol', name: symbol.name, x: box.x, y: box.y, w: box.w, h: box.h,
    props: { symbolId: symbol.id, baseW: box.w, baseH: box.h } as Block['props']
  };
}
