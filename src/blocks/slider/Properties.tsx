import type { PropertiesRendererProps } from '../blockApi';
import type { SliderProps } from '../../schema/types';
import { CheckboxInput, ColorInput, Field, ImagePicker, NumberInput, SelectInput, TextInput } from '../../editor/fields';
import { LabelStyleFields } from '../../editor/LabelStyleFields';
import { useProjectStore } from '../../state/projectStore';
import { sliderVariableName } from '../../schema/factory';

export function SliderProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as SliderProps;
  const set = (fn: (p: SliderProps) => void) => onUpdateProps((p: SliderProps) => fn(p));
  const own = sliderVariableName(block.id);
  // Number variables the author made (block-made ones end in _value etc.).
  const numberVars = useProjectStore((s) => s.project.variables.filter((v) => v.type === 'number' && v.name !== own));
  const dial = props.kind === 'dial';
  const bound = numberVars.find((v) => v.id === props.variableId);
  return (
    <>
      <Field label="Style">
        <SelectInput ariaLabel="Style" value={dial ? 'dial' : 'bar'} options={[{ value: 'bar', label: 'Slider bar' }, { value: 'dial', label: 'Dial' }]}
          onChange={(v) => set((p) => { p.kind = v === 'dial' ? 'dial' : undefined; })} />
      </Field>
      <Field label="Label">
        <TextInput value={props.label} onChange={(v) => set((p) => { p.label = v; })} />
      </Field>
      <Field label="Min">
        <NumberInput value={props.min} onChange={(v) => set((p) => { p.min = v; })} />
      </Field>
      <Field label="Max">
        <NumberInput value={props.max} onChange={(v) => set((p) => { p.max = v; })} />
      </Field>
      <Field label="Step">
        <NumberInput value={props.step} min={0.1} step={0.1} onChange={(v) => set((p) => { p.step = Math.max(0.1, v); })} />
      </Field>
      <Field label="Start value">
        <NumberInput value={props.defaultValue} onChange={(v) => set((p) => { p.defaultValue = v; })} />
      </Field>
      {dial && (
        <>
          <Field label="Turn (degrees)">
            <NumberInput value={props.sweep ?? 270} min={30} step={10} onChange={(v) => set((p) => { p.sweep = Math.max(30, Math.min(360, v)); })} />
          </Field>
          {!props.knobImage && (
            <Field label="Dial color">
              <ColorInput ariaLabel="Dial color" value={props.color ?? ''} onChange={(v) => set((p) => { p.color = v || undefined; })} />
            </Field>
          )}
          <Field label="Knob picture">
            <ImagePicker src={props.knobImage ?? ''} onChange={(v) => set((p) => { p.knobImage = v || undefined; if (!v) p.knobTurn = undefined; })} />
          </Field>
          {props.knobImage && (
            <Field label="Picture turn (degrees)">
              <NumberInput value={props.knobTurn ?? 0} step={15} onChange={(v) => set((p) => { p.knobTurn = (((v % 360) + 360) % 360) || undefined; })} />
            </Field>
          )}
        </>
      )}
      <Field label="Variable">
        <SelectInput ariaLabel="Variable" value={bound ? bound.id : ''}
          options={[{ value: '', label: `Its own (${own})` }, ...numberVars.map((v) => ({ value: v.id, label: v.name }))]}
          onChange={(v) => set((p) => { p.variableId = v || undefined; })} />
      </Field>
      <LabelStyleFields value={props.labelStyle} onChange={(v) => set((p) => { p.labelStyle = v; })} />
      <CheckboxInput label="Show current value" checked={props.showValue} onChange={(v) => set((p) => { p.showValue = v; })} />
      <p className="hint">
        Writes the number variable <code>{bound ? bound.name : own}</code> on every change - pair with gt / lt / between trigger conditions.
        {bound ? ' It starts from that variable\'s value.' : ''}
      </p>
    </>
  );
}
