import { LabelStyleFields } from '../../editor/LabelStyleFields';
import type { PropertiesRendererProps } from '../blockApi';
import type { ResultsProps } from '../../schema/types';
import { useProjectStore } from '../../state/projectStore';
import { CheckboxInput, Field, NumberInput, SelectInput, TextArea, TextInput } from '../../editor/fields';

export function ResultsProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as ResultsProps;
  const set = (fn: (p: ResultsProps) => void) => onUpdateProps(fn);
  const quizzes = useProjectStore((s) => s.project.quizzes) ?? [];
  return (
    <>
      {quizzes.length > 0 && (
        <Field label="Shows the score of">
          <SelectInput
            ariaLabel="Shows the score of"
            value={quizzes.some((q) => q.id === props.quizId) ? props.quizId! : ''}
            options={[{ value: '', label: 'The course' }, ...quizzes.map((q) => ({ value: q.id, label: q.name }))]}
            onChange={(v) => set((p) => { if (v) p.quizId = v; else delete p.quizId; })}
          />
        </Field>
      )}
      <Field label="Heading">
        <TextInput value={props.heading} onChange={(v) => set((p) => { p.heading = v; })} />
      </Field>
      <LabelStyleFields label="Heading" sizePlaceholder={16} value={props.labelStyle} onChange={(v) => set((p) => { p.labelStyle = v; })} />
      <Field label="Message when passed">
        <TextArea rows={2} value={props.passMessage} onChange={(v) => set((p) => { p.passMessage = v; })} />
      </Field>
      <Field label="Message when not passed">
        <TextArea rows={2} value={props.failMessage} onChange={(v) => set((p) => { p.failMessage = v; })} />
      </Field>
      <Field label="Message before a score exists">
        <TextArea rows={2} value={props.noScoreMessage} onChange={(v) => set((p) => { p.noScoreMessage = v; })} />
      </Field>
      <Field label="Score size">
        <NumberInput value={props.fontSize} min={24} max={160} onChange={(v) => set((p) => { p.fontSize = v; })} />
      </Field>
      <Field label="Align">
        <SelectInput
          value={props.align}
          options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }]}
          onChange={(v) => set((p) => { p.align = v as ResultsProps['align']; })}
        />
      </Field>
      <CheckboxInput label="Show the pass mark" checked={props.showPassMark} onChange={(v) => set((p) => { p.showPassMark = v; })} />
      <CheckboxInput label="Review button" checked={!!props.showReview} onChange={(v) => set((p) => { p.showReview = v; })} />
      {props.showReview && <Field label="Review label"><TextInput value={props.reviewLabel ?? 'Review'} onChange={(v) => set((p) => { p.reviewLabel = v; })} /></Field>}
      <CheckboxInput label="Retry button" checked={!!props.showRetry} onChange={(v) => set((p) => { p.showRetry = v; })} />
      {props.showRetry && <Field label="Retry label"><TextInput value={props.retryLabel ?? 'Retry'} onChange={(v) => set((p) => { p.retryLabel = v; })} /></Field>}
      <CheckboxInput label="Print button" checked={!!props.showPrint} onChange={(v) => set((p) => { p.showPrint = v; })} />
      {props.showPrint && <Field label="Print label"><TextInput value={props.printLabel ?? 'Print'} onChange={(v) => set((p) => { p.printLabel = v; })} /></Field>}
      <p className="hint">
        Shows the course score and compares it with the pass mark set in Publish. Turn on
        Calculate from answers there, or use a Set score trigger, so there is a score to show.
        With quizzes set up in Course settings, the card can show one quiz instead; its Review,
        Retry and Print buttons then work on that quiz alone.
      </p>
    </>
  );
}
