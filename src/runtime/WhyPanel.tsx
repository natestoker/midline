import type { Project, Slide, Trigger } from '../schema/types';
import type { Runtime, WhyEvent, WhyStep } from '../engine/runtime';
import { describeCondition, describeTrigger } from '../engine/describeTrigger';
import { blockDisplayName } from '../shared/blockName';

// Preview only. After each click, key or Submit, says in plain words which
// triggers ran and which didn't, and why not: switched off, a condition
// that was false (with the value it saw), a disabled block, or a layer on
// top taking the clicks. Each trigger links back to the editor.
//
// The idea is CourseCraft's Preview "Why?" panel
// (github.com/ad1-kamath/coursecraft, MIT or Apache-2.0); the code is ours.

function findTrigger(project: Project, id: string): { slide: Slide; trigger: Trigger } | null {
  for (const slide of project.slides) {
    const trigger = slide.triggers.find((t) => t.id === id);
    if (trigger) return { slide, trigger };
  }
  return null;
}

function findBlockName(project: Project, id: string | undefined): string {
  if (!id) return 'something';
  const walk = (blocks: Slide['layers'][number]['blocks']): string | null => {
    for (const b of blocks) {
      if (b.id === id) return blockDisplayName(b);
      if (b.type === 'group') {
        const hit = walk((b.props as { blocks: Slide['layers'][number]['blocks'] }).blocks);
        if (hit) return hit;
      }
    }
    return null;
  };
  for (const s of project.slides) for (const l of s.layers) {
    const hit = walk(l.blocks);
    if (hit) return hit;
  }
  return 'a deleted block';
}

const KEYS: Record<string, string> = { ' ': 'Space', Enter: 'Enter', Escape: 'Escape', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', ArrowUp: 'Up arrow', ArrowDown: 'Down arrow' };

function headline(project: Project, e: WhyEvent): string {
  switch (e.what) {
    case 'click': return `You clicked ${findBlockName(project, e.blockId)}`;
    case 'doubleClick': return `You double-clicked ${findBlockName(project, e.blockId)}`;
    case 'rightClick': return `You right-clicked ${findBlockName(project, e.blockId)}`;
    case 'swipe': return `You swiped ${e.swipeDir ?? 'left'}`;
    case 'key': return `You pressed ${KEYS[e.key ?? ''] ?? (e.key ?? '').toUpperCase()}`;
    case 'submit': return 'You pressed Submit';
    case 'next': return 'You pressed Next';
    case 'back': return 'You pressed Back';
    case 'intersect': return `${findBlockName(project, e.blockId)} and ${findBlockName(project, e.targetId)} started or stopped overlapping`;
    case 'drop': return e.targetId ? `You dropped ${findBlockName(project, e.blockId)} on ${findBlockName(project, e.targetId)}` : `You dropped ${findBlockName(project, e.blockId)} on nothing`;
  }
}

function blockedText(project: Project, e: WhyEvent): string | null {
  const b = e.blocked;
  if (!b) return null;
  if (b.reason === 'disabled') return 'Nothing ran: this object is disabled, so it ignores clicks.';
  if (b.reason === 'noTrigger') return e.what === 'drop' ? 'Nothing ran: no drop on trigger names this target.' : 'Nothing ran: this object has no click trigger.';
  const slide = project.slides.find((s) => s.id === e.slideId);
  const layer = slide?.layers.find((l) => l.id === b.layerId);
  return `Nothing ran: layer ${layer ? `"${layer.name}"` : 'above it'} covers the slide and takes the clicks until it is hidden.`;
}

const show = (v: unknown) => (typeof v === 'string' ? `"${v}"` : v === null || v === undefined ? 'empty' : String(v));

function Step({ project, step, onOpen }: { project: Project; step: WhyStep; onOpen?: (slideId: string, triggerId: string) => void }) {
  const hit = findTrigger(project, step.triggerId);
  if (!hit) return null;
  const { slide, trigger } = hit;
  const label = step.result === 'ran' ? 'Ran' : step.result === 'off' ? 'Off' : step.result === 'left' ? 'Skipped' : "Didn't run";
  return (
    <li className={`player-why-step why-${step.result}`}>
      <span className="player-why-tag">{label}</span>
      <span className="player-why-text">
        {describeTrigger(trigger, slide, project).replace(/^Off: /, '')}
        {step.result === 'off' && <span className="player-why-reason">It is switched off in the editor.</span>}
        {step.result === 'left' && <span className="player-why-reason">An earlier trigger left the slide, so the rest of this event was dropped.</span>}
        {step.failed?.map((f) => {
          const c = trigger.conditions[f.index];
          if (!c) return null;
          return (
            <span key={f.index} className="player-why-reason">
              Needed {describeCondition(c, slide, project)}, but {c.blockId ? 'it was' : c.score ? 'the score was' : 'it was'} {show(f.saw)}.
            </span>
          );
        })}
      </span>
      {onOpen && (
        <button type="button" className="player-why-open" onClick={() => onOpen(slide.id, trigger.id)}>Open trigger</button>
      )}
    </li>
  );
}

export function WhyPanel({ project, runtime, onClose, onOpenTrigger }: {
  project: Project;
  runtime: Runtime;
  onClose: () => void;
  onOpenTrigger?: (slideId: string, triggerId: string) => void;
}) {
  const log = runtime.getWhy();
  return (
    <div className="player-inspector player-why" role="dialog" aria-label="Why did that happen">
      <div className="player-inspector-head">
        <span>Why?</span>
        <span>
          {log.length > 0 && <button type="button" className="player-why-clear" onClick={() => runtime.clearWhy()}>Clear</button>}
          <button className="player-info-close" aria-label="Close" onClick={onClose}>×</button>
        </span>
      </div>
      <div className="player-inspector-body player-why-body" aria-live="polite">
        {log.length === 0 && <div className="player-inspector-empty">Click something in the course. Each click, key and Submit shows up here with the triggers it ran.</div>}
        {log.map((e, i) => (
          <section key={e.id} className={`player-why-event${i === 0 ? ' latest' : ''}`}>
            <div className="player-why-head">{headline(project, e)}</div>
            {blockedText(project, e) && <p className="player-why-blocked">{blockedText(project, e)}</p>}
            {e.steps.length > 0 && (
              <ul className="player-why-steps">
                {e.steps.map((s, k) => <Step key={k} project={project} step={s} onOpen={onOpenTrigger} />)}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
