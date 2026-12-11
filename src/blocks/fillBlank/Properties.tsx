import type { PropertiesRendererProps } from '../blockApi';
import type { FillBlankProps, NumericOp } from '../../schema/types';
import { CheckboxInput, Field, NumberInput, SelectInput, TextArea, TextInput } from '../../editor/fields';
import { AttemptsField } from '../AttemptsField';

const NUMERIC_OPS: { value: NumericOp; label: string }[] = [
  { value: 'eq', label: 'Equal to' },
  { value: 'ne', label: 'Not equal to' },
  { value: 'between', label: 'Between (inclusive)' },
  { value: 'gt', label: 'Greater than' },
  { value: 'gte', label: 'Greater than or equal to' },
  { value: 'lt', label: 'Less than' },
  { value: 'lte', label: 'Less than or equal to' }
];

export function FillBlankProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as FillBlankProps;
  return (
    <>
      <Field label="Prompt (use ___ where the blank goes)">
        <TextArea value={props.question} rows={3} onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.question = v; })} />
      </Field>
      <Field label="Answer type">
        <SelectInput
          value={props.numeric ? 'number' : 'text'}
          options={[{ value: 'text', label: 'Text' }, { value: 'number', label: 'Number' }]}
          onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.numeric = v === 'number' ? (p.numeric ?? { op: 'eq', a: 0 }) : undefined; })}
        />
      </Field>
      {props.numeric ? (
        <>
          <Field label="Answer is">
            <SelectInput
              value={props.numeric.op}
              options={NUMERIC_OPS}
              onChange={(v) => onUpdateProps((p: FillBlankProps) => { if (p.numeric) { p.numeric.op = v as NumericOp; if (v === 'between' && p.numeric.b === undefined) p.numeric.b = p.numeric.a; } })}
            />
          </Field>
          <Field label={props.numeric.op === 'between' ? 'From' : 'Number'}>
            <NumberInput value={props.numeric.a} step={0.01} onChange={(v) => onUpdateProps((p: FillBlankProps) => { if (p.numeric && Number.isFinite(v)) p.numeric.a = v; })} />
          </Field>
          {props.numeric.op === 'between' && (
            <Field label="To">
              <NumberInput value={props.numeric.b ?? props.numeric.a} step={0.01} onChange={(v) => onUpdateProps((p: FillBlankProps) => { if (p.numeric && Number.isFinite(v)) p.numeric.b = v; })} />
            </Field>
          )}
        </>
      ) : (
        <>
          <Field label="Accepted answers (comma-separated)">
            <TextInput
              value={props.correctAnswers.join(', ')}
              onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.correctAnswers = v.split(',').map((s) => s.trim()).filter(Boolean); })}
            />
          </Field>
          <CheckboxInput label="Case sensitive" checked={props.caseSensitive ?? false} onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.caseSensitive = v || undefined; })} />
          <CheckboxInput label="Word bank (learners drag a word into the blank)" checked={Boolean(props.wordBank)} onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.wordBank = v ? (p.wordBank ?? []) : undefined; })} />
          {props.wordBank && (
            <>
              <Field label="Other words in the bank (one per line)">
                <TextArea value={props.wordBank.join('\n')} rows={4} onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.wordBank = v.split('\n'); })} />
              </Field>
              <p className="hint">The bank shows the first accepted answer and these words in a random order. Learners can drag a word or press it to place it.</p>
            </>
          )}
        </>
      )}
      <CheckboxInput label="Survey question (not scored)" checked={props.survey ?? false} onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.survey = v || undefined; if (!v) delete p.essay; })} />
      {props.survey && !props.numeric && !props.wordBank && (
        <CheckboxInput label="Essay (a large box for a long answer)" checked={props.essay ?? false} onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.essay = v || undefined; })} />
      )}
      {props.survey && <p className="hint">Any answer is accepted and recorded, not scored (short answer, essay, or how many with a number).</p>}
      {!props.survey && <AttemptsField value={props.maxAttempts} onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.maxAttempts = v; })} />}
      <Field label="Font size">
        <NumberInput value={props.fontSize} min={10} max={72} onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.fontSize = v; })} />
      </Field>
      <Field label="Correct feedback">
        <TextInput value={props.feedbackCorrect} onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.feedbackCorrect = v; })} />
      </Field>
      <Field label="Incorrect feedback">
        <TextInput value={props.feedbackIncorrect} onChange={(v) => onUpdateProps((p: FillBlankProps) => { p.feedbackIncorrect = v; })} />
      </Field>
      <p className="hint">On Check, sets the boolean variable <code>fb_{block.id}_correct</code> for triggers.</p>
    </>
  );
}
