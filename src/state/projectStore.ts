import { buildTemplateSlide } from '../shared/slideTemplates';
import { textPropsOf } from '../shared/shapeText';
import { isDarkHex, TEXT_ON_DARK } from '../schema/buttonLooks';
import { resolveColor } from '../shared/theme';
import { create } from 'zustand';
import type { Block, BlockType, GroupProps, Project, TextProps, TextStyle, Slide } from '../schema/types';
import {
  blockResultVariable, cloneSlideFresh, createBlock, createDemoProject, createLayer, createSlide,
  outerTagOf, reassignBlockIds, setOuterTag, uid
} from '../schema/factory';
import { relink } from '../engine/manySlides';
import { adoptNeighbourScene, pinScenes, pruneScenes } from '../engine/scenes';
import { FEEDBACK_SLOT_NAME, feedbackMasters, keepMastersLast, realSlides, slideMasters } from '../engine/masters';
import { carryBlock, carrySlide, enterLanguage, leaveLanguage, shiftBlock, sourceView } from '../engine/languages';
import { detachInstance, isSymbolSlide, makeSymbol, newInstance, symbolInstances, symbolSlides, syncSymbolSizes } from '../engine/symbols';

const storyIdsIn = (blocks: Block[]): string[] => blocks.flatMap((b) => [...(b.storyId ? [b.storyId] : []), ...(b.type === 'group' ? storyIdsIn((b.props as GroupProps).blocks) : [])]);

// History design note (open question #1 from the brief):
// snapshot history behind a single record() gate. Every user-visible mutation
// calls record() exactly once before applying; continuous gestures (drag/resize)
// call record() on pointer-down and then mutate silently, so a whole drag is
// one undo step. This is the lightweight command pattern's payoff without the
// per-command boilerplate. Cap keeps memory bounded.

const HISTORY_CAP = 100;

// --- Grouping / Recursion Helpers ---
export function walkBlocks(blocks: Block[]): Block[] {
  return blocks.flatMap(b => b.type === 'group' ? [b, ...walkBlocks((b.props as any).blocks)] : [b]);
}

export function removeBlocksRecursive(blocks: Block[], idsToRemove: Set<string>): Block[] {
  return blocks.filter(b => !idsToRemove.has(b.id)).map(b => {
    if (b.type === 'group') {
      return { ...b, props: { ...b.props, blocks: removeBlocksRecursive((b.props as any).blocks, idsToRemove) } } as Block;
    }
    return b;
  });
}

export function mutateBlockRecursive(blocks: Block[], id: string, fn: (b: Block) => void): boolean {
  for (const b of blocks) {
    if (b.id === id) { fn(b); return true; }
    if (b.type === 'group' && mutateBlockRecursive((b.props as any).blocks, id, fn)) return true;
  }
  return false;
}

export function moveBlockZRecursive(blocks: Block[], blockId: string, dir: string): boolean {
  const idx = blocks.findIndex(b => b.id === blockId);
  if (idx >= 0) {
    const [b] = blocks.splice(idx, 1);
    if (dir === 'front') blocks.push(b);
    else if (dir === 'back') blocks.unshift(b);
    else if (dir === 'forward') blocks.splice(Math.min(blocks.length, idx + 1), 0, b);
    else if (dir === 'backward') blocks.splice(Math.max(0, idx - 1), 0, b);
    return true;
  }
  for (const b of blocks) {
    if (b.type === 'group' && moveBlockZRecursive((b.props as any).blocks, blockId, dir)) return true;
  }
  return false;
}
// ------------------------------------


export interface Selection {
  slideId: string;
  layerId: string;
  blockId: string | null;
  // Additional blocks selected (Shift-click) for alignment/distribution.
  // blockId stays the "primary" (anchor) for align-to-selection.
  blockIds?: string[];
  // Slides picked together in the slide list or Story view, slideId among
  // them. Going to a slide any other way lets them go.
  slideIds?: string[];
}

interface ProjectStore {
  project: Project;
  selection: Selection;
  past: Project[];
  future: Project[];
  dirty: number; // bumps on every project change; persistence watches this

  setProject: (p: Project, resetHistory?: boolean) => void;
  select: (sel: Partial<Selection>) => void;
  record: () => void;
  // Continuous gestures (color-picker drags, canvas drags done through
  // history-recording callers): beginGesture records ONE undo snapshot and
  // then suppresses record() until endGesture, so the whole gesture is a
  // single undo step no matter how the mutations arrive.
  beginGesture: () => void;
  endGesture: () => void;
  mutate: (fn: (draft: Project) => void, history?: boolean) => void;
  // Work in one of the course's languages; null = the original.
  viewLanguage: (code: string | null) => void;
  undo: () => void;
  redo: () => void;

  saveTextStyle: (name: string, blockId: string) => void;
  applyTextStyle: (styleId: string) => void;
  deleteTextStyle: (styleId: string) => void;
  addSlide: () => void;
  addMaster: () => void;
  addFeedbackMaster: () => void;
  duplicateSlide: (slideId: string) => void;
  saveSlideAsTemplate: (slideId: string, name: string) => void;
  addSlideFromTemplate: (templateId: string) => void;
  // A ready-made slide (shared/slideTemplates.ts), after the selected one.
  addReadyMadeSlide: (id: string) => void;
  applyDesign: (slide: Slide, fonts?: string[]) => void; // a slide laid out again by Change design
  applyLook: (made: Pick<Project, 'slides' | 'theme' | 'fonts'>) => void; // every slide in a design look
  deleteTemplate: (templateId: string) => void;
  deleteSlide: (slideId: string) => void;
  moveSlide: (slideId: string, dir: -1 | 1) => void;
  duplicateSlides: (ids: string[]) => void;
  deleteSlides: (ids: string[]) => void;
  addLayer: (slideId: string) => void;
  moveLayer: (layerId: string, dir: 1 | -1) => void;
  moveBlockZ: (blockId: string, dir: 'forward' | 'backward' | 'front' | 'back') => void;
  alignBlocks: (edge: 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom', to: 'stage' | 'selection' | 'key') => void;
  distributeBlocks: (axis: 'h' | 'v') => void;
  addGuide: (axis: 'h' | 'v', pos: number) => void;
  guidesEverywhere: () => void;
  removeGuide: (guideId: string) => void;
  moveGuide: (guideId: string, pos: number) => void;
  deleteLayer: (slideId: string, layerId: string) => void;
  duplicateLayer: (slideId: string, layerId: string) => void;
  // init runs on the new block after defaults/theming, e.g. to set a
  // specific shape kind picked in the Insert menu.
  // Add a block to the current slide. `pos` (stage coords) centers the block
  // on that point - used when dropping media onto the canvas; omitted it lands
  // in the middle of the slide. Returns the new block id.
  addBlock: (type: BlockType, init?: (b: Block) => void, pos?: { x: number; y: number }) => string;
  deleteBlock: (blockId: string) => void;
  deleteBlocks: (blockIds: string[]) => void; // one undo step for all of them
  copyBlocks: () => void;
  cutBlocks: () => void;
  pasteBlocks: () => void;
  canPaste: () => boolean;
  duplicateBlocks: () => void;
  groupBlocks: () => void;
  ungroupBlocks: () => void;
  // Symbols (engine/symbols.ts): turn the selected objects into a symbol and
  // leave a linked copy in their place; place a copy; unlink a copy.
  saveAsSymbol: (name?: string) => string | undefined;
  insertSymbol: (symbolId: string) => string | undefined;
  detachSymbol: (blockId: string) => void;
  updateBlock: (blockId: string, fn: (b: Block) => void, history?: boolean) => void;
}

// Every selected block id: the primary blockId plus any Shift-added ones.
// Cross-slide clipboard for copy/cut/paste of blocks. Module-level so it
// persists across selection and slide changes within the session.
let clipboard: Block[] = [];
// Undo and redo change the course, not which of its languages is on screen.
function keepView(p: Project, now: Project): Project {
  const code = now.viewing?.code;
  if (p.viewing?.code === code) return p;
  const out = p.viewing ? sourceView(p) : structuredClone(p);
  if (code) enterLanguage(out, code);
  return out;
}

let clipboardSlide = ''; // the slide the clipboard's blocks came from
let pasteOffset = false;
let gestureActive = false;
let lastRecordAt = 0;

export function selectedIds(sel: Selection): string[] {
  const ids = new Set<string>();
  if (sel.blockId) ids.add(sel.blockId);
  (sel.blockIds ?? []).forEach((id) => ids.add(id));
  return [...ids];
}

// Where a new object lands: the clear place nearest the middle of the slide,
// or on a full slide the place that covers least. Objects over most of the
// slide are backgrounds and don't count.
function freeSpot(slide: { width: number; height: number }, others: Block[], w: number, h: number): { x: number; y: number } {
  const cx = Math.max(0, Math.round((slide.width - w) / 2)), cy = Math.max(0, Math.round((slide.height - h) / 2));
  const solid = others.filter((b) => b.w * b.h < slide.width * slide.height * 0.6);
  const covered = (x: number, y: number, gap: number) => solid.reduce((n, b) =>
    n + Math.max(0, Math.min(x + w, b.x + b.w) + gap - Math.max(x, b.x)) * Math.max(0, Math.min(y + h, b.y + b.h) + gap - Math.max(y, b.y)), 0);
  if (!covered(cx, cy, 16)) return { x: cx, y: cy };
  const edge = 24, step = 8;
  let best = { x: cx, y: cy, cover: Infinity, d: Infinity };
  for (let y = cy % step; y + h <= slide.height - edge; y += step) {
    for (let x = cx % step; x + w <= slide.width - edge; x += step) {
      if (x < edge || y < edge) continue;
      const d = (x - cx) ** 2 + (y - cy) ** 2 * 0.8; // above or below, before beside
      const cover = covered(x, y, 16) && covered(x, y, 0) + 1;
      if (cover < best.cover || (cover === best.cover && d < best.d)) best = { x, y, cover, d };
    }
  }
  if (best.cover < Infinity) return { x: best.x, y: best.y };
  // Bigger than the slide: step down and right, so it never sits exactly on another.
  let x = cx, y = cy;
  for (let i = 0; i < 12 && others.some((b) => Math.abs(b.x - x) < 12 && Math.abs(b.y - y) < 12); i++) { x += 24; y += 24; }
  return { x, y };
}

function initialSelection(p: Project): Selection {
  return { slideId: p.slides[0].id, layerId: p.slides[0].layers[0].id, blockId: null };
}

export const useProjectStore = create<ProjectStore>((set, get) => ({
  project: createDemoProject(),
  selection: { slideId: '', layerId: '', blockId: null },
  past: [],
  future: [],
  dirty: 0,

  setProject: (p, resetHistory = true) => {
    // The first change to a course just opened is its own undo step.
    if (resetHistory) lastRecordAt = 0;
    set((s) => ({
      project: p,
      selection: initialSelection(p),
      past: resetHistory ? [] : s.past,
      future: resetHistory ? [] : s.future,
      dirty: s.dirty + 1
    }));
  },

  select: (sel) => set((s) => ({ selection: { ...s.selection, ...(sel.slideId ? { slideIds: undefined } : {}), ...sel } })),

  record: () => {
    if (gestureActive) return;
    // Coalesce bursts: each snapshot deep-clones the WHOLE project (including
    // any embedded data-URL media), so recording on every keystroke of a text
    // edit both lags the editor and floods undo with one-character steps.
    // Records within 400ms of the previous one merge into that undo step -
    // the earlier snapshot already captures the state before the burst.
    const now = Date.now();
    if (now - lastRecordAt < 400) return;
    lastRecordAt = now;
    set((s) => ({
      past: [...s.past.slice(-(HISTORY_CAP - 1)), structuredClone(s.project)],
      future: []
    }));
  },

  beginGesture: () => {
    if (gestureActive) return;
    get().record();
    gestureActive = true;
  },

  endGesture: () => {
    gestureActive = false;
  },

  mutate: (fn, history = true) => {
    if (history) get().record();
    set((s) => {
      const draft = structuredClone(s.project);
      fn(draft);
      keepMastersLast(draft);
      syncSymbolSizes(draft);
      return { project: draft, dirty: s.dirty + 1 };
    });
  },

  viewLanguage: (code) => {
    if ((get().project.viewing?.code ?? null) === code) return;
    get().mutate((p) => { if (code) enterLanguage(p, code); else leaveLanguage(p); }, false);
  },

  undo: () =>
    set((s) => {
      if (s.past.length === 0) return s;
      // A record right after undo must never coalesce into a pre-undo one.
      lastRecordAt = 0;
      const prev = keepView(s.past[s.past.length - 1], s.project);
      return {
        project: prev,
        past: s.past.slice(0, -1),
        future: [structuredClone(s.project), ...s.future],
        selection: reconcileSelection(s.selection, prev),
        dirty: s.dirty + 1
      };
    }),

  redo: () =>
    set((s) => {
      if (s.future.length === 0) return s;
      lastRecordAt = 0;
      const next = keepView(s.future[0], s.project);
      return {
        project: next,
        past: [...s.past, structuredClone(s.project)],
        future: s.future.slice(1),
        selection: reconcileSelection(s.selection, next),
        dirty: s.dirty + 1
      };
    }),

  // Capture a text block's look (font/size/color/weight/align/spacing plus its
  // semantic tag) as a reusable, named style stored on the project.
  saveTextStyle: (name, blockId) => {
    const all = get().project.slides.flatMap((s) => s.layers.flatMap((l) => walkBlocks(l.blocks)));
    const b = all.find((x) => x.id === blockId);
    const tp = b && textPropsOf(b);
    if (!tp) return;
    const style: TextStyle = {
      id: uid('ts'), name,
      tag: outerTagOf(tp.html) || undefined,
      fontFamily: tp.fontFamily, fontSize: tp.fontSize, color: tp.color,
      fontWeight: tp.fontWeight, bold: tp.bold, align: tp.align, valign: tp.valign,
      lineHeight: tp.lineHeight, letterSpacing: tp.letterSpacing,
      inset: tp.inset ? { ...tp.inset } : undefined
    };
    get().mutate((p) => { p.textStyles = [...(p.textStyles ?? []), style]; });
  },

  // Apply a saved style to every selected text block: copies its props and
  // re-wraps the content in the style's tag.
  applyTextStyle: (styleId) => {
    const { project, selection } = get();
    const style = project.textStyles?.find((s) => s.id === styleId);
    if (!style) return;
    const ids = new Set(selectedIds(selection));
    if (!ids.size) return;
    get().mutate((p) => {
      for (const s of p.slides) {
        for (const l of s.layers) {
          for (const b of walkBlocks(l.blocks)) {
            const tp = ids.has(b.id) ? textPropsOf(b) : undefined;
            if (!tp) continue;
            tp.fontFamily = style.fontFamily;
            tp.fontSize = style.fontSize;
            tp.color = style.color;
            tp.fontWeight = style.fontWeight;
            tp.bold = style.bold;
            tp.align = style.align;
            tp.valign = style.valign;
            tp.lineHeight = style.lineHeight;
            tp.letterSpacing = style.letterSpacing;
            tp.inset = style.inset ? { ...style.inset } : undefined;
            tp.html = setOuterTag(tp.html, style.tag ?? '');
          }
        }
      }
    });
  },

  deleteTextStyle: (styleId) =>
    get().mutate((p) => { if (p.textStyles) p.textStyles = p.textStyles.filter((s) => s.id !== styleId); }),

  addSlide: () => {
    const slide = createSlide(`Slide ${realSlides(get().project).length + 1}`);
    // After the selected slide, like a ready-made one; with a master selected,
    // at the end.
    const real = realSlides(get().project);
    const after = real.find((s) => s.id === get().selection.slideId) ?? real[real.length - 1];
    get().mutate((p) => { p.slides.splice(after ? p.slides.findIndex((s) => s.id === after.id) + 1 : 0, 0, slide); });
    get().select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null });
  },

  // A blank slide master (see engine/masters.ts). Slides pick it in the
  // Slide inspector.
  addMaster: () => {
    const slide = createSlide(`Master ${slideMasters(get().project).length + 1}`);
    slide.master = true;
    get().mutate((p) => { p.slides.push(slide); });
    get().select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null });
  },

  // A feedback master: the shared look of feedback layers. It starts with a
  // panel, a marker for where each layer's words go, and a Close button
  // that hides whichever layer is showing it.
  addFeedbackMaster: () => {
    const project = get().project;
    const like = realSlides(project)[0];
    const slide = createSlide(`Feedback master ${feedbackMasters(project).length + 1}`);
    slide.master = true;
    slide.masterKind = 'feedback';
    if (like) { slide.width = like.width; slide.height = like.height; }
    const w = Math.min(560, slide.width - 80), h = 240;
    const x = Math.round((slide.width - w) / 2), y = Math.round((slide.height - h) / 2);
    const panel = createBlock('shape', x, y);
    Object.assign(panel, { w, h, name: 'Feedback panel', aria: 'exclude' });
    panel.props = { kind: 'rectangle', fill: '#ffffff', borderColor: '#1f3a2c', borderWidth: 2, cornerRadius: 12 } as Block['props'];
    const slot = createBlock('text', x + 28, y + 28);
    Object.assign(slot, { w: w - 56, h: 110, name: FEEDBACK_SLOT_NAME });
    slot.props = { ...(slot.props as TextProps), html: '<p><strong>Feedback</strong></p><p>Each layer\'s own text goes here.</p>', fontSize: 22, align: 'left' } as Block['props'];
    const btn = createBlock('button', x + 28, y + h - 76);
    Object.assign(btn, { w: 180, h: 48, name: 'Close' });
    btn.props = { ...(btn.props as object), label: 'Close', variant: 'solid', fontSize: 18 } as Block['props'];
    slide.layers[0].blocks = [panel, slot, btn];
    slide.triggers = [{ id: uid('trg'), event: 'onClick', sourceBlockId: btn.id, conditions: [], actions: [{ type: 'hideLayer', layerId: slide.layers[0].id }] }];
    get().mutate((p) => { p.slides.push(slide); });
    get().select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null });
  },

  duplicateSlide: (slideId) => {
    const { project } = get();
    const src = project.slides.find((s) => s.id === slideId);
    if (!src) return;
    // cloneSlideFresh regenerates every id and remaps this slide's triggers,
    // conditions, and auto-registered result variables, so the copy is fully
    // self-contained. Drop it right after the original.
    const { slide, newVariables } = cloneSlideFresh(src, project.variables);
    slide.name = `${src.name} copy`;
    get().mutate((p) => {
      const i = p.slides.findIndex((s) => s.id === slideId);
      p.slides.splice(i + 1, 0, slide);
      carrySlide(p, p.slides[i], slide);
      if (newVariables.length) p.variables.push(...newVariables);
    });
    get().select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null });
  },

  saveSlideAsTemplate: (slideId, name) => {
    const slide = get().project.slides.find((s) => s.id === slideId);
    if (!slide) return;
    // Store a plain snapshot; ids are regenerated on insert.
    const snapshot = structuredClone(slide);
    delete snapshot.templateId;
    const id = uid('tpl');
    get().mutate((p) => {
      p.templates = p.templates ?? [];
      p.templates.push({ id, name: name || slide.name, slide: snapshot });
      const src = p.slides.find((s) => s.id === slideId);
      if (src) src.templateId = id;
    });
  },

  addSlideFromTemplate: (templateId) => {
    const { project } = get();
    const tpl = project.templates?.find((t) => t.id === templateId);
    if (!tpl) return;
    const { slide, newVariables } = cloneSlideFresh(tpl.slide, project.variables);
    slide.name = tpl.name;
    slide.templateId = tpl.id;
    get().mutate((p) => {
      p.slides.push(slide);
      if (newVariables.length) p.variables.push(...newVariables);
    });
    get().select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null });
  },

  addReadyMadeSlide: (id) => {
    const { project, selection } = get();
    const here = project.slides.find((s) => s.id === selection.slideId);
    const real = realSlides(project);
    const after = here && !here.master ? here : real[real.length - 1];
    const made = buildTemplateSlide(id, { width: after.width, height: after.height });
    if (!made) return;
    const { slide, variables } = made;
    get().mutate((p) => {
      p.slides.splice(p.slides.findIndex((s) => s.id === after.id) + 1, 0, slide);
      p.variables.push(...variables);
    });
    get().select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null });
  },

  applyLook: (made) => get().mutate((p) => { Object.assign(p, structuredClone(made)); }),

  applyDesign: (made, fonts) => {
    get().mutate((p) => {
      if (fonts?.length) p.fonts = [...new Set([...(p.fonts ?? []), ...fonts])];
      const at = p.slides.findIndex((s) => s.id === made.id);
      if (at < 0) return;
      p.slides[at] = structuredClone(made);
      // The other languages follow the new layout and keep their words.
      const old = new RegExp(`\\|(@place|(.*\\.)?(fontSize|align))$`);
      for (const l of p.languages ?? []) for (const k of Object.keys(l.values)) if (k.startsWith(`${made.id}|`) && old.test(k)) delete l.values[k];
    });
    get().select({ slideId: made.id, layerId: made.layers[0].id, blockId: null, blockIds: [] });
  },

  deleteTemplate: (templateId) =>
    get().mutate((p) => {
      if (p.templates) p.templates = p.templates.filter((t) => t.id !== templateId);
      for (const s of p.slides) if (s.templateId === templateId) delete s.templateId;
    }),

  deleteSlide: (slideId) => {
    const { project, selection } = get();
    const target = project.slides.find((s) => s.id === slideId);
    if (!target) return;
    // The course keeps at least one real slide; masters can all go.
    if (!target.master && realSlides(project).length <= 1) return;
    const at = project.slides.findIndex((s) => s.id === slideId);
    // Pin scenes first: the slides after a deleted scene opener would
    // otherwise fall into the scene before it.
    get().mutate((p) => {
      pinScenes(p);
      // Copies of a deleted symbol keep their objects, unlinked.
      if (isSymbolSlide(target)) for (const { block } of symbolInstances(p, slideId)) detachInstance(p, block.id, uid);
      p.slides = p.slides.filter((s) => s.id !== slideId);
      // Slides that used a deleted master go back to having none.
      if (target.master) for (const s of p.slides) {
        if (s.masterId === slideId) delete s.masterId;
        for (const l of s.layers) if (l.masterId === slideId) delete l.masterId;
      }
      pruneScenes(p);
    });
    if (selection.slideId === slideId) {
      // Land on the neighbor that took its place, not back on slide 1: jumping
      // to the top made the canvas and the slide list lurch after every delete.
      const slides = get().project.slides;
      const next = slides[Math.min(Math.max(at, 0), slides.length - 1)];
      get().select({ slideId: next.id, layerId: next.layers[0].id, blockId: null });
    }
  },

  moveSlide: (slideId, dir) => {
    get().mutate((p) => {
      const i = p.slides.findIndex((s) => s.id === slideId);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= p.slides.length) return;
      pinScenes(p);
      const [s] = p.slides.splice(i, 1);
      p.slides.splice(j, 0, s);
      adoptNeighbourScene(p, slideId);
      pruneScenes(p);
    });
  },

  duplicateSlides: (ids) => {
    const { project } = get();
    const from = realSlides(project).filter((s) => ids.includes(s.id));
    if (!from.length) return;
    if (from.length === 1) { get().duplicateSlide(from[0].id); return; }
    const made = from.map((s) => cloneSlideFresh(s, project.variables));
    const pairs = new Map(from.map((s, i) => [s.id, made[i].slide.id]));
    const slides = made.map((m, i) => ({ ...relink(m.slide, pairs), name: `${from[i].name} copy` }));
    get().mutate((p) => {
      pinScenes(p);
      const last = p.slides.findIndex((s) => s.id === from[from.length - 1].id);
      // Together after the last one, so in its scene.
      const scene = p.slides[last].sceneId;
      p.slides.splice(last + 1, 0, ...slides.map((s) => (scene ? { ...s, sceneId: scene } : s)));
      slides.forEach((s, i) => carrySlide(p, from[i], s));
      const have = new Set(p.variables.map((v) => v.name));
      for (const v of made.flatMap((m) => m.newVariables)) if (!have.has(v.name)) { have.add(v.name); p.variables.push(v); }
    });
    get().select({ slideId: slides[0].id, layerId: slides[0].layers[0].id, blockId: null, blockIds: [], slideIds: slides.map((s) => s.id) });
  },

  deleteSlides: (ids) => {
    const { project } = get();
    const real = realSlides(project);
    const gone = real.filter((s) => ids.includes(s.id));
    // The course keeps at least one slide.
    if (!gone.length || gone.length >= real.length) return;
    if (gone.length === 1) { get().deleteSlide(gone[0].id); return; }
    const out = new Set(gone.map((s) => s.id));
    const at = real.indexOf(gone[0]);
    get().mutate((p) => {
      pinScenes(p);
      p.slides = p.slides.filter((s) => !out.has(s.id));
      pruneScenes(p);
    });
    const left = realSlides(get().project);
    const next = left[Math.min(at, left.length - 1)];
    get().select({ slideId: next.id, layerId: next.layers[0].id, blockId: null, blockIds: [] });
  },

  addLayer: (slideId) => {
    const layer = createLayer(`Layer ${uid('').slice(1, 4)}`);
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === slideId);
      if (!slide) return;
      layer.name = `Layer ${slide.layers.length}`;
      slide.layers.push(layer);
    });
    get().select({ layerId: layer.id, blockId: null });
  },

  moveLayer: (layerId, dir) =>
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === get().selection.slideId) ?? p.slides[0];
      const i = slide.layers.findIndex((l) => l.id === layerId);
      const j = i + dir;
      // layers[0] is the base layer and stays pinned at the bottom.
      if (i <= 0 || j <= 0 || j >= slide.layers.length) return;
      const [l] = slide.layers.splice(i, 1);
      slide.layers.splice(j, 0, l);
    }),

  moveBlockZ: (blockId, dir) =>
    get().mutate((p) => {
      for (const slide of p.slides) {
        for (const layer of slide.layers) {
          if (moveBlockZRecursive(layer.blocks, blockId, dir)) return;
        }
      }
    }),

  alignBlocks: (edge, to) =>
    get().mutate((p) => {
      const { selection } = get();
      const slide = p.slides.find((s) => s.id === selection.slideId);
      if (!slide) return;
      const ids = selectedIds(selection);
      const all = slide.layers.flatMap((l) => walkBlocks(l.blocks));
      const targets = all.filter((b) => ids.includes(b.id));
      if (targets.length === 0) return;

      // Reference rectangle: the whole stage, the bounding box of the
      // selection, or a single "key" object the rest align to (align-to-
      // selection/key both need 2+ blocks to be meaningful).
      let rx = 0, ry = 0, rw = slide.width, rh = slide.height;
      let keyId: string | null = null;
      if (to === 'selection') {
        if (targets.length < 2) return;
        const minX = Math.min(...targets.map((b) => b.x));
        const minY = Math.min(...targets.map((b) => b.y));
        const maxX = Math.max(...targets.map((b) => b.x + b.w));
        const maxY = Math.max(...targets.map((b) => b.y + b.h));
        rx = minX; ry = minY; rw = maxX - minX; rh = maxY - minY;
      } else if (to === 'key') {
        // The key object is the primary selection (the last one clicked/
        // shift-added) - it stays put; every other selected block aligns to it.
        if (targets.length < 2 || !selection.blockId) return;
        const key = targets.find((b) => b.id === selection.blockId);
        if (!key) return;
        keyId = key.id;
        rx = key.x; ry = key.y; rw = key.w; rh = key.h;
      }
      for (const b of targets) {
        if (b.id === keyId) continue;
        if (edge === 'left') b.x = rx;
        else if (edge === 'right') b.x = rx + rw - b.w;
        else if (edge === 'hcenter') b.x = Math.round(rx + (rw - b.w) / 2);
        else if (edge === 'top') b.y = ry;
        else if (edge === 'bottom') b.y = ry + rh - b.h;
        else if (edge === 'vcenter') b.y = Math.round(ry + (rh - b.h) / 2);
      }
    }),

  distributeBlocks: (axis) =>
    get().mutate((p) => {
      const { selection } = get();
      const slide = p.slides.find((s) => s.id === selection.slideId);
      if (!slide) return;
      const ids = selectedIds(selection);
      const targets = slide.layers.flatMap((l) => walkBlocks(l.blocks)).filter((b) => ids.includes(b.id));
      if (targets.length < 3) return; // distribution needs 3+ to place gaps
      // Even spacing between block centers from first to last along the axis.
      const key = axis === 'h' ? 'x' : 'y';
      const size = axis === 'h' ? 'w' : 'h';
      const sorted = [...targets].sort((a, b) => (a[key] + a[size] / 2) - (b[key] + b[size] / 2));
      const firstC = sorted[0][key] + sorted[0][size] / 2;
      const lastC = sorted[sorted.length - 1][key] + sorted[sorted.length - 1][size] / 2;
      const step = (lastC - firstC) / (sorted.length - 1);
      sorted.forEach((b, i) => {
        if (i === 0 || i === sorted.length - 1) return;
        const center = firstC + step * i;
        b[key] = Math.round(center - b[size] / 2);
      });
    }),

  // Author-only alignment guides (never shown in the player). Stored per
  // slide since layouts differ; a click on the canvas ruler/right-click drops
  // one, dragging or deleting works the same as any other overlay handle.
  addGuide: (axis, pos) =>
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === get().selection.slideId);
      if (!slide) return;
      slide.guides = [...(slide.guides ?? []), { id: uid('gd'), axis, pos: Math.round(pos) }];
    }),

  // Storyline has one set of guides for the whole course.
  guidesEverywhere: () =>
    get().mutate((p) => {
      const from = p.slides.find((s) => s.id === get().selection.slideId)?.guides;
      if (!from?.length) return;
      for (const s of p.slides) if (s.id !== get().selection.slideId) s.guides = from.map((g) => ({ ...g, id: uid('gd') }));
    }),

  removeGuide: (guideId) =>
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === get().selection.slideId);
      if (slide?.guides) slide.guides = slide.guides.filter((g) => g.id !== guideId);
    }),

  moveGuide: (guideId, pos) =>
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === get().selection.slideId);
      const g = slide?.guides?.find((x) => x.id === guideId);
      if (g) g.pos = Math.round(pos);
    }, false),

  duplicateLayer: (slideId, layerId) => {
    const src = get().project.slides.find((s) => s.id === slideId)?.layers.find((l) => l.id === layerId);
    if (!src) return;
    // Fresh layer + block ids so the copy is independent. Slide triggers keep
    // pointing at the ORIGINAL layer's blocks - correct for a duplicate.
    const copy = structuredClone(src);
    copy.id = uid('lyr');
    copy.name = `${src.name} copy`;
    reassignBlockIds(copy.blocks, new Map());
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === slideId);
      if (!slide) return;
      const i = slide.layers.findIndex((l) => l.id === layerId);
      slide.layers.splice(i + 1, 0, copy);
    });
    get().select({ layerId: copy.id, blockId: null });
  },

  deleteLayer: (slideId, layerId) => {
    const { selection } = get();
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === slideId);
      if (!slide) return;
      const idx = slide.layers.findIndex((l) => l.id === layerId);
      if (idx <= 0) return; // base layer is not deletable
      slide.layers.splice(idx, 1);
    });
    if (selection.layerId === layerId) {
      const slide = get().project.slides.find((s) => s.id === slideId);
      if (slide) get().select({ layerId: slide.layers[0].id, blockId: null });
    }
  },

  addBlock: (type, init, pos) => {
    const { selection } = get();
    const block = createBlock(type, 0, 0);
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === selection.slideId);
      const layer = slide?.layers.find((l) => l.id === selection.layerId) ?? slide?.layers[0];
      if (!layer) return;
      layer.blocks.push(block);
      // Quiz blocks, text entry and the timer auto-register their result
      // variable so triggers can key off it immediately.
      const resultVar = blockResultVariable(block);
      if (resultVar) p.variables.push(resultVar);
      // New shapes and buttons take the course theme accent when one is set,
      // instead of the built-in mint.
      const accent = p.theme?.accent;
      if (accent && type === 'shape') {
        (block.props as { fill: string; borderColor: string }).fill = accent;
        (block.props as { borderColor: string }).borderColor = accent;
      }
      if (accent && type === 'button') {
        (block.props as { fill?: string }).fill = accent;
      }
      // New text on a dark slide starts light; the default dark text would
      // not show (Nathan's ear course, Dec 2026).
      const bg = slide?.background;
      const bgColor = bg?.type === 'color' ? bg.color : bg?.type === 'gradient' ? bg.from : undefined;
      if (type === 'text' && bgColor && isDarkHex(String(resolveColor(bgColor, p.theme)))) (block.props as { color?: string }).color = TEXT_ON_DARK;
      init?.(block);
      // Center on the drop point using the FINAL size (init may have resized
      // the block, e.g. an image to its natural dimensions), clamped so it
      // never lands fully off the top-left of the slide.
      if (pos) {
        block.x = Math.round(pos.x - block.w / 2);
        block.y = Math.round(pos.y - block.h / 2);
      } else if (slide && !block.x && !block.y) {
        Object.assign(block, freeSpot(slide, layer.blocks.filter((b) => b !== block), block.w, block.h));
      }
    });
    get().select({ blockId: block.id });
    return block.id;
  },

  deleteBlock: (blockId) => get().deleteBlocks([blockId]),

  deleteBlocks: (blockIds) => {
    if (!blockIds.length) return;
    const gone = new Set(blockIds);
    get().mutate((p) => {
      for (const slide of p.slides) {
        for (const layer of slide.layers) layer.blocks = removeBlocksRecursive(layer.blocks, gone);
      }
    });
    get().select({ blockId: null, blockIds: [] });
  },

  copyBlocks: () => {
    const { selection, project } = get();
    const ids = selectedIds(selection);
    const all = project.slides.flatMap((s) => s.layers.flatMap((l) => walkBlocks(l.blocks)));
    const picked = all.filter((b) => ids.includes(b.id));
    if (!picked.length) return;
    clipboard = structuredClone(picked);
    clipboardSlide = project.slides.find((s) => s.layers.some((l) => walkBlocks(l.blocks).some((b) => b.id === picked[0].id)))?.id ?? '';
  },

  cutBlocks: () => {
    get().copyBlocks();
    const ids = selectedIds(get().selection);
    if (!ids.length) return;
    const idSet = new Set(ids);
    get().mutate((p) => {
      for (const slide of p.slides) {
        for (const layer of slide.layers) {
          layer.blocks = removeBlocksRecursive(layer.blocks, idSet);
        }
      }
    });
    get().select({ blockId: null, blockIds: [] });
  },

  pasteBlocks: () => {
    if (!clipboard.length) return;
    const { selection } = get();
    const newIds: string[] = [];
    get().mutate((p) => {
      // Paste onto the currently selected layer of the current slide, so
      // copying from the base layer to another layer/slide is just: select
      // the target layer, then paste. Offset a touch so copies are visible.
      const slide = p.slides.find((s) => s.id === selection.slideId) ?? p.slides[0];
      const layer = slide.layers.find((l) => l.id === selection.layerId) ?? slide.layers[0];
      for (const b of clipboard) {
        const clone = structuredClone(b);
        clone.id = uid('blk');
        // Paste in place: keep the original coordinates. Duplicate (Ctrl+D)
        // nudges via a separate path so a same-layer copy stays visible.
        if (pasteOffset) { clone.x += 20; clone.y += 20; }
        // Two objects on a slide can't share a Storyline id: the copy loses it.
        const used = new Set(slide.layers.flatMap((l) => storyIdsIn(l.blocks)));
        const free = (x: Block) => { if (x.storyId && used.has(x.storyId)) delete x.storyId; if (x.type === 'group') (x.props as GroupProps).blocks.forEach(free); };
        free(clone);
        // Objects inside a copied group get ids of their own.
        const freshIds = (x: Block) => { if (x.type === 'group') (x.props as GroupProps).blocks.forEach((k) => { k.id = uid('blk'); freshIds(k); }); };
        freshIds(clone);
        layer.blocks.push(clone);
        carryBlock(p, clipboardSlide, b, slide.id, clone, clone.x - b.x, clone.y - b.y);
        newIds.push(clone.id);
      }
    });
    // Select the pasted blocks (primary = last).
    if (newIds.length) {
      get().select({ blockId: newIds[newIds.length - 1], blockIds: newIds.slice(0, -1) });
    }
  },

  canPaste: () => clipboard.length > 0,

  duplicateBlocks: () => {
    get().copyBlocks();
    pasteOffset = true;
    get().pasteBlocks();
    pasteOffset = false;
  },

  groupBlocks: () => {
    const ids = selectedIds(get().selection);
    if (ids.length < 2) return;
    const idSet = new Set(ids);
    const gid = uid('grp');
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === get().selection.slideId) ?? p.slides[0];
      const layer = slide.layers.find((l) => l.id === get().selection.layerId) ?? slide.layers[0];
      
      const all = walkBlocks(layer.blocks);
      const targets = all.filter(b => idSet.has(b.id));
      if (targets.length < 2) return;

      const minX = Math.min(...targets.map(b => b.x));
      const minY = Math.min(...targets.map(b => b.y));
      const maxX = Math.max(...targets.map(b => b.x + b.w));
      const maxY = Math.max(...targets.map(b => b.y + b.h));

      // Adjust child coords to be relative
      const children = targets.map(b => ({ ...b, x: b.x - minX, y: b.y - minY }));

      const groupBlock: Block = {
        id: gid,
        type: 'group',
        name: 'Group',
        x: minX, y: minY, w: maxX - minX, h: maxY - minY,
        props: { blocks: children }
      };

      layer.blocks = removeBlocksRecursive(layer.blocks, idSet);
      layer.blocks.push(groupBlock);
      for (const c of children) shiftBlock(p, slide.id, c.id, -minX, -minY);
    });
    get().select({ blockId: gid, blockIds: [] });
  },

  ungroupBlocks: () => {
    const ids = selectedIds(get().selection);
    if (!ids.length) return;
    const idSet = new Set(ids);
    const newSel: string[] = [];
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === get().selection.slideId) ?? p.slides[0];
      const layer = slide.layers.find((l) => l.id === get().selection.layerId) ?? slide.layers[0];
      
      const groupsToUngroup = walkBlocks(layer.blocks).filter(b => b.type === 'group' && idSet.has(b.id));
      if (!groupsToUngroup.length) return;

      const idsToRemove = new Set(groupsToUngroup.map(g => g.id));
      layer.blocks = removeBlocksRecursive(layer.blocks, idsToRemove);

      for (const g of groupsToUngroup) {
        const children = (g.props as any).blocks as Block[];
        for (const child of children) {
          child.x += g.x;
          child.y += g.y;
          layer.blocks.push(child);
          shiftBlock(p, slide.id, child.id, g.x, g.y, g.id);
          newSel.push(child.id);
        }
      }
    });
    if (newSel.length) {
      get().select({ blockId: newSel[newSel.length - 1], blockIds: newSel.slice(0, -1) });
    }
  },

  saveAsSymbol: (name) => {
    const { selection, project } = get();
    const slide = project.slides.find((s) => s.id === selection.slideId);
    const layer = slide?.layers.find((l) => l.id === selection.layerId) ?? slide?.layers[0];
    if (!slide || !layer) return undefined;
    const ids = selectedIds(selection).filter((id) => layer.blocks.some((b) => b.id === id));
    if (!ids.length) return undefined;
    const label = (name ?? '').trim() || `Symbol ${symbolSlides(project).length + 1}`;
    const instId = uid('blk');
    let made: string | undefined;
    get().mutate((p) => { made = makeSymbol(p, slide.id, layer.id, ids, label, createSlide(label), instId); });
    if (made) get().select({ blockId: made, blockIds: [] });
    return made;
  },

  insertSymbol: (symbolId) => {
    const { selection, project } = get();
    const symbol = project.slides.find((s) => s.id === symbolId);
    if (!isSymbolSlide(symbol) || selection.slideId === symbolId) return undefined;
    const inst = newInstance(symbol!, uid('blk'));
    get().mutate((p) => {
      const slide = p.slides.find((s) => s.id === selection.slideId) ?? p.slides[0];
      const layer = slide.layers.find((l) => l.id === selection.layerId) ?? slide.layers[0];
      // A second copy on the same spot steps down and right, so it shows.
      while (layer.blocks.some((b) => b.x === inst.x && b.y === inst.y && b.type === 'symbol')) { inst.x += 20; inst.y += 20; }
      layer.blocks.push(inst);
    });
    get().select({ blockId: inst.id, blockIds: [] });
    return inst.id;
  },

  detachSymbol: (blockId) => {
    let ids: string[] = [];
    get().mutate((p) => { ids = detachInstance(p, blockId, uid); });
    if (ids.length) get().select({ blockId: ids[ids.length - 1], blockIds: ids.slice(0, -1) });
  },

  updateBlock: (blockId, fn, history = true) => {
    get().mutate((p) => {
      for (const slide of p.slides) {
        for (const layer of slide.layers) {
          if (mutateBlockRecursive(layer.blocks, blockId, fn)) return;
        }
      }
    }, history);
  }
}));

export function reconcileSelection(sel: Selection, p: Project): Selection {
  const slide = p.slides.find((s) => s.id === sel.slideId) ?? p.slides[0];
  const layer = slide.layers.find((l) => l.id === sel.layerId) ?? slide.layers[0];
  const blockExists = slide.layers.some((l) => walkBlocks(l.blocks).some((b) => b.id === sel.blockId));
  const slideIds = sel.slideIds?.filter((id) => p.slides.some((s) => s.id === id));
  return { slideId: slide.id, layerId: layer.id, blockId: blockExists ? sel.blockId : null, ...(slideIds && slideIds.length > 1 && slideIds.includes(slide.id) ? { slideIds } : {}) };
}

// Initialize selection once the store exists.
useProjectStore.setState((s) => ({ selection: initialSelection(s.project) }));

// The slides a command on "the selected slides" works on: the ones picked
// together, in course order, or the one that is open.
export function pickedSlides(s: { project: Project; selection: Selection }): Slide[] {
  const ids = s.selection.slideIds;
  const many = ids && ids.length > 1 ? realSlides(s.project).filter((x) => ids.includes(x.id)) : [];
  return many.length > 1 ? many : s.project.slides.filter((x) => x.id === s.selection.slideId);
}

export function useCurrentSlide() {
  return useProjectStore((s) =>
    s.project.slides.find((sl) => sl.id === s.selection.slideId) ?? s.project.slides[0]
  );
}

export function useSelectedBlock(): Block | null {
  return useProjectStore((s) => {
    if (!s.selection.blockId) return null;
    const slide = s.project.slides.find((sl) => sl.id === s.selection.slideId);
    if (!slide) return null;
    // Recurse into groups so a child selected from the timeline (or by
    // double-clicking a group) gets a real property panel.
    for (const layer of slide.layers) {
      const b = walkBlocks(layer.blocks).find((bl) => bl.id === s.selection.blockId);
      if (b) return b;
    }
    return null;
  });
}

// Test hook: expose the store on window in dev/preview so Playwright can
// assert store state directly. Harmless in production (no test reads it).
if (typeof window !== 'undefined') {
  (window as unknown as { __forgeStore?: typeof useProjectStore }).__forgeStore = useProjectStore;
}
