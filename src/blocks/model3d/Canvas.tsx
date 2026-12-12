import { useEffect, useRef, useState } from 'react';
import type { CanvasRendererProps } from '../blockApi';
import type { Model3dProps } from '../../schema/types';
import { uid } from '../../schema/factory';
import { getEngine, webglAvailable } from '../../three/engineApi';
import { useUiStore } from '../../state/uiStore';
import { lookOf } from './shared';
import { deleteHotspot } from './edit';

type Pin = { id: string; x: number; y: number; behind?: boolean };

// The editor canvas shows a still of the model from its start view, drawn by
// one shared renderer, so a course full of models never runs out of WebGL
// contexts. Hotspots are edited right here: with the model selected, "Add
// hotspot" turns clicks on the model into pins, a pin can be dragged to a new
// spot, and clicking one opens it in the inspector.
export function Model3dCanvas({ block, selected, onUpdateProps }: CanvasRendererProps) {
  const props = block.props as Model3dProps;
  const [poster, setPoster] = useState<{ url: string; pins: Pin[] } | null>(null);
  const [error, setError] = useState('');
  // Pins drawn where the author clicked or dropped, until the next still
  // catches up, so a new or moved hotspot shows at once.
  const [local, setLocal] = useState<Record<string, { x: number; y: number }>>({});
  const [note, setNote] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const placing = useUiStore((s) => s.m3dPlacing === block.id);
  const pickedId = useUiStore((s) => s.m3dHotspotId);
  const zoom = useUiStore((s) => s.canvasScale) || 1;
  const key = JSON.stringify([lookOf(props), props.startView, props.hotspots, Math.round(block.w), Math.round(block.h)]);

  useEffect(() => {
    const engine = getEngine();
    if (!props.src || !engine || !webglAvailable()) { setPoster(null); return; }
    let live = true;
    // Wait for resizes and colour drags to settle before redrawing.
    const timer = window.setTimeout(() => {
      engine.renderPoster(lookOf(props), props.startView, block.w, block.h, props.hotspots)
        .then((r) => { if (live) { setPoster(r); setLocal({}); setError(''); } })
        .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    }, 150);
    return () => { live = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Leaving the model (selecting something else) ends add mode and drops
  // the picked hotspot if it was one of this model's.
  useEffect(() => {
    if (selected) return;
    const ui = useUiStore.getState();
    if (ui.m3dPlacing === block.id) ui.setM3dPlacing(null);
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
    return engine.pickPoster(lookOf(props), props.startView, block.w, block.h, x, y);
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

  if (!props.src) return <div className="media-placeholder">3D MODEL - add a .glb, .gltf, .obj, .stl or .fbx file in the inspector</div>;
  if (error) return <div className="media-placeholder">Could not read this model: {error}</div>;
  if (!webglAvailable()) return <div className="media-placeholder">3D MODEL - this browser has WebGL turned off</div>;

  const fromPoster = new Map((poster?.pins ?? []).map((p) => [p.id, p]));
  const pins: Pin[] = props.hotspots
    .map((h) => (local[h.id] ? { id: h.id, ...local[h.id] } : fromPoster.get(h.id)))
    .filter((p): p is Pin => Boolean(p));
  // A pin just clicked whose hotspot is still being worked out.
  const pending = Object.entries(local).filter(([id]) => !props.hotspots.some((h) => h.id === id));
  const canPick = Boolean(getEngine()?.pickPoster) && Boolean(poster);
  const chrome = { transform: `scale(${1 / zoom})` };

  return (
    <div ref={rootRef} className={`m3d-block ${placing ? 'm3d-placing' : ''}`} style={{ background: props.background || undefined }}>
      {poster ? <img src={poster.url} alt="" className="m3d-poster" draggable={false} /> : <div className="m3d-loading">Loading model...</div>}
      {placing && <div className="m3d-edit-catch" data-testid="m3d-place-surface" onPointerDown={onPlace} />}
      {pins.map((pin) => {
        const i = props.hotspots.findIndex((h) => h.id === pin.id);
        const h = props.hotspots[i];
        return (
          <span
            key={pin.id}
            data-hotspot-id={pin.id}
            className={`m3d-pin ${pin.behind && !local[pin.id] ? 'behind' : ''} ${pickedId === pin.id ? 'picked' : ''} ${selected ? 'editable' : ''}`}
            style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
            title={selected ? `${h?.title} - drag to move` : h?.title}
            onPointerDown={(e) => onPinDown(e, pin.id)}
          >{i + 1}</span>
        );
      })}
      {pending.map(([id, at]) => (
        <span key={id} className="m3d-pin pending" style={{ left: `${at.x}%`, top: `${at.y}%` }}>{props.hotspots.length + 1}</span>
      ))}
      {selected && canPick && (
        <div className="m3d-edit-bar" style={chrome} onPointerDown={(e) => e.stopPropagation()}>
          {placing && <span className="m3d-edit-hint">Click the model to add a hotspot</span>}
          <button
            type="button"
            className={`m3d-edit-btn ${placing ? 'on' : ''}`}
            aria-pressed={placing}
            onClick={() => useUiStore.getState().setM3dPlacing(placing ? null : block.id)}
          >{placing ? 'Done' : '+ Add hotspot'}</button>
          {!placing && pickedId && props.hotspots.some((h) => h.id === pickedId) && (
            <button type="button" className="m3d-edit-btn" title="Delete the selected hotspot (Delete key)"
              onClick={() => { deleteHotspot(block.id, pickedId); useUiStore.getState().setM3dHotspotId(null); }}>Delete hotspot</button>
          )}
        </div>
      )}
      {note && <div className="m3d-edit-note" style={chrome} role="status">{note}</div>}
    </div>
  );
}
