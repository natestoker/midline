import { askName } from './ask';
import { tut } from './tutorials/targets';
import { useEffect, useRef, useState } from 'react';
import { pickedSlides, useProjectStore } from '../state/projectStore';
import { countText, deletePicked, duplicatePicked, letGo, pickAllSlides, pickSlide, pickedToScene, placePicked, setPicked, showPickedSettings, stepPicked } from './manySlides';
import { SlidePickBar } from './SlidePickBar';
import { useUiStore } from '../state/uiStore';
import type { Slide } from '../schema/types';
import { SlidePreview } from './SlidePreview';
import { Lucide } from './lucide';
import { isFeedbackMaster, masterSlides, masterUsers, realSlides } from '../engine/masters';
import { isSymbolSlide, symbolInstances, symbolSlides } from '../engine/symbols';
import { openSymbol } from './symbolNav';
import { addScene, pruneScenes, removeScene, sceneGroups } from '../engine/scenes';

// Thumbnail: a scaled-down render of the real slide (see SlidePreview).
function SlideThumb({ slide, index, label }: { slide: Slide; index: number; label?: string }) {
  return (
    <div className="slide-thumb">
      <SlidePreview slide={slide} />
      <span className="slide-num">{label ?? index + 1}</span>
    </div>
  );
}

export function SlidesPanel() {
  const slides = useProjectStore((s) => s.project.slides);
  const project = useProjectStore((s) => s.project);
  const banks = useProjectStore((s) => s.project.banks);
  const templates = useProjectStore((s) => s.project.templates);
  const selection = useProjectStore((s) => s.selection);
  const select = useProjectStore((s) => s.select);
  const addSlide = useProjectStore((s) => s.addSlide);
  const addMaster = useProjectStore((s) => s.addMaster);
  const addFeedbackMaster = useProjectStore((s) => s.addFeedbackMaster);
  const deleteSlide = useProjectStore((s) => s.deleteSlide);
  const duplicateSlide = useProjectStore((s) => s.duplicateSlide);
  const saveSlideAsTemplate = useProjectStore((s) => s.saveSlideAsTemplate);
  const addSlideFromTemplate = useProjectStore((s) => s.addSlideFromTemplate);
  const deleteTemplate = useProjectStore((s) => s.deleteTemplate);
  const mutate = useProjectStore((s) => s.mutate);
  const record = useProjectStore((s) => s.record);

  const saveTemplate = async (slideId: string, fallback: string) => {
    const name = await askName('Save as a template', 'Name', fallback);
    if (name !== null) saveSlideAsTemplate(slideId, name);
  };

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [renamingScene, setRenamingScene] = useState<string | null>(null);
  const [sceneDraft, setSceneDraft] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const newScene = () => {
    let first: string | null = null;
    mutate((p) => { first = addScene(p, selection.slideId); });
    const p = useProjectStore.getState().project;
    const s = p.slides.find((x) => x.id === first);
    if (s) select({ slideId: s.id, layerId: s.layers[0].id, blockId: null });
  };
  const commitSceneName = (id: string) => {
    mutate((p) => {
      const sc = p.scenes?.find((x) => x.id === id);
      if (sc && sceneDraft.trim()) sc.name = sceneDraft.trim();
    });
    setRenamingScene(null);
  };

  // A click ends every drag, and it must not let the picked slides go.
  const dragged = useRef(false);
  const startSlideDrag = (e: React.PointerEvent, id: string, startIdx: number) => {
    dragged.current = false;
    // With Shift or Ctrl the click picks slides.
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;
    const group = picked.has(id) ? pickedSlides(useProjectStore.getState()).map((s) => s.id) : [id];
    e.stopPropagation();
    e.preventDefault();
    const card = e.currentTarget as HTMLElement;
    card.focus({ preventScroll: true });
    card.setPointerCapture?.(e.pointerId);
    const startY = e.clientY;
    let cur = startIdx;
    const ROW_H = card.offsetHeight + 8; // card height + list gap
    let recorded = false;
    // Near the top or bottom of the list it scrolls, so a slide can go further
    // than what is on screen.
    let list: HTMLElement | null = card.parentElement;
    while (list && !(list.scrollHeight > list.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(list).overflowY))) list = list.parentElement;
    const startScroll = list?.scrollTop ?? 0;
    let y = startY, moved = false;
    const scroller = window.setInterval(() => {
      if (!list || !moved) return;
      const r = list.getBoundingClientRect(), edge = 36;
      const by = y < r.top + edge ? -Math.min(24, (r.top + edge - y) / 2) : y > r.bottom - edge ? Math.min(24, (y - r.bottom + edge) / 2) : 0;
      if (!by) return;
      const before = list.scrollTop;
      list.scrollTop += by;
      if (list.scrollTop !== before) place();
    }, 16);
    const onMove = (ev: PointerEvent) => { y = ev.clientY; if (Math.abs(y - startY) > 4) moved = true; place(); };
    const place = () => {
      const target = Math.max(0, Math.min(realSlides(project).length - 1, startIdx + Math.round((y - startY + (list?.scrollTop ?? 0) - startScroll) / ROW_H)));
      if (target === cur) return;
      if (!recorded) { record(); recorded = true; }
      cur = target;
      dragged.current = true;
      // The slide under the pointer lands at the target, the others with it.
      placePicked(group, target - group.indexOf(id), false);
    };
    const onUp = () => {
      window.clearInterval(scroller);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (recorded) mutate((p) => pruneScenes(p), false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // The selected slide is always on screen in the list: after adding one,
  // Page Down, undo, or a jump from a report.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current?.querySelector('.slide-item.active')?.scrollIntoView({ block: 'nearest' });
  }, [selection.slideId, slides.length]);
  const onSlideKey = (e: React.KeyboardEvent, slide: Slide) => {
    if (e.target !== e.currentTarget) return;
    const st = useProjectStore.getState();
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const many = picked.size > 1;
    if (step && e.altKey && !slide.master) stepPicked(step as 1 | -1);
    else if (step && e.shiftKey && !slide.master) {
      // The open slide stays, and the other end of the run moves.
      const list = realSlides(st.project);
      const open = list.findIndex((s) => s.id === selection.slideId);
      const at = list.flatMap((s, i) => (picked.has(s.id) ? [i] : []));
      const end = at.length < 2 ? open : at[0] === open ? at[at.length - 1] : at[0];
      const to = Math.max(0, Math.min(list.length - 1, end + step));
      setPicked(list.slice(Math.min(open, to), Math.max(open, to) + 1).map((s) => s.id), list[open]);
      requestAnimationFrame(() => listRef.current?.querySelector(`[data-slide="${list[to].id}"]`)?.scrollIntoView({ block: 'nearest' }));
    } else if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey) && !slide.master) pickAllSlides();
    else if (e.key === 'Escape' && many) { if (!menu) letGo(); } // Esc on the menu only closes it
    else if (step && !e.altKey) {
      const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('.slide-item') ?? [])];
      const row = rows[rows.indexOf(e.currentTarget as HTMLElement) + step];
      row?.focus();
      row?.click();
    } else if (e.key === 'Enter' || e.key === ' ') (e.currentTarget as HTMLElement).click();
    else if (e.key === 'F2') { setRenamingId(slide.id); setDraft(slide.name); }
    else if (e.key === 'Delete' && many) deletePicked();
    else if (e.key === 'Delete' && slide.id === selection.slideId) removeSlide(slide);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const removeSlide = (slide: Slide) => {
    if (!slide.master && real.length <= 1) return;
    deleteSlide(slide.id);
    useUiStore.getState().setToast({ message: `"${slide.name}" deleted`, action: { label: 'Undo', run: () => useProjectStore.getState().undo() } });
  };
  // Right-click a slide.
  const [menu, setMenu] = useState<{ x: number; y: number; slide: Slide } | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); };
  }, [menu]);

  const real = realSlides(project);
  const masters = masterSlides(project);
  const symbols = symbolSlides(project);
  const editingSymbol = symbols.some((m) => m.id === selection.slideId);
  const [symbolsShown, setSymbolsShown] = useState(() => { try { return localStorage.getItem('midline.symbolsOpen') === '1'; } catch { return false; } });
  const symbolsOpen = symbolsShown || editingSymbol;
  const toggleSymbols = () => {
    const v = !symbolsOpen;
    setSymbolsShown(v);
    try { localStorage.setItem('midline.symbolsOpen', v ? '1' : '0'); } catch { /* ignore */ }
  };
  // Masters start folded so they do not crowd the slides; a master being
  // edited keeps them open.
  const [mastersShown, setMastersShown] = useState(() => { try { return localStorage.getItem('midline.mastersOpen') === '1'; } catch { return false; } });
  const editingMaster = masters.some((m) => m.id === selection.slideId);
  const mastersOpen = mastersShown || editingMaster;
  const toggleMasters = () => {
    const v = !mastersOpen;
    setMastersShown(v);
    try { localStorage.setItem('midline.mastersOpen', v ? '1' : '0'); } catch { /* ignore */ }
    if (!v && editingMaster) { const first = realSlides(project)[0]; if (first) useProjectStore.getState().select({ slideId: first.id, layerId: first.layers[0].id, blockId: null, blockIds: [] }); }
  };
  const picked = new Set(selection.slideIds && selection.slideIds.length > 1 ? selection.slideIds : []);
  const item = (slide: Slide) => {
          const isPicked = picked.has(slide.id);
          const i = slides.indexOf(slide);
          const active = slide.id === selection.slideId;
          return (
            <div
              key={slide.id}
              className={`slide-item ${active ? 'active' : ''}${slide.master ? ' is-master' : ''}${isPicked ? ' picked' : ''}`}
              data-slide={slide.id}
              data-master={slide.master ? '' : undefined}
              tabIndex={active ? 0 : -1}
              role="group"
              aria-label={`${isSymbolSlide(slide) ? 'Symbol' : slide.master ? 'Master' : `Slide ${i + 1}`}: ${slide.name}${isPicked ? ', selected' : ''}`}
              aria-current={active ? 'true' : undefined}
              onKeyDown={(e) => onSlideKey(e, slide)}
              onContextMenu={(e) => {
                if (slide.master) return;
                e.preventDefault();
                if (!active && !isPicked) select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null });
                setMenu({ x: e.clientX, y: e.clientY, slide });
              }}
              onClick={(e) =>
                dragged.current ? (dragged.current = false) : pickSlide(slide, e) ? undefined : isSymbolSlide(slide) ? openSymbol(slide.id) : select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null })
              }
              onDoubleClick={() => { setRenamingId(slide.id); setDraft(slide.name); }}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button') || (e.target as HTMLElement).tagName === 'INPUT') return;
                if (!slide.master) startSlideDrag(e, slide.id, i);
              }}
            >
              <SlideThumb slide={slide} index={i} label={isSymbolSlide(slide) ? 'S' : isFeedbackMaster(slide) ? 'F' : slide.master ? 'M' : undefined} />
              <div className="slide-caption-row">
                {renamingId === slide.id ? (
                  <input
                    className="input input-inline"
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => {
                      mutate((p) => {
                        const s = p.slides.find((sl) => sl.id === slide.id);
                        if (s && draft.trim()) s.name = draft.trim();
                      });
                      setRenamingId(null);
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                  />
                ) : (
                  <span className="slide-name" title={slide.master ? 'Double-click to rename' : 'Double-click to rename; drag to reorder; Ctrl or Shift and click to select more'}>{slide.name}</span>
                )}
                {(() => {
                  const from = slide.drawAgain && banks?.find((b) => b.id === slide.drawAgain!.bankId);
                  if (slide.drawAgain) return <span className="slide-bank-tag" title={from ? `Draws again from question bank "${from.name}"` : 'Its question bank was deleted'}>{from ? from.name : 'no bank'}</span>;
                  const bank = banks?.find((b) => b.slideIds.includes(slide.id));
                  return bank ? <span className="slide-bank-tag" title={`In question bank "${bank.name}"`}>{bank.name}</span> : null;
                })()}
                {isSymbolSlide(slide) && (() => {
                  const uses = symbolInstances(project, slide.id);
                  const where = [...new Set(uses.map((u) => u.slide.name))].join(', ');
                  return <span className="template-usage" title={uses.length ? `Copies on ${where}` : 'No copies placed yet. Place one from Insert, Symbol.'}>{uses.length ? `${uses.length} cop${uses.length === 1 ? 'y' : 'ies'}` : 'unused'}</span>;
                })()}
                {slide.master && !isSymbolSlide(slide) && (() => {
                  // Which slides use it, like Storyline's "find where a layout is used".
                  const users = masterUsers(project, slide.id);
                  const n = users.length;
                  const where = users.map((x) => `${real.indexOf(x) + 1}. ${x.name}`).join(', ');
                  return <span className="template-usage" title={n ? `Used by ${where}` : (isFeedbackMaster(slide) ? 'No layer uses this feedback master yet. Pick it in a layer\'s options.' : 'No slide uses this master yet. Pick it under Slide, Master.')}>{n ? `${n} slide${n === 1 ? '' : 's'}` : 'unused'}</span>;
                })()}
                {active && !isPicked && (
                  <div className="slide-actions" onClick={(e) => e.stopPropagation()}>
                    <button className="btn btn-ghost btn-icon" title={isSymbolSlide(slide) ? 'Duplicate this symbol' : slide.master ? 'Duplicate this master' : 'Duplicate this slide'} aria-label={isSymbolSlide(slide) ? 'Duplicate this symbol' : slide.master ? 'Duplicate this master' : 'Duplicate this slide'}
                      onClick={() => duplicateSlide(slide.id)}><Lucide name="copy" size={14} /></button>
                    {!slide.master && <button className="btn btn-ghost btn-icon" title="Change design: the same words in other layouts" aria-label="Change design"
                      onClick={() => useUiStore.getState().setTool('changeDesign')}><Lucide name="layout-list" size={14} /></button>}
                    {!slide.master && <button className="btn btn-ghost btn-icon" title="Save this slide as a reusable template" aria-label="Save this slide as a template"
                      onClick={() => saveTemplate(slide.id, slide.name)}><Lucide name="panels-top-left" size={14} /></button>}
                    <button className="btn btn-ghost btn-icon btn-danger" title={isSymbolSlide(slide) ? 'Delete symbol (its copies stay as plain objects)' : slide.master ? 'Delete master (slides that use it keep their own objects)' : 'Delete slide (you can undo)'} aria-label={isSymbolSlide(slide) ? 'Delete symbol' : slide.master ? 'Delete master' : 'Delete slide'}
                      disabled={!slide.master && real.length <= 1}
                      onClick={() => removeSlide(slide)}><Lucide name="trash-2" size={14} /></button>
                  </div>
                )}
              </div>
            </div>
          );
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <span>Slides</span>
        <span style={{ display: 'flex', gap: 2 }}>
          <button className="btn btn-ghost btn-icon" {...tut('scene-add')} title="New scene, starting at the selected slide" aria-label="New scene" onClick={newScene}><Lucide name="library" size={14} /></button>
          <button className="btn btn-ghost btn-icon" {...tut('slides-blank-icon')} title="Add a slide after this one (Ctrl+M)" aria-label="Add slide" onClick={addSlide}><Lucide name="plus" size={14} /></button>
          <button className="btn btn-ghost btn-icon" {...tut('slides-ready-icon')} title="Add a ready-made slide" aria-label="Add a ready-made slide" onClick={() => useUiStore.getState().setTool('newSlide')}><Lucide name="panels-top-left" size={14} /></button>
        </span>
      </div>
      <SlidePickBar />
      <div className="panel-body slides-list" ref={listRef}>
        {sceneGroups(project).map((g) => {
          const sc = g.scene;
          const shut = !!sc && collapsed.has(sc.id);
          const list = g.slides.map(item);
          if (!sc) return <div key="all" className="scene-run">{list}</div>;
          const count = `${g.slides.length} slide${g.slides.length === 1 ? '' : 's'}`;
          return (
            <div key={sc.id} className="scene-run" role="group" aria-label={`Scene ${sc.name}`}>
              <div className="scene-header">
                <button className="btn btn-ghost btn-icon" aria-expanded={!shut} aria-label={`${shut ? 'Expand' : 'Collapse'} scene ${sc.name}`}
                  onClick={() => setCollapsed((c) => { const n = new Set(c); if (n.has(sc.id)) n.delete(sc.id); else n.add(sc.id); return n; })}>
                  <Lucide name={shut ? 'chevron-right' : 'chevron-down'} size={14} />
                </button>
                {renamingScene === sc.id ? (
                  <input className="input input-inline" autoFocus aria-label="Scene name" value={sceneDraft}
                    onChange={(e) => setSceneDraft(e.target.value)}
                    onBlur={() => commitSceneName(sc.id)}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenamingScene(null); }} />
                ) : (
                  <span className="scene-name" title="Double-click to rename" onDoubleClick={() => { setRenamingScene(sc.id); setSceneDraft(sc.name); }}>{sc.name}</span>
                )}
                <span className="scene-count">{count}</span>
                <button className="btn btn-ghost btn-icon" title="Rename scene" aria-label={`Rename scene ${sc.name}`}
                  onClick={() => { setRenamingScene(sc.id); setSceneDraft(sc.name); }}><Lucide name="pencil" size={13} /></button>
                <button className="btn btn-ghost btn-icon" title="Remove scene (its slides join the scene before it)" aria-label={`Remove scene ${sc.name}`}
                  onClick={() => mutate((p) => removeScene(p, sc.id))}><Lucide name="x" size={13} /></button>
              </div>
              {!shut && list}
            </div>
          );
        })}
        <div className="slides-add" role="group" aria-label="New slide">
          <button className="btn btn-sm" {...tut('slides-blank')} title="Add an empty slide after the selected one (Ctrl+M)" onClick={addSlide}><Lucide name="plus" size={13} />Blank</button>
          <button className="btn btn-sm" {...tut('slides-ready')} title="Pick a slide with a layout already on it" onClick={() => useUiStore.getState().setTool('newSlide')}><Lucide name="panels-top-left" size={13} />Ready-made</button>
        </div>
        <div className="masters-run" role="group" aria-label="Slide masters">
          <div className="masters-header" {...tut('masters')}>
            <button className="btn btn-ghost btn-icon" aria-expanded={mastersOpen} aria-label={mastersOpen ? 'Fold the masters' : 'Show the masters'} onClick={toggleMasters}>
              <Lucide name={mastersOpen ? 'chevron-down' : 'chevron-right'} size={14} />
            </button>
            <button className="masters-name masters-toggle" onClick={toggleMasters} title="Masters hold objects that show on every slide that uses them, such as a logo or a background">Masters</button>
            {masters.length > 0 && <span className="masters-count">{masters.length}</span>}
            <button className="btn btn-ghost btn-icon" title="New master: objects on it show on every slide that uses it" aria-label="New master" onClick={addMaster}><Lucide name="plus" size={13} /></button>
            <button className="btn btn-ghost btn-icon" title="New feedback master: the shared look of Correct, Incorrect and other feedback layers" aria-label="New feedback master" onClick={addFeedbackMaster}><Lucide name="message-square" size={13} /></button>
          </div>
          {mastersOpen && masters.length === 0 && <p className="masters-hint">A master holds objects that show on every slide that uses it, such as a logo or a background. Add one with +, then pick it under Slide, Master.</p>}
          {mastersOpen && masters.map(item)}
        </div>
        <div className="masters-run symbols-run" role="group" aria-label="Symbols">
          <div className="masters-header">
            <button className="btn btn-ghost btn-icon" aria-expanded={symbolsOpen} aria-label={symbolsOpen ? 'Fold the symbols' : 'Show the symbols'} onClick={toggleSymbols}>
              <Lucide name={symbolsOpen ? 'chevron-down' : 'chevron-right'} size={14} />
            </button>
            <button className="masters-name masters-toggle" onClick={toggleSymbols} title="Symbols are objects you build once and place on any slide. Change the symbol and every copy changes.">Symbols</button>
            {symbols.length > 0 && <span className="masters-count">{symbols.length}</span>}
          </div>
          {symbolsOpen && symbols.length === 0 && <p className="masters-hint">A symbol is a button, picture or group you build once and reuse. Select objects and pick Save as symbol on the Arrange tab, then place copies from Insert, Symbol.</p>}
          {symbolsOpen && symbols.map(item)}
        </div>
      </div>
      {menu && (() => {
        const at = real.findIndex((s) => s.id === menu.slide.id);
        const st = useProjectStore.getState();
        const group = picked.has(menu.slide.id) ? picked.size : 1;
        const row = (label: string, keys: string, fn: () => void, off = false, danger = false) => (
          <button type="button" role="menuitem" disabled={off} className={danger ? 'danger' : undefined} onClick={() => { setMenu(null); fn(); }}><span>{label}</span><kbd>{keys}</kbd></button>
        );
        return (
          <div className="ctx-menu slide-menu" role="menu" aria-label="Slide actions" onPointerDown={(e) => e.stopPropagation()}
            style={{ left: Math.min(menu.x, window.innerWidth - 230), top: Math.min(menu.y, window.innerHeight - 370) }}>
            {group > 1 ? (
              <>
                {row(`Duplicate ${countText(group)}`, '', duplicatePicked)}
                {row('Look, background and more…', '', () => showPickedSettings())}
                <hr />
                {row('Move up', 'Alt+Up', () => stepPicked(-1))}
                {row('Move down', 'Alt+Down', () => stepPicked(1))}
                {row('New scene of these slides', '', () => pickedToScene(null))}
                <hr />
                {row(`Delete ${countText(group)}`, 'Del', deletePicked, group >= real.length, true)}
              </>
            ) : (<>
            {row('New slide after this', 'Ctrl+M', addSlide)}
            {row('Ready-made slide…', '', () => useUiStore.getState().setTool('newSlide'))}
            {row('Duplicate', '', () => duplicateSlide(menu.slide.id))}
            {row('Rename', 'F2', () => { setRenamingId(menu.slide.id); setDraft(menu.slide.name); })}
            {row('Change design…', '', () => useUiStore.getState().setTool('changeDesign'))}
            <hr />
            {row('Move up', 'Alt+Up', () => st.moveSlide(menu.slide.id, -1), at <= 0)}
            {row('Move down', 'Alt+Down', () => st.moveSlide(menu.slide.id, 1), at >= real.length - 1)}
            {row('Start a scene here', '', newScene)}
            {row('Preview from here', 'Ctrl+Enter', () => useUiStore.getState().setPreviewOpen(true, menu.slide.id))}
            <hr />
            {row('Delete', 'Del', () => removeSlide(menu.slide), real.length <= 1, true)}
            </>)}
          </div>
        );
      })()}
      {templates && templates.length > 0 && (
        <div className="templates-section">
          <div className="templates-header">Templates</div>
          {templates.map((t) => {
            // Where each template is used, like Storyline's layout usage.
            const users = slides.filter((s) => s.templateId === t.id);
            const where = users.map((s) => `${slides.indexOf(s) + 1}. ${s.name}`).join(', ');
            return (
              <div key={t.id} className="template-item">
                <button
                  className="template-insert"
                  title="Add a new slide from this template"
                  onClick={() => addSlideFromTemplate(t.id)}
                >
                  &#43; {t.name}
                </button>
                <span className="template-usage" title={users.length ? `Used by ${where}` : 'No slide uses this template yet'}>
                  {users.length ? `${users.length} slide${users.length === 1 ? '' : 's'}` : 'unused'}
                </span>
                <button
                  className="btn btn-ghost btn-icon btn-danger"
                  title={users.length ? `Delete template (the ${users.length} slide${users.length === 1 ? '' : 's'} made from it stay)` : 'Delete template'}
                  aria-label={`Delete template ${t.name}`}
                  onClick={() => deleteTemplate(t.id)}
                >x</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
