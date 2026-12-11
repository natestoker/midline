import type { CanvasRendererProps } from '../blockApi';
import type { HotspotProps } from '../../schema/types';
import { pathFromNodes } from '../shape/geometry';
import { isFreeformHotspot } from '../../engine/hotspotShape';

// Authors need to see hotspots; learners usually should not.
export function HotspotCanvas({ block }: CanvasRendererProps) {
  const props = block.props as HotspotProps;
  if (isFreeformHotspot(props)) {
    return (
      <div className="hotspot-canvas freeform">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={pathFromNodes(props.nodes!)} vectorEffect="non-scaling-stroke" />
        </svg>
        <span>HOTSPOT{props.showHint ? ' (hint on)' : ''}</span>
      </div>
    );
  }
  return (
    <div className={`hotspot-canvas${props.shape === 'oval' ? ' oval' : ''}`}>
      <span>HOTSPOT{props.showHint ? ' (hint on)' : ''}</span>
    </div>
  );
}
