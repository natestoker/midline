import type { RuntimeRendererProps } from '../blockApi';
import type { HotspotProps } from '../../schema/types';
import { pathFromNodes } from '../shape/geometry';
import { isFreeformHotspot } from '../../engine/hotspotShape';

export function HotspotRuntime({ block }: RuntimeRendererProps) {
  const props = block.props as HotspotProps;
  // Freeform: only the outline's inside takes the pointer. The path is
  // invisible but still hit-tested, and its clicks bubble to the block.
  if (isFreeformHotspot(props)) {
    return (
      <svg
        className={`hotspot-runtime freeform ${props.showHint ? 'hint' : ''}`}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d={pathFromNodes(props.nodes!)} vectorEffect="non-scaling-stroke">
          {props.tooltip && <title>{props.tooltip}</title>}
        </path>
      </svg>
    );
  }
  return (
    <div
      className={`hotspot-runtime ${props.showHint ? 'hint' : ''}${props.shape === 'oval' ? ' oval' : ''}`}
      title={props.tooltip || undefined}
    />
  );
}
