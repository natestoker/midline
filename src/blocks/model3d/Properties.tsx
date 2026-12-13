import { useCallback, useEffect, useRef, useState } from 'react';
import type { PropertiesRendererProps } from '../blockApi';
import type { Action, Block, Model3dHotspot, Model3dProps } from '../../schema/types';
import { CheckboxInput, ColorInput, Field, ImagePicker, NumberInput, RangeInput, SelectInput, TextArea, TextInput } from '../../editor/fields';
import { uid, model3dDoneVariableName } from '../../schema/factory';
import { getEngine, webglAvailable, type EngineViewer } from '../../three/engineApi';
import { useProjectStore } from '../../state/projectStore';
import { useUiStore } from '../../state/uiStore';
import { describeAction } from '../../engine/describeTrigger';
import { MODEL_ACCEPT, embeddedBytes, formatFromName, hasPosition, lookOf } from './shared';
import { addHotspotAction, addViewButton, deleteHotspot, hotspotTriggers, removeHotspotAction, slideOfBlock } from './edit';
import { moveEnd, sortedMoves } from './cameraTrack';
import { DEFAULT_PIN_COLOR, pinClass, pinVars } from './pinLook';
import { PinFace } from './PinFace';
import { ViewCube } from './ViewCube';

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
  const pinLayerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<EngineViewer | null>(null);
  const [clips, setClips] = useState<string[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const placing = useUiStore((s) => s.m3dPlacing === block.id);
  const pickedId = useUiStore((s) => s.m3dHotspotId);
  const setPlacing = (on: boolean) => useUiStore.getState().setM3dPlacing(on ? block.id : null);
  const listRef = useRef<HTMLDivElement>(null);
  const getPreview = useCallback(() => viewerRef.current, []);

  // A live viewer for setting up camera views; in add-hotspot mode a click
  // on it drops a pin too, which reaches the sides the slide's still hides.
  useEffect(() => {
    const engine = getEngine();
    const host = hostRef.current;
    if (!props.src || !host || !engine || !webglAvailable()) { setStatus('idle'); return; }
    setStatus('loading');
    const v = engine.createViewer(host, lookOf(props), { startView: props.startView, allowOrbit: true, allowZoom: true, allowPan: true, hotspotLayer: pinLayerRef.current ?? undefined });
    viewerRef.current = v;
    v.setHotspots(props.hotspots);
    let live = true;
    v.load().then((r) => { if (live) { setClips(r.clips); setStatus('ready'); } }).catch(() => { if (live) setStatus('error'); });
    return () => { live = false; v.dispose(); viewerRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block.id, props.src, props.format, props.color]);

  useEffect(() => { viewerRef.current?.setLook(lookOf(props)); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.lighting, props.exposure, props.background]);
  useEffect(() => { viewerRef.current?.setHotspots(props.hotspots); }, [props.hotspots]);

  // The hotspot picked on the slide scrolls into view here.
  useEffect(() => {
    if (!pickedId) return;
    listRef.current?.querySelector(`[data-hotspot-card="${pickedId}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [pickedId]);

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

  const onPreviewClick = (e: React.MouseEvent) => {
    if (!placing || !viewerRef.current) return;
    const pos = viewerRef.current.pick(e.clientX, e.clientY);
    if (!pos) return;
    const id = uid('m3h');
    set((p) => { p.hotspots.push({ id, title: `Hotspot ${p.hotspots.length + 1}`, body: '', position: pos }); });
    useUiStore.getState().setM3dHotspotId(id);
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
          <div className="divider" />
          <h4 className="panel-subtitle">Hotspots{props.hotspots.length ? ` (${props.hotspots.length})` : ''}</h4>
          <button type="button" className={`btn m3d-add-btn ${placing ? 'btn-primary' : ''}`} aria-pressed={placing} onClick={() => setPlacing(!placing)}>
            {placing ? 'Done adding hotspots' : '+ Add hotspot'}
          </button>
          <p className="hint">
            {placing
              ? 'Click the model on the slide to drop a pin. Keep clicking to add more. Turn the preview below to reach the back. Press Done or Esc to stop.'
              : props.hotspots.length
                ? 'Drag a pin on the slide to move it. Click a pin to edit it here.'
                : 'Press + Add hotspot, then click the model on the slide where the hotspot goes.'}
          </p>
          <div ref={listRef} className="m3d-hs-list">
            {props.hotspots.map((h, i) => (
              <HotspotCard key={h.id} block={block} h={h} index={i} open={pickedId === h.id} set={set} />
            ))}
          </div>
          {props.hotspots.length > 0 && (
            <p className="hint">When every hotspot has been opened once, sets the boolean <code>{model3dDoneVariableName(block.id)}</code> for triggers.</p>
          )}

          {props.hotspots.length > 0 && <PinLook props={props} set={set} />}

          <div className="divider" />
          <h4 className="panel-subtitle">Camera</h4>
          <div
            className={`model-prop-preview ${placing ? 'placing' : ''}`}
            style={{ background: props.background || undefined, ...pinVars(props.pinStyle) } as React.CSSProperties}
            onClick={onPreviewClick}
            data-testid="m3d-prop-preview"
          >
            <div ref={hostRef} className="model-prop-host" />
            <div ref={pinLayerRef} className="m3d-hotspots" aria-hidden="true">
              {props.hotspots.map((h, i) => hasPosition(h) && (
                <span key={h.id} data-hotspot-id={h.id} className={`m3d-pin preview ${pinClass(props.pinStyle)} ${pickedId === h.id ? 'picked' : ''}`}><PinFace look={props.pinStyle} index={i} title={h.title} /></span>
              ))}
            </div>
            {status === 'ready' && <ViewCube viewer={getPreview} />}
            {status === 'loading' && <span className="model-prop-status">Loading...</span>}
            {status === 'error' && <span className="model-prop-status">Could not read this model.</span>}
          </div>
          <p className="hint">{placing ? 'Click a spot on the model to add a hotspot there.' : 'Drag to turn, scroll to zoom.'}</p>
          <div className="field-row model-prop-actions">
            <button className="btn" disabled={status !== 'ready'} onClick={() => { const v = viewerRef.current?.currentView(); if (v) set((p) => { p.startView = v; }); }}>Use as start view</button>
            <button className="btn" disabled={status !== 'ready'} onClick={() => { const v = viewerRef.current?.currentView(); if (v) set((p) => { p.views.push({ id: uid('m3v'), name: `View ${p.views.length + 1}`, ...v }); }); }}>Save view</button>
          </div>
        </>
      )}

      {props.views.length > 0 && (
        <>
          <h4 className="panel-subtitle">Saved views</h4>
          {props.views.map((v, i) => (
            <div key={v.id} className="field-row">
              <TextInput value={v.name} ariaLabel="View name" onChange={(val) => set((p) => { p.views[i].name = val; })} />
              <button className="btn btn-ghost" disabled={status !== 'ready'} onClick={() => viewerRef.current?.goToView(v)}>Show</button>
              <button className="btn btn-ghost" title={`Add a button that moves the camera to ${v.name}`} aria-label={`Make a button for ${v.name}`} onClick={() => addViewButton(block.id, v.id)}>Make a button</button>
              <button className="btn btn-ghost btn-icon btn-danger" title="Delete view" aria-label={`Delete view ${v.name}`} onClick={() => set((p) => { p.views.splice(i, 1); })}>x</button>
            </div>
          ))}
          <p className="hint">A button, a trigger or a hotspot can move the camera to a saved view.</p>
        </>
      )}

      {props.src && <CameraMoves props={props} set={set} />}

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
        <Field label="Model color"><ColorInput value={props.color ?? '#b8c4cc'} onChange={(v) => set((p) => { p.color = v; })} /></Field>
      )}

      <div className="divider" />
      <h4 className="panel-subtitle">Interaction and motion</h4>
      <CheckboxInput label="Learner can turn it" checked={props.allowOrbit} onChange={(v) => set((p) => { p.allowOrbit = v; })} />
      <CheckboxInput label="Learner can zoom" checked={props.allowZoom} onChange={(v) => set((p) => { p.allowZoom = v; })} />
      <CheckboxInput label="Learner can move it side to side" checked={props.allowPan ?? false} onChange={(v) => set((p) => { if (v) p.allowPan = true; else delete p.allowPan; })} />
      <p className="hint">Right-drag or Shift-drag moves it, or two fingers on a touch screen, or Ctrl and the arrow keys.</p>
      <CheckboxInput label="Show reset and pause buttons" checked={props.showControls} onChange={(v) => set((p) => { p.showControls = v; })} />
      {(props.allowOrbit || props.allowZoom) && (
        <CheckboxInput label="Show a view cube and zoom buttons" checked={props.showNavCube ?? false} onChange={(v) => set((p) => { if (v) p.showNavCube = true; else delete p.showNavCube; })} />
      )}
      <CheckboxInput label="Learner can open a large view" checked={props.allowLargeView ?? false} onChange={(v) => set((p) => { if (v) p.allowLargeView = true; else delete p.allowLargeView; })} />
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
    </>
  );
}

// The quick actions a hotspot can take without leaving the inspector. The
// rest live in the Triggers tab ("Something else").
type QuickKind = 'showLayer' | 'goToSlide' | 'goToView' | 'showBlock' | 'more';

function HotspotCard({ block, h, index, open, set }: {
  block: Block; h: Model3dHotspot; index: number; open: boolean; set: (fn: (p: Model3dProps) => void) => void;
}) {
  const project = useProjectStore((s) => s.project);
  const slide = slideOfBlock(project, block.id);
  const props = block.props as Model3dProps;
  const triggers = hotspotTriggers(slide, block.id, h.id);
  const actionCount = triggers.reduce((n, t) => n + t.actions.length, 0);
  const [kind, setKind] = useState<QuickKind | ''>('');
  const pick = () => useUiStore.getState().setM3dHotspotId(open ? null : h.id);
  const patch = (fn: (x: Model3dHotspot) => void) => set((p) => { const x = p.hotspots.find((y) => y.id === h.id); if (x) fn(x); });

  const layers = slide?.layers.slice(1) ?? [];
  const slides = project.slides.filter((s) => s.id !== slide?.id);
  const others = (slide?.layers ?? []).flatMap((l) => l.blocks).filter((b) => b.id !== block.id);
  const kinds: { value: QuickKind; label: string }[] = [
    ...(layers.length ? [{ value: 'showLayer' as const, label: 'Show a layer' }] : []),
    { value: 'goToSlide', label: 'Go to a slide' },
    ...(props.views.length ? [{ value: 'goToView' as const, label: 'Move the camera to a saved view' }] : []),
    ...(others.length ? [{ value: 'showBlock' as const, label: 'Show an object' }] : []),
    { value: 'more', label: 'Something else (opens Triggers)' }
  ];
  const targets: { value: string; label: string }[] =
    kind === 'showLayer' ? layers.map((l) => ({ value: l.id, label: l.name }))
      : kind === 'goToSlide' ? slides.map((s) => ({ value: s.id, label: s.name }))
        : kind === 'goToView' ? props.views.map((v) => ({ value: v.id, label: v.name }))
          : kind === 'showBlock' ? others.map((b) => ({ value: b.id, label: b.name || b.type }))
            : [];

  const openInTriggers = (triggerId: string) => {
    const ui = useUiStore.getState();
    ui.setRightTab('triggers');
    ui.setFocusTriggerId(triggerId);
  };

  const chooseKind = (k: QuickKind | '') => {
    if (k !== 'more') { setKind(k); return; }
    setKind('');
    let id = triggers[0]?.id;
    if (!id) {
      id = uid('t');
      const tid = id;
      useProjectStore.getState().mutate((p) => {
        slideOfBlock(p, block.id)?.triggers.push({ id: tid, event: 'onClick', sourceBlockId: block.id, hotspotId: h.id, conditions: [], actions: [] });
      });
    }
    openInTriggers(id);
  };

  const chooseTarget = (value: string) => {
    if (!value || !kind || kind === 'more') return;
    const action: Action =
      kind === 'showLayer' ? { type: 'showLayer', layerId: value }
        : kind === 'goToSlide' ? { type: 'goToSlide', slideId: value }
          : kind === 'goToView' ? { type: 'model3d', blockId: block.id, op: 'goToView', viewId: value }
            : { type: 'showBlock', blockId: value };
    addHotspotAction(block.id, h.id, action);
    setKind('');
  };

  const summary = !hasPosition(h) ? 'not on the model' : [h.popup !== false ? 'popup' : '', h.audio ? 'audio' : '', actionCount ? `${actionCount} action${actionCount > 1 ? 's' : ''}` : ''].filter(Boolean).join(' + ') || 'does nothing yet';

  return (
    <div className={`m3d-hs-card ${open ? 'open' : ''}`} data-hotspot-card={h.id}>
      <button type="button" className="m3d-hs-head" aria-expanded={open} onClick={pick}>
        <span className="m3d-hs-num">{index + 1}</span>
        <span className="m3d-hs-title">{h.title || 'Untitled hotspot'}</span>
        <span className="m3d-hs-sum">{summary}</span>
      </button>
      {open && (
        <div className="m3d-hs-body">
          <Field label="Name">
            <TextInput value={h.title} ariaLabel="Hotspot name" onChange={(v) => patch((x) => { x.title = v; })} />
          </Field>
          <h5 className="m3d-hs-sub">When the learner clicks it</h5>
          <CheckboxInput label="Show a popup with the name and this text" checked={h.popup !== false}
            onChange={(v) => patch((x) => { x.popup = v ? undefined : false; })} />
          {h.popup !== false && (
            <TextArea value={h.body} rows={2} placeholder="What the learner reads, e.g. Turn this valve to stop the flow."
              onChange={(v) => patch((x) => { x.body = v; })} />
          )}
          <Field label="Audio when clicked">
            <ImagePicker accept="audio/*" src={h.audio ?? ''} onChange={(v) => patch((x) => { if (v) x.audio = v; else delete x.audio; })} />
          </Field>
          {h.audio && <button type="button" className="btn btn-ghost" onClick={() => patch((x) => { delete x.audio; })}>Remove audio</button>}
          {triggers.map((t) => t.actions.map((a, j) => (
            <div key={`${t.id}-${j}`} className="m3d-hs-action">
              <span>{sentence(slide ? describeAction(a, slide, project) : a.type)}</span>
              <button type="button" className="btn btn-ghost btn-icon" title="Open in Triggers" aria-label="Open in Triggers" onClick={() => openInTriggers(t.id)}>...</button>
              <button type="button" className="btn btn-ghost btn-icon btn-danger" title="Remove this action" aria-label="Remove this action"
                onClick={() => removeHotspotAction(block.id, t.id, j)}>x</button>
            </div>
          )))}
          {triggers.some((t) => t.conditions.length) && <p className="hint">Some of these run only when their conditions pass. See the Triggers tab.</p>}
          <div className="field-row m3d-hs-add">
            <SelectInput ariaLabel="Add an action" value={kind}
              options={[{ value: '', label: actionCount ? '+ Add another action...' : '+ Add an action...' }, ...kinds]}
              onChange={(v) => chooseKind(v as QuickKind | '')} />
            {kind && kind !== 'more' && (
              <SelectInput ariaLabel="Action target" value=""
                options={[{ value: '', label: 'Choose...' }, ...targets]}
                onChange={chooseTarget} />
            )}
          </div>
          <div className="field-row m3d-hs-foot">
            <span className="hint">Drag its pin on the slide to move it.</span>
            <button type="button" className="btn btn-ghost btn-danger" onClick={() => { deleteHotspot(block.id, h.id); useUiStore.getState().setM3dHotspotId(null); }}>Delete hotspot</button>
          </div>
        </div>
      )}
    </div>
  );
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Camera moves on the slide timeline: "At 3 s, move to Side view over 1.5 s".
// They also show as marks on the model's timeline row, where they can be
// dragged, and the slide's still follows the playhead.
function CameraMoves({ props, set }: { props: Model3dProps; set: (fn: (p: Model3dProps) => void) => void }) {
  const moves = sortedMoves(props);
  const viewOptions = [{ value: '', label: 'Start view' }, ...props.views.map((v) => ({ value: v.id, label: v.name }))];
  const edit = (id: string, fn: (m: NonNullable<Model3dProps['cameraMoves']>[number]) => void) =>
    set((p) => { const m = p.cameraMoves?.find((x) => x.id === id); if (m) fn(m); });
  const add = () => {
    const scrubT = useUiStore.getState().scrubT;
    const last = moves[moves.length - 1];
    const at = scrubT !== null ? scrubT : last ? moveEnd(last) + 1 : 1;
    // The next saved view after the last move's, so a few clicks make a tour.
    const lastView = last ? props.views.findIndex((v) => v.id === last.viewId) : -1;
    const view = props.views[(lastView + 1) % Math.max(1, props.views.length)];
    set((p) => {
      p.cameraMoves = [...(p.cameraMoves ?? []), { id: uid('m3c'), at: Math.round(at * 10) / 10, viewId: view?.id ?? '', duration: 1.5 }];
    });
  };
  return (
    <>
      <h4 className="panel-subtitle">Camera moves on the timeline</h4>
      {moves.map((m, i) => (
        <div key={m.id} className="m3d-move-row" data-camera-move={m.id}>
          <span>At</span>
          <NumberInput value={m.at} min={0} step={0.1} ariaLabel={`Camera move ${i + 1} starts at (seconds)`} onChange={(v) => edit(m.id, (x) => { x.at = Math.max(0, v); })} />
          <span>s, move to</span>
          <SelectInput value={props.views.some((v) => v.id === m.viewId) ? m.viewId : ''} options={viewOptions} ariaLabel={`Camera move ${i + 1} view`} onChange={(v) => edit(m.id, (x) => { x.viewId = v; })} />
          <span>over</span>
          <NumberInput value={m.duration} min={0} step={0.1} ariaLabel={`Camera move ${i + 1} length (seconds)`} onChange={(v) => edit(m.id, (x) => { x.duration = Math.max(0, v); })} />
          <span>s</span>
          <button className="btn btn-ghost btn-icon btn-danger" title="Delete this camera move" aria-label={`Delete camera move ${i + 1}`}
            onClick={() => set((p) => { p.cameraMoves = (p.cameraMoves ?? []).filter((x) => x.id !== m.id); if (!p.cameraMoves.length) delete p.cameraMoves; })}>x</button>
        </div>
      ))}
      <button className="btn" onClick={add}>+ Add camera move</button>
      <p className="hint">
        {props.views.length ? 'Plays with the slide timeline, at the playhead if one is set. Drag the marks on the timeline to retime them.' : 'Save a view above first, then add moves to it.'}
        {props.views.length > 0 && props.allowOrbit ? ' Between moves the learner can still turn the model.' : ''}
      </p>
    </>
  );
}

const PIN_SIZES = [{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }];
const PIN_SHAPES = [{ value: 'circle', label: 'Circle' }, { value: 'square', label: 'Square' }, { value: 'diamond', label: 'Diamond' }];
const PIN_LABELS = [
  { value: 'number', label: 'Its number' },
  { value: 'name', label: 'Its name' },
  { value: 'numberName', label: 'Its number and name' },
  { value: 'plus', label: 'A plus sign' },
  { value: 'dot', label: 'Just a dot' }
];

// One look for all of this model's pins, in the editor and for learners.
function PinLook({ props, set }: { props: Model3dProps; set: (fn: (p: Model3dProps) => void) => void }) {
  const st = props.pinStyle ?? {};
  const put = <K extends keyof NonNullable<Model3dProps['pinStyle']>>(k: K, v: NonNullable<Model3dProps['pinStyle']>[K] | undefined) =>
    set((p) => {
      const next = { ...(p.pinStyle ?? {}), [k]: v };
      if (v === undefined) delete next[k];
      p.pinStyle = next;
      if (!Object.keys(next).length) delete p.pinStyle;
    });
  return (
    <div className="m3d-pin-look">
      <h4 className="panel-subtitle">Hotspot look</h4>
      <Field label="Pin color"><ColorInput value={st.color ?? DEFAULT_PIN_COLOR} onChange={(v) => put('color', v.toLowerCase() === DEFAULT_PIN_COLOR ? undefined : v)} /></Field>
      <Field label="Size"><SelectInput value={st.size ?? 'medium'} options={PIN_SIZES} ariaLabel="Pin size" onChange={(v) => put('size', v === 'medium' ? undefined : v as 'small' | 'large')} /></Field>
      <Field label="Shape"><SelectInput value={st.shape ?? 'circle'} options={PIN_SHAPES} ariaLabel="Pin shape" onChange={(v) => put('shape', v === 'circle' ? undefined : v as 'square' | 'diamond')} /></Field>
      <Field label="Popup opens"><SelectInput value={st.popup ?? 'beside'} options={[{ value: 'beside', label: 'Beside the hotspot' }, { value: 'corner', label: 'In the bottom corner' }]} ariaLabel="Popup opens" onChange={(v) => put('popup', v === 'beside' ? undefined : 'corner')} /></Field>
      <Field label="Opened hotspots"><SelectInput value={st.viewed ?? 'both'} options={[{ value: 'both', label: 'Check on the pin and a count' }, { value: 'check', label: 'Check on the pin' }, { value: 'count', label: 'A count, like 2 of 5 viewed' }, { value: 'off', label: 'Only the pin color' }]} ariaLabel="Opened hotspots" onChange={(v) => put('viewed', v === 'both' ? undefined : v as 'check' | 'count' | 'off')} /></Field>
      <Field label="The pin shows"><SelectInput value={st.label ?? 'number'} options={PIN_LABELS} ariaLabel="The pin shows" onChange={(v) => put('label', v === 'number' ? undefined : v as 'name' | 'numberName' | 'plus' | 'dot')} /></Field>
    </div>
  );
}
