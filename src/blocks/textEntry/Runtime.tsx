import type { RuntimeRendererProps } from '../blockApi';
import type { TextEntryProps } from '../../schema/types';
import { textEntryVariableName } from '../../schema/factory';
import { textEntryLook } from './Canvas';
import { parseNumber } from '../../engine/numeric';

// What the learner last typed into each numeric field, per player run. A
// number variable can't tell an empty field from a typed 0, so coming back
// to the slide shows the typed text while the variable still matches it.
const typedNumbers = new WeakMap<object, Map<string, string>>();

export function TextEntryRuntime({ block, runtime }: RuntimeRendererProps) {
  const props = block.props as TextEntryProps;
  const varName = textEntryVariableName(block.id);
  const bound = props.variableId;
  // A bound field starts with the variable's value (Storyline does this, so
  // a learner who comes back sees what they typed).
  const start = bound ? runtime.getSnapshot().variables[bound] : undefined;
  const write = (v: string | number) => (bound ? runtime.setVariable(bound, v) : runtime.setVariableByName(varName, v));
  // The field itself carries the name: a label on the box around it is not
  // read when the field takes focus.
  const name = block.accLabel?.trim() || undefined;
  if (props.numeric) {
    // Numbers only. A number variable gets the number (0 while the field is
    // empty or half typed, like "-"); a text variable gets what was typed.
    const boundVar = bound ? runtime.project.variables.find((x) => x.id === bound) : undefined;
    const asText = boundVar?.type === 'string';
    return (
      <input
        type="text"
        inputMode="decimal"
        aria-label={name}
        className="text-entry-input"
        placeholder={props.placeholder}
        defaultValue={(() => {
          const typed = typedNumbers.get(runtime)?.get(block.id);
          if (typed !== undefined && typeof start === 'number' && (parseNumber(typed) || 0) === start) return typed;
          return typeof start === 'number' && start !== 0 ? String(start) : typeof start === 'string' ? start : undefined;
        })()}
        style={{ width: '100%', height: '100%', fontSize: props.fontSize, ...textEntryLook(props) }}
        onBeforeInput={(e) => { const d = (e.nativeEvent as InputEvent).data; if (d && /[^0-9.,\-+]/.test(d)) e.preventDefault(); }}
        onChange={(e) => {
          const clean = e.target.value.replace(/[^0-9.,\-+]/g, '');
          if (clean !== e.target.value) e.target.value = clean;
          const n = parseNumber(clean);
          if (!typedNumbers.has(runtime)) typedNumbers.set(runtime, new Map());
          typedNumbers.get(runtime)!.set(block.id, clean);
          write(asText ? clean : Number.isFinite(n) ? n : 0);
        }}
        onPointerDown={(e) => e.stopPropagation()}
      />
    );
  }
  const common = {
    'aria-label': name,
    placeholder: props.placeholder,
    defaultValue: typeof start === 'string' ? start : undefined,
    style: { width: '100%', height: '100%', fontSize: props.fontSize, ...textEntryLook(props) },
    className: 'text-entry-input',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => write(e.target.value),
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation()
  };
  return props.multiline ? <textarea {...common} /> : <input type="text" {...common} />;
}
