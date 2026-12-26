import { useEffect, useRef } from 'react';
import type { RuntimeRendererProps } from '../blockApi';
import type { PanoramaProps } from '../../schema/types';
import { panoramaDoneVariableName } from '../../schema/factory';
import { motionReduced } from '../emphasis';
import { PANORAMA_CSS, mountPanorama, type PanoramaView } from './mount';
import { panoramaConfig } from './shared';

// A 360-degree picture the learner looks around in. Opening every pin sets
// pano_{blockId}_done; a pin can also go to another slide.
export function PanoramaRuntime({ block, runtime }: RuntimeRendererProps) {
  const p = block.props as PanoramaProps;
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const seen = (runtime.keptValue(block.id, 'seen') as string[] | undefined) ?? [];
    const view = runtime.keptValue(block.id, 'view') as PanoramaView | undefined;
    const handle = mountPanorama(host.current!, panoramaConfig(p, { alt: block.accLabel || p.alt, seen, reduced: motionReduced() }), {
      onSeen: (_id, all) => {
        runtime.keepValue(block.id, 'seen', all);
        if (p.pins.every((x) => all.includes(x.id))) runtime.setVariableByName(panoramaDoneVariableName(block.id), true);
      },
      onSlide: (slideId) => { runtime.followSlideLink({ slideId }); }
    });
    if (view) handle.look(view);
    return () => { runtime.keepValue(block.id, 'view', handle.view()); handle.destroy(); };
  }, [block.id, p, runtime, block.accLabel]);
  return <div className="pano-block" ref={host}><style>{PANORAMA_CSS}</style></div>;
}
