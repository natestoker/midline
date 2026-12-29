import { useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../../state/projectStore';
import { useUiStore } from '../../state/uiStore';
import { Lucide } from '../lucide';
import { tutorialById } from './tutorials';
import { lookNow, useTutorials } from './tutorialStore';
import type { TutTarget } from './targets';

// The running tutorial: a bar between the ribbon and the workspace, so it never
// covers the thing it is talking about, and a ring around that thing. The rest
// of the editor stays live.

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]';

const find = (name: TutTarget) => document.querySelector<HTMLElement>(`[data-tut="${name}"]`);

// Really on screen: has a size, and nothing (a dialog, a scrolled panel) hides it.
function visible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  return !!hit && (el.contains(hit) || hit.contains(el) && hit.closest('[role="dialog"]') === el.closest('[role="dialog"]'));
}

function Ring({ targets }: { targets: TutTarget[] }) {
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useEffect(() => {
    const place = () => {
      const el = targets.map(find).find((e): e is HTMLElement => !!e && visible(e));
      const r = el?.getBoundingClientRect();
      setBox((b) => {
        if (!r) return null;
        const n = { left: Math.round(r.left) - 4, top: Math.round(r.top) - 4, width: Math.round(r.width) + 8, height: Math.round(r.height) + 8 };
        return b && b.left === n.left && b.top === n.top && b.width === n.width && b.height === n.height ? b : n;
      });
    };
    place();
    const t = window.setInterval(place, 200);
    return () => window.clearInterval(t);
  }, [targets]);
  return box ? <div className="tut-ring" style={box} aria-hidden="true" /> : null;
}

export const TUTORIAL_BAR_ID = 'tutorial-bar';

export function TutorialBar() {
  const running = useTutorials((s) => s.running);
  const t = running && tutorialById(running.id);
  return t ? <Bar key={t.id} /> : null;
}

function Bar() {
  const running = useTutorials((s) => s.running)!;
  const start = useTutorials((s) => s.start)!;
  const seen = useTutorials((s) => s.seen);
  const { go, stop, see, begin } = useTutorials.getState();
  // These subscriptions redraw the bar whenever something a step looks at changes.
  useProjectStore((s) => s.project);
  useProjectStore((s) => s.selection);
  useUiStore((s) => `${s.previewOpen}${s.publishOpen}${s.tool}${!!s.storyImportReport}${s.phoneView}`);

  const t = tutorialById(running.id)!;
  const n = running.step;
  const step = t.steps[n];
  const now = lookNow();
  const { preview, publish, report, phone } = now.open;
  useEffect(() => { see({ preview, publish, report, phone }); }, [see, preview, publish, report, phone]);
  const did = !!step?.done?.(now, start, seen);

  // A finished step moves on by itself, after a moment to see that it worked.
  useEffect(() => {
    if (!did || step?.wait) return;
    const id = window.setTimeout(() => go(n + 1), 700);
    return () => window.clearTimeout(id);
  }, [did, step, n, go]);

  // Opened from a dialog: that dialog hands focus back as it closes, so wait for it.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const id = window.setTimeout(() => ref.current?.focus({ preventScroll: true }), 80);
    return () => window.clearTimeout(id);
  }, []);

  const showMe = () => {
    step.show?.();
    window.setTimeout(() => {
      const el = step.targets.map(find).find((e): e is HTMLElement => !!e && e.getClientRects().length > 0);
      if (!el) return;
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      // The stage takes no focus of its own; an object on it is now selected.
      if (el.dataset.tut === 'stage') return;
      (el.matches(FOCUSABLE) ? el : el.querySelector<HTMLElement>(FOCUSABLE))?.focus({ preventScroll: true });
    }, 120);
  };

  const next = t.next ? tutorialById(t.next) : undefined;
  const where = step ? `Step ${n + 1} of ${t.steps.length}` : 'Finished';
  const text = step ? step.text : t.end;
  return (
    <>
      <section className="tut-bar" id={TUTORIAL_BAR_ID} ref={ref} tabIndex={-1} aria-label={`Tutorial: ${t.title}`}>
        <div className="tut-where">
          <b>{t.title}</b>
          <span className={did ? 'ok' : undefined}>{did ? <><Lucide name="check" size={13} /> Done</> : where}</span>
        </div>
        <p className="tut-text">{text}</p>
        <div className="tut-actions">
          {step && (step.show || step.targets[0] !== 'stage') && <button type="button" className="btn btn-ghost" title="Go to the control this step is about" onClick={showMe}>Show me</button>}
          {step && n > 0 && <button type="button" className="btn btn-ghost" onClick={() => go(n - 1)}>Back</button>}
          {step && <button type="button" className={`btn${did || !step.done ? ' btn-accent' : ''}`} onClick={() => go(n + 1)}>{step.done && !did ? 'Skip' : 'Next'}</button>}
          {!step && <button type="button" className="btn btn-ghost" onClick={() => { stop(); useUiStore.getState().setTool('tutorials'); }}>All tutorials</button>}
          {!step && next && <button type="button" className="btn btn-accent" onClick={() => begin(next.id)}>Next: {next.title}</button>}
          <button type="button" className="cs-icon-btn" aria-label={step ? 'Stop the tutorial' : 'Close the tutorial'} title={step ? 'Stop. Your place is kept under Help, Tutorials.' : 'Close'} onClick={() => {
            stop();
            if (step) useUiStore.getState().setToast({ message: 'Your place is kept. Pick it up from Help, Tutorials.' });
            document.querySelector<HTMLElement>('[data-tut="help"]')?.focus();
          }}><Lucide name="x" size={16} /></button>
        </div>
      </section>
      <div className="sr-only" role="status">{`${where}. ${text}`}</div>
      {step && <Ring targets={step.targets} />}
    </>
  );
}

// F1: opens the list, or with a tutorial running goes to its bar and back, so a
// keyboard author is not tabbing across the editor after every step.
let cameFrom: HTMLElement | null = null;
export function tutorialKey() {
  const bar = document.getElementById(TUTORIAL_BAR_ID);
  const at = document.activeElement as HTMLElement | null;
  if (!bar) {
    const u = useUiStore.getState();
    if (!u.tool || u.tool === 'tutorials') u.setTool(u.tool ? null : 'tutorials');
  } else if (bar.contains(at)) {
    if (cameFrom?.isConnected) cameFrom.focus();
  } else if (!at?.closest('[role="dialog"]')) {
    cameFrom = at;
    bar.focus({ preventScroll: true });
  }
}
