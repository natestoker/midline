import type { RuntimeRendererProps } from '../blockApi';
import type { TextEntryProps } from '../../schema/types';
import { textEntryVariableName } from '../../schema/factory';
import { textEntryLook } from './Canvas';

export function TextEntryRuntime({ block, runtime }: RuntimeRendererProps) {
  const props = block.props as TextEntryProps;
  const varName = textEntryVariableName(block.id);
  const bound = props.variableId;
  // A bound field starts with the variable's value (Storyline does this, so
  // a learner who comes back sees what they typed).
  const start = bound ? runtime.getSnapshot().variables[bound] : undefined;
  const common = {
    placeholder: props.placeholder,
    defaultValue: typeof start === 'string' ? start : undefined,
    style: { width: '100%', height: '100%', fontSize: props.fontSize, ...textEntryLook(props) },
    className: 'text-entry-input',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      bound ? runtime.setVariable(bound, e.target.value) : runtime.setVariableByName(varName, e.target.value),
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation()
  };
  return props.multiline ? <textarea {...common} /> : <input type="text" {...common} />;
}
