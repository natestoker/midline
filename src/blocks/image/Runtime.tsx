import { useId } from 'react';
import type { RuntimeRendererProps } from '../blockApi';
import type { ImageProps, StateStyle } from '../../schema/types';
import { clipPathForKind, pathFromNodes, pointsToClipPath } from '../shape/geometry';
import { cleanCrop } from '../video/edit';
import { cornerClip, cropWindow, filterSteps, flipTransform } from './look';

// Resolve the CSS clip-path for an image: a custom pen-drawn polygon wins,
// then a preset shape kind. Rectangle/none => no clip. (Vector clipNodes
// paths render through an SVG clipPath instead - see ClippedImage.)
export function imageClipPath(props: ImageProps): string | undefined {
  if (props.clipPoints) return pointsToClipPath(props.clipPoints);
  if (props.clipKind) return clipPathForKind(props.clipKind) ?? undefined;
  return undefined;
}

// The one image renderer for editor and player. Custom vector clips
// (ImageProps.clipNodes, from the shared pen engine) need real Bezier
// support, which CSS polygon() lacks - so they clip through an inline SVG
// clipPath in objectBoundingBox units (scales with the block, like
// PowerPoint geometry). Straight-edge presets keep the cheap CSS path.
export function ClippedImage({ props }: { props: ImageProps }) {
  const uid = useId();
  const clipId = `efclip-${uid.replace(/[:]/g, '')}`;
  const filterId = `eflook-${uid.replace(/[:]/g, '')}`;
  const hasNodes = Boolean(props.clipNodes && props.clipNodes.length >= 3);
  const look = props.look;
  const corners = cornerClip(look?.corners);
  const clip = hasNodes ? `url(#${clipId})` : imageClipPath(props) ?? corners;
  const steps = filterSteps(look);
  const filter = steps ? `url(#${filterId})` : undefined;
  const crop = cleanCrop(look?.crop);
  const flip = flipTransform(look);
  const defs = (hasNodes || steps) && (
    <svg width={0} height={0} style={{ position: 'absolute' }} aria-hidden focusable="false">
      <defs>
        {hasNodes && (
          <clipPath id={clipId} clipPathUnits="objectBoundingBox">
            {/* Nodes live in 0..100; objectBoundingBox wants 0..1. */}
            <path d={pathFromNodes(props.clipNodes!)} transform="scale(0.01)" />
          </clipPath>
        )}
        {steps && (
          <filter id={filterId} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
            {steps.blend && <Tables values={steps.blend} />}
            {steps.gray && <feColorMatrix type="matrix" values="0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0.299 0.587 0.114 0 0 0 0 0 1 0" />}
            {steps.tables && <Tables values={steps.tables} />}
            {steps.linear && (
              <feComponentTransfer>
                <feFuncR type="linear" {...steps.linear} />
                <feFuncG type="linear" {...steps.linear} />
                <feFuncB type="linear" {...steps.linear} />
              </feComponentTransfer>
            )}
          </filter>
        )}
      </defs>
    </svg>
  );
  if (!crop && !flip && !corners) {
    return (
      <>
        {defs}
        <img
          src={props.src}
          alt={props.alt}
          draggable={false}
          style={{
            width: '100%', height: '100%', objectFit: props.fit, display: 'block',
            clipPath: clip,
            WebkitClipPath: clip,
            ...(filter ? { filter } : {})
          }}
        />
      </>
    );
  }
  const win = crop ? cropWindow(crop, props.fit) : null;
  const img = (
    <img
      src={props.src}
      alt={props.alt}
      draggable={false}
      style={{ ...(win ? win.picture : { width: '100%', height: '100%', objectFit: props.fit, display: 'block' }), ...(filter ? { filter } : {}) }}
    />
  );
  return (
    <>
      {defs}
      <div style={{ width: '100%', height: '100%', containerType: 'size', transform: flip }}>
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', clipPath: clip, WebkitClipPath: clip }}>
          {win ? <div style={win.window}>{img}</div> : img}
        </div>
      </div>
    </>
  );
}

function Tables({ values }: { values: string[] }) {
  return (
    <feComponentTransfer>
      <feFuncR type="table" tableValues={values[0]} />
      <feFuncG type="table" tableValues={values[1]} />
      <feFuncB type="table" tableValues={values[2]} />
    </feComponentTransfer>
  );
}

// The picture as a state shows it: a picture of the state's own (a
// character's pose), and a look of its own (a gray Disabled picture).
export function pictureInState(props: ImageProps, state: StateStyle | undefined): ImageProps {
  if (!state?.src && !state?.look) return props;
  return { ...props, src: state.src || props.src, look: state.look ?? props.look };
}

export function ImageRuntime({ block, stateStyle }: RuntimeRendererProps) {
  const props = pictureInState(block.props as ImageProps, stateStyle);
  return props.src ? <ClippedImage props={props} /> : null;
}
