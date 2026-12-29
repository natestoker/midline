import { tut } from './tutorials/targets';
import { useRef, useState } from 'react';
import { useCurrentSlide, useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { Lucide } from './lucide';
import type { Layer, LayerTransition } from '../schema/types';
import { LAYER_SECONDS } from '../shared/transitions';
import { feedbackMasters } from '../engine/masters';

// Storyline's layer properties, as small switches under "Shown at the start" and "Dim the slide behind".
const LAYER_OPTIONS: { key: 'hideOthers' | 'hideBase' | 'blockBase'; label: string; title: string }[] = [
  { key: 'hideOthers', label: 'Hide other layers', title: 'Hide other slide layers when this one is shown' },
  { key: 'hideBase', label: 'Hide the base layer', title: 'Hide the objects on the base layer while this layer shows' },
  { key: 'blockBase', label: 'Block clicks underneath', title: 'Stop clicks reaching the layers under this one, without dimming them (modal dims as well)' }
];

export function LayersPanel() {
  const slide = useCurrentSlide();
  const selection = useProjectStore((s) => s.selection);
  const select = useProjectStore((s) => s.select);
  const addLayer = useProjectStore((s) => s.addLayer);
  const deleteLayer = useProjectStore((s) => s.deleteLayer);
  const duplicateLayer = useProjectStore((s) => s.duplicateLayer);
  const moveLayer = useProjectStore((s) => s.moveLayer);
  const mutate = useProjectStore((s) => s.mutate);
  const project = useProjectStore((s) => s.project);
  const fbMasters = feedbackMasters(project);
  const hiddenLayerIds = useUiStore((s) => s.hiddenLayerIds);
  const toggleLayerHidden = useUiStore((s) => s.toggleLayerHidden);
  const layersCollapsed = useUiStore((s) => s.layersCollapsed);
  const [expanded, setExpanded] = useState(false);
  const toggleLayersCollapsed = useUiStore((s) => s.toggleLayersCollapsed);

  const setLayerProp = (layerId: string, fn: (l: Layer) => void) =>
    mutate((p) => {
      const l = p.slides.find((sl) => sl.id === slide.id)?.layers.find((ly) => ly.id === layerId);
      if (l) fn(l);
    });

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const cancelRef = useRef(false);

  // Grip drag to reorder (same gesture as the slides rail). The base layer is
  // pinned at index 0; moveLayer's own bounds keep everything else in range.
  const startLayerDrag = (e: React.PointerEvent, layerId: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const grip = e.currentTarget as HTMLElement;
    grip.setPointerCapture(e.pointerId);
    const row = grip.closest('.layer-item') as HTMLElement | null;
    const ROW_H = (row?.offsetHeight ?? 26) + 3;
    const startY = e.clientY;
    let applied = 0;
    const onMove = (ev: PointerEvent) => {
      const target = Math.round((ev.clientY - startY) / ROW_H);
      while (applied < target) { moveLayer(layerId, 1); applied++; }
      while (applied > target) { moveLayer(layerId, -1); applied--; }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Hidden: one labelled bar stays, so the panel can be found again. Before,
  // the only way back was an unlabelled icon in the Slides header (Nathan
  // could not find it, Dec 2026).
  if (layersCollapsed) {
    return (
      <div className="panel layers-compact">
        <div className="panel-header" {...tut('layers')}>
          <button className="layers-compact-btn" onClick={toggleLayersCollapsed} title="Show the layers panel" aria-label="Show the layers panel">
            <Lucide name="layers" size={14} /> <span>Layers</span> <em>{slide.layers.length} layer{slide.layers.length === 1 ? '' : 's'} · show</em>
          </button>
          <Lucide name="chevron-down" size={14} />
        </div>
      </div>
    );
  }

  // One layer is the common case: show a single line instead of a panel that
  // takes a third of the rail. It opens when asked, or when a layer is added.
  if (slide.layers.length === 1 && !expanded) {
    return (
      <div className="panel layers-compact">
        <div className="panel-header" {...tut('layers')}>
          <button className="layers-compact-btn" onClick={() => setExpanded(true)} title="Show the layers panel">
            <Lucide name="layers" size={14} /> <span>Layers</span> <em>{slide.layers[0].name} · {slide.layers[0].blocks.length} block{slide.layers[0].blocks.length === 1 ? '' : 's'}</em>
          </button>
          <button className="btn btn-ghost btn-icon" {...tut('layer-add')} title="Add layer" aria-label="Add layer" onClick={() => addLayer(slide.id)}><Lucide name="plus" size={14} /></button>
        </div>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-header" {...tut('layers')}>
        <span>Layers</span>
        <span style={{ display: 'flex', gap: 2 }}>
          <button className="btn btn-ghost btn-icon" {...tut('layer-add')} title="Add layer" aria-label="Add layer" onClick={() => addLayer(slide.id)}><Lucide name="plus" size={14} /></button>
          <button
            className="btn btn-ghost btn-icon"
            title="Hide the layers panel (more room for slides). A Layers bar stays at the bottom to bring it back."
            aria-label="Hide the layers panel"
            onClick={toggleLayersCollapsed}
          >
            <Lucide name="chevron-up" size={14} />
          </button>
        </span>
      </div>
      {layersCollapsed ? null : (
      <div className="panel-body layers-list">
        {slide.layers.map((layer, i) => {
          const isBase = i === 0;
          const active = layer.id === selection.layerId;
          const editorHidden = !!hiddenLayerIds[layer.id];
          return (
            <div
              key={layer.id}
              className={`layer-item ${active ? 'active' : ''}`}
              onClick={() => select({ layerId: layer.id, blockId: null })}
              onDoubleClick={() => {
                // The base layer's behavior is fixed, but its name is just a
                // label - renaming it is fine and often useful ("Background").
                setRenamingId(layer.id); setDraft(layer.name);
              }}
            >
              {!isBase && (
                <span
                  className="tl-grip layer-grip"
                  title="Drag to reorder layer"
                  onPointerDown={(e) => startLayerDrag(e, layer.id)}
                >
                  <Lucide name="grip-vertical" size={14} />
                </span>
              )}
              <button
                className={`btn btn-ghost btn-icon eye ${editorHidden ? 'off' : ''}`}
                title={`${editorHidden ? 'Show on canvas' : 'Hide on canvas (editor only)'}${slide.layers.length > 1 ? '. Alt+click to show only this layer' : ''}`}
                aria-label={editorHidden ? 'Show layer on canvas' : 'Hide layer on canvas'}
                onClick={(e) => {
                  e.stopPropagation();
                  if (e.altKey && slide.layers.length > 1) {
                    // Alt+click isolates this layer; Alt+click again brings the rest back.
                    const alone = !editorHidden && slide.layers.every((l) => l.id === layer.id || hiddenLayerIds[l.id]);
                    if (alone) useUiStore.getState().showAllLayers();
                    else useUiStore.getState().soloLayer(layer.id, slide.layers.map((l) => l.id));
                    return;
                  }
                  toggleLayerHidden(layer.id);
                }}
              >
                <Lucide name={editorHidden ? 'eye-off' : 'eye'} size={15} />
              </button>
              <button
                className="btn btn-ghost btn-icon"
                style={layer.locked ? { color: 'var(--danger)' } : undefined}
                title={layer.locked ? 'Unlock this layer' : 'Lock this layer (blocks can be selected but not edited)'}
                aria-label={layer.locked ? 'Unlock layer' : 'Lock layer'}
                onClick={(e) => {
                  e.stopPropagation();
                  mutate((p) => {
                    const s = p.slides.find((sl) => sl.id === slide.id);
                    const l = s?.layers.find((ly) => ly.id === layer.id);
                    if (l) l.locked = l.locked ? undefined : true;
                  });
                }}
              >
                <Lucide name={layer.locked ? 'lock' : 'lock-open'} size={15} />
              </button>
              {renamingId === layer.id ? (
                <input
                  className="input input-inline"
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => {
                    if (cancelRef.current) {
                      cancelRef.current = false;
                    } else {
                      mutate((p) => {
                        const s = p.slides.find((sl) => sl.id === slide.id);
                        const l = s?.layers.find((ly) => ly.id === layer.id);
                        if (l && draft.trim()) l.name = draft.trim();
                      });
                    }
                    setRenamingId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    else if (e.key === 'Escape') {
                      cancelRef.current = true;
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                />
              ) : (
                <span className="layer-name" title="Double-click to rename">
                  {layer.name}
                </span>
              )}
              <span className="layer-sub">{layer.blocks.length}</span>
              {isBase ? (
                <>
                  <div className="layer-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      className="btn btn-ghost btn-icon"
                      title="Rename layer"
                      aria-label="Rename layer"
                      onClick={() => { setRenamingId(layer.id); setDraft(layer.name); }}
                    >
                      <Lucide name="pencil" size={14} />
                    </button>
                  </div>
                  <span className="layer-tag" title="Always visible on slide load">base</span>
                </>
              ) : (
                <div className="layer-actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    className="btn btn-ghost btn-icon"
                    title="Rename layer"
                    aria-label="Rename layer"
                    onClick={() => { setRenamingId(layer.id); setDraft(layer.name); }}
                  >
                    <Lucide name="pencil" size={14} />
                  </button>
                  <button
                    className="btn btn-ghost btn-icon"
                    style={layer.timeline ? { color: 'var(--accent)' } : undefined}
                    aria-label={layer.timeline ? 'Remove the layer timeline' : 'Give the layer its own timeline'}
                    title={layer.timeline
                      ? 'This layer has its own timeline (starts when the layer is shown). Click to remove it.'
                      : 'Give this layer its own timeline - it starts when the layer is shown, and the seekbar follows it'}
                    onClick={() => {
                      mutate((p) => {
                        const s = p.slides.find((sl) => sl.id === slide.id);
                        const l = s?.layers.find((ly) => ly.id === layer.id);
                        if (!l) return;
                        l.timeline = l.timeline ? undefined : { duration: 10, autoAdvance: false };
                        if (!l.timeline) l.pauseBase = undefined;
                      });
                      if (layer.timeline) useUiStore.getState().setToast({ message: 'Removed the timeline of this layer. Its objects follow the slide timeline again.', action: { label: 'Undo', run: () => useProjectStore.getState().undo() } });
                      select({ layerId: layer.id, blockId: null });
                    }}
                  >
                    <Lucide name="timer" size={15} />
                  </button>
                  <button
                    className="btn btn-ghost btn-icon"
                    title="Duplicate this layer (and everything on it)"
                    aria-label="Duplicate layer"
                    onClick={() => duplicateLayer(slide.id, layer.id)}
                  >
                    <Lucide name="copy" size={14} />
                  </button>
                  <button
                    className="btn btn-ghost btn-icon btn-danger"
                    title="Delete layer"
                    aria-label="Delete layer"
                    onClick={() => deleteLayer(slide.id, layer.id)}
                  >
                    <Lucide name="trash-2" size={14} />
                  </button>
                </div>
              )}
              {!isBase && (
                <div className="layer-opts" onClick={(e) => e.stopPropagation()}>
                  <label className="checkbox tiny" title="Visible when the slide loads">
                    <input
                      type="checkbox"
                      checked={layer.visibleByDefault}
                      onChange={(e) =>
                        mutate((p) => {
                          const s = p.slides.find((sl) => sl.id === slide.id);
                          const l = s?.layers.find((ly) => ly.id === layer.id);
                          if (l) l.visibleByDefault = e.target.checked;
                        })
                      }
                    />
                    <span>Shown at the start</span>
                  </label>
                  <label className="checkbox tiny" title="Modal: dim the slide behind this layer and stop clicks reaching it, like a lightbox">
                    <input
                      type="checkbox"
                      checked={!!layer.modal}
                      onChange={(e) =>
                        mutate((p) => {
                          const s = p.slides.find((sl) => sl.id === slide.id);
                          const l = s?.layers.find((ly) => ly.id === layer.id);
                          if (l) l.modal = e.target.checked || undefined;
                        })
                      }
                    />
                    <span>Dim the slide behind</span>
                  </label>
                  {LAYER_OPTIONS.map((o) => (
                      <label key={o.key} className="checkbox tiny" title={o.title}>
                        <input
                          type="checkbox"
                          checked={!!layer[o.key]}
                          onChange={(e) =>
                            mutate((p) => {
                              const s = p.slides.find((sl) => sl.id === slide.id);
                              const l = s?.layers.find((ly) => ly.id === layer.id);
                              if (l) l[o.key] = e.target.checked || undefined;
                            })
                          }
                        />
                        <span>{o.label}</span>
                      </label>
                    ))}
                  <label className="layer-master" title="How this layer comes in when it is shown">
                    <span>Transition</span>
                    <select
                      className="input"
                      aria-label={`Transition for ${layer.name}`}
                      value={layer.transition ?? ''}
                      onChange={(e) => setLayerProp(layer.id, (l) => { if (e.target.value) l.transition = e.target.value as LayerTransition; else { delete l.transition; delete l.transitionSeconds; } })}
                    >
                      <option value="">None</option>
                      <option value="fade">Fade</option>
                      <option value="morph">Morph from the base layer</option>
                    </select>
                    {layer.transition && (
                      <input
                        className="input input-number"
                        type="number" min={0} max={10} step={0.1}
                        aria-label={`Transition length in seconds for ${layer.name}`}
                        title="Seconds"
                        value={layer.transitionSeconds ?? LAYER_SECONDS}
                        onChange={(e) => { const v = Number(e.target.value); setLayerProp(layer.id, (l) => { l.transitionSeconds = Math.max(0, Math.min(10, v)); }); }}
                      />
                    )}
                  </label>
                  {fbMasters.length > 0 && (
                    <label className="layer-master" title="Show a feedback master's objects under this layer's own">
                      <span>Feedback master</span>
                      <select
                        className="input"
                        aria-label={`Feedback master for ${layer.name}`}
                        value={fbMasters.some((m) => m.id === layer.masterId) ? layer.masterId : ''}
                        onChange={(e) => setLayerProp(layer.id, (l) => { if (e.target.value) l.masterId = e.target.value; else delete l.masterId; })}
                      >
                        <option value="">None</option>
                        {fbMasters.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </label>
                  )}
                  {layer.timeline && (
                    <>
                      <label className="checkbox tiny" title="When the layer is shown again, pick its timeline up where it stopped instead of starting over">
                        <input
                          type="checkbox"
                          checked={layer.revisit === 'resume'}
                          onChange={(e) => setLayerProp(layer.id, (l) => { l.revisit = e.target.checked ? 'resume' : undefined; })}
                        />
                        <span>Resume where it stopped</span>
                      </label>
                      <label className="checkbox tiny" title="Let learners drag the seekbar while this layer's timeline is playing">
                        <input
                          type="checkbox"
                          checked={layer.allowSeek !== false}
                          onChange={(e) => setLayerProp(layer.id, (l) => { l.allowSeek = e.target.checked ? undefined : false; })}
                        />
                        <span>Allow seeking</span>
                      </label>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      )}
      {!layersCollapsed && <p className="panel-footnote">New blocks land on the selected layer.</p>}
    </div>
  );
}
