import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { runChecks, type Check } from '../publish/checks';
import type { Block } from '../schema/types';
import { Lucide } from './lucide';

// A count of things that need attention, always on screen next to the save
// status: broken triggers and the accessibility checks. It is the same list
// the Publish dialog shows (publish/checks.ts), minus the passes, so authors
// see problems while they work instead of at the end. Hidden at zero.

function findBlock(blocks: Block[], id: string): Block | null {
  for (const b of blocks) {
    if (b.id === id) return b;
    if (b.type === 'group') {
      const hit = findBlock((b.props as { blocks: Block[] }).blocks, id);
      if (hit) return hit;
    }
  }
  return null;
}

export function IssuesPill() {
  const project = useProjectStore((s) => s.project);
  const select = useProjectStore((s) => s.select);
  const updateBlock = useProjectStore((s) => s.updateBlock);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const setFocusTriggerId = useUiStore((s) => s.setFocusTriggerId);
  // Deferred: the checks walk the whole course, so they trail typing.
  const deferred = useDeferredValue(project);
  const issues = useMemo(
    () => runChecks(deferred, 'web').filter((c) => c.sev !== 'pass' && !c.compress),
    [deferred]
  );
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); wrap.current?.querySelector('button')?.focus(); } };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open]);
  useEffect(() => { if (!issues.length) setOpen(false); }, [issues.length]);

  if (!issues.length) return null;
  const errors = issues.filter((c) => c.sev === 'error').length;

  const go = (c: Check) => {
    if (!c.fix) return;
    const slide = project.slides.find((s) => s.id === c.fix!.slideId);
    if (!slide) return;
    select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: c.fix.blockId ?? null, blockIds: c.fix.blockId ? [c.fix.blockId] : [] });
    if (c.fix.triggerId) { setRightTab('triggers'); setFocusTriggerId(c.fix.triggerId); }
    else setRightTab('inspect');
    setOpen(false);
  };
  // One-click fix for an image that is only decoration: leave it out for
  // screen readers. Offered beside "Add alt text", never applied on its own.
  const isImage = (c: Check) => {
    if (!c.fix?.blockId) return false;
    const slide = project.slides.find((s) => s.id === c.fix!.slideId);
    const b = slide && findBlock(slide.layers.flatMap((l) => l.blocks), c.fix.blockId);
    return !!b && b.type === 'image' && /alt text/i.test(c.title);
  };
  const markDecorative = (c: Check) => {
    const slide = project.slides.find((s) => s.id === c.fix!.slideId);
    if (!slide) return;
    select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: c.fix!.blockId!, blockIds: [c.fix!.blockId!] });
    updateBlock(c.fix!.blockId!, (b) => { b.aria = 'exclude'; });
  };

  const label = `${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}`;
  return (
    <div className="issues" ref={wrap}>
      <button
        type="button"
        className={`issues-pill${errors ? ' err' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Things to fix before publishing: broken triggers and accessibility checks"
        onClick={() => setOpen((v) => !v)}
      >
        <Lucide name="triangle-alert" size={13} />
        <span>{label}</span>
      </button>
      {open && (
        <div className="issues-pop" role="dialog" aria-label="Issues in this course">
          <div className="issues-head">
            <strong>{label}</strong>
            <span>{errors ? `${errors} will block publishing` : 'None of these block publishing'}</span>
          </div>
          <ul className="issues-list">
            {issues.map((c, i) => (
              <li key={i} className={`issues-item ${c.sev}`}>
                <Lucide name={c.sev === 'error' ? 'circle-x' : 'triangle-alert'} size={15} className="issues-icon" />
                <div className="issues-text">
                  <span className="issues-title">{c.title}</span>
                  {c.detail && <span className="issues-detail">{c.detail}</span>}
                  {(c.fix || isImage(c)) && (
                    <span className="issues-actions">
                      {c.fix && <button type="button" className="btn" onClick={() => go(c)}>{c.fix.label}</button>}
                      {isImage(c) && <button type="button" className="btn btn-ghost" title="This image adds nothing a screen reader user needs. Leave it out for them." onClick={() => markDecorative(c)}>Mark as decorative</button>}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
