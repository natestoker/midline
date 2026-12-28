import type { CSSProperties } from 'react';
import type { CanvasRendererProps } from '../blockApi';
import type { ButtonProps } from '../../schema/types';
import { fontStack } from '../../shared/fonts';
import { autoContrast } from '../../schema/buttonLooks';
import { ControlFace } from './Runtime';

export function buttonStyle(props: ButtonProps): CSSProperties {
  const solid = props.variant === 'solid';
  const fill = props.fill ?? '#3ddc97';
  const text = props.textColor ?? (solid ? autoContrast(fill) : fill);
  return {
    width: '100%',
    height: '100%',
    fontSize: props.fontSize,
    fontWeight: props.fontWeight ?? 600,
    ...(props.fontFamily ? { fontFamily: fontStack(props.fontFamily) } : {}),
    ...(props.letterSpacing ? { letterSpacing: `${props.letterSpacing}px` } : {}),
    position: 'relative',
    overflow: 'hidden',
    borderRadius: props.radius ?? 10,
    border: `2px solid ${fill}`,
    background: solid ? fill : 'transparent',
    color: text,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  };
}

export function ButtonCanvas({ block }: CanvasRendererProps) {
  const props = block.props as ButtonProps;
  if (props.control) return <ControlFace props={props} on={false} />;
  return <div style={buttonStyle(props)}>{buttonDecor(props)}<span style={{ position: 'relative' }}>{props.label}</span></div>;
}

export function buttonDecor(props: ButtonProps) {
  return props.decor?.map((d, i) => (
    <span key={i} aria-hidden="true" style={{ position: 'absolute', left: `${d.x}%`, top: `${d.y}%`, width: `${d.w}%`, height: `${d.h}%`, background: d.fill, pointerEvents: 'none' }} />
  ));
}
