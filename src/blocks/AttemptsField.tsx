import { Field, SelectInput } from '../editor/fields';

// Per-question attempt limit. "Course setting" leaves maxAttempts unset so
// Publish > Max attempts applies; 0 means unlimited for this question only.
export function AttemptsField({ value, onChange }: { value: number | undefined; onChange: (v: number | undefined) => void }) {
  const options = [
    { value: 'course', label: 'Course setting' },
    { value: '0', label: 'Unlimited' },
    ...Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))
  ];
  return (
    <Field label="Attempts">
      <SelectInput
        value={value === undefined ? 'course' : String(value)}
        options={options}
        onChange={(v) => onChange(v === 'course' ? undefined : Number(v))}
      />
    </Field>
  );
}
