import { useEffect, useState } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import type { CanvasRendererProps } from '../blockApi';
import type { Block, LineEnd, ShadowSpec, ShapeProps, TextProps } from '../../schema/types';
import {
  SHAPE_POINTS, SHAPE_PATHS, CALLOUT_BODY, DEFAULT_TAIL,
  calloutPath, pathFromNodes, pathFromRings, smoothPathFromPoints
} from './geometry';
import { shadowOffset } from '../../shared/shadow';
import { resolveColor } from '../../shared/theme';
import { asTextBlock, canHoldText, htmlHasContent, newShapeText, textPropsOf, wordsShare } from '../../shared/shapeText';
import { useProjectStore } from '../../state/projectStore';
import { useUiStore } from '../../state/uiStore';
import { TextCanvas } from '../text/Canvas';

// One SVG renderer shared by canvas and runtime. Non-uniform stretch of a
// 100x100 viewBox matches how PowerPoint scales preset geometry.
// Outer shadows are applied by the block wrappers (a CSS drop-shadow that
// follows the silhouette); ShapeSvg only renders INNER shadows, which need
// the geometry itself (an SVG filter).
// A rectangle, rounded rectangle or ellipse as one path in pixels, the way a
// published Storyline course draws it. Its outline stays inside the box.
function plainPath(props: ShapeProps, w: number, h: number): string {
  const e = Math.max(0, props.borderWidth) / 2;
  const x = w - e, y = h - e, rx = w / 2 - e, ry = h / 2 - e;
  if (props.kind === 'ellipse') return `M${e} ${h / 2}A${rx} ${ry} 0 1 1 ${x} ${h / 2}A${rx} ${ry} 0 1 1 ${e} ${h / 2}Z`;
  const r = props.kind === 'roundedRectangle' ? Math.max(0, Math.min(props.cornerRadius - e, rx, ry)) : 0;
  if (!r) return `M${e} ${e}H${x}V${y}H${e}Z`;
  const turn = (tx: number, ty: number) => `A${r} ${r} 0 0 1 ${tx} ${ty}`;
  return `M${e + r} ${e}H${x - r}${turn(x, e + r)}V${y - r}${turn(x - r, y)}H${e + r}${turn(e, y - r)}V${e + r}${turn(e + r, e)}Z`;
}

export function ShapeSvg({ props, w = 100, h = 100, innerShadow, asPath }: {
  props: ShapeProps; w?: number; h?: number; innerShadow?: ShadowSpec; asPath?: boolean;
}) {
  if (props.isLine) {
    const stroke = props.borderColor || '#1c222b';
    const strokeWidth = props.borderWidth || 2;
    const pointsStr = props.points || '0,0 100,100';
    const pts = pointsStr.split(' ').map((p) => p.split(',').map(Number));
    const [[rx1, ry1], [rx2, ry2]] = pts;

    const x1 = (rx1 * w) / 100;
    const y1 = (ry1 * h) / 100;
    const x2 = (rx2 * w) / 100;
    const y2 = (ry2 * h) / 100;

    // PowerPoint-style ends: lineStart/lineEnd carry type + size. Legacy
    // projects stored only arrow: start|end|both (a medium triangle).
    const legacy = props.arrow || 'none';
    const start: LineEnd | undefined =
      props.lineStart ?? (legacy === 'start' || legacy === 'both' ? { type: 'triangle' } : undefined);
    const end: LineEnd | undefined =
      props.lineEnd ?? (legacy === 'end' || legacy === 'both' ? { type: 'triangle' } : undefined);

    const startMarker = lineEndMarker(start, stroke, 'start');
    const endMarker = lineEndMarker(end, stroke, 'end');

    return (
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${w} ${h}`}
        style={{ display: 'block', overflow: 'visible' }}
      >
        <defs>
          {startMarker?.def}
          {endMarker?.def}
        </defs>
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={stroke}
          strokeWidth={strokeWidth}
          vectorEffect="non-scaling-stroke"
          markerStart={startMarker ? `url(#${startMarker.id})` : undefined}
          markerEnd={endMarker ? `url(#${endMarker.id})` : undefined}
        />
      </svg>
    );
  }

  const hasCustom = Boolean(props.nodes && props.nodes.length >= 3) || Boolean(props.points);

  if (asPath && !innerShadow && !hasCustom && ['rectangle', 'roundedRectangle', 'ellipse'].includes(props.kind)) {
    return (
      <svg width="100%" height="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display: 'block', overflow: 'visible' }}>
        <path d={plainPath(props, w, h)} fill={props.noFill ? 'none' : props.fill} stroke={props.borderWidth > 0 ? props.borderColor : 'none'} strokeWidth={props.borderWidth} />
      </svg>
    );
  }

  if ((props.kind === 'rectangle' || props.kind === 'roundedRectangle') && !hasCustom) {
    return (
      <div style={{
        width: '100%',
        height: '100%',
        backgroundColor: props.noFill ? 'transparent' : props.fill,
        border: props.borderWidth > 0 ? `${props.borderWidth}px solid ${props.borderColor}` : 'none',
        borderRadius: props.kind === 'roundedRectangle' ? props.cornerRadius : 0,
        boxSizing: 'border-box',
        boxShadow: innerShadow ? innerBoxShadow(innerShadow) : undefined
      }} />
    );
  }

  const stroke = props.borderWidth > 0 ? props.borderColor : 'none';
  const common = {
    fill: props.noFill ? 'none' : props.fill,
    stroke,
    strokeWidth: props.borderWidth,
    strokeLinejoin: 'round' as const,
    vectorEffect: 'non-scaling-stroke' as const
  };

  const filterId = innerShadow ? `is-${Math.abs(hashSpec(innerShadow))}` : null;
  const content = (() => {
    // Custom vector path from the pen tool (nodes with Bezier handles) wins;
    // then the legacy pen polygon; then the preset geometry.
    if (props.openPath && props.nodes && props.nodes.length >= 2) {
      return <path d={pathFromNodes(props.nodes, false)} {...common} fill="none" strokeLinecap="round" />;
    }
    if (props.nodes && props.nodes.length >= 3) {
      // A merged shape carries more outlines (holes, separate pieces).
      if (props.rings?.length) return <path d={pathFromRings(props.nodes, props.rings)} fillRule="evenodd" {...common} />;
      return <path d={pathFromNodes(props.nodes)} {...common} />;
    }
    if (props.points) {
      return props.smooth ? (
        <path d={smoothPathFromPoints(props.points)} {...common} />
      ) : (
        <polygon points={props.points} {...common} />
      );
    }
    // Callouts are one closed parametric path: the body boundary with the
    // tail spliced in, so the outline is seamless and effects (wipe, inner
    // shadow) treat it like any other shape.
    if (CALLOUT_BODY[props.kind]) {
      return <path d={calloutPath(props.kind, props.tail ?? DEFAULT_TAIL)} {...common} />;
    }
    return (
      <>
        {props.kind === 'ellipse' && <ellipse cx="50" cy="50" rx="50" ry="50" {...common} />}
        {SHAPE_POINTS[props.kind] && <polygon points={SHAPE_POINTS[props.kind]} {...common} />}
        {SHAPE_PATHS[props.kind] && (
          <path
            d={SHAPE_PATHS[props.kind]}
            fillRule={props.kind === 'smileyFace' ? 'evenodd' : undefined}
            {...common}
          />
        )}
      </>
    );
  })();

  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={{ display: 'block', overflow: 'visible' }}
    >
      {innerShadow && filterId && <defs>{innerShadowFilter(filterId, innerShadow, w, h)}</defs>}
      {filterId ? <g filter={`url(#${filterId})`}>{content}</g> : content}
    </svg>
  );
}

function innerBoxShadow(s: ShadowSpec): string {
  const { dx, dy } = shadowOffset(s);
  return `inset ${dx.toFixed(1)}px ${dy.toFixed(1)}px ${s.blur}px ${s.spread ?? 0}px ${rgba(s)}`;
}

const rgba = (s: ShadowSpec) => {
  const n = parseInt(s.color.replace('#', '') || '0', 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${s.opacity})`;
};

const hashSpec = (s: ShadowSpec) => {
  const str = `${s.color}|${s.opacity}|${s.blur}|${s.distance}|${s.angle}`;
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return h;
};

// Classic inner shadow as an SVG filter: invert the alpha, blur, offset,
// tint, then composite back inside the source. Blur/offset are given in px
// but the viewBox is 100x100 stretched to the block, so both convert
// through the block size per axis.
function innerShadowFilter(id: string, s: ShadowSpec, w: number, h: number) {
  const { dx, dy } = shadowOffset(s);
  const sx = 100 / Math.max(1, w);
  const sy = 100 / Math.max(1, h);
  return (
    <filter id={id} x="-50%" y="-50%" width="200%" height="200%">
      <feComponentTransfer in="SourceAlpha">
        <feFuncA type="table" tableValues="1 0" />
      </feComponentTransfer>
      <feGaussianBlur stdDeviation={`${(s.blur / 2) * sx} ${(s.blur / 2) * sy}`} />
      <feOffset dx={dx * sx} dy={dy * sy} result="inv" />
      <feFlood floodColor={s.color} floodOpacity={s.opacity} />
      <feComposite in2="inv" operator="in" />
      <feComposite in2="SourceAlpha" operator="in" result="shadow" />
      <feMerge>
        <feMergeNode in="SourceGraphic" />
        <feMergeNode in="shadow" />
      </feMerge>
    </filter>
  );
}

// One SVG marker per line end. markerUnits defaults to strokeWidth, so like
// PowerPoint the head scales with the line's width; size sm/md/lg multiplies
// that. Start markers use orient=auto-start-reverse so they point outward.
const END_SCALE = { sm: 2.5, md: 4, lg: 6 } as const;
function lineEndMarker(end: LineEnd | undefined, stroke: string, at: 'start' | 'end'):
  { id: string; def: JSX.Element } | null {
  if (!end || end.type === 'none') return null;
  const size = END_SCALE[end.size ?? 'md'];
  const id = `le-${at}-${end.type}-${end.size ?? 'md'}-${stroke.replace('#', '')}`;
  const shape =
    end.type === 'triangle' ? <path d="M0,0 L10,5 L0,10 Z" fill={stroke} />
    : end.type === 'stealth' ? <path d="M0,0 L10,5 L0,10 L3.5,5 Z" fill={stroke} />
    : end.type === 'open' ? <path d="M1,1 L9,5 L1,9" fill="none" stroke={stroke} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    : end.type === 'oval' ? <circle cx="5" cy="5" r="4" fill={stroke} />
    : <path d="M5,0 L10,5 L5,10 L0,5 Z" fill={stroke} />; // diamond
  return {
    id,
    def: (
      <marker
        key={id}
        id={id}
        viewBox="0 0 10 10"
        markerWidth={size}
        markerHeight={size}
        refX={end.type === 'oval' || end.type === 'diamond' ? 5 : 8.5}
        refY={5}
        orient={at === 'start' ? 'auto-start-reverse' : 'auto'}
      >
        {shape}
      </marker>
    )
  };
}

// The shape with its words over it. On a phone the words set the height
// (see .shape-with-words in styles.css).
export function ShapeWithWords({ block, props, children, onDoubleClick, asPath }: {
  asPath?: boolean; block: Block; props: ShapeProps; children?: ReactNode; onDoubleClick?: (e: ReactMouseEvent) => void;
}) {
  const art = <ShapeSvg asPath={asPath} props={props} w={block.w} h={block.h} innerShadow={block.shadow?.inner ? block.shadow : undefined} />;
  const share = wordsShare(props);
  // A star or an arrow pulled wide and flat no longer holds its words.
  const box = share < 1 || ['rectangle', 'roundedRectangle', 'ellipse'].includes(props.kind) && !props.points && !props.nodes?.length;
  return (
    <div className={`shape-with-words${share < 1 ? ' callout' : ''}${box ? '' : ' figure'}`} style={box ? undefined : { '--figure-ratio': `${block.w} / ${block.h}`, '--figure-w': `${block.w}px` } as CSSProperties} onDoubleClick={onDoubleClick}>
      <div className="shape-art">{art}</div>
      {children && <div className="shape-words" style={{ height: `${share * 100}%` }}>{children}</div>}
    </div>
  );
}

export function ShapeCanvas({ block, selected, preview, onUpdateProps }: CanvasRendererProps) {
  const props = block.props as ShapeProps;
  // Words being typed into a shape that has none yet (a double-click, or Add
  // words in the inspector, both through editNewTextId). They reach the project
  // when typing ends, so an empty try leaves nothing behind.
  const [draft, setDraft] = useState<TextProps | null>(null);
  const typeId = useUiStore((s) => s.editNewTextId);
  const holds = canHoldText(block);
  const held = textPropsOf(block);
  useEffect(() => {
    if (preview || typeId !== block.id || !holds || held) return;
    const st = useProjectStore.getState();
    const bg = st.project.slides.find((s) => s.id === st.selection.slideId)?.background;
    const behind = bg?.type === 'color' ? bg.color : bg?.type === 'gradient' ? bg.from : undefined;
    setDraft(newShapeText(props, '', behind && String(resolveColor(behind, st.project.theme))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeId, block.id, holds]);
  if (!holds) return <ShapeSvg props={props} w={block.w} h={block.h} innerShadow={block.shadow?.inner ? block.shadow : undefined} />;
  const text = held ?? draft;
  const start = (e: ReactMouseEvent) => {
    if (text || (e.currentTarget as HTMLElement).closest('.stage-block.locked')) return;
    useUiStore.getState().setEditNewTextId(block.id);
  };
  return (
    <ShapeWithWords block={block} props={props} onDoubleClick={start}>
      {text && (
        <TextCanvas
          block={asTextBlock(block, text)}
          selected={selected}
          preview={preview}
          onHeight={(h) => useProjectStore.getState().updateBlock(block.id, (b) => { b.h = Math.ceil(h / wordsShare(props)); }, false)}
          onUpdateProps={(fn, history) => {
            setDraft(null);
            onUpdateProps((p: ShapeProps) => {
              const next = held && p.text ? p.text : { ...text };
              fn(next);
              // Clearing the words gives a plain shape again.
              if (htmlHasContent(next.html)) p.text = next; else delete p.text;
            }, history);
          }}
        />
      )}
    </ShapeWithWords>
  );
}
