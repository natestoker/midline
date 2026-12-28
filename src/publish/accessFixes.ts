import type { AudioProps, Block, PlayerSettings, Project, Slide, Trigger, VideoProps } from '../schema/types';
import { defaultPlayerSettings, uid } from '../schema/factory';
import { enterLanguage, leaveLanguage } from '../engine/languages';
import { textPropsOf } from '../shared/shapeText';
import { fixContrast, readableHtml } from './contrastCheck';
import { mouseOnlyTriggers, readingOrder } from './accessChecks';

// The one-click fixes behind the checks: plain data in the check, applied
// here to a draft of the project. The caller records the undo step.
export type FixOp =
  | { kind: 'contrast'; slideId: string; blockId: string; behind: string[]; need: number }
  | { kind: 'keyboard'; slideId: string; triggerId: string }
  | { kind: 'readingOrder'; slideId: string }
  | { kind: 'textSize'; slideId: string; blockId: string; size: number }
  | { kind: 'videoControls'; slideId: string; blockId: string }
  | { kind: 'transcript'; slideId: string; blockId: string }
  | { kind: 'player'; set: Partial<PlayerSettings> }
  | { kind: 'review'; key: string }
  | { kind: 'unreview' };

function findBlock(blocks: Block[], id: string): Block | undefined {
  for (const b of blocks) {
    if (b.id === id) return b;
    const hit = b.type === 'group' ? findBlock((b.props as { blocks: Block[] }).blocks, id) : undefined;
    if (hit) return hit;
  }
  return undefined;
}
const blockOf = (s: Slide | undefined, id: string) => s?.layers.map((l) => findBlock(l.blocks, id)).find(Boolean);

// Whether a fix still has the thing it would change. False for objects a
// slide only borrows from a master or a symbol: a change there reaches other
// slides, where it may not be right.
export function canFix(project: Project, op: FixOp): boolean {
  if (!('slideId' in op)) return true;
  const slide = project.slides.find((s) => s.id === op.slideId);
  if (!slide) return false;
  if ('blockId' in op) return !!blockOf(slide, op.blockId);
  if ('triggerId' in op) return slide.triggers.some((t) => t.id === op.triggerId);
  return true;
}

function apply(p: Project, op: FixOp): void {
  if (op.kind === 'player') { p.player = { ...defaultPlayerSettings(), ...p.player, ...op.set }; return; }
  if (op.kind === 'review') { p.reviewed = [...new Set([...(p.reviewed ?? []), op.key])]; return; }
  if (op.kind === 'unreview') { delete p.reviewed; return; }
  const slide = p.slides.find((s) => s.id === op.slideId)!;
  if (op.kind === 'readingOrder') { slide.focusOrder = readingOrder(slide); return; }
  if (op.kind === 'keyboard') {
    const found = mouseOnlyTriggers(slide).find((m) => m.trigger.id === op.triggerId);
    if (!found?.certain) return;
    // A second click trigger would fire on the slide a double-click opens,
    // so that one changes; the others keep working and get a click beside them.
    if (found.trigger.event === 'onDoubleClick') { found.trigger.event = 'onClick'; return; }
    const copyOf = (t: Trigger, event: Trigger['event']): Trigger => ({ ...structuredClone(t), id: uid('trg'), event });
    const at = slide.triggers.indexOf(found.trigger) + 1;
    slide.triggers.splice(at, 0, copyOf(found.trigger, 'onClick'), ...found.leave.map((t) => copyOf(t, 'onLoseFocus')));
    return;
  }
  const block = blockOf(slide, op.blockId)!;
  if (op.kind === 'videoControls') (block.props as VideoProps).controls = true;
  if (op.kind === 'transcript') { const a = block.props as AudioProps; if (a.spoken) a.transcript = a.spoken; }
  if (op.kind === 'textSize') { const t = textPropsOf(block); if (t) t.fontSize = op.size; }
  if (op.kind === 'contrast') {
    fixContrast(block, op.behind, op.need, p.theme);
    // Translations carry the same colors in their own words. The original
    // they were made from is kept in step, or they would read as out of date.
    const mine = `${slide.id}|${block.id}|`;
    for (const l of p.languages ?? []) for (const bag of [l.values, l.seen]) {
      for (const [id, v] of Object.entries(bag ?? {})) if (id.startsWith(mine) && id.endsWith('html') && typeof v === 'string') (bag as Record<string, unknown>)[id] = readableHtml(v, op.behind, op.need, p.theme);
    }
  }
}

// Applies fixes to the draft in the course's original language, whichever
// one is on screen. Returns how many could be applied.
export function applyFixes(p: Project, ops: FixOp[]): number {
  const code = p.viewing?.code;
  if (code) leaveLanguage(p);
  let n = 0;
  for (const op of ops) if (canFix(p, op)) { apply(p, op); n++; }
  if (code) enterLanguage(p, code);
  return n;
}
