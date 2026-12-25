import { useEffect, useRef, type ReactNode } from 'react';
import { useKept } from '../useKept';
import type { RuntimeRendererProps } from '../blockApi';
import type { SliderProps } from '../../schema/types';
import { labelStyleCss } from '../../shared/labelStyle';
import { sliderVariableName } from '../../schema/factory';
import { ShapeRuntime } from '../shape/Runtime';
import { DialFace, knobShapeBlock, snapValue, valueAtPoint } from './dial';
import { barLook } from './bar';

// Every change writes slider_{blockId}_value (or the course variable the
// slider is bound to), so triggers can react with gt / lt / between
// conditions ("show the caution layer when risk > 7").
export function SliderRuntime(all: RuntimeRendererProps) {
  const { block, runtime } = all;
  const props = block.props as SliderProps;
  const bound = props.variableId && runtime.project.variables.some((v) => v.id === props.variableId) ? props.variableId : undefined;
  // A bound slider starts where its variable is, as in Storyline.
  const fromVar = bound ? runtime.getSnapshot().variables[bound] : undefined;
  const first = typeof fromVar === 'number' ? snapValue(fromVar, props.min, props.max, props.step) : props.defaultValue;
  const [value, setValue] = useKept(runtime, block.id, 'value', first);
  const write = (v: number) => (bound ? runtime.setVariable(bound, v) : runtime.setVariableByName(sliderVariableName(block.id), v));

  useEffect(() => {
    write(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onChange = (v: number) => {
    if (v === value) return;
    setValue(v);
    write(v);
  };

  const look = { color: props.labelStyle?.color, fontFamily: labelStyleCss(props.labelStyle).fontFamily };
  if (props.kind === 'dial') {
    const art = props.knobShape ? <ShapeRuntime {...all} block={knobShapeBlock(block, props.knobShape)} /> : undefined;
    return <DialRuntime props={props} value={value} onChange={onChange} look={look} art={art} />;
  }

  // Disabled (by a trigger, or as its starting state) it can't be moved, as
  // in Storyline, and takes its Disabled look.
  const state = runtime.getBlockState(block.id);
  const off = state === 'disabled';
  const bar = barLook(props, state);
  return (
    <div className={`slider-block live${props.bare ? ' bare' : ''}`} onClick={(e) => e.stopPropagation()} style={look}>
      {!props.bare && (
        <div className="slider-head">
          <span className="slider-label" style={labelStyleCss(props.labelStyle)}>{props.label}</span>
          {props.showValue && <span className="slider-value">{value}</span>}
        </div>
      )}
      <input
        type="range"
        className={bar.className}
        style={bar.style}
        min={props.min}
        max={props.max}
        step={props.step}
        value={value}
        aria-label={props.label || block.name || 'Slider'}
        disabled={off}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {!props.bare && (
        <div className="slider-scale">
          <span>{props.min}</span>
          <span>{props.max}</span>
        </div>
      )}
    </div>
  );
}

function DialRuntime({ props, value, onChange, look, art }: {
  art?: ReactNode;
  props: SliderProps; value: number; onChange: (v: number) => void; look: { color?: string; fontFamily?: string };
}) {
  const face = useRef<HTMLDivElement>(null);
  const turning = useRef(false);
  const at = (e: { clientX: number; clientY: number }) => {
    const r = face.current?.getBoundingClientRect();
    if (!r) return;
    onChange(valueAtPoint(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), props));
  };
  const step = props.step > 0 ? props.step : 1;
  const big = Math.max(step, snapValue((props.max - props.min) / 10, 0, Math.abs(props.max - props.min), step));
  const keys: Record<string, number> = {
    ArrowUp: value + step, ArrowRight: value + step, ArrowDown: value - step, ArrowLeft: value - step,
    PageUp: value + big, PageDown: value - big, Home: props.min, End: props.max
  };
  return (
    <div className="dial-block live" onClick={(e) => e.stopPropagation()} style={look}>
      {props.label && <span className="slider-label" style={labelStyleCss(props.labelStyle)}>{props.label}</span>}
      <div
        ref={face}
        className="dial-hit"
        role="slider"
        tabIndex={0}
        aria-label={props.label || 'Dial'}
        aria-valuemin={Math.min(props.min, props.max)}
        aria-valuemax={Math.max(props.min, props.max)}
        aria-valuenow={value}
        aria-orientation="vertical"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          turning.current = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          e.currentTarget.focus();
          at(e);
        }}
        onPointerMove={(e) => { if (turning.current) at(e); }}
        onPointerUp={() => { turning.current = false; }}
        onPointerCancel={() => { turning.current = false; }}
        onKeyDown={(e) => {
          if (!(e.key in keys)) return;
          e.preventDefault();
          e.stopPropagation();
          onChange(snapValue(keys[e.key], props.min, props.max, step));
        }}
      >
        <DialFace p={props} value={value} art={art} />
      </div>
      {props.showValue && <span className="slider-value dial-value">{value}</span>}
    </div>
  );
}
