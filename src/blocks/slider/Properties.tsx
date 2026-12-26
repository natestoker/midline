import type { PropertiesRendererProps } from '../blockApi';
import type { Block, SliderLook, SliderProps } from '../../schema/types';
import { useState } from 'react';
import { CheckboxInput, ColorInput, Field, ImagePicker, NumberInput, SelectInput, TextInput } from '../../editor/fields';
import { LabelStyleFields } from '../../editor/LabelStyleFields';
import { useProjectStore } from '../../state/projectStore';
import { toShape } from './convert';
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
          {!props.knobImage && !props.knobShape && (
            <Field label="Dial color">
              <ColorInput ariaLabel="Dial color" value={props.color ?? ''} onChange={(v) => set((p) => { p.color = v || undefined; })} />
            </Field>
          )}
          {props.knobShape && (
            <>
              <Field label="Knob fill">
                <ColorInput ariaLabel="Knob fill" value={props.knobShape.fill} disabled={props.knobShape.noFill} onChange={(v) => set((p) => { if (p.knobShape) p.knobShape.fill = v; })} />
              </Field>
              <button className="btn" onClick={() => useProjectStore.getState().updateBlock(block.id, toShape)} title="Makes it a plain shape again, so you can change its words and outline">Turn back into a shape</button>
            </>
          )}
          {!props.knobShape && <Field label="Knob picture">
            <ImagePicker src={props.knobImage ?? ''} onChange={(v) => set((p) => { p.knobImage = v || undefined; if (!v) p.knobTurn = undefined; })} />
          </Field>}
          {(props.knobImage || props.knobShape) && (
            <Field label="Knob turn (degrees)">
              <NumberInput value={props.knobTurn ?? 0} step={15} onChange={(v) => set((p) => { p.knobTurn = (((v % 360) + 360) % 360) || undefined; })} />
            </Field>
          )}
        </>
      )}
      {!dial && <SliderLooks block={block} props={props} set={set} />}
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

// Colors of the thumb and track, in Normal and in each other state. A color
// left empty in a state is the Normal one.
function SliderLooks({ block, props, set }: { block: Block; props: SliderProps; set: (fn: (p: SliderProps) => void) => void }) {
  const [state, setState] = useState('normal');
  const states = [
    ...['normal', 'hover', 'down', 'selected', 'visited', 'disabled'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) })),
    ...Object.keys(block.customStates ?? {}).map((n) => ({ value: `custom:${n}`, label: n }))
  ];
  const at = states.some((s) => s.value === state) ? state : 'normal';
  const read = (l: SliderProps['look']): SliderLook | undefined => (at === 'normal' ? l : at === 'hover' ? l?.hover : at === 'disabled' ? l?.disabled : l?.states?.[at]);
  const now = read(props.look) ?? {};
  const paint = (key: 'thumb' | 'thumbLine' | 'track' | 'trackLine', v: string) => set((p) => {
    const look = { ...(p.look ?? {}) };
    const next: SliderLook = { ...(read(look) ?? {}) };
    if (v) next[key] = v; else delete next[key];
    // A color picked for a state shows in place of a picture there.
    const picture = key === 'thumb' ? 'thumbImage' : key === 'track' ? 'trackImage' : null;
    if (at !== 'normal' && picture) { if (v && (look[picture] || next[picture])) next[picture] = ''; else delete next[picture]; }
    const width = key === 'thumbLine' ? 'thumbLineWidth' : key === 'trackLine' ? 'trackLineWidth' : null;
    // An outline needs a width to show; the Normal look holds it.
    if (v && width && !look[width]) { if (at === 'normal') next[width] = 1; else look[width] = 1; }
    if (at === 'normal') Object.assign(look, next, v ? {} : { [key]: undefined });
    else if (at === 'hover' || at === 'disabled') look[at] = Object.keys(next).length ? next : undefined;
    else {
      const all = { ...(look.states ?? {}), [at]: next };
      if (!Object.keys(next).length) delete all[at];
      look.states = Object.keys(all).length ? all : undefined;
    }
    for (const k of Object.keys(look) as (keyof typeof look)[]) if (look[k] === undefined) delete look[k];
    p.look = Object.keys(look).length ? look : undefined;
  });
  return (
    <>
      <Field label="Colors in state">
        <SelectInput ariaLabel="Colors in state" value={at} options={states} onChange={setState} />
      </Field>
      {([['thumb', 'Thumb'], ['thumbLine', 'Thumb outline'], ['track', 'Track'], ['trackLine', 'Track outline']] as const).map(([key, label]) => (
        <Field key={key} label={label}>
          <ColorInput ariaLabel={label} value={now[key] ?? ''} onChange={(v) => paint(key, v)} />
        </Field>
      ))}
    </>
  );
}
