import type { PropertiesRendererProps } from '../blockApi';
import type { MarkerIcon, MarkerLabelPos, MarkerProps } from '../../schema/types';
import { CheckboxInput, ColorInput, Field, ImagePicker, NumberInput, SelectInput, TextArea, TextInput } from '../../editor/fields';

const ICONS: { value: MarkerIcon; label: string }[] = [
  { value: 'plus', label: 'Plus' }, { value: 'info', label: 'Info' }, { value: 'question', label: 'Question mark' },
  { value: 'pin', label: 'Pin' }, { value: 'star', label: 'Star' }, { value: 'dot', label: 'Dot' }, { value: 'image', label: 'Picture' }
];
const POSITIONS: { value: MarkerLabelPos; label: string }[] = [
  { value: 'auto', label: 'Automatic (side with more room)' }, { value: 'tr', label: 'Above, to the right' },
  { value: 'tl', label: 'Above, to the left' }, { value: 'br', label: 'Below, to the right' }, { value: 'bl', label: 'Below, to the left' }
];

export function MarkerProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const p = block.props as MarkerProps;
  const set = (fn: (m: MarkerProps) => void) => onUpdateProps((m: MarkerProps) => fn(m));
  return (
    <>
      <Field label="Label title">
        <TextInput value={p.title} onChange={(v) => set((m) => { m.title = v; })} />
      </Field>
      <Field label="Label text">
        <TextArea value={p.body} rows={4} onChange={(v) => set((m) => { m.body = v; })} />
      </Field>
      <Field label="Icon">
        <SelectInput ariaLabel="Icon" value={p.icon} options={ICONS} onChange={(v) => set((m) => { m.icon = v as MarkerIcon; })} />
      </Field>
      {p.icon === 'image' && (
        <Field label="Icon picture">
          <ImagePicker src={p.iconSrc ?? ''} onChange={(v) => set((m) => { m.iconSrc = v; })} />
        </Field>
      )}
      <Field label="Marker color">
        <ColorInput ariaLabel="Marker color" value={p.color} onChange={(v) => set((m) => { m.color = v; })} />
      </Field>
      <Field label="Icon color">
        <ColorInput ariaLabel="Icon color" value={p.iconColor} onChange={(v) => set((m) => { m.iconColor = v; })} />
      </Field>
      <Field label="Open the label on">
        <SelectInput ariaLabel="Open the label on" value={p.openOn} options={[{ value: 'click', label: 'Click' }, { value: 'hover', label: 'Hover' }]} onChange={(v) => set((m) => { m.openOn = v as 'click' | 'hover'; })} />
      </Field>
      <Field label="Label position">
        <SelectInput ariaLabel="Label position" value={p.labelPos} options={POSITIONS} onChange={(v) => set((m) => { m.labelPos = v as MarkerLabelPos; })} />
      </Field>
      <Field label="Label width">
        <NumberInput ariaLabel="Label width" value={p.labelW} min={120} max={900} onChange={(v) => set((m) => { m.labelW = Math.max(120, v || 280); })} />
      </Field>
      <Field label="Label height (0 fits the text)">
        <NumberInput ariaLabel="Label height" value={p.labelH ?? 0} min={0} max={700} onChange={(v) => set((m) => { m.labelH = v > 0 ? v : undefined; })} />
      </Field>
      <Field label="Label text size">
        <NumberInput ariaLabel="Label text size" value={p.fontSize ?? 15} min={9} max={48} onChange={(v) => set((m) => { m.fontSize = v || 15; })} />
      </Field>
      <Field label="Label fill">
        <ColorInput ariaLabel="Label fill" value={p.labelFill} onChange={(v) => set((m) => { m.labelFill = v; })} />
      </Field>
      <Field label="Label border">
        <ColorInput ariaLabel="Label border" value={p.labelBorder} onChange={(v) => set((m) => { m.labelBorder = v; })} />
      </Field>
      <Field label="Label text color">
        <ColorInput ariaLabel="Label text color" value={p.labelText} onChange={(v) => set((m) => { m.labelText = v; })} />
      </Field>
      <CheckboxInput label="Pulse until opened" checked={Boolean(p.pulse)} onChange={(v) => set((m) => { m.pulse = v; })} />
      <p className="hint">Resize the block to change the marker's size. Opening the label sets the variable mk_{'{'}id{'}'}_done.</p>
    </>
  );
}
