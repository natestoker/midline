import { useCallback, useEffect, useRef, useState } from 'react';
import type { CanvasRendererProps } from '../blockApi';
import type { Model3dProps } from '../../schema/types';
import { uid } from '../../schema/factory';
import { getEngine, webglAvailable, type EngineViewer } from '../../three/engineApi';
import { useUiStore } from '../../state/uiStore';
import { hasPosition, lookOf } from './shared';
import { deleteHotspot } from './edit';
import { cameraAt } from './cameraTrack';
import { pinClass, pinVars } from './pinLook';
import { PinFace } from './PinFace';
import { ViewCube } from './ViewCube';
import { Model3dLargeEditView } from './LargeEditView';

type Pin = { id: string; x: number; y: number; behind?: boolean };

// The editor canvas shows a still of the model from its start view, drawn by
// one shared renderer, so a course full of models never runs out of WebGL
// contexts. Hotspots are edited right here: with the model selected, "Add
// hotspot" makes this one model live, so the author can drag to turn it and
// click the side they are looking at; the pin lands on the surface under the
// pointer from that view. Outside add mode a pin can be dragged to a new spot
// on the still, and clicking one opens it in the inspector.
export function Model3dCanvas({ block, selected, onUpdateProps }: CanvasRendererProps) {
  const [big, setBig] = useState<null | { yaw: number; pitch: number; zoom: number }>(null);
  const props = block.props as Model3dProps;
  const [poster, setPoster] = useState<{ url: string; pins: Pin[] } | null>(null);
  const [error, setError] = useState('');
  // Pins drawn where the author clicked or dropped, until the next still
  // catches up, so a new or moved hotspot shows at once.
  const [local, setLocal] = useState<Record<string, { x: number; y: number }>>({});
  const [note, setNote] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const placing = useUiStore((s) => s.m3dPlacing === block.id);
  const turning = useUiStore((s) => s.m3dTurning === block.id);
  const pickedId = useUiStore((s) => s.m3dHotspotId);
  const zoom = useUiStore((s) => s.canvasScale) || 1;
  // With the timeline playhead set, the still shows the camera where the
  // camera moves put it at that time; otherwise the start view.
  const scrubT = useUiStore((s) => s.scrubT);
  const hasMoves = Boolean(props.cameraMoves?.length);
  const shown = hasMoves && scrubT !== null ? cameraAt(props, scrubT).view : props.startView;
  const shownKey = JSON.stringify([+shown.yaw.toFixed(1), +shown.pitch.toFixed(1), +shown.zoom.toFixed(3)]);
  const lookKey = JSON.stringify([lookOf(props), props.hotspots, Math.round(block.w), Math.round(block.h)]);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  // Add mode: a live viewer of this model, turned by dragging.
  const hostRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<EngineViewer | null>(null);
  const [liveReady, setLiveReady] = useState(false);
  const downAt = useRef<{ x: number; y: number } | null>(null);
  const hotspotsRef = useRef(props.hotspots);
  hotspotsRef.current = props.hotspots;
  // Only the copy on the slide itself, not the filmstrip thumbnail.
  const canLive = (placing || turning) && selected && Boolean(props.src) && Boolean(getEngine()) && webglAvailable();

  useEffect(() => {
    if (!canLive) return;
    const engine = getEngine();
    const host = hostRef.current;
    if (!engine || !host) return;
    const v = engine.createViewer(host, lookOf(props), { startView: shownRef.current, allowOrbit: true, allowZoom: true, allowPan: true, hotspotLayer: layerRef.current ?? undefined });
    liveRef.current = v;
    let alive = true;
    v.load()
      .then(() => { if (alive) { v.setHotspots(hotspotsRef.current); setLiveReady(true); } })
      .catch(() => { if (alive) setNote('Could not turn this model here. Use the preview in the inspector.'); });
    return () => { alive = false; v.dispose(); liveRef.current = null; setLiveReady(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canLive, props.src, props.format, props.color]);

  useEffect(() => { liveRef.current?.setHotspots(props.hotspots); }, [props.hotspots]);

  // Hotspots placed without seeing the model (by the AI assistant) are moved
  // onto its surface here, once, then saved without the mark.
  // (The assistant normally does this itself between its steps; this is for
  // marks it could not settle.) Views aimed at a hotspot follow it.
  const snapKey = [...props.hotspots.filter((h) => h.snap).map((h) => h.id + JSON.stringify(h.position)), ...props.views.filter((v) => v.aim).map((v) => v.id)].join('|');
  useEffect(() => {
    const engine = getEngine();
    if (!snapKey || !props.src || !engine?.snapToSurface) return;
    const todo = props.hotspots.filter((h) => h.snap && hasPosition(h));
    let live = true;
    engine.snapToSurface(lookOf(props), todo.map((h) => h.position)).then((pts) => {
      if (!live) return;
      onUpdateProps((p: Model3dProps) => {
        todo.forEach((t, i) => {
          const h = p.hotspots.find((x) => x.id === t.id);
          if (!h) return;
          if (pts[i]) h.position = pts[i]!;
          delete h.snap;
        });
        for (const v of p.views) {
          if (!v.aim) continue;
          const h = p.hotspots.find((x) => x.id === v.aim);
          if (h && hasPosition(h)) v.target = [...h.position];
          delete v.aim;
        }
      });
    }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapKey, props.src]);

  // One still at a time: while one renders, only the newest request waits.
  const drawing = useRef(false);
  const wanted = useRef<(() => void) | null>(null);
  const lookKeyRef = useRef(lookKey);
  useEffect(() => {
    const engine = getEngine();
    if (!props.src || !engine || !webglAvailable()) { setPoster(null); return; }
    let live = true;
    const draw = () => {
      if (drawing.current) { wanted.current = draw; return; }
      drawing.current = true;
      engine.renderPoster(lookOf(props), shownRef.current, block.w, block.h, props.hotspots)
        .then((r) => { if (live) { setPoster(r); setLocal({}); setError(''); } })
        .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : String(e)); })
        .finally(() => {
          drawing.current = false;
          const next = wanted.current;
          wanted.current = null;
          next?.();
        });
    };
    // Wait for resizes and colour drags to settle before redrawing; a camera
    // that only moved with the playhead redraws at once.
    const lookChanged = lookKeyRef.current !== lookKey;
    lookKeyRef.current = lookKey;
    const timer = window.setTimeout(draw, lookChanged || !poster ? 150 : 0);
    return () => { live = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookKey, shownKey]);

  // Leaving the model (selecting something else) ends add mode and drops
  // the picked hotspot if it was one of this model's.
  useEffect(() => {
    if (selected) return;
    const ui = useUiStore.getState();
    if (ui.m3dPlacing === block.id) ui.setM3dPlacing(null);
    if (ui.m3dTurning === block.id) ui.setM3dTurning(null);
    if (ui.m3dHotspotId && props.hotspots.some((h) => h.id === ui.m3dHotspotId)) ui.setM3dHotspotId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(''), 2200);
    return () => window.clearTimeout(t);
  }, [note]);

  // Percent of the block under a pointer.
  const spot = (e: { clientX: number; clientY: number }) => {
    const r = rootRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  };
  const pickAt = (x: number, y: number) => {
    const engine = getEngine();
    if (!engine?.pickPoster) return Promise.resolve(null);
    return engine.pickPoster(lookOf(props), shownRef.current, block.w, block.h, x, y);
  };

  const onPlace = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.button !== 0) return;
    const at = spot(e);
    const id = uid('m3h');
    setLocal((l) => ({ ...l, [id]: at }));
    pickAt(at.x, at.y).then((pos) => {
      if (!pos) {
        setLocal((l) => { const n = { ...l }; delete n[id]; return n; });
        setNote('That spot is off the model. Click on the model itself.');
        return;
      }
      onUpdateProps((p: Model3dProps) => {
        p.hotspots.push({ id, title: `Hotspot ${p.hotspots.length + 1}`, body: '', position: pos });
      });
      const ui = useUiStore.getState();
      ui.setM3dHotspotId(id);
      ui.setRightTab('inspect');
    });
  };

  // Live add mode: a drag turns the model (the viewer's own controls), a
  // click without moving drops a pin on the surface under the pointer, and
  // hovering shows a ring where it would land.
  const addHotspot = (pos: [number, number, number]) => {
    const id = uid('m3h');
    onUpdateProps((p: Model3dProps) => {
      p.hotspots.push({ id, title: `Hotspot ${p.hotspots.length + 1}`, body: '', position: pos });
    });
    const ui = useUiStore.getState();
    ui.setM3dHotspotId(id);
    ui.setRightTab('inspect');
  };
  const onLiveDown = (e: React.PointerEvent) => {
    e.stopPropagation(); // keep the canvas from moving or reselecting the block
    if (e.button !== 0) return;
    downAt.current = { x: e.clientX, y: e.clientY };
  };
  // No stopPropagation here: the orbit controls listen for the release on
  // the document, and without it they keep turning the model as the mouse moves.
  const onLiveUp = (e: React.PointerEvent) => {
    const d = downAt.current;
    downAt.current = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
    if (!placing) return; // Turn: a click only looks
    const v = liveRef.current;
    // Still loading: place from the start-view still, as before.
    if (!v || !liveReady) { onPlace(e); return; }
    const hit = v.pickSurface(e.clientX, e.clientY);
    if (!hit) { setNote('That spot is off the model. Click on the model itself.'); return; }
    addHotspot(hit.position);
  };
  const onLiveMove = (e: React.PointerEvent) => {
    const v = liveRef.current;
    if (!v || e.buttons || !placing) return;
    v.setMarker(v.pickSurface(e.clientX, e.clientY));
  };

  const getLive = useCallback(() => liveRef.current, []);
  // Large view: starts where the author is looking and frees this model's
  // own live viewer while it is open.
  const openBig = () => {
    const from = liveRef.current?.currentView() ?? shownRef.current;
    const ui = useUiStore.getState();
    if (ui.m3dPlacing === block.id) ui.setM3dPlacing(null);
    if (ui.m3dTurning === block.id) ui.setM3dTurning(null);
    setBig({ yaw: from.yaw, pitch: from.pitch, zoom: from.zoom });
  };
  // Turn mode: keep what the author is looking at.
  const useAsStart = () => {
    const v = liveRef.current?.currentView();
    if (v) { onUpdateProps((p: Model3dProps) => { p.startView = v; }); setNote('This is now the start view.'); }
  };
  const saveView = () => {
    const v = liveRef.current?.currentView();
    if (!v) return;
    let name = '';
    onUpdateProps((p: Model3dProps) => { name = `View ${p.views.length + 1}`; p.views.push({ id: uid('m3v'), name, ...v }); });
    setNote(`Saved as ${name}. Rename it in the inspector.`);
  };

  // Pins: click picks the hotspot, drag moves it over the model.
  const onPinDown = (e: React.PointerEvent, id: string) => {
    useUiStore.getState().setM3dHotspotId(id);
    if (!selected || e.button !== 0) return; // first click selects the model as usual
    e.stopPropagation();
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      moved = true;
      const at = spot(ev);
      setLocal((l) => ({ ...l, [id]: at }));
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      useUiStore.getState().setRightTab('inspect');
      if (!moved) return;
      const at = spot(ev);
      pickAt(at.x, at.y).then((pos) => {
        if (!pos) {
          setLocal((l) => { const n = { ...l }; delete n[id]; return n; });
          setNote('Drop the pin on the model.');
          return;
        }
        onUpdateProps((p: Model3dProps) => {
          const h = p.hotspots.find((x) => x.id === id);
          if (h) h.position = pos;
        });
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  if (!props.src) return <div className="media-placeholder">No 3D model yet. Add a .glb, .gltf, .obj, .stl or .fbx file in the inspector.</div>;
  if (error) return <div className="media-placeholder">Could not read this model: {error}</div>;
  if (!webglAvailable()) return <div className="media-placeholder">This browser has WebGL turned off, so the 3D model cannot be shown.</div>;

  const fromPoster = new Map((poster?.pins ?? []).map((p) => [p.id, p]));
  const pins: Pin[] = props.hotspots
    .map((h) => (local[h.id] ? { id: h.id, ...local[h.id] } : fromPoster.get(h.id)))
    .filter((p): p is Pin => Boolean(p));
  // A pin just clicked whose hotspot is still being worked out.
  const pending = Object.entries(local).filter(([id]) => !props.hotspots.some((h) => h.id === id));
  const canPick = Boolean(getEngine()?.pickPoster) && Boolean(poster);
  const chrome = { transform: `scale(${1 / zoom})` };

  return (
    <div ref={rootRef} className={`m3d-block ${placing ? 'm3d-placing' : ''} ${selected && canPick ? 'm3d-editing' : ''}`} style={{ background: props.background || undefined, ...pinVars(props.pinStyle) } as React.CSSProperties}>
      {poster && !liveReady ? <img src={poster.url} alt="" className="m3d-poster" draggable={false} /> : !poster && <div className="m3d-loading">Loading model...</div>}
      {canLive && (
        <div
          ref={hostRef}
          className={`m3d-live-host ${liveReady ? 'ready' : ''} ${placing ? '' : 'turning'}`}
          onWheel={(e) => e.stopPropagation()}
          onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
          data-testid="m3d-place-live"
          onPointerDown={onLiveDown}
          onPointerUp={onLiveUp}
          onPointerMove={onLiveMove}
          onPointerLeave={() => liveRef.current?.setMarker(null)}
        />
      )}
      {canLive && (
        <div ref={layerRef} className="m3d-hotspots" aria-hidden="true">
          {liveReady && props.hotspots.map((h, i) => hasPosition(h) && (
            <span key={h.id} data-hotspot-id={h.id} className={`m3d-pin ${pinClass(props.pinStyle)} ${pickedId === h.id ? 'picked' : ''}`} title={h.title}><PinFace look={props.pinStyle} index={i} title={h.title} /></span>
          ))}
        </div>
      )}
      {canLive && liveReady && <ViewCube viewer={getLive} />}
      {placing && !canLive && <div className="m3d-edit-catch" data-testid="m3d-place-surface" onPointerDown={onPlace} />}
      {!liveReady && pins.map((pin) => {
        const i = props.hotspots.findIndex((h) => h.id === pin.id);
        const h = props.hotspots[i];
        return (
          <span
            key={pin.id}
            data-hotspot-id={pin.id}
            className={`m3d-pin ${pinClass(props.pinStyle)} ${pin.behind && !local[pin.id] ? 'behind' : ''} ${pickedId === pin.id ? 'picked' : ''} ${selected ? 'editable' : ''}`}
            style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
            title={selected ? `${h?.title} - drag to move` : h?.title}
            onPointerDown={(e) => onPinDown(e, pin.id)}
          ><PinFace look={props.pinStyle} index={i} title={h?.title ?? ''} /></span>
        );
      })}
      {pending.map(([id, at]) => (
        <span key={id} className={`m3d-pin pending ${pinClass(props.pinStyle)}`} style={{ left: `${at.x}%`, top: `${at.y}%` }}><PinFace look={props.pinStyle} index={props.hotspots.length} title="" /></span>
      ))}
      {selected && canPick && (
        <div className="m3d-edit-bar" style={{ ...chrome, maxWidth: Math.max(240, block.w * zoom) }} onPointerDown={(e) => e.stopPropagation()}>
          {placing && <span className="m3d-edit-hint">{liveReady ? 'Drag to turn the model, click to add a hotspot' : 'Click the model to add a hotspot'}</span>}
          {turning && <span className="m3d-edit-hint">Drag to turn, scroll to zoom</span>}
          {turning && liveReady && (
            <>
              <button type="button" className="m3d-edit-btn" onClick={useAsStart}>Use as start view</button>
              <button type="button" className="m3d-edit-btn" onClick={saveView}>Save view</button>
            </>
          )}
          {!placing && !turning && (
            <button type="button" className="m3d-edit-btn" title="Open the model in a large window to turn it, add hotspots and save views"
              onClick={openBig}>Large view</button>
          )}
          {!placing && (
            <button type="button" className={`m3d-edit-btn ${turning ? 'on' : ''}`} aria-pressed={turning}
              title="Turn the model here to look round it"
              onClick={() => useUiStore.getState().setM3dTurning(turning ? null : block.id)}>{turning ? 'Done' : 'Turn'}</button>
          )}
          <button
            type="button"
            className={`m3d-edit-btn ${placing ? 'on' : ''}`}
            aria-pressed={placing}
            onClick={() => useUiStore.getState().setM3dPlacing(placing ? null : block.id)}
          >{placing ? 'Done' : '+ Add hotspot'}</button>
          {!placing && !turning && pickedId && props.hotspots.some((h) => h.id === pickedId) && (
            <button type="button" className="m3d-edit-btn" title="Delete the selected hotspot (Delete key)"
              onClick={() => { deleteHotspot(block.id, pickedId); useUiStore.getState().setM3dHotspotId(null); }}>Delete hotspot</button>
          )}
        </div>
      )}
      {note && <div className="m3d-edit-note" style={chrome} role="status">{note}</div>}
      {big && (
        <Model3dLargeEditView
          blockId={block.id}
          name={block.name || props.alt || '3D model'}
          props={props}
          startView={big}
          onUpdateProps={onUpdateProps}
          onClose={() => setBig(null)}
        />
      )}
    </div>
  );
}
