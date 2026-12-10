import { GroupProps } from '../../schema/types';
import { PropertiesRendererProps } from '../blockApi';
import { CheckboxInput, ColorInput, Field } from '../../editor/fields';
import { contentHeight } from './Runtime';

export function GroupProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as GroupProps;
  const set = (fn: (g: GroupProps) => void) => onUpdateProps((g: GroupProps) => fn(g));
  const full = contentHeight(props.blocks, 0);
  return (
    <div className="props-group">
      <div className="props-row">
        <label>Items in Group</label>
        <div>{props.blocks.length} blocks</div>
      </div>
      <CheckboxInput
        label="Scrolling panel"
        checked={Boolean(props.scroll)}
        onChange={(v) => set((g) => { g.scroll = v || undefined; })}
      />
      {props.scroll && (
        <>
          <p className="hint">
            Learners scroll what sits below the box. Make the box shorter than its
            content ({Math.round(full)} px) to show a scroll bar.
          </p>
          <Field label="Panel fill">
            <ColorInput ariaLabel="Panel fill" value={props.panelFill ?? ''} onChange={(v) => set((g) => { g.panelFill = v || undefined; })} />
          </Field>
          <Field label="Panel border">
            <ColorInput ariaLabel="Panel border" value={props.panelBorder ?? ''} onChange={(v) => set((g) => { g.panelBorder = v || undefined; })} />
          </Field>
        </>
      )}
    </div>
  );
}
