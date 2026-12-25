import type { PropertiesRendererProps } from '../blockApi';
import type { ImageProps, PictureLook, ShapeKind } from '../../schema/types';
import { ButtonField, CheckboxInput, ColorInput, Field, ImagePicker, NumberInput, RangeInput, SelectInput, TextInput } from '../../editor/fields';
import { SHAPE_LABELS } from '../shape/geometry';
import { useUiStore } from '../../state/uiStore';
import { altTextTool } from './altTool';
import { cleanCrop, MAX_CROP } from '../video/edit';
import { DialButton } from '../slider/DialButton';
import { ROUND_CORNER, setLook } from './look';

export function ImageProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as ImageProps;
  const openPen = useUiStore((s) => s.openPenEditor);
  const hasCustomClip = Boolean(props.clipNodes?.length || props.clipPoints);
  const clipValue = hasCustomClip ? '__custom' : props.clipKind ?? (props.look?.corners ? '__round' : '');
  return (
    <>
      <Field label="Image">
        <ImagePicker
          src={props.src}
          onChange={(src) => onUpdateProps((p: ImageProps) => { if (src !== p.src) setLook(p, { crop: undefined }); p.src = src; })}
        />
      </Field>
      <DialButton block={block} />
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
            { value: '__round', label: 'Rounded corners' },
            ...(Object.keys(SHAPE_LABELS) as ShapeKind[])
              .filter((k) => k !== 'rectangle' && k !== 'roundedRectangle')
              .map((k) => ({ value: k, label: SHAPE_LABELS[k] })),
            ...(hasCustomClip ? [{ value: '__custom', label: 'Custom (pen)' }] : [])
          ]}
          onChange={(v) =>
            onUpdateProps((p: ImageProps) => {
              if (v === '__custom') return; // keep existing custom path
              setLook(p, { corners: v === '__round' ? [ROUND_CORNER, ROUND_CORNER] : undefined });
              p.clipKind = v && v !== '__round' ? (v as ShapeKind) : undefined;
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
      <PictureLookFields props={props} onUpdateProps={onUpdateProps} />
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
      <button type="button" className="btn" title="Search free pictures you can use, and see other free sites" onClick={() => useUiStore.getState().setTool('mediaLibrary')}>Free media library</button>
      {altTextTool.Component && <altTextTool.Component blockId={block.id} src={props.src} onAlt={(alt) => onUpdateProps((p: ImageProps) => { p.alt = alt; })} />}
    </>
  );
}

const RECOLOR_LABELS: Record<string, string> = { '': 'None', grayscale: 'Grayscale', color: 'One color', dark: 'Theme color, dark', light: 'Theme color, light' };
const SIDES = [['l', 'Left'], ['t', 'Top'], ['r', 'Right'], ['b', 'Bottom']] as const;

function PictureLookFields({ props, onUpdateProps }: Pick<PropertiesRendererProps, 'onUpdateProps'> & { props: ImageProps }) {
  const look = props.look ?? {};
  const recolor = look.recolor;
  const crop = cleanCrop(look.crop) ?? { l: 0, t: 0, r: 0, b: 0 };
  const set = (change: Partial<PictureLook>) => onUpdateProps((p: ImageProps) => setLook(p, change));
  // The file's own proportions, so a cropped picture that isn't stretched
  // keeps its shape.
  const setSide = (side: 'l' | 't' | 'r' | 'b', percent: number) => {
    const opposite = { l: 'r', r: 'l', t: 'b', b: 't' }[side] as 'l' | 't' | 'r' | 'b';
    const cut = Math.min(MAX_CROP - crop[opposite], Math.max(0, (Number.isFinite(percent) ? percent : 0) / 100));
    const apply = (ar?: number) => set({ crop: { ...crop, [side]: cut, ...(ar ? { ar } : {}) } });
    if (crop.ar) { apply(crop.ar); return; }
    const img = new Image();
    img.onload = () => apply(img.naturalHeight ? img.naturalWidth / img.naturalHeight : undefined);
    img.onerror = () => apply();
    img.src = props.src;
  };
  const kinds = ['', 'grayscale', 'color', ...(recolor?.kind === 'dark' || recolor?.kind === 'light' ? ['dark', 'light'] : [])];
  return (
    <>
      <Field label="Recolor">
        <SelectInput
          ariaLabel="Recolor"
          value={recolor?.kind ?? ''}
          options={kinds.map((value) => ({ value, label: RECOLOR_LABELS[value] }))}
          onChange={(v) => set({ recolor: v ? { kind: v as 'color', ...(v === 'grayscale' ? {} : { color: recolor?.color ?? 'theme:accent1' }) } : undefined })}
        />
      </Field>
      {recolor && recolor.kind !== 'grayscale' && (
        <Field label="Picture color">
          <ColorInput ariaLabel="Picture color" value={recolor.color ?? '#000000'} onChange={(v) => set({ recolor: { kind: recolor.kind, color: v } })} />
        </Field>
      )}
      <Field label="Brightness">
        <RangeInput ariaLabel="Brightness" value={look.brightness ?? 0} min={-100} max={100} step={5} format={(v) => `${v}%`} onChange={(v) => set({ brightness: v })} />
      </Field>
      <Field label="Contrast">
        <RangeInput ariaLabel="Contrast" value={look.contrast ?? 0} min={-100} max={100} step={5} format={(v) => `${v}%`} onChange={(v) => set({ contrast: v })} />
      </Field>
      {look.blend && (
        <button type="button" className="btn btn-ghost" onClick={() => set({ blend: undefined })}>Remove the color laid over it</button>
      )}
      <ButtonField label="Crop (percent cut from each side)">
        <div className="field-row">
          {SIDES.map(([side, label]) => (
            <Field key={side} label={label}>
              <NumberInput ariaLabel={`Crop ${label.toLowerCase()}`} value={Math.round(crop[side] * 1000) / 10} min={0} max={MAX_CROP * 100} onChange={(v) => setSide(side, v)} />
            </Field>
          ))}
        </div>
      </ButtonField>
      <CheckboxInput label="Flip left to right" checked={Boolean(look.flipH)} onChange={(v) => set({ flipH: v || undefined })} />
      <CheckboxInput label="Flip top to bottom" checked={Boolean(look.flipV)} onChange={(v) => set({ flipV: v || undefined })} />
    </>
  );
}
