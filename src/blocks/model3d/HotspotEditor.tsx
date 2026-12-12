import { useEffect, useRef, useState } from 'react';
import type { Model3dHotspot, Model3dProps } from '../../schema/types';
import { Modal } from '../../editor/Modal';
import { TextArea } from '../../editor/fields';
import { uid } from '../../schema/factory';
import { getEngine, type EngineViewer, type SurfaceHit, type Vec3 } from '../../three/engineApi';
import { lookOf } from './shared';

// A big view of the model for placing hotspots. Click the model to add one
// where you clicked; a ring shows the exact spot on the surface before you
// click. Drag a pin to slide it over the surface. Drag empty space to turn.
//
// Positions are kept in model space, so they stay put however the block is
// sized or the camera turned.

const CLICK_SLOP = 4; // px a press may move and still count as a click

export function HotspotEditor({ props, set, onClose }: {
  props: Model3dProps;
  set: (fn: (p: Model3dProps) => void) => void;
  onClose: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<EngineViewer | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selected, setSelected] = useState<string | null>(props.hotspots[0]?.id ?? null);
  const [missed, setMissed] = useState(false);
  // While a pin is dragged, its live position (committed on release).
  const [dragPos, setDragPos] = useState<{ id: string; position: Vec3 } | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const pinDrag = useRef<{ id: string; x: number; y: number; moved: boolean; hit: SurfaceHit | null } | null>(null);
  const titleRefs = useRef(new Map<string, HTMLInputElement>());
  const focusTitle = useRef<string | null>(null);

  const hotspots: Model3dHotspot[] = props.hotspots.map((h) => (dragPos && dragPos.id === h.id ? { ...h, position: dragPos.position } : h));

  useEffect(() => {
    const engine = getEngine();
    const host = hostRef.current;
    if (!engine || !host) { setStatus('error'); return; }
    const v = engine.createViewer(host, lookOf(props), {
      startView: props.startView,
      allowOrbit: true,
      allowZoom: true,
      hotspotLayer: layerRef.current ?? undefined
    });
    viewerRef.current = v;
    let live = true;
    v.load().then(() => { if (live) { v.setHotspots(props.hotspots); setStatus('ready'); } }).catch(() => { if (live) setStatus('error'); });
    return () => { live = false; v.dispose(); viewerRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { viewerRef.current?.setHotspots(hotspots); });

  // Put the cursor in a new hotspot's title once its row exists.
  useEffect(() => {
    const id = focusTitle.current;
    if (!id) return;
    const el = titleRefs.current.get(id);
    if (el) { el.focus(); el.select(); focusTitle.current = null; }
  });

  const add = (hit: SurfaceHit) => {
    const id = uid('m3h');
    // Lift the point a hair off the surface along its normal, so the
    // behind-the-model check never hides a pin sitting on a bump.
    const lift = 0.004;
    const position: Vec3 = [
      round3(hit.position[0] + hit.normal[0] * lift),
      round3(hit.position[1] + hit.normal[1] * lift),
      round3(hit.position[2] + hit.normal[2] * lift)
    ];
    set((p) => { p.hotspots.push({ id, title: `Hotspot ${p.hotspots.length + 1}`, body: '', position }); });
    setSelected(id);
    focusTitle.current = id;
  };

  const remove = (id: string) => {
    const i = props.hotspots.findIndex((h) => h.id === id);
    set((p) => { p.hotspots = p.hotspots.filter((h) => h.id !== id); });
    const next = props.hotspots[i + 1] ?? props.hotspots[i - 1];
    setSelected(next ? next.id : null);
  };

  // --- pointer on the model (the canvas) ---
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.m3d-pin')) return;
    press.current = { x: e.clientX, y: e.clientY };
  };
  const onMove = (e: React.PointerEvent) => {
    const v = viewerRef.current;
    if (!v || status !== 'ready' || pinDrag.current) return;
    if (e.buttons !== 0 || (e.target as HTMLElement).closest('.m3d-pin')) { v.setMarker(null); return; }
    v.setMarker(v.pickSurface(e.clientX, e.clientY));
  };
  const onUp = (e: React.PointerEvent) => {
    const start = press.current;
    press.current = null;
    const v = viewerRef.current;
    if (!start || !v || status !== 'ready') return;
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > CLICK_SLOP) return; // that was a turn
    const hit = v.pickSurface(e.clientX, e.clientY);
    if (!hit) { setMissed(true); window.setTimeout(() => setMissed(false), 4000); return; }
    setMissed(false);
    add(hit);
  };

  // --- dragging a pin over the surface ---
  const onPinDown = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pinDrag.current = { id, x: e.clientX, y: e.clientY, moved: false, hit: null };
    setMissed(false);
    setSelected(id);
  };
  const onPinMove = (e: React.PointerEvent) => {
    const d = pinDrag.current;
    const v = viewerRef.current;
    if (!d || !v) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= CLICK_SLOP) return;
    d.moved = true;
    const hit = v.pickSurface(e.clientX, e.clientY);
    v.setMarker(hit, 'active');
    if (hit) { d.hit = hit; setDragPos({ id: d.id, position: hit.position }); }
  };
  const onPinUp = () => {
    const d = pinDrag.current;
    pinDrag.current = null;
    viewerRef.current?.setMarker(null);
    setDragPos(null);
    if (!d) return;
    if (d.moved && d.hit) {
      const pos = d.hit.position;
      set((p) => { const h = p.hotspots.find((x) => x.id === d.id); if (h) h.position = pos; });
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { e.preventDefault(); remove(selected); }
  };

  return (
    <Modal title="Place hotspots" onClose={onClose} width="min(1100px, 94vw)">
      <div className="model-hs-editor" onKeyDown={onKey}>
        <div className="model-hs-stagewrap">
          <div
            ref={hostRef}
            className="model-hs-stage"
            style={{ background: props.background || undefined }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerLeave={() => viewerRef.current?.setMarker(null)}
            data-testid="m3d-hs-stage"
          >
            <div ref={layerRef} className="m3d-hotspots">
              {status === 'ready' && hotspots.map((h, i) => (
                <button
                  key={h.id}
                  type="button"
                  data-hotspot-id={h.id}
                  className={`m3d-pin m3d-pin-edit ${selected === h.id ? 'open' : ''}`}
                  title={`${h.title} (drag to move)`}
                  aria-label={`Hotspot ${i + 1}: ${h.title}`}
                  aria-pressed={selected === h.id}
                  onPointerDown={(e) => onPinDown(e, h.id)}
                  onPointerMove={onPinMove}
                  onPointerUp={onPinUp}
                  onPointerCancel={onPinUp}
                  onClick={() => setSelected(h.id)}
                >{i + 1}</button>
              ))}
            </div>
            {status === 'loading' && <span className="model-prop-status">Loading...</span>}
            {status === 'error' && <span className="model-prop-status">Could not show this model.</span>}
          </div>
          <p className={`hint ${missed ? 'model-hs-missed' : ''}`} role="status">
            {missed
              ? 'That click missed the model. Click on the model itself, where the blue ring shows.'
              : 'Click the model to add a hotspot where the blue ring is. Drag a pin to move it. Drag anywhere else to turn, scroll to zoom.'}
          </p>
        </div>

        <div className="model-hs-list">
          {props.hotspots.length === 0 && <p className="hint">No hotspots yet. Click a part of the model to add the first one.</p>}
          {props.hotspots.map((h, i) => {
            const open = selected === h.id;
            return (
              <div key={h.id} className={`model-hs-item ${open ? 'open' : ''}`} onClick={() => setSelected(h.id)}>
                <div className="field-row">
                  <span className="seq-prop-num">{i + 1}</span>
                  <input
                    className="input"
                    type="text"
                    aria-label={`Hotspot ${i + 1} title`}
                    ref={(el) => { if (el) titleRefs.current.set(h.id, el); else titleRefs.current.delete(h.id); }}
                    value={h.title}
                    onFocus={() => setSelected(h.id)}
                    onChange={(e) => { const v = e.target.value; set((p) => { const x = p.hotspots.find((y) => y.id === h.id); if (x) x.title = v; }); }}
                  />
                </div>
                {open && (
                  <>
                    <TextArea value={h.body} rows={3} placeholder="What the learner reads when they open it"
                      onChange={(v) => set((p) => { const x = p.hotspots.find((y) => y.id === h.id); if (x) x.body = v; })} />
                    <div className="field-row model-hs-actions">
                      <button type="button" className="btn btn-ghost" disabled={status !== 'ready'}
                        onClick={(e) => { e.stopPropagation(); viewerRef.current?.focusOn(h.position); }}>Turn to it</button>
                      <button type="button" className="btn btn-ghost btn-danger"
                        onClick={(e) => { e.stopPropagation(); remove(h.id); }}>Delete</button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
          <div className="model-hs-foot">
            <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
