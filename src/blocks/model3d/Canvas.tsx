import { useEffect, useState } from 'react';
import type { CanvasRendererProps } from '../blockApi';
import type { Model3dProps } from '../../schema/types';
import { getEngine, webglAvailable } from '../../three/engineApi';
import { lookOf } from './shared';

// The editor canvas shows a still of the model from its start view, drawn by
// one shared renderer, so a course full of models never runs out of WebGL
// contexts. The live, turnable model is in Format and in Preview.
export function Model3dCanvas({ block }: CanvasRendererProps) {
  const props = block.props as Model3dProps;
  const [poster, setPoster] = useState<{ url: string; pins: { id: string; x: number; y: number }[] } | null>(null);
  const [error, setError] = useState('');
  const key = JSON.stringify([lookOf(props), props.startView, props.hotspots, Math.round(block.w), Math.round(block.h)]);

  useEffect(() => {
    const engine = getEngine();
    if (!props.src || !engine || !webglAvailable()) { setPoster(null); return; }
    let live = true;
    // Wait for resizes and colour drags to settle before redrawing.
    const timer = window.setTimeout(() => {
      engine.renderPoster(lookOf(props), props.startView, block.w, block.h, props.hotspots)
        .then((r) => { if (live) { setPoster(r); setError(''); } })
        .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    }, 150);
    return () => { live = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!props.src) return <div className="media-placeholder">3D MODEL - add a .glb, .gltf, .obj, .stl or .fbx file in Format</div>;
  if (error) return <div className="media-placeholder">Could not read this model: {error}</div>;
  if (!webglAvailable()) return <div className="media-placeholder">3D MODEL - this browser has WebGL turned off</div>;
  return (
    <div className="m3d-block" style={{ background: props.background || undefined }}>
      {poster ? <img src={poster.url} alt="" className="m3d-poster" draggable={false} /> : <div className="m3d-loading">Loading model...</div>}
      {poster?.pins.map((pin, i) => (
        <span key={pin.id} className="m3d-pin" style={{ left: `${pin.x}%`, top: `${pin.y}%` }} title={props.hotspots[i]?.title}>{i + 1}</span>
      ))}
    </div>
  );
}
