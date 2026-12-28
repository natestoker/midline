import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { runChecks, type Check } from '../publish/checks';
import { fixesOf, runFixes } from './runFixes';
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
  // Checks that cover several objects (images with no alt text) list each
  // one with its picture. Show selects it on its slide and flashes it on the
  // stage, and the list stays open so the author can work down it.
  const find = (slideId: string, blockId: string) => {
    const slide = project.slides.find((s) => s.id === slideId);
    if (!slide) return null;
    for (const layer of slide.layers) {
      const block = findBlock(layer.blocks, blockId);
      if (block) return { slide, layer, block };
    }
    return null;
  };
  const show = (slideId: string, blockId: string, triggerId?: string) => {
    const hit = find(slideId, blockId);
    if (!hit) return;
    select({ slideId, layerId: hit.layer.id, blockId, blockIds: [blockId] });
    if (triggerId) { setRightTab('triggers'); setFocusTriggerId(triggerId); }
    else setRightTab('inspect');
    // Flash the block once the stage has drawn the selection.
    window.setTimeout(() => {
      const el = document.querySelector('.stage-block.selected');
      if (!el) return;
      el.classList.remove('issue-flash');
      void (el as HTMLElement).offsetWidth;
      el.classList.add('issue-flash');
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      window.setTimeout(() => el.classList.remove('issue-flash'), 1800);
    }, 80);
  };
  const markDecorative = (slideId: string, blockId: string) => {
    show(slideId, blockId);
    updateBlock(blockId, (b) => { b.aria = 'exclude'; });
  };
  const saveAlt = (slideId: string, blockId: string, alt: string) => {
    if (!alt.trim()) return;
    show(slideId, blockId);
    updateBlock(blockId, (b) => { (b.props as { alt?: string }).alt = alt.trim(); });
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
        <div className={`issues-pop${issues.some((c) => c.items) ? ' docked' : ''}`} role="dialog" aria-label="Issues in this course">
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
                  {(fixesOf(c).length > 1 || c.op || c.tool || c.settings || c.review) && (
                    <span className="issues-actions">
                      {fixesOf(c).length > 1 && <button type="button" className="btn" aria-label={`Fix all ${fixesOf(c).length}: ${c.title}`} onClick={() => runFixes(fixesOf(c))}>Fix all {fixesOf(c).length}</button>}
                      {c.op && <button type="button" className="btn" onClick={() => runFixes([c.op!])}>{c.opLabel ?? 'Fix'}</button>}
                      {c.tool && <button type="button" className="btn" title="Uses the AI service you set up. You check every draft before it is added." onClick={() => { setOpen(false); useUiStore.getState().setTool(c.tool!.id); }}>{c.tool.label}</button>}
                      {c.settings && <button type="button" className="btn" onClick={() => { setOpen(false); useUiStore.getState().setCourseSettings(c.settings!.section); }}>{c.settings.label}</button>}
                      {c.review && <button type="button" className="btn btn-ghost" aria-label={`Mark as fine: ${c.title}`} onClick={() => runFixes([{ kind: 'review', key: c.review! }], 'Marked as fine.')}>This is fine</button>}
                    </span>
                  )}
                  {c.items ? (
                    <ul className="issues-sub" aria-label={c.title}>
                      {c.items.map((it) => {
                        const hit = find(it.slideId, it.blockId);
                        const src = hit ? String((hit.block.props as { src?: string }).src ?? '') : '';
                        // Objects other than pictures (low-contrast text, say)
                        // get a plain row: their name and a Show button.
                        if (hit && hit.block.type !== 'image') return (
                          <li key={`${it.blockId}/${it.triggerId ?? ''}`} className="issues-sub-item">
                            <div className="issues-sub-body">
                              <span className="issues-sub-name">{it.label}</span>
                            </div>
                            <span className="issues-sub-acts">
                              {it.op && <button type="button" className="btn" aria-label={`Fix ${it.label}`} onClick={() => { show(it.slideId, it.blockId); runFixes([it.op!]); }}>Fix</button>}
                              <button type="button" className="btn btn-ghost" aria-label={`Show ${it.label} on its slide`} onClick={() => show(it.slideId, it.blockId, it.triggerId)}>Show</button>
                              {it.review && <button type="button" className="btn btn-ghost" aria-label={`Mark as fine: ${it.label}`} onClick={() => runFixes([{ kind: 'review', key: it.review! }], 'Marked as fine.')}>This is fine</button>}
                            </span>
                          </li>
                        );
                        return (
                          <li key={it.blockId} className="issues-sub-item">
                            <button type="button" className="issues-thumb" title="Show this image on its slide" aria-label={`Show ${it.label} on its slide`} onClick={() => show(it.slideId, it.blockId)}>
                              {src ? <img src={src} alt="" /> : <Lucide name="image" size={18} />}
                            </button>
                            <div className="issues-sub-body">
                              <span className="issues-sub-name">{it.label}</span>
                              <form className="issues-alt" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget.elements.namedItem('alt') as HTMLInputElement; saveAlt(it.slideId, it.blockId, f.value); }}>
                                <input className="input" name="alt" aria-label={`Alt text for ${it.label}`} placeholder="Alt text" onFocus={() => show(it.slideId, it.blockId)} />
                                <button type="submit" className="btn">Save</button>
                                <button type="button" className="btn btn-ghost" title="This image adds nothing a screen reader user needs. Leave it out for them." onClick={() => markDecorative(it.slideId, it.blockId)}>Decorative</button>
                              </form>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : c.fix && (
                    <span className="issues-actions">
                      <button type="button" className="btn" onClick={() => go(c)}>{c.fix.label}</button>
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
