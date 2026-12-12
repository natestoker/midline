import type { PropertiesRendererProps } from '../blockApi';
import type { ImageProps, ShapeKind } from '../../schema/types';
import { CheckboxInput, Field, ImagePicker, SelectInput, TextInput } from '../../editor/fields';
import { SHAPE_LABELS } from '../shape/geometry';
import { useUiStore } from '../../state/uiStore';
import { altTextTool } from './altTool';

export function ImageProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as ImageProps;
  const openPen = useUiStore((s) => s.openPenEditor);
  const hasCustomClip = Boolean(props.clipNodes?.length || props.clipPoints);
  const clipValue = hasCustomClip ? '__custom' : (props.clipKind ?? '');
  return (
    <>
      <Field label="Image">
        <ImagePicker
          src={props.src}
          onChange={(src) => onUpdateProps((p: ImageProps) => { p.src = src; })}
        />
      </Field>
      <CheckboxInput
        label="Picture placeholder (double-click or drop to replace)"
        checked={Boolean(props.placeholder)}
        onChange={(v) => onUpdateProps((p: ImageProps) => { p.placeholder = v || undefined; })}
      />
      <Field label="Fit">
        <SelectInput
          value={props.fit}
          options={[
            { value: 'contain', label: 'Contain' },
            { value: 'cover', label: 'Cover' },
            { value: 'fill', label: 'Stretch' }
          ]}
          onChange={(v) => onUpdateProps((p: ImageProps) => { p.fit = v as ImageProps['fit']; })}
        />
      </Field>
      <Field label="Clip to shape">
        <SelectInput
          value={clipValue}
          options={[
            { value: '', label: 'None (rectangle)' },
            ...(Object.keys(SHAPE_LABELS) as ShapeKind[])
              .filter((k) => k !== 'rectangle' && k !== 'roundedRectangle')
              .map((k) => ({ value: k, label: SHAPE_LABELS[k] })),
            ...(hasCustomClip ? [{ value: '__custom', label: 'Custom (pen)' }] : [])
          ]}
          onChange={(v) =>
            onUpdateProps((p: ImageProps) => {
              if (v === '__custom') return; // keep existing custom path
              p.clipKind = v ? (v as ShapeKind) : undefined;
              p.clipPoints = undefined;
              p.clipNodes = undefined;
            })
          }
        />
      </Field>
      <button
        className="btn"
        onClick={() => openPen(block.id, 'imageClip')}
        title="Draw or edit a custom clip shape with the pen tool (preset clips seed their geometry)"
      >
        {hasCustomClip ? 'Edit custom clip (pen)' : 'Draw custom clip (pen)'}
      </button>
      {hasCustomClip && (
        <button className="btn btn-ghost" onClick={() => onUpdateProps((p: ImageProps) => { p.clipPoints = undefined; p.clipNodes = undefined; })}>
          Clear custom clip
        </button>
      )}
      <Field label="Alt text">
        <TextInput
          value={props.alt}
          placeholder="Describe the image for screen readers"
          onChange={(v) => onUpdateProps((p: ImageProps) => { p.alt = v; })}
        />
      </Field>
      <Field label="Credit">
        <TextInput
          value={props.credit ?? ''}
          placeholder="Who made it and its license"
          onChange={(v) => onUpdateProps((p: ImageProps) => { p.credit = v || undefined; })}
        />
      </Field>
      {props.character && <button type="button" className="btn" title="Change this character's body, face, hair or colors" onClick={() => useUiStore.getState().setTool('characterEdit')}>Edit character</button>}
      <button type="button" className="btn" title="Search free pictures you can use, and see other free sites" onClick={() => useUiStore.getState().setTool('mediaLibrary')}>Free media library</button>
      {altTextTool.Component && <altTextTool.Component blockId={block.id} src={props.src} onAlt={(alt) => onUpdateProps((p: ImageProps) => { p.alt = alt; })} />}
    </>
  );
}
