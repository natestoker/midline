import { useEffect, useState } from 'react';
import type { CanvasRendererProps } from '../blockApi';
import type { PanoramaProps } from '../../schema/types';
import { panoramaStill } from './shared';

// On the canvas: the start view as a still picture. Looking around and
// placing pins happen in the Inspect tab.
export function PanoramaCanvas({ block }: CanvasRendererProps) {
  const p = block.props as PanoramaProps;
  const [still, setStill] = useState('');
  const { yaw, pitch, fov } = p.startView;
  useEffect(() => {
    let live = true;
    if (!p.src) { setStill(''); return; }
    const t = setTimeout(() => { void panoramaStill(p, block.w, block.h).then((s) => { if (live) setStill(s); }); }, 120);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.src, yaw, pitch, fov, block.w, block.h]);
  return (
    <div className="pano-block pano-canvas">
      {still ? <img src={still} alt="" draggable={false} /> : <span>{p.src ? '360-degree picture' : 'Choose a 360-degree picture in the Inspect tab'}</span>}
      {p.src && <span className="pano-tag">360{p.pins.length ? `, ${p.pins.length} pin${p.pins.length === 1 ? '' : 's'}` : ''}</span>}
    </div>
  );
}
