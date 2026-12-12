import { useEffect, useRef } from 'react';
import type { EngineViewer } from '../../three/engineApi';

// A small cube in the corner that turns with the camera, like the navigation
// cube in 3D apps: click a face to look at the model from that side. Zoom
// buttons sit under it. Used on the slide while the author turns a model, in
// the inspector preview, and for learners when the author turns it on.
const FACES: { key: string; label: string; yaw: number; pitch: number }[] = [
  { key: 'front', label: 'Front', yaw: 0, pitch: 0 },
  { key: 'back', label: 'Back', yaw: 180, pitch: 0 },
  { key: 'right', label: 'Right', yaw: 90, pitch: 0 },
  { key: 'left', label: 'Left', yaw: -90, pitch: 0 },
  { key: 'top', label: 'Top', yaw: 0, pitch: 85 },
  { key: 'bottom', label: 'Bottom', yaw: 0, pitch: -85 }
];

export function ViewCube({ viewer, zoom = true, turn = true, animate = true }: {
  viewer: () => EngineViewer | null;
  zoom?: boolean;   // show the zoom buttons
  turn?: boolean;   // show the cube
  animate?: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  // Follow the camera every frame (cheap: one transform).
  useEffect(() => {
    if (!turn) return;
    let raf = 0;
    let last = '';
    const loop = () => {
      const v = viewer();
      const box = boxRef.current;
      if (v && box) {
        const { yaw, pitch } = v.currentView();
        const t = `rotateX(${(-pitch).toFixed(1)}deg) rotateY(${(-yaw).toFixed(1)}deg)`;
        if (t !== last) { box.style.transform = t; last = t; }
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [viewer, turn]);

  const face = (yaw: number, pitch: number) => {
    const v = viewer();
    if (!v) return;
    v.goToView({ yaw, pitch, zoom: v.currentView().zoom }, animate);
  };
  const step = (f: number) => viewer()?.nudge(0, 0, f);
  // Keep clicks here from reaching the model (placing a pin) or the slide.
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div className="m3d-nav" onPointerDown={stop} onPointerUp={stop} onClick={stop} onWheel={stop}>
      {turn && (
        <div className="m3d-navcube" role="group" aria-label="Turn to a side">
          <div ref={boxRef} className="m3d-navcube-box">
            {FACES.map((f) => (
              <button key={f.key} type="button" className={`m3d-navcube-face ${f.key}`}
                aria-label={`Look from the ${f.label.toLowerCase()}`} title={`Look from the ${f.label.toLowerCase()}`}
                onClick={() => face(f.yaw, f.pitch)}>{f.label}</button>
            ))}
          </div>
        </div>
      )}
      {zoom && (
        <div className="m3d-navzoom">
          <button type="button" className="m3d-tool" aria-label="Zoom in" title="Zoom in" onClick={() => step(0.8)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
          <button type="button" className="m3d-tool" aria-label="Zoom out" title="Zoom out" onClick={() => step(1 / 0.8)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg></button>
        </div>
      )}
    </div>
  );
}
