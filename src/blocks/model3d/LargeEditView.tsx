import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Model3dProps, Model3dView } from '../../schema/types';
import { uid } from '../../schema/factory';
import { getEngine, webglAvailable, type EngineViewer } from '../../three/engineApi';
import { useUiStore } from '../../state/uiStore';
import { useFocusTrap } from '../../shared/useFocusTrap';
import { hasPosition, lookOf } from './shared';
import { deleteHotspot } from './edit';
import { pinClass, pinVars } from './pinLook';
import { PinFace } from './PinFace';
import { ViewCube } from './ViewCube';

type View = Omit<Model3dView, 'id' | 'name'>;

// A big window onto one model, for authors: turn and zoom it, add hotspots
// by clicking its surface, pick a hotspot to edit it in the inspector, keep
// the view as the start view or save it as a named view, and jump between
// saved views. It is drawn over the editor (in a portal), so the slide's
// own pointer and key handling must not see its events.
export function Model3dLargeEditView({ blockId, name, props, startView, onUpdateProps, onClose }: {
  blockId: string;
  name: string;
  props: Model3dProps;
  startView: View;
  onUpdateProps: (fn: (p: Model3dProps) => void) => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<EngineViewer | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [note, setNote] = useState('');
  const pickedId = useUiStore((s) => s.m3dHotspotId);
  const titleId = useId();
  const downAt = useRef<{ x: number; y: number } | null>(null);
  const hotspotsRef = useRef(props.hotspots);
  hotspotsRef.current = props.hotspots;
  useFocusTrap(dialogRef);

  useEffect(() => {
    const engine = getEngine();
    const host = hostRef.current;
    if (!engine || !host || !webglAvailable()) { setFailed(true); return; }
    const v = engine.createViewer(host, lookOf(props), { startView, allowOrbit: true, allowZoom: true, allowPan: true, hotspotLayer: layerRef.current ?? undefined });
    liveRef.current = v;
    let alive = true;
    v.load()
      .then(() => { if (alive) { v.setHotspots(hotspotsRef.current); setReady(true); } })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; v.dispose(); liveRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.src, props.format, props.color]);

  useEffect(() => { liveRef.current?.setHotspots(props.hotspots); }, [props.hotspots]);

  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(''), 2400);
    return () => window.clearTimeout(t);
  }, [note]);

  const getLive = useCallback(() => liveRef.current, []);

  const addHotspot = (pos: [number, number, number]) => {
    const id = uid('m3h');
    let n = 0;
    onUpdateProps((p) => { n = p.hotspots.length + 1; p.hotspots.push({ id, title: `Hotspot ${n}`, body: '', position: pos }); });
    const ui = useUiStore.getState();
    ui.setM3dHotspotId(id);
    ui.setRightTab('inspect');
    setNote(`Added Hotspot ${n}. Name it in the inspector.`);
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    downAt.current = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: React.PointerEvent) => {
    const d = downAt.current;
    downAt.current = null;
    if (!d || !placing || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
    const v = liveRef.current;
    if (!v || !ready) return;
    const hit = v.pickSurface(e.clientX, e.clientY);
    if (!hit) { setNote('That spot is off the model. Click on the model itself.'); return; }
    addHotspot(hit.position);
  };
  const onMove = (e: React.PointerEvent) => {
    const v = liveRef.current;
    if (!v || e.buttons || !placing) return;
    v.setMarker(v.pickSurface(e.clientX, e.clientY));
  };

  const useAsStart = () => {
    const v = liveRef.current?.currentView();
    if (v) { onUpdateProps((p) => { p.startView = v; }); setNote('This is now the start view.'); }
  };
  const saveView = () => {
    const v = liveRef.current?.currentView();
    if (!v) return;
    let saved = '';
    onUpdateProps((p) => { saved = `View ${p.views.length + 1}`; p.views.push({ id: uid('m3v'), name: saved, ...v }); });
    setNote(`Saved as ${saved}. Rename it in the inspector.`);
  };
  const goTo = (id: string) => {
    const v = liveRef.current;
    const target = id === 'start' ? props.startView : props.views.find((x) => x.id === id);
    if (v && target) v.goToView(target, true);
  };
  const pick = (id: string) => {
    const ui = useUiStore.getState();
    ui.setM3dHotspotId(id);
    ui.setRightTab('inspect');
  };

  // Keys stay in here: the slide must not move the model block on arrows or
  // delete it on Delete. Arrows turn the model while it has focus.
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab') return; // the focus trap needs it
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (placing) setPlacing(false);
      else onClose();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && pickedId && props.hotspots.some((h) => h.id === pickedId)) {
      const el = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      e.preventDefault();
      deleteHotspot(blockId, pickedId);
      useUiStore.getState().setM3dHotspotId(null);
      return;
    }
    const v = liveRef.current;
    if (!v || e.target !== hostRef.current) return;
    const step = e.shiftKey ? 45 : 15;
    let handled = true;
    const panKey = e.ctrlKey || e.metaKey;
    switch (e.key) {
      case 'ArrowLeft': if (panKey) v.pan?.(-0.1, 0); else v.nudge(-step, 0); break;
      case 'ArrowRight': if (panKey) v.pan?.(0.1, 0); else v.nudge(step, 0); break;
      case 'ArrowUp': if (panKey) v.pan?.(0, 0.1); else v.nudge(0, step); break;
      case 'ArrowDown': if (panKey) v.pan?.(0, -0.1); else v.nudge(0, -step); break;
      case '+': case '=': v.nudge(0, 0, 0.85); break;
      case '-': case '_': v.nudge(0, 0, 1 / 0.85); break;
      case 'Home': v.goToView(props.startView, true); break;
      default: handled = false;
    }
    if (handled) e.preventDefault();
  };
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return createPortal(
    <div
      className="m3d-big-backdrop"
      onPointerDown={stop} onMouseDown={stop} onDoubleClick={stop} onWheel={stop} onContextMenu={stop}
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={onKey}
    >
      <div ref={dialogRef} className="m3d-big" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="m3d-big-head">
          <h2 id={titleId} className="m3d-big-title">Large view: {name}</h2>
          <button type="button" className="m3d-edit-btn" onClick={onClose}>Close</button>
        </div>
        <div className={`m3d-block m3d-big-stage ${placing ? 'm3d-placing' : ''}`} style={{ background: props.background || undefined, ...pinVars(props.pinStyle) } as React.CSSProperties}>
          <div
            ref={hostRef}
            className={`m3d-live-host ${ready ? 'ready' : ''} ${placing ? '' : 'turning'}`}
            tabIndex={0}
            role="application"
            aria-roledescription="3D model"
            aria-label={`${props.alt || name}. Drag or use the arrow keys to turn it, scroll or plus and minus to zoom.`}
            data-testid="m3d-big-live"
            onPointerDown={onDown}
            onPointerUp={onUp}
            onPointerMove={onMove}
            onPointerLeave={() => liveRef.current?.setMarker(null)}
          />
          <div ref={layerRef} className="m3d-hotspots m3d-big-pins">
            {ready && props.hotspots.map((h, i) => hasPosition(h) && (
              <button
                key={h.id}
                type="button"
                data-hotspot-id={h.id}
                className={`m3d-pin ${pinClass(props.pinStyle)} ${pickedId === h.id ? 'picked' : ''}`}
                title={`${h.title} - click to edit it`}
                aria-label={`Edit hotspot ${i + 1}: ${h.title}`}
                aria-pressed={pickedId === h.id}
                onClick={() => pick(h.id)}
              ><PinFace look={props.pinStyle} index={i} title={h.title} /></button>
            ))}
          </div>
          {ready && <ViewCube viewer={getLive} />}
          {!ready && !failed && <div className="m3d-loading">Loading model...</div>}
          {failed && <div className="m3d-status">This model could not be shown here.</div>}
          {note && <div className="m3d-edit-note m3d-big-note" role="status">{note}</div>}
        </div>
        <div className="m3d-big-bar">
          <span className="m3d-edit-hint">{placing ? 'Drag to turn, click the model to add a hotspot' : 'Drag to turn, scroll to zoom, click a pin to edit it'}</span>
          <span className="m3d-big-spacer" />
          {(props.views.length > 0) && (
            <select className="m3d-big-views" aria-label="Go to a view" value="" onChange={(e) => goTo(e.target.value)}>
              <option value="" disabled>Go to a view...</option>
              <option value="start">Start view</option>
              {props.views.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          )}
          <button type="button" className="m3d-edit-btn" onClick={useAsStart} disabled={!ready}>Use as start view</button>
          <button type="button" className="m3d-edit-btn" onClick={saveView} disabled={!ready}>Save view</button>
          <button type="button" className={`m3d-edit-btn ${placing ? 'on' : ''}`} aria-pressed={placing} onClick={() => setPlacing((p) => !p)} disabled={!ready}>{placing ? 'Done adding' : '+ Add hotspot'}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
