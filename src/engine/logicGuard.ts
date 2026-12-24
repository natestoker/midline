import { randomRange } from '../shared/randomVariable';
import type { Action, Block, Project, Slide, Trigger } from '../schema/types';
import { bankKeepsAll } from './banks';
import { SELF_TARGET } from '../schema/types';

// Logic Guard: trigger setups that are valid on paper but don't do what the
// author meant. Each finding names the slide and the trigger, layer or
// variable, so the Issues pill and the Publish dialog can jump straight to
// it. Pure: reads the project, never changes it.
//
// The idea comes from CourseCraft's "Logic Guard" check list
// (github.com/ad1-kamath/coursecraft, MIT or Apache-2.0). Only the list of
// mistakes was borrowed; the code is ours.

export type LogicKind =
  | 'afterJump'      // slide actions after a jump in the same trigger
  | 'layerNeverShown'
  | 'layerNoClose'
  | 'varNeverChanges'
  | 'keyTwice'
  | 'keyOnButton';

export interface LogicFinding {
  kind: LogicKind;
  slideId: string;
  triggerId?: string;
  layerId?: string;
  variableId?: string;
  title: string;
  detail: string;
}

// Actions that leave the slide. The runtime ends the event there (v6.52),
// so anything after one in the same trigger never runs. Restart slide is not
// one of them: it re-enters the same slide and later actions still run.
const JUMPS = new Set<Action['type']>(['goToSlide', 'goToScene', 'nextSlide', 'prevSlide', 'exitCourse', 'reviewResults']);

// True when a slide keeps its place in every learner's order: it is in no
// bank, or its bank draws all of its slides without shuffling.
function staysPut(project: Project, slideId: string): boolean {
  const bank = (project.banks ?? []).find((b) => b.slideIds.includes(slideId));
  if (!bank) return true;
  const members = bank.slideIds.filter((id) => project.slides.some((s) => s.id === id && !s.lightbox));
  // A one-slide bank can't reorder or drop anything (Codex, #16).
  if (members.length <= 1) return true;
  return bankKeepsAll(bank, members);
}

function walk(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));
}

const live = (t: Trigger) => t.enabled !== false;

// Author code can do anything. Where a slide has some, assume it might be
// the thing that shows the layer or sets the variable, rather than cry wolf.
function slideCode(slide: Slide): string {
  const fromTriggers = slide.triggers.flatMap((t) => t.actions).map((a) => (a.type === 'executeJs' ? a.code : '')).join('\n');
  const fromBlocks = slide.layers.flatMap((l) => walk(l.blocks))
    .map((b) => (b.type === 'code' ? String((b.props as { js?: string }).js ?? '') : '')).join('\n');
  return fromTriggers + '\n' + fromBlocks;
}

const KEY_NAMES: Record<string, string> = { ' ': 'Space', Enter: 'Enter' };
const keyName = (k: string) => KEY_NAMES[k] ?? (k.length === 1 ? k.toUpperCase() : k);
const norm = (k: string) => (k.length === 1 ? k.toLowerCase() : k);

// Variables a block writes by itself (a slider's value, a question's
// "correct" flag). Their names follow <prefix>_<blockId>_<suffix>.
function blockWritten(project: Project): Set<string> {
  const ids = new Set(project.slides.flatMap((s) => s.layers.flatMap((l) => walk(l.blocks).map((b) => b.id))));
  const out = new Set<string>();
  // Blocks bound to a variable (text entry fields, sliders, dials) write it.
  for (const s of project.slides) for (const l of s.layers) for (const b of walk(l.blocks)) {
    const bound = (b.props as { variableId?: string }).variableId;
    if (bound) out.add(bound);
  }
  for (const v of project.variables) {
    const m = /^[a-z]+_(.+)_(value|correct|done)$/.exec(v.name);
    if (m && ids.has(m[1])) out.add(v.id);
  }
  return out;
}

export function logicFindings(project: Project): LogicFinding[] {
  const out: LogicFinding[] = [];
  const slideNo = (s: Slide) => project.slides.indexOf(s) + 1;
  const allTriggers = project.slides.flatMap((s) => s.triggers.filter(live).map((t) => ({ s, t })));
  const allActions = allTriggers.flatMap(({ s, t }) => t.actions.map((a) => ({ s, t, a })));
  const allCode = project.slides.map(slideCode).join('\n');

  for (const slide of project.slides) {
    const n = slideNo(slide);
    const code = slideCode(slide);

    // 1. Actions placed after a jump. Leaving the slide ends the event, so
    // they never run.
    // Next on the last slide and Previous on the first go nowhere, so the
    // event carries on there and is not a jump. Only when that slide is sure
    // to stay at the end: a bank that draws some of its slides or shuffles
    // them can move it (Codex, #14).
    const playable = project.slides.filter((s) => !s.lightbox);
    const isJump = (a: Action) =>
      JUMPS.has(a.type) &&
      !(a.type === 'nextSlide' && playable[playable.length - 1]?.id === slide.id && staysPut(project, slide.id)) &&
      !(a.type === 'prevSlide' && playable[0]?.id === slide.id && staysPut(project, slide.id));
    for (const t of slide.triggers.filter(live)) {
      const jumpAt = t.actions.findIndex(isJump);
      if (jumpAt < 0) continue;
      const late = t.actions.length - jumpAt - 1;
      if (late <= 0) continue;
      out.push({
        kind: 'afterJump', slideId: slide.id, triggerId: t.id,
        title: 'Actions after a jump never run',
        detail: `Slide ${n}: a trigger leaves the slide, and ${late === 1 ? 'the action after that is' : `the ${late} actions after that are`} dropped. Move ${late === 1 ? 'it' : 'them'} above the jump.`
      });
    }

    // 2 and 3. Layers.
    // A freeform question shows its feedback layers itself.
    const feedback = new Set([slide.question?.correctLayerId, slide.question?.incorrectLayerId, slide.question?.tryAgainLayerId]);
    const shows = (layerId: string) => feedback.has(layerId) || allActions.some(({ a }) => a.type === 'showLayer' && a.layerId === layerId);
    // Showing a layer set to "hide other layers" hides this one too.
    const hides = (layerId: string) => allActions.some(({ a }) => (a.type === 'hideLayer' && a.layerId === layerId)
      || (a.type === 'showLayer' && a.layerId !== layerId && slide.layers.some((l) => l.id === a.layerId && l.hideOthers)));
    slide.layers.forEach((layer, i) => {
      if (i === 0) return;
      const mentioned = code.includes(layer.name) || code.includes(layer.id);
      if (!layer.visibleByDefault && !shows(layer.id) && !mentioned) {
        out.push({
          kind: 'layerNeverShown', slideId: slide.id, layerId: layer.id,
          title: `Layer "${layer.name}" is never shown`,
          detail: `Slide ${n}: it starts hidden and no trigger shows it. Add a Show layer trigger, or delete the layer.`
        });
        return;
      }
      // A modal layer blocks the slide behind it. If nothing on it hides it
      // or leaves the slide, the learner is stuck until they find Next.
      if (!(layer.modal || layer.blockBase) || mentioned || hides(layer.id)) return;
      const onLayer = new Set(walk(layer.blocks).map((b) => b.id));
      const exit = slide.triggers.filter(live).some((t) =>
        t.sourceBlockId && onLayer.has(t.sourceBlockId) && t.actions.some((a) => JUMPS.has(a.type) || a.type === 'completeCourse'));
      const timedExit = !!layer.timeline?.autoAdvance;
      if (!exit && !timedExit) {
        out.push({
          kind: 'layerNoClose', slideId: slide.id, layerId: layer.id,
          title: `Layer "${layer.name}" can't be closed`,
          detail: `Slide ${n}: it covers the slide and blocks clicks, but no trigger hides it and nothing on it leaves the slide. Add a Close button with a Hide layer trigger.`
        });
      }
    });

    // 5 and 6. Keys.
    const keyed = slide.triggers.filter((t) => live(t) && t.event === 'onKeyPress' && t.key);
    const byKey = new Map<string, Trigger[]>();
    for (const t of keyed) byKey.set(norm(t.key!), [...(byKey.get(norm(t.key!)) ?? []), t]);
    for (const [k, list] of byKey) {
      const plain = list.filter((t) => t.conditions.length === 0);
      if (plain.length > 1) {
        out.push({
          kind: 'keyTwice', slideId: slide.id, triggerId: plain[1].id,
          title: `Two triggers use the ${keyName(k)} key`,
          detail: `Slide ${n}: both run on every press, with no conditions to choose between them. Merge them, or add conditions.`
        });
      }
    }
    const hasClickable = slide.triggers.some((t) => live(t) && t.event === 'onClick' && t.sourceBlockId && t.sourceBlockId !== SELF_TARGET)
      || slide.layers.some((l) => walk(l.blocks).some((b) => b.type === 'button'));
    if (hasClickable) {
      const clash = keyed.find((t) => t.key === 'Enter' || t.key === ' ');
      if (clash) {
        out.push({
          kind: 'keyOnButton', slideId: slide.id, triggerId: clash.id,
          title: `The ${keyName(clash.key!)} key also presses buttons`,
          detail: `Slide ${n}: a keyboard learner presses ${keyName(clash.key!)} to click the button that has focus, and that runs this key trigger too. Pick another key.`
        });
      }
    }
  }

  // 4. Variables that a condition reads but nothing ever changes, so the
  // condition always gives the same answer.
  const written = blockWritten(project);
  const changes = (id: string) => allActions.some(({ a }) =>
    (a.type === 'setVariable' || a.type === 'adjustVariable' || a.type === 'resetVariable' || a.type === 'mathVariable') && a.variableId === id);
  for (const v of project.variables) {
    if (written.has(v.id) || changes(v.id) || randomRange(v) || allCode.includes(v.name)) continue;
    const reader = allTriggers.find(({ t }) => t.conditions.some((c) => !c.blockId && !c.score && c.variableId === v.id)
      || (t.event === 'onVariableChange' && t.watchVariableId === v.id));
    if (!reader) continue;
    out.push({
      kind: 'varNeverChanges', slideId: reader.s.id, triggerId: reader.t.id, variableId: v.id,
      title: `Variable "${v.name}" never changes`,
      detail: `Slide ${slideNo(reader.s)}: a trigger checks it, but no trigger or block ever sets it, so it is always ${JSON.stringify(v.defaultValue)}.`
    });
  }

  return out;
}
