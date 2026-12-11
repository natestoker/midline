import type { PropertiesRendererProps } from '../blockApi';
import type { HotspotProps } from '../../schema/types';
import { CheckboxInput, Field, SelectInput, TextInput } from '../../editor/fields';
import { useUiStore } from '../../state/uiStore';
import { polygonNodes } from '../shape/pathTools';

export function HotspotProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as HotspotProps;
  const openPen = useUiStore((s) => s.openPenEditor);
  return (
    <>
      <Field label="Shape">
        <SelectInput
          value={props.shape ?? 'rect'}
          options={[{ value: 'rect', label: 'Rectangle' }, { value: 'oval', label: 'Oval' }, { value: 'freeform', label: 'Freeform' }]}
          onChange={(v) => onUpdateProps((p: HotspotProps) => {
            p.shape = v === 'oval' ? 'oval' : v === 'freeform' ? 'freeform' : undefined;
            // A freeform hotspot starts as a hexagon, so it works before
            // the author has drawn anything. The outline is kept when the
            // shape is switched away, in case they switch back.
            if (v === 'freeform' && !(p.nodes && p.nodes.length >= 3)) p.nodes = polygonNodes(6);
          })}
        />
      </Field>
      {props.shape === 'freeform' && (
        <button className="btn" onClick={() => openPen(block.id, 'hotspot')} title="Draw the click area with the pen tool, over the slide">
          Draw the click area (pen)
        </button>
      )}
      <Field label="Tooltip (optional)">
        <TextInput value={props.tooltip} onChange={(v) => onUpdateProps((p: HotspotProps) => { p.tooltip = v; })} />
      </Field>
      <CheckboxInput
        label="Show a subtle pulse hint at runtime"
        checked={props.showHint}
        onChange={(v) => onUpdateProps((p: HotspotProps) => { p.showHint = v; })}
      />
      <p className="hint">Invisible at runtime. Pair it with an On click trigger to reveal layers or set variables.</p>
    </>
  );
}
