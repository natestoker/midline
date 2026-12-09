import type { PropertiesRendererProps } from '../blockApi';
import type { Block, TextEntryProps } from '../../schema/types';
import { textEntryVariableName } from '../../schema/factory';
import { CheckboxInput, Field, NumberInput, TextInput } from '../../editor/fields';
import { useProjectStore } from '../../state/projectStore';

export function TextEntryProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as TextEntryProps;
  const mutate = useProjectStore((st) => st.mutate);
  // The block's own variable follows the field: a number for numeric entry,
  // text otherwise. A variable the author bound keeps its own type.
  const setNumeric = (on: boolean) => mutate((p) => {
    const walk = (bs: Block[]): Block[] => bs.flatMap((x) => (x.type === 'group' ? [x, ...walk((x.props as { blocks: Block[] }).blocks)] : [x]));
    for (const sl of p.slides) for (const l of sl.layers) {
      const b = walk(l.blocks).find((x) => x.id === block.id);
      if (!b) continue;
      const bp = b.props as TextEntryProps;
      bp.numeric = on || undefined;
      if (on) bp.multiline = false;
    }
    const own = p.variables.find((v) => v.name === textEntryVariableName(block.id));
    if (own) { own.type = on ? 'number' : 'string'; own.defaultValue = on ? 0 : ''; }
  });
  return (
    <>
      <Field label="Placeholder">
        <TextInput value={props.placeholder} onChange={(v) => onUpdateProps((p: TextEntryProps) => { p.placeholder = v; })} />
      </Field>
      <Field label="Font size">
        <NumberInput value={props.fontSize} onChange={(v) => onUpdateProps((p: TextEntryProps) => { p.fontSize = v; })} />
      </Field>
      <CheckboxInput label="Numbers only" checked={props.numeric ?? false} onChange={setNumeric} />
      {!props.numeric && <CheckboxInput label="Multiline" checked={props.multiline} onChange={(v) => onUpdateProps((p: TextEntryProps) => { p.multiline = v; })} />}
      <p className="hint">
        Writes into the variable <code>{textEntryVariableName(block.id)}</code> as the learner types.
        {props.numeric ? ' It holds a number (0 while the field is empty), so conditions can compare it: greater than, between and so on.' : ' Use a contains condition to react to answers.'}
      </p>
    </>
  );
}
