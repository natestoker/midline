import { tut } from './tutorials/targets';
import { useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import type { Slide } from '../schema/types';
import { SlidePreview } from './SlidePreview';
import { Lucide } from './lucide';
import { isFeedbackMaster, masterSlides, masterUsers, realSlides } from '../engine/masters';
import { isSymbolSlide, symbolInstances, symbolSlides } from '../engine/symbols';
import { openSymbol } from './symbolNav';
import { addScene, adoptNeighbourScene, pinScenes, pruneScenes, removeScene, sceneGroups } from '../engine/scenes';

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

  const saveTemplate = (slideId: string, fallback: string) => {
    const name = window.prompt('Template name', fallback);
    if (name !== null) saveSlideAsTemplate(slideId, name.trim() || fallback);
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

  const startSlideDrag = (e: React.PointerEvent, id: string, startIdx: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const card = e.currentTarget as HTMLElement;
    card.setPointerCapture?.(e.pointerId);
    const startY = e.clientY;
    let cur = startIdx;
    const ROW_H = card.offsetHeight + 8; // card height + list gap
    let recorded = false;
    const onMove = (ev: PointerEvent) => {
      const target = Math.max(0, Math.min(realSlides(project).length - 1, startIdx + Math.round((ev.clientY - startY) / ROW_H)));
      if (target === cur) return;
      if (!recorded) { record(); recorded = true; }
      cur = target;
      mutate((p) => {
        const idx = p.slides.findIndex(s => s.id === id);
        if (idx === -1) return;
        pinScenes(p);
        const [s] = p.slides.splice(idx, 1);
        p.slides.splice(target, 0, s);
        adoptNeighbourScene(p, id);
      }, false);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (recorded) mutate((p) => pruneScenes(p), false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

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
  const item = (slide: Slide) => {
          const i = slides.indexOf(slide);
          const active = slide.id === selection.slideId;
          return (
            <div
              key={slide.id}
              className={`slide-item ${active ? 'active' : ''}${slide.master ? ' is-master' : ''}`}
              data-master={slide.master ? '' : undefined}
              onClick={() =>
                isSymbolSlide(slide) ? openSymbol(slide.id) : select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null })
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
                  <span className="slide-name" title={slide.master ? 'Double-click to rename' : 'Double-click to rename; drag to reorder'}>{slide.name}</span>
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
                {active && (
                  <div className="slide-actions" onClick={(e) => e.stopPropagation()}>
                    <button className="btn btn-ghost btn-icon" title={isSymbolSlide(slide) ? 'Duplicate this symbol' : slide.master ? 'Duplicate this master' : 'Duplicate this slide'} aria-label={isSymbolSlide(slide) ? 'Duplicate this symbol' : slide.master ? 'Duplicate this master' : 'Duplicate this slide'}
                      onClick={() => duplicateSlide(slide.id)}><Lucide name="copy" size={14} /></button>
                    {!slide.master && <button className="btn btn-ghost btn-icon" title="Change design: the same words in other layouts" aria-label="Change design"
                      onClick={() => useUiStore.getState().setTool('changeDesign')}><Lucide name="layout-list" size={14} /></button>}
                    {!slide.master && <button className="btn btn-ghost btn-icon" title="Save this slide as a reusable template" aria-label="Save this slide as a template"
                      onClick={() => saveTemplate(slide.id, slide.name)}><Lucide name="panels-top-left" size={14} /></button>}
                    <button className="btn btn-ghost btn-icon btn-danger" title={isSymbolSlide(slide) ? 'Delete symbol (its copies stay as plain objects)' : slide.master ? 'Delete master (slides that use it keep their own objects)' : 'Delete slide (you can undo)'} aria-label={isSymbolSlide(slide) ? 'Delete symbol' : slide.master ? 'Delete master' : 'Delete slide'}
                      disabled={!slide.master && real.length <= 1}
                      onClick={() => {
                        const name = slide.name;
                        deleteSlide(slide.id);
                        useUiStore.getState().setToast({ message: `"${name}" deleted`, action: { label: 'Undo', run: () => useProjectStore.getState().undo() } });
                      }}><Lucide name="trash-2" size={14} /></button>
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
          <button className="btn btn-ghost btn-icon" {...tut('slides-blank-icon')} title="Add slide" aria-label="Add slide" onClick={addSlide}><Lucide name="plus" size={14} /></button>
          <button className="btn btn-ghost btn-icon" {...tut('slides-ready-icon')} title="Add a ready-made slide" aria-label="Add a ready-made slide" onClick={() => useUiStore.getState().setTool('newSlide')}><Lucide name="panels-top-left" size={14} /></button>
        </span>
      </div>
      <div className="panel-body slides-list">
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
          <button className="btn btn-sm" {...tut('slides-blank')} title="Add an empty slide at the end" onClick={addSlide}><Lucide name="plus" size={13} />Blank</button>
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
