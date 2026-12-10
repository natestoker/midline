import { useEffect } from 'react';
import { useKept } from '../useKept';
import type { RuntimeRendererProps } from '../blockApi';
import type { SliderProps } from '../../schema/types';
import { labelStyleCss } from '../../shared/labelStyle';
import { sliderVariableName } from '../../schema/factory';

// Every change writes slider_{blockId}_value, so triggers can react with
// gt / lt / between conditions ("show the caution layer when risk > 7").
export function SliderRuntime({ block, runtime }: RuntimeRendererProps) {
  const props = block.props as SliderProps;
  const [value, setValue] = useKept(runtime, block.id, 'value', props.defaultValue);

  useEffect(() => {
    runtime.setVariableByName(sliderVariableName(block.id), value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onChange = (v: number) => {
    setValue(v);
    runtime.setVariableByName(sliderVariableName(block.id), v);
  };

  return (
    <div className="slider-block live" onClick={(e) => e.stopPropagation()} style={{ color: props.labelStyle?.color, fontFamily: labelStyleCss(props.labelStyle).fontFamily }}>
      <div className="slider-head">
        <span className="slider-label" style={labelStyleCss(props.labelStyle)}>{props.label}</span>
        {props.showValue && <span className="slider-value">{value}</span>}
      </div>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={value}
        aria-label={props.label}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="slider-scale">
        <span>{props.min}</span>
        <span>{props.max}</span>
      </div>
    </div>
  );
}
