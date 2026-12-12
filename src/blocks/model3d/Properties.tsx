import { useEffect, useRef, useState } from 'react';
import type { PropertiesRendererProps } from '../blockApi';
import type { Model3dProps } from '../../schema/types';
import { CheckboxInput, ColorInput, Field, NumberInput, RangeInput, SelectInput, TextArea, TextInput } from '../../editor/fields';
import { uid, model3dDoneVariableName } from '../../schema/factory';
import { getEngine, webglAvailable, type EngineViewer } from '../../three/engineApi';
import { MODEL_ACCEPT, embeddedBytes, formatFromName, lookOf } from './shared';
import { HotspotEditor } from './HotspotEditor';

const LIGHTING = [
  { value: 'studio', label: 'Studio' },
  { value: 'soft', label: 'Soft' },
  { value: 'dramatic', label: 'Dramatic' },
  { value: 'flat', label: 'Flat' }
];

export function Model3dProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as Model3dProps;
  const set = (fn: (p: Model3dProps) => void) => onUpdateProps(fn);
  const fileRef = useRef<HTMLInputElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<EngineViewer | null>(null);
  const [clips, setClips] = useState<string[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [editing, setEditing] = useState(false);
  const layerRef = useRef<HTMLDivElement>(null);

  // A live viewer for setting up views and placing hotspots.
  useEffect(() => {
    const engine = getEngine();
    const host = hostRef.current;
    if (!props.src || !host || !engine || !webglAvailable()) { setStatus('idle'); return; }
    setStatus('loading');
    const v = engine.createViewer(host, lookOf(props), { startView: props.startView, allowOrbit: true, allowZoom: true, hotspotLayer: layerRef.current ?? undefined });
    viewerRef.current = v;
    let live = true;
    v.load().then((r) => { if (live) { v.setHotspots(props.hotspots); setClips(r.clips); setStatus('ready'); } }).catch(() => { if (live) setStatus('error'); });
    return () => { live = false; v.dispose(); viewerRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block.id, props.src, props.format, props.color]);

  useEffect(() => { viewerRef.current?.setHotspots(props.hotspots); }, [props.hotspots]);

  useEffect(() => { viewerRef.current?.setLook(lookOf(props)); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.lighting, props.exposure, props.background]);

  const onFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => set((p) => {
      p.src = String(reader.result);
      p.format = formatFromName(file.name);
      p.fileName = file.name;
      p.hotspots = [];
      p.views = [];
      if (!p.alt) p.alt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    });
    reader.readAsDataURL(file);
  };

  const bytes = embeddedBytes(props.src);

  return (
    <>
      <Field label="Model file">
        <div className="image-picker">
          <button type="button" className="picker-drop" onClick={() => fileRef.current?.click()}>
            {props.src ? `${props.fileName || 'Embedded model'} - click to replace` : 'Click to browse for a .glb, .gltf, .obj, .stl or .fbx file...'}
          </button>
          <input ref={fileRef} type="file" accept={MODEL_ACCEPT} hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
          <TextInput value={props.src.startsWith('data:') ? '' : props.src} placeholder="...or paste a URL"
            onChange={(v) => set((p) => { p.src = v; p.fileName = undefined; p.format = formatFromName(v.split('?')[0]); })} />
          {props.src && <button className="btn btn-ghost" onClick={() => set((p) => { p.src = ''; p.fileName = undefined; p.format = undefined; })}>Clear</button>}
        </div>
      </Field>
      {bytes > 15_000_000 && (
        <p className="hint">This model adds {(bytes / 1_000_000).toFixed(1)} MB to the course. A compressed GLB (for example from gltf.report or Blender with Draco off and textures at 1024 px) loads much faster in an LMS.</p>
      )}
      <Field label="Description for screen readers">
        <TextArea value={props.alt} rows={2} placeholder="What the model shows, e.g. A centrifugal pump with its casing removed"
          onChange={(v) => set((p) => { p.alt = v; })} />
      </Field>

      {props.src && (
        <>
          <div
            ref={hostRef}
            className="model-prop-preview"
            style={{ background: props.background || undefined }}
            data-testid="m3d-prop-preview"
          >
            <div ref={layerRef} className="m3d-hotspots">
              {status === 'ready' && props.hotspots.map((h, i) => (
                <span key={h.id} data-hotspot-id={h.id} className="m3d-pin m3d-pin-mini" title={h.title} aria-hidden="true">{i + 1}</span>
              ))}
            </div>
            {status === 'loading' && <span className="model-prop-status">Loading...</span>}
            {status === 'error' && <span className="model-prop-status">Could not read this model.</span>}
          </div>
          <p className="hint">Drag to turn, scroll to zoom.</p>
          <div className="field-row model-prop-actions">
            <button className="btn" disabled={status !== 'ready'} onClick={() => { const v = viewerRef.current?.currentView(); if (v) set((p) => { p.startView = v; }); }}>Use as start view</button>
            <button className="btn" disabled={status !== 'ready'} onClick={() => { const v = viewerRef.current?.currentView(); if (v) set((p) => { p.views.push({ id: uid('m3v'), name: `View ${p.views.length + 1}`, ...v }); }); }}>Save view</button>
            <button className="btn" disabled={status !== 'ready'} onClick={() => setEditing(true)}>Place hotspots...</button>
          </div>
        </>
      )}

      <div className="divider" />
      <h4 className="panel-subtitle">Look</h4>
      <Field label="Lighting">
        <SelectInput value={props.lighting} options={LIGHTING} onChange={(v) => set((p) => { p.lighting = v as Model3dProps['lighting']; })} />
      </Field>
      <Field label="Exposure">
        <RangeInput value={props.exposure ?? 1} min={0.3} max={2.5} step={0.05} onChange={(v) => set((p) => { p.exposure = v; })} />
      </Field>
      <CheckboxInput label="Transparent background" checked={!props.background}
        onChange={(v) => set((p) => { p.background = v ? undefined : '#eef1f4'; })} />
      {props.background && (
        <Field label="Background"><ColorInput value={props.background} onChange={(v) => set((p) => { p.background = v; })} /></Field>
      )}
      {(props.format === 'obj' || props.format === 'stl') && (
        <Field label="Model colour"><ColorInput value={props.color ?? '#b8c4cc'} onChange={(v) => set((p) => { p.color = v; })} /></Field>
      )}

      <div className="divider" />
      <h4 className="panel-subtitle">Interaction and motion</h4>
      <CheckboxInput label="Learner can turn it" checked={props.allowOrbit} onChange={(v) => set((p) => { p.allowOrbit = v; })} />
      <CheckboxInput label="Learner can zoom" checked={props.allowZoom} onChange={(v) => set((p) => { p.allowZoom = v; })} />
      <CheckboxInput label="Show reset and pause buttons" checked={props.showControls} onChange={(v) => set((p) => { p.showControls = v; })} />
      <CheckboxInput label="Turn slowly on its own" checked={props.autoRotate} onChange={(v) => set((p) => { p.autoRotate = v; })} />
      {props.autoRotate && (
        <Field label="Turn speed (degrees per second)">
          <NumberInput value={props.autoRotateSpeed ?? 20} min={1} max={180} onChange={(v) => set((p) => { p.autoRotateSpeed = v; })} />
        </Field>
      )}
      {clips.length > 0 && (
        <>
          <Field label="Animation">
            <SelectInput value={props.animation ?? clips[0]} options={clips.map((c) => ({ value: c, label: c }))}
              onChange={(v) => set((p) => { p.animation = v; })} />
          </Field>
          <CheckboxInput label="Play animation when the slide opens" checked={props.animationAutoplay} onChange={(v) => set((p) => { p.animationAutoplay = v; })} />
          <CheckboxInput label="Loop animation" checked={props.animationLoop} onChange={(v) => set((p) => { p.animationLoop = v; })} />
        </>
      )}
      <p className="hint">Learners who ask their system for reduced motion get a still model until they press play.</p>

      {props.views.length > 0 && (
        <>
          <div className="divider" />
          <h4 className="panel-subtitle">Saved views</h4>
          {props.views.map((v, i) => (
            <div key={v.id} className="field-row">
              <TextInput value={v.name} onChange={(val) => set((p) => { p.views[i].name = val; })} />
              <button className="btn btn-ghost" disabled={status !== 'ready'} onClick={() => viewerRef.current?.goToView(v)}>Show</button>
              <button className="btn btn-ghost btn-icon btn-danger" title="Delete view" onClick={() => set((p) => { p.views.splice(i, 1); })}>x</button>
            </div>
          ))}
          <p className="hint">A trigger can move the camera to a saved view.</p>
        </>
      )}

      <div className="divider" />
      <h4 className="panel-subtitle">Hotspots</h4>
      {props.hotspots.length === 0 && <p className="hint">Press Place hotspots, then click the model where each one goes.</p>}
      {props.src && props.hotspots.length > 0 && (
        <button className="btn" disabled={status !== 'ready'} onClick={() => setEditing(true)}>Place and move hotspots...</button>
      )}
      {props.hotspots.map((h, i) => (
        <div key={h.id} className="lg-prop-marker">
          <div className="field-row">
            <span className="seq-prop-num">{i + 1}</span>
            <TextInput value={h.title} onChange={(v) => set((p) => { p.hotspots[i].title = v; })} />
            <button className="btn btn-ghost btn-icon btn-danger" title="Delete hotspot" onClick={() => set((p) => { p.hotspots.splice(i, 1); })}>x</button>
          </div>
          <TextInput value={h.body} placeholder="Popup body text" onChange={(v) => set((p) => { p.hotspots[i].body = v; })} />
        </div>
      ))}
      {props.hotspots.length > 0 && (
        <p className="hint">When every hotspot has been opened once, sets the boolean <code>{model3dDoneVariableName(block.id)}</code> for triggers.</p>
      )}
      {editing && <HotspotEditor props={props} set={set} onClose={() => setEditing(false)} />}
    </>
  );
}
