import { useEffect, useRef, useState } from 'react';
import type { PropertiesRendererProps } from '../blockApi';
import type { PanoramaProps } from '../../schema/types';
import { uid } from '../../schema/factory';
import { useProjectStore } from '../../state/projectStore';
import { CheckboxInput, ColorInput, Field, ImagePicker, SelectInput, TextArea, TextInput } from '../../editor/fields';
import { PANORAMA_CSS, mountPanorama, type PanoramaHandle } from './mount';
import { panoramaConfig } from './shared';

const round = (n: number) => Math.round(n * 10) / 10;

export function PanoramaProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const p = block.props as PanoramaProps;
  const set = (fn: (m: PanoramaProps) => void) => onUpdateProps((m: PanoramaProps) => fn(m));
  const slides = useProjectStore((s) => s.project.slides);
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<PanoramaHandle | null>(null);
  // null = just looking; 'new' = the next click adds a pin; an id = it moves that pin.
  const [placing, setPlacing] = useState<string | null>(null);
  const placingNow = useRef(placing);
  placingNow.current = placing;
  const [ratio, setRatio] = useState(2);
  const pinKey = p.pins.map((x) => `${x.id},${x.yaw},${x.pitch},${x.title}`).join('|');

  useEffect(() => {
    if (!p.src) return;
    let live = true;
    const img = new Image();
    img.onload = () => { if (live) setRatio(img.naturalWidth / (img.naturalHeight || 1)); };
    img.src = p.src;
    return () => { live = false; };
  }, [p.src]);

  useEffect(() => {
    if (!p.src || !host.current) return;
    const at = viewer.current?.view() ?? p.startView;
    const h = mountPanorama(host.current, panoramaConfig(p, { view: at, spin: false, zoom: true, controls: false, reduced: true, pins: p.pins.map((x) => ({ id: x.id, yaw: x.yaw, pitch: x.pitch, title: x.title, body: x.body })) }), {
      onPick: ({ yaw, pitch }) => {
        const what = placingNow.current;
        if (!what) return;
        setPlacing(null);
        set((m) => {
          if (what === 'new') m.pins.push({ id: uid('pin'), yaw: round(yaw), pitch: round(pitch), title: `Pin ${m.pins.length + 1}`, body: '' });
          else { const pin = m.pins.find((x) => x.id === what); if (pin) { pin.yaw = round(yaw); pin.pitch = round(pitch); } }
        });
      }
    });
    viewer.current = h;
    return () => h.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.src, pinKey, p.pinColor, p.pinText]);

  const targets = [{ value: '', label: 'Opens a popup' }, ...slides.filter((s) => !s.master).map((s, i) => ({ value: s.id, label: `Goes to ${i + 1}. ${s.name}` }))];
  return (
    <>
      <Field label="360-degree picture">
        <ImagePicker src={p.src} onChange={(v) => { viewer.current = null; set((m) => { m.src = v; }); }} />
      </Field>
      {p.src && Math.abs(ratio - 2) > 0.05 && (
        <p className="hint" role="status">This picture is not twice as wide as it is high, so it may look stretched. A 360-degree photo from a camera or a phone app is saved as "equirectangular", 2 to 1.</p>
      )}
      <Field label="Description">
        <TextInput value={p.alt} placeholder="What the picture shows" onChange={(v) => set((m) => { m.alt = v; })} />
      </Field>
      {p.src && (
        <>
          <style>{PANORAMA_CSS}</style>
          <div className={`pano-edit ${placing ? 'placing' : ''}`} ref={host} />
          <p className="hint" role="status">{placing ? 'Click the spot in the picture.' : 'Drag to look around. Scroll to zoom.'}</p>
          <div className="pano-edit-row">
            <button type="button" className="btn btn-sm" onClick={() => { const v = viewer.current?.view(); if (v) set((m) => { m.startView = { yaw: round(v.yaw), pitch: round(v.pitch), fov: round(v.fov) }; }); }}>Start from this view</button>
            <button type="button" className="btn btn-sm" aria-pressed={placing === 'new'} onClick={() => setPlacing(placing === 'new' ? null : 'new')}>{placing === 'new' ? 'Cancel' : 'Add a pin'}</button>
          </div>
        </>
      )}
      {p.pins.map((pin, i) => {
        const edit = (fn: (x: PanoramaProps['pins'][number]) => void) => set((m) => { const x = m.pins.find((y) => y.id === pin.id); if (x) fn(x); });
        return (
          <div key={pin.id} className="mk-link" role="group" aria-label={`Pin ${i + 1}`}>
            <Field label={`Pin ${i + 1} title`}><TextInput value={pin.title} onChange={(v) => edit((x) => { x.title = v; })} /></Field>
            <Field label="A click on it">
              <SelectInput ariaLabel={`Pin ${i + 1} click`} value={targets.some((t) => t.value === (pin.slideId ?? '')) ? pin.slideId ?? '' : ''} options={targets} onChange={(v) => edit((x) => { if (v) x.slideId = v; else delete x.slideId; })} />
            </Field>
            {!pin.slideId && <Field label="Popup text"><TextArea value={pin.body} rows={3} onChange={(v) => edit((x) => { x.body = v; })} /></Field>}
            <div className="pano-edit-row">
              <button type="button" className="btn btn-sm" onClick={() => viewer.current?.look({ yaw: pin.yaw, pitch: pin.pitch })}>Show</button>
              <button type="button" className="btn btn-sm" aria-pressed={placing === pin.id} onClick={() => setPlacing(placing === pin.id ? null : pin.id)}>{placing === pin.id ? 'Cancel' : 'Move'}</button>
              <button type="button" className="btn btn-sm" onClick={() => set((m) => { m.pins = m.pins.filter((x) => x.id !== pin.id); })}>Remove pin {i + 1}</button>
            </div>
          </div>
        );
      })}
      <CheckboxInput label="Learners can zoom" checked={p.allowZoom} onChange={(v) => set((m) => { m.allowZoom = v; })} />
      <CheckboxInput label="Turn slowly until touched" checked={p.autoRotate} onChange={(v) => set((m) => { m.autoRotate = v; })} />
      <CheckboxInput label="Show the buttons" checked={p.showControls} onChange={(v) => set((m) => { m.showControls = v; })} />
      <Field label="Pin color"><ColorInput ariaLabel="Pin color" value={p.pinColor} onChange={(v) => set((m) => { m.pinColor = v; })} themeRefs={false} /></Field>
      <Field label="Pin number color"><ColorInput ariaLabel="Pin number color" value={p.pinText} onChange={(v) => set((m) => { m.pinText = v; })} themeRefs={false} /></Field>
      <p className="hint">Opening every pin sets the variable pano_{'{'}id{'}'}_done.</p>
    </>
  );
}
