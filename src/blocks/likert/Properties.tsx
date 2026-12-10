import type { PropertiesRendererProps } from '../blockApi';
import type { LikertProps } from '../../schema/types';
import { Field, TextArea, TextInput } from '../../editor/fields';
import { uid } from '../../schema/factory';

export function LikertProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as LikertProps;
  return (
    <>
      <Field label="Question">
        <TextArea value={props.question} rows={2} onChange={(v) => onUpdateProps((p: LikertProps) => { p.question = v; })} />
      </Field>
      <Field label="Statements (one per line)">
        <TextArea
          value={props.statements.map((s) => s.text).join('\n')}
          rows={4}
          onChange={(v) => onUpdateProps((p: LikertProps) => {
            // Keep ids by position so learner answers stay put while typing.
            p.statements = v.split('\n').map((text, i) => ({ id: p.statements[i]?.id ?? uid('lk'), text }));
          })}
        />
      </Field>
      <Field label="Scale, low to high (one per line)">
        <TextArea value={props.scale.join('\n')} rows={5} onChange={(v) => onUpdateProps((p: LikertProps) => { p.scale = v.split('\n'); })} />
      </Field>
      <Field label="Message after Submit">
        <TextInput value={props.message ?? ''} onChange={(v) => onUpdateProps((p: LikertProps) => { p.message = v; })} />
      </Field>
      <p className="hint">A survey: not scored. Each statement is sent to the LMS as its own rating.</p>
    </>
  );
}
