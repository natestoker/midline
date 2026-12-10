import type { CanvasRendererProps } from '../blockApi';
import type { SliderProps } from '../../schema/types';
import { labelStyleCss } from '../../shared/labelStyle';
import { DialFace } from './dial';

export function SliderCanvas({ block }: CanvasRendererProps) {
  const props = block.props as SliderProps;
  const look = { color: props.labelStyle?.color, fontFamily: labelStyleCss(props.labelStyle).fontFamily };
  if (props.kind === 'dial') {
    return (
      <div className="dial-block" style={look}>
        {props.label && <span className="slider-label" style={labelStyleCss(props.labelStyle)}>{props.label}</span>}
        <div className="dial-hit"><DialFace p={props} value={props.defaultValue} /></div>
        {props.showValue && <span className="slider-value dial-value">{props.defaultValue}</span>}
      </div>
    );
  }
  return (
    <div className="slider-block" style={look}>
      <div className="slider-head">
        <span className="slider-label" style={labelStyleCss(props.labelStyle)}>{props.label}</span>
        {props.showValue && <span className="slider-value">{props.defaultValue}</span>}
      </div>
      <input type="range" min={props.min} max={props.max} step={props.step} value={props.defaultValue} readOnly />
    </div>
  );
}
