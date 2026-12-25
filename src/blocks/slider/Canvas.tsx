import type { CanvasRendererProps } from '../blockApi';
import type { SliderProps } from '../../schema/types';
import { labelStyleCss } from '../../shared/labelStyle';
import { ShapeCanvas } from '../shape/Canvas';
import { DialFace, knobShapeBlock } from './dial';
import { barLook } from './bar';

export function SliderCanvas(all: CanvasRendererProps) {
  const { block } = all;
  const props = block.props as SliderProps;
  const look = { color: props.labelStyle?.color, fontFamily: labelStyleCss(props.labelStyle).fontFamily };
  if (props.kind === 'dial') {
    const art = props.knobShape ? <ShapeCanvas {...all} block={knobShapeBlock(block, props.knobShape)} selected={false} preview onUpdateProps={() => {}} /> : undefined;
    return (
      <div className="dial-block" style={look}>
        {props.label && <span className="slider-label" style={labelStyleCss(props.labelStyle)}>{props.label}</span>}
        <div className="dial-hit"><DialFace p={props} value={props.defaultValue} art={art} /></div>
        {props.showValue && <span className="slider-value dial-value">{props.defaultValue}</span>}
      </div>
    );
  }
  const bar = barLook(props);
  return (
    <div className={`slider-block${props.bare ? ' bare' : ''}`} style={look}>
      {!props.bare && (
        <div className="slider-head">
          <span className="slider-label" style={labelStyleCss(props.labelStyle)}>{props.label}</span>
          {props.showValue && <span className="slider-value">{props.defaultValue}</span>}
        </div>
      )}
      <input type="range" aria-label={props.label || block.name || 'Slider'} className={bar.className} style={bar.style} min={props.min} max={props.max} step={props.step} value={props.defaultValue} readOnly />
    </div>
  );
}
