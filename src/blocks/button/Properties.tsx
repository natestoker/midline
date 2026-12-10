import type { PropertiesRendererProps } from '../blockApi';
import type { ButtonProps } from '../../schema/types';
import { ColorInput, Field, NumberInput, Row, SelectInput, TextInput } from '../../editor/fields';

export function ButtonProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as ButtonProps;
  return (
    <>
      <Field label="Label">
        <TextInput value={props.label} onChange={(v) => onUpdateProps((p: ButtonProps) => { p.label = v; })} />
      </Field>
      <Field label="Draw as">
        <SelectInput
          value={props.control ?? 'button'}
          options={[{ value: 'button', label: 'Button' }, { value: 'checkbox', label: 'Check box' }, { value: 'radio', label: 'Radio button' }]}
          onChange={(v) => onUpdateProps((p: ButtonProps) => { p.control = v === 'button' ? undefined : (v as ButtonProps['control']); })}
        />
      </Field>
      {props.control === 'radio' && <p className="hint">Put radio buttons in one button set (Object, Button set) so choosing one clears the others.</p>}
      <Row>
        <Field label="Style">
          <SelectInput
            value={props.variant}
            options={[{ value: 'solid', label: 'Solid' }, { value: 'outline', label: 'Outline' }]}
            onChange={(v) => onUpdateProps((p: ButtonProps) => { p.variant = v as ButtonProps['variant']; })}
          />
        </Field>
        <Field label="Font size">
          <NumberInput value={props.fontSize} onChange={(v) => onUpdateProps((p: ButtonProps) => { p.fontSize = v; })} />
        </Field>
      </Row>
      <Row>
        <Field label="Fill">
          <ColorInput value={props.fill ?? '#3ddc97'} onChange={(v) => onUpdateProps((p: ButtonProps) => { p.fill = v; })} />
        </Field>
        <Field label="Text">
          <ColorInput value={props.textColor ?? ''} onChange={(v) => onUpdateProps((p: ButtonProps) => { p.textColor = v || undefined; })} />
        </Field>
      </Row>
      <p className="hint">Buttons are trigger sources. Add an On click trigger on the Triggers tab and pick this block.</p>
    </>
  );
}
