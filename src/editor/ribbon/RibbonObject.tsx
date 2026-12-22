import { asTextBlock, textPropsOf } from '../../shared/shapeText';
import { isThemeFont, themeFontOptions } from '../../shared/theme';
import { TEXT_DEFAULT_COLOR } from '../../schema/buttonLooks';
import { useProjectStore, useSelectedBlock } from '../../state/projectStore';
import { CheckboxInput, ColorInput, Field, NumberInput, SelectInput, TextInput } from '../fields';
import { GOOGLE_FONTS, SYSTEM_FONTS, ensureFont } from '../../shared/fonts';
import type { Block, ButtonProps, ImageProps, ShapeProps, TextProps } from '../../schema/types';
import { BLOCKS } from '../../blocks/registry';
import { Lucide } from '../lucide';
import { StyleGroup } from './RibbonFormat';

// The Format tab: appears when one object is selected and holds what you
// would reach for on that kind of object (text: font, size, color, alignment;
// shape: fill and outline; picture: fit and alt text), plus size and place.
// The same settings stay in the inspector; this puts the common ones in reach.

export function RibbonObject() {
  const block = useSelectedBlock();
  const updateBlock = useProjectStore((s) => s.updateBlock);
  const mutate = useProjectStore((s) => s.mutate);
  if (!block) return null;
  const words = textPropsOf(block);
  const kind = BLOCKS[block.type]?.label ?? block.type;
  const setProps = <T,>(fn: (p: T) => void) => updateBlock(block.id, (b) => { fn(b.props as unknown as T); });
  const set = (fn: (b: Block) => void) => updateBlock(block.id, fn);

  return (
    <>
      {block.type === 'text' && <TextGroups block={block} setProps={setProps} mutate={mutate} kind={kind} />}
      {block.type === 'shape' && <ShapeGroup block={block} setProps={setProps} />}
      {block.type === 'shape' && words && (
        <TextGroups block={asTextBlock(block, words)} setProps={(fn) => updateBlock(block.id, (b) => { const t = textPropsOf(b); if (t) fn(t as never); })} mutate={mutate} kind="Words" brief />
      )}
      {block.type === 'image' && <ImageGroup block={block} setProps={setProps} />}
      {block.type === 'button' && <ButtonGroup block={block} setProps={setProps} mutate={mutate} />}
      {!['text', 'shape', 'image', 'button'].includes(block.type) && (
        <div className="ribbon-group">
          <div className="ribbon-items" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
            <Field label="Name"><TextInput ariaLabel="Object name" value={block.name ?? ''} placeholder={kind} onChange={(v) => set((b) => { b.name = v || undefined; })} /></Field>
            <span className="rbn-note">More settings for a {kind.toLowerCase()} are in the inspector on the right</span>
          </div>
          <span className="ribbon-group-title">{kind}</span>
        </div>
      )}
      <SizeGroup block={block} set={set} />
      <StyleGroup />
    </>
  );
}

type SetProps = <T>(fn: (p: T) => void) => void;
type Mutate = ReturnType<typeof useProjectStore.getState>['mutate'];

function addFont(mutate: Mutate, family: string) {
  if (!family || isThemeFont(family)) return;
  ensureFont(family);
  mutate((p) => { p.fonts = [...new Set([...(p.fonts ?? []), family])]; });
}

function TextGroups({ block, setProps, mutate, kind, brief }: { block: Block; setProps: SetProps; mutate: Mutate; kind: string; brief?: boolean }) {
  const p = block.props as TextProps;
  const weight = p.fontWeight ?? (p.bold ? 700 : 400);
  const align = p.align ?? 'left';
  return (
    <>
      <div className="ribbon-group">
        <div className="ribbon-items" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
            <Field label="Font">
              <SelectInput
                ariaLabel="Font"
                value={p.fontFamily ?? ''}
                options={[
                  { value: '', label: 'Default' },
                  ...themeFontOptions(useProjectStore.getState().project.theme),
                  ...SYSTEM_FONTS.map((f) => ({ value: f.family, label: f.family })),
                  ...GOOGLE_FONTS.map((f) => ({ value: f.family, label: f.family }))
                ]}
                onChange={(v) => { addFont(mutate, v); setProps<TextProps>((x) => { x.fontFamily = v || undefined; }); }}
              />
            </Field>
            <Field label="Size">
              <NumberInput ariaLabel="Font size" value={p.fontSize} min={6} max={400} onChange={(v) => setProps<TextProps>((x) => { x.fontSize = Math.max(6, v); })} />
            </Field>
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <button className={`btn btn-icon${weight >= 600 ? ' btn-accent' : ''}`} aria-pressed={weight >= 600} aria-label="Bold" title="Bold" onClick={() => setProps<TextProps>((x) => { x.fontWeight = weight >= 600 ? 400 : 700; x.bold = undefined; })}>
              <Lucide name="bold" size={14} />
            </button>
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} className={`btn btn-icon${align === a ? ' btn-accent' : ''}`} aria-pressed={align === a} aria-label={`Align ${a}`} title={`Align ${a}`} onClick={() => setProps<TextProps>((x) => { x.align = a; })}>
                <Lucide name={`align-${a}`} size={14} />
              </button>
            ))}
            <Field label="Color"><ColorInput ariaLabel="Text color" value={p.color ?? TEXT_DEFAULT_COLOR} onChange={(v) => setProps<TextProps>((x) => { x.color = v; })} /></Field>
          </div>
        </div>
        <span className="ribbon-group-title">{kind}</span>
      </div>
      {/* A shape shows its own settings beside these, so only the common ones fit. */}
      {!brief && <div className="ribbon-group">
        <div className="ribbon-items" style={{ gap: 8 }}>
          <Field label="Line height">
            <NumberInput ariaLabel="Line height" value={p.lineHeight ?? 1.35} min={0.8} max={3} step={0.05} onChange={(v) => setProps<TextProps>((x) => { x.lineHeight = v; })} />
          </Field>
          <Field label="Vertical">
            <SelectInput ariaLabel="Vertical alignment" value={p.valign ?? 'top'} options={[{ value: 'top', label: 'Top' }, { value: 'center', label: 'Middle' }, { value: 'bottom', label: 'Bottom' }]} onChange={(v) => setProps<TextProps>((x) => { x.valign = v as TextProps['valign']; })} />
          </Field>
        </div>
        <span className="ribbon-group-title">Paragraph</span>
      </div>}
    </>
  );
}

function ShapeGroup({ block, setProps }: { block: Block; setProps: SetProps }) {
  const p = block.props as ShapeProps;
  return (
    <div className="ribbon-group">
      <div className="ribbon-items" style={{ gap: 10, alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Field label="Fill"><ColorInput ariaLabel="Fill color" value={p.fill} disabled={!!p.noFill} onChange={(v) => setProps<ShapeProps>((x) => { x.fill = v; })} /></Field>
          <CheckboxInput label="No fill" checked={!!p.noFill} onChange={(v) => setProps<ShapeProps>((x) => { x.noFill = v || undefined; })} />
        </div>
        <Field label="Outline"><ColorInput ariaLabel="Outline color" value={p.borderColor} onChange={(v) => setProps<ShapeProps>((x) => { x.borderColor = v; })} /></Field>
        <Field label="Weight"><NumberInput ariaLabel="Outline weight" value={p.borderWidth} min={0} max={80} onChange={(v) => setProps<ShapeProps>((x) => { x.borderWidth = Math.max(0, v); })} /></Field>
        {!p.isLine && <Field label="Corners"><NumberInput ariaLabel="Corner radius" value={p.cornerRadius} min={0} max={400} onChange={(v) => setProps<ShapeProps>((x) => { x.cornerRadius = Math.max(0, v); })} /></Field>}
      </div>
      <span className="ribbon-group-title">Shape</span>
    </div>
  );
}

function ImageGroup({ block, setProps }: { block: Block; setProps: SetProps }) {
  const p = block.props as ImageProps;
  return (
    <div className="ribbon-group">
      <div className="ribbon-items" style={{ gap: 10, alignItems: 'flex-end' }}>
        <Field label="Fit">
          <SelectInput ariaLabel="Picture fit" value={p.fit} options={[{ value: 'cover', label: 'Fill the box' }, { value: 'contain', label: 'Show all' }, { value: 'fill', label: 'Stretch' }]} onChange={(v) => setProps<ImageProps>((x) => { x.fit = v as ImageProps['fit']; })} />
        </Field>
        <Field label="Alt text"><TextInput ariaLabel="Alt text" value={p.alt ?? ''} placeholder="Describe the picture" onChange={(v) => setProps<ImageProps>((x) => { x.alt = v; })} /></Field>
      </div>
      <span className="ribbon-group-title">Picture</span>
    </div>
  );
}

function ButtonGroup({ block, setProps, mutate }: { block: Block; setProps: SetProps; mutate: Mutate }) {
  const p = block.props as ButtonProps;
  return (
    <div className="ribbon-group">
      <div className="ribbon-items" style={{ gap: 10, alignItems: 'flex-end' }}>
        <Field label="Label"><TextInput ariaLabel="Button label" value={p.label} onChange={(v) => setProps<ButtonProps>((x) => { x.label = v; })} /></Field>
        <Field label="Size"><NumberInput ariaLabel="Button text size" value={p.fontSize} min={8} max={120} onChange={(v) => setProps<ButtonProps>((x) => { x.fontSize = Math.max(8, v); })} /></Field>
        <Field label="Fill"><ColorInput ariaLabel="Button fill" value={p.fill ?? '#3ddc97'} onChange={(v) => setProps<ButtonProps>((x) => { x.fill = v; })} /></Field>
        <Field label="Text"><ColorInput ariaLabel="Button text color" value={p.textColor ?? '#0b1220'} onChange={(v) => setProps<ButtonProps>((x) => { x.textColor = v; })} /></Field>
        <Field label="Font">
          <SelectInput ariaLabel="Button font" value={p.fontFamily ?? ''} options={[{ value: '', label: 'Default' }, ...themeFontOptions(useProjectStore.getState().project.theme), ...SYSTEM_FONTS.map((f) => ({ value: f.family, label: f.family })), ...GOOGLE_FONTS.map((f) => ({ value: f.family, label: f.family }))]} onChange={(v) => { addFont(mutate, v); setProps<ButtonProps>((x) => { x.fontFamily = v || undefined; }); }} />
        </Field>
      </div>
      <span className="ribbon-group-title">Button</span>
    </div>
  );
}

function SizeGroup({ block, set }: { block: Block; set: (fn: (b: Block) => void) => void }) {
  const dis = !!block.locked;
  return (
    <div className="ribbon-group">
      <div className="ribbon-items" style={{ gap: 8 }}>
        <Field label="X"><NumberInput ariaLabel="Left" value={Math.round(block.x)} disabled={dis} onChange={(v) => set((b) => { b.x = v; })} /></Field>
        <Field label="Y"><NumberInput ariaLabel="Top" value={Math.round(block.y)} disabled={dis} onChange={(v) => set((b) => { b.y = v; })} /></Field>
        <Field label="W"><NumberInput ariaLabel="Width" value={Math.round(block.w)} min={1} disabled={dis} onChange={(v) => set((b) => { b.w = Math.max(1, v); })} /></Field>
        <Field label="H"><NumberInput ariaLabel="Height" value={Math.round(block.h)} min={1} disabled={dis} onChange={(v) => set((b) => { b.h = Math.max(1, v); })} /></Field>
        <Field label="Turn"><NumberInput ariaLabel="Rotation" value={block.rotation ?? 0} step={15} disabled={dis} onChange={(v) => set((b) => { b.rotation = v ? ((v % 360) + 360) % 360 : undefined; })} /></Field>
      </div>
      <span className="ribbon-group-title">Size and position</span>
    </div>
  );
}
