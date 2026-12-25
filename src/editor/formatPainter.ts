import type { Block } from '../schema/types';
import { textPropsOf } from '../shared/shapeText';

// Format painter: copy one object's look and paint it onto others. Only the
// look travels (colors, borders, type, shadow, glow, soft edges, reflection, state looks),
// never content, size, position, timing or triggers. A prop is painted only
// onto blocks that use it, so a shape's fill reaches a button but its corner
// radius doesn't reach a text box.

const PROP_KEYS = [
  'fill', 'noFill', 'borderColor', 'borderWidth', 'cornerRadius', 'radius', 'variant',
  'textColor', 'color', 'fontSize', 'fontWeight', 'fontFamily', 'align', 'valign',
  'lineHeight', 'letterSpacing', 'inset', 'labelStyle', 'lineStart', 'lineEnd'
] as const;
const BLOCK_KEYS = ['shadow', 'glow', 'softEdge', 'reflection', 'stateStyles'] as const;

// The look of words, which a text box keeps in its props and a shape in its
// own `text`.
const WORD_KEYS = ['color', 'fontSize', 'fontWeight', 'bold', 'fontFamily', 'align', 'valign', 'lineHeight', 'letterSpacing', 'inset'] as const;

export interface StyleClip {
  type: Block['type'];
  words?: Record<string, unknown>;
  props: Record<string, unknown>;
  block: Partial<Pick<Block, (typeof BLOCK_KEYS)[number]>>;
}

export function copyStyle(b: Block): StyleClip {
  const p = b.props as unknown as Record<string, unknown>;
  const props: Record<string, unknown> = {};
  for (const k of PROP_KEYS) if (k in p) props[k] = structuredClone(p[k]);
  const block: StyleClip['block'] = {};
  for (const k of BLOCK_KEYS) if (b[k] !== undefined) (block as Record<string, unknown>)[k] = structuredClone(b[k]);
  const t = textPropsOf(b) as unknown as Record<string, unknown> | undefined;
  const words = t && Object.fromEntries(WORD_KEYS.filter((k) => t[k] !== undefined).map((k) => [k, structuredClone(t[k])]));
  return { type: b.type, props, block, ...(words ? { words } : {}) };
}

// Mutates `b`. Returns how many settings changed.
export function applyStyle(b: Block, clip: StyleClip): number {
  const p = b.props as unknown as Record<string, unknown>;
  const same = b.type === clip.type;
  // Keys the target's own type uses: present on it now, or (same type) a key
  // the source had set.
  let n = 0;
  for (const k of PROP_KEYS) {
    if (!(k in clip.props)) {
      // Same type: an optional look the source didn't have is cleared too.
      if (same && k in p && optionalProp(b.type, k)) { delete p[k]; n++; }
      continue;
    }
    if (!same && !(supports(b.type, k) ?? k in p)) continue;
    if (JSON.stringify(p[k]) !== JSON.stringify(clip.props[k])) { p[k] = structuredClone(clip.props[k]); n++; }
  }
  // Words to words, when a shape is on either side (text box to text box is
  // the props above).
  const t = textPropsOf(b) as unknown as Record<string, unknown> | undefined;
  if (t && clip.words && (b.type === 'shape' || clip.type === 'shape')) {
    for (const k of WORD_KEYS) {
      if (JSON.stringify(t[k]) === JSON.stringify(clip.words[k])) continue;
      if (clip.words[k] === undefined) delete t[k]; else t[k] = structuredClone(clip.words[k]);
      n++;
    }
  }
  for (const k of BLOCK_KEYS) {
    const v = clip.block[k];
    if (k === 'stateStyles' && !same) continue;
    if (JSON.stringify(b[k]) === JSON.stringify(v)) continue;
    if (v === undefined) delete b[k]; else (b as unknown as Record<string, unknown>)[k] = structuredClone(v);
    n++;
  }
  return n;
}

// The look settings each block type has (from its Props in types.ts):
// `req` are always set, `opt` may be missing (the theme look). A setting
// reaches a block of another type only when that type has it, set or not.
// Types not listed fall back to what the block has now.
const STYLE_KEYS: Partial<Record<Block['type'], { req: string[]; opt: string[] }>> = {
  text: { req: ['fontSize', 'align'], opt: ['color', 'fontWeight', 'fontFamily', 'valign', 'lineHeight', 'letterSpacing', 'inset'] },
  button: { req: ['variant', 'fontSize'], opt: ['fill', 'radius', 'textColor', 'fontWeight', 'fontFamily', 'letterSpacing'] },
  shape: { req: ['fill', 'borderColor', 'borderWidth', 'cornerRadius'], opt: ['noFill', 'lineStart', 'lineEnd'] },
  textEntry: { req: ['fontSize'], opt: ['fill', 'borderColor', 'textColor', 'fontFamily', 'inset'] },
  varDisplay: { req: ['fontSize', 'align'], opt: ['color', 'labelStyle'] },
  results: { req: ['fontSize', 'align'], opt: ['labelStyle'] },
  timer: { req: ['fontSize'], opt: ['color'] },
  progress: { req: [], opt: ['color', 'labelStyle'] },
  tabs: { req: ['fontSize'], opt: ['labelStyle'] },
  slider: { req: [], opt: ['labelStyle'] },
  checklist: { req: [], opt: ['labelStyle'] }
};
const supports = (type: Block['type'], k: string): boolean | undefined => {
  const t = STYLE_KEYS[type];
  return t ? t.req.includes(k) || t.opt.includes(k) : undefined;
};
// Props every block of a type always has stay put when the source lacks
// them; only optional looks are cleared.
const REQUIRED = new Set(['fill', 'borderColor', 'borderWidth', 'cornerRadius', 'fontSize', 'align', 'variant']);
const optionalProp = (type: Block['type'], k: string) => {
  const t = STYLE_KEYS[type];
  return t ? t.opt.includes(k) : !REQUIRED.has(k);
};

// ---- editor commands --------------------------------------------------------

import { selectedIds, useProjectStore, walkBlocks } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';

function selectedBlocks(): Block[] {
  const st = useProjectStore.getState();
  const ids = selectedIds(st.selection);
  const slide = st.project.slides.find((s) => s.id === st.selection.slideId);
  if (!slide) return [];
  return slide.layers.flatMap((l) => walkBlocks(l.blocks)).filter((b) => ids.includes(b.id));
}

export function copySelectedStyle(): boolean {
  const b = selectedBlocks()[0];
  if (!b) return false;
  useUiStore.getState().setStyleClip(copyStyle(b));
  useUiStore.getState().setToast({ message: `Copied the look of ${b.name || b.type}` });
  return true;
}

// Paints the copied look onto these blocks (default: the selection) as one
// undo step.
export function pasteStyle(ids?: string[]): number {
  const clip = useUiStore.getState().styleClip;
  const st = useProjectStore.getState();
  const targets = new Set(ids ?? selectedIds(st.selection));
  if (!clip || !targets.size) return 0;
  let n = 0;
  st.mutate((p) => {
    const slide = p.slides.find((s) => s.id === st.selection.slideId);
    // Locked objects and objects on a locked layer can't be edited.
    for (const l of slide?.layers ?? []) {
      if (l.locked) continue;
      for (const b of walkBlocks(l.blocks)) if (targets.has(b.id) && !b.locked) n += applyStyle(b, clip);
    }
  });
  return n;
}

// The Format painter button: copy now, paint on the next object picked.
export function armPainter(): void {
  const ui = useUiStore.getState();
  if (ui.painterSourceId) { ui.setPainterSourceId(null); return; }
  const b = selectedBlocks()[0];
  if (!b) return;
  ui.setStyleClip(copyStyle(b));
  ui.setPainterSourceId(b.id);
}

// Called from App: when the painter is armed and the selection moves to
// other blocks, paint them and put the painter down.
export function watchPainter(): () => void {
  return useProjectStore.subscribe((s, prev) => {
    const ui = useUiStore.getState();
    if (!ui.painterSourceId || s.selection === prev.selection) return;
    const ids = selectedIds(s.selection).filter((id) => id !== ui.painterSourceId);
    if (!ids.length) {
      // Clicking empty stage puts the painter down without painting.
      if (!selectedIds(s.selection).length) ui.setPainterSourceId(null);
      return;
    }
    ui.setPainterSourceId(null);
    queueMicrotask(() => pasteStyle(ids));
  });
}
