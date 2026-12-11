import type { CanvasRendererProps, PropertiesRendererProps } from '../blockApi';
import type { ZoomRegionProps } from '../../schema/types';
import { Field, NumberInput } from '../../editor/fields';
import { Lucide } from '../../editor/lucide';

// On the canvas a zoom region is a dashed frame. The player draws nothing
// for it: it only moves the camera (see engine/zoomRegion.ts).
export function ZoomRegionCanvas({ block }: CanvasRendererProps) {
  const start = block.timing?.start ?? 0;
  return (
    <div className="zoom-region">
      <span className="zoom-region-tag"><Lucide name="zoom-in" size={14} /> Zoom at {start.toFixed(1)} s</span>
    </div>
  );
}

export function ZoomRegionRuntime() {
  return null;
}

export function ZoomRegionProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const p = block.props as ZoomRegionProps;
  return (
    <>
      <p className="hint">The slide zooms in to this box when it starts on the timeline and back out when it ends. Drag the ends of its bar on the timeline to set when. Learners never see the box itself.</p>
      <Field label="Zoom speed (seconds)">
        <NumberInput ariaLabel="Zoom speed in seconds" value={p.transition} min={0} max={5} step={0.1}
          onChange={(v) => onUpdateProps((z: ZoomRegionProps) => { z.transition = Math.max(0, Math.min(5, Number.isFinite(v) ? v : 1)); })} />
      </Field>
      <p className="hint">A region that starts right as another ends pans straight across. The view keeps the slide's shape, so a box of another shape shows a little more around it. Zoom regions work on the base layer of a slide that has a timeline.</p>
    </>
  );
}
