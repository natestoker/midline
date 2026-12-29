import { tut } from '../tutorials/targets';
import { isThemeFont, themeFontOptions } from '../../shared/theme';
import { textPropsOf } from '../../shared/shapeText';
import { TEXT_DEFAULT_COLOR } from '../../schema/buttonLooks';
import { selectedIds, useCurrentSlide, useProjectStore, walkBlocks } from '../../state/projectStore';
import { CheckboxInput, ColorInput, Field, NumberInput, SelectInput, TextInput } from '../fields';
import { GOOGLE_FONTS, SYSTEM_FONTS, ensureFont } from '../../shared/fonts';
import type { Block, ButtonProps, ImageProps, ShapeProps, TextProps } from '../../schema/types';
import { BLOCKS } from '../../blocks/registry';
import { Lucide } from '../lucide';
import { StyleGroup } from './RibbonFormat';

// The Format tab: appears when something is selected and holds what you would
// reach for on that kind of object (text: font, size, color, alignment;
// shape: fill and outline; picture: fit and alt text), plus size and place.
// With several objects selected, each group changes every selected object it
// fits, as one undo step. The same settings stay in the inspector.

export function RibbonObject() {
  const slide = useCurrentSlide();
  const selection = useProjectStore((s) => s.selection);
  const mutate = useProjectStore((s) => s.mutate);
  const ids = new Set(selectedIds(selection));
  const blocks = slide.layers.flatMap((l) => walkBlocks(l.blocks)).filter((b) => ids.has(b.id));
  if (!blocks.length) return null;

  const set: SetBlocks = (fn) => mutate((p) => {
    const sl = p.slides.find((x) => x.id === slide.id);
    for (const l of sl?.layers ?? []) for (const b of walkBlocks(l.blocks)) if (ids.has(b.id)) fn(b);
  });
  // Changes the props of the selected blocks of one type.
  const setType = <T,>(type: Block['type']) => (fn: (p: T) => void) => set((b) => { if (b.type === type) fn(b.props as unknown as T); });
  const propsOf = <T,>(type: Block['type']) => blocks.filter((b) => b.type === type).map((b) => b.props as unknown as T);

  const only = blocks.length === 1 ? blocks[0] : null;
  const kind = only ? BLOCKS[only.type]?.label ?? only.type : '';
  const shapes = propsOf<ShapeProps>('shape');
  const images = propsOf<ImageProps>('image');
  const buttons = propsOf<ButtonProps>('button');
  // Text boxes, and shapes with words in them.
  const words = blocks.flatMap((b) => textPropsOf(b) ?? []);
  const allTextBoxes = blocks.every((b) => b.type === 'text');
  const wordsTitle = only ? (allTextBoxes ? kind : 'Words') : allTextBoxes ? `${words.length} text boxes` : `Words (${words.length})`;

  return (
    <>
      {shapes.length > 0 && <ShapeGroup shapes={shapes} setProps={setType<ShapeProps>('shape')} />}
      {words.length > 0 && (
        <TextGroups words={words} setProps={(fn) => set((b) => { const t = textPropsOf(b); if (t) fn(t); })} mutate={mutate} title={wordsTitle} brief={!allTextBoxes} />
      )}
      {images.length > 0 && <ImageGroup images={images} setProps={setType<ImageProps>('image')} />}
      {buttons.length > 0 && <ButtonGroup buttons={buttons} setProps={setType<ButtonProps>('button')} mutate={mutate} />}
      {only && !['text', 'shape', 'image', 'button'].includes(only.type) && (
        <div className="ribbon-group">
          <div className="ribbon-items" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
            <Field label="Name"><TextInput ariaLabel="Object name" value={only.name ?? ''} placeholder={kind} onChange={(v) => set((b) => { b.name = v || undefined; })} /></Field>
            <span className="rbn-note">More settings for a {kind.toLowerCase()} are in the inspector on the right</span>
          </div>
          <span className="ribbon-group-title">{kind}</span>
        </div>
      )}
      <SizeGroup blocks={blocks} set={set} />
      <StyleGroup multi={!only} />
    </>
  );
}

type SetBlocks = (fn: (b: Block) => void) => void;
type SetProps<T> = (fn: (p: T) => void) => void;
type Mutate = ReturnType<typeof useProjectStore.getState>['mutate'];

// The value all the objects share, or undefined when they differ.
function shared<T, V>(items: T[], get: (item: T) => V): V | undefined {
  const v = get(items[0]);
  return items.every((i) => get(i) === v) ? v : undefined;
}

const MIXED = '__mixed';
type Option = { value: string; label: string };

// The three inputs, each showing "Mixed" while the objects differ.
function SharedSelect({ value, options, onChange, ariaLabel }: { value: string | undefined; options: Option[]; onChange: (v: string) => void; ariaLabel: string }) {
  return (
    <SelectInput
      ariaLabel={ariaLabel}
      value={value ?? MIXED}
      options={value === undefined ? [{ value: MIXED, label: 'Mixed' }, ...options] : options}
      onChange={(v) => { if (v !== MIXED) onChange(v); }}
    />
  );
}
function SharedNumber({ value, ...rest }: Omit<Parameters<typeof NumberInput>[0], 'value'> & { value: number | undefined }) {
  return <NumberInput {...rest} value={value ?? ''} placeholder={value === undefined ? 'Mixed' : undefined} />;
}
function SharedColor({ value, ...rest }: Omit<Parameters<typeof ColorInput>[0], 'value'> & { value: string | undefined }) {
  return <ColorInput {...rest} value={value ?? ''} placeholder={value === undefined ? 'Mixed' : undefined} />;
}

function addFont(mutate: Mutate, family: string) {
  if (!family || isThemeFont(family)) return;
  ensureFont(family);
  mutate((p) => { p.fonts = [...new Set([...(p.fonts ?? []), family])]; });
}

const fontOptions = (): Option[] => [
  { value: '', label: 'Default' },
  ...themeFontOptions(useProjectStore.getState().project.theme),
  ...SYSTEM_FONTS.map((f) => ({ value: f.family, label: f.family })),
  ...GOOGLE_FONTS.map((f) => ({ value: f.family, label: f.family }))
];

const weightOf = (p: TextProps) => p.fontWeight ?? (p.bold ? 700 : 400);

function TextGroups({ words, setProps, mutate, title, brief }: { words: TextProps[]; setProps: SetProps<TextProps>; mutate: Mutate; title: string; brief?: boolean }) {
  const bold = words.every((p) => weightOf(p) >= 600);
  const align = shared(words, (p) => p.align ?? 'left');
  // Words colored one by one in the text keep that color.
  const ownColor = words.filter((p) => /color[:=]/i.test(p.html)).length;
  return (
    <>
      <div className="ribbon-group">
        <div className="ribbon-items" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
            <Field label="Font">
              <SharedSelect
                ariaLabel="Font"
                value={shared(words, (p) => p.fontFamily ?? '')}
                options={fontOptions()}
                onChange={(v) => { addFont(mutate, v); setProps((x) => { x.fontFamily = v || undefined; }); }}
              />
            </Field>
            <Field label="Size">
              <SharedNumber ariaLabel="Font size" value={shared(words, (p) => p.fontSize)} min={6} max={400} onChange={(v) => setProps((x) => { x.fontSize = Math.max(6, v); })} />
            </Field>
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <button className={`btn btn-icon${bold ? ' btn-accent' : ''}`} aria-pressed={bold} aria-label="Bold" title="Bold" onClick={() => setProps((x) => { x.fontWeight = bold ? 400 : 700; x.bold = undefined; })}>
              <Lucide name="bold" size={14} />
            </button>
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} className={`btn btn-icon${align === a ? ' btn-accent' : ''}`} aria-pressed={align === a} aria-label={`Align ${a}`} title={`Align ${a}`} onClick={() => setProps((x) => { x.align = a; })}>
                <Lucide name={`align-${a}`} size={14} />
              </button>
            ))}
            <Field label="Color"><SharedColor ariaLabel="Text color" value={shared(words, (p) => p.color ?? TEXT_DEFAULT_COLOR)} onChange={(v) => setProps((x) => { x.color = v; })} /></Field>
          </div>
          {words.length > 1 && ownColor > 0 && (
            <span className="rbn-note">{ownColor} of {words.length} have words with their own color, which they keep</span>
          )}
        </div>
        <span className="ribbon-group-title">{title}</span>
      </div>
      {/* Other objects show their own settings beside these, so only the common ones fit. */}
      {!brief && <div className="ribbon-group">
        <div className="ribbon-items" style={{ gap: 8 }}>
          <Field label="Line height">
            <SharedNumber ariaLabel="Line height" value={shared(words, (p) => p.lineHeight ?? 1.35)} min={0.8} max={3} step={0.05} onChange={(v) => setProps((x) => { x.lineHeight = v; })} />
          </Field>
          <Field label="Vertical">
            <SharedSelect ariaLabel="Vertical alignment" value={shared(words, (p) => p.valign ?? 'top')} options={[{ value: 'top', label: 'Top' }, { value: 'center', label: 'Middle' }, { value: 'bottom', label: 'Bottom' }]} onChange={(v) => setProps((x) => { x.valign = v as TextProps['valign']; })} />
          </Field>
        </div>
        <span className="ribbon-group-title">Paragraph</span>
      </div>}
    </>
  );
}

const groupTitle = (one: string, n: number) => (n > 1 ? `${one}s (${n})` : one);

function ShapeGroup({ shapes, setProps }: { shapes: ShapeProps[]; setProps: SetProps<ShapeProps> }) {
  const noFill = shapes.every((p) => !!p.noFill);
  const cornered = shapes.filter((p) => !p.isLine);
  return (
    <div className="ribbon-group">
      <div className="ribbon-items" style={{ gap: 10, alignItems: 'flex-end' }}>
        <div {...tut('shape-fill')} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Field label="Fill"><SharedColor ariaLabel="Fill color" value={shared(shapes, (p) => p.fill)} disabled={noFill} onChange={(v) => setProps((x) => { x.fill = v; })} /></Field>
          <CheckboxInput label="No fill" checked={noFill} mixed={shared(shapes, (p) => !!p.noFill) === undefined} onChange={(v) => setProps((x) => { x.noFill = v || undefined; })} />
        </div>
        <Field label="Outline"><SharedColor ariaLabel="Outline color" value={shared(shapes, (p) => p.borderColor)} onChange={(v) => setProps((x) => { x.borderColor = v; })} /></Field>
        <Field label="Weight"><SharedNumber ariaLabel="Outline weight" value={shared(shapes, (p) => p.borderWidth)} min={0} max={80} onChange={(v) => setProps((x) => { x.borderWidth = Math.max(0, v); })} /></Field>
        {cornered.length > 0 && <Field label="Corners"><SharedNumber ariaLabel="Corner radius" value={shared(cornered, (p) => p.cornerRadius)} min={0} max={400} onChange={(v) => setProps((x) => { if (!x.isLine) x.cornerRadius = Math.max(0, v); })} /></Field>}
      </div>
      <span className="ribbon-group-title">{groupTitle('Shape', shapes.length)}</span>
    </div>
  );
}

function ImageGroup({ images, setProps }: { images: ImageProps[]; setProps: SetProps<ImageProps> }) {
  return (
    <div className="ribbon-group">
      <div className="ribbon-items" style={{ gap: 10, alignItems: 'flex-end' }}>
        <Field label="Fit">
          <SharedSelect ariaLabel="Picture fit" value={shared(images, (p) => p.fit)} options={[{ value: 'cover', label: 'Fill the box' }, { value: 'contain', label: 'Show all' }, { value: 'fill', label: 'Stretch' }]} onChange={(v) => setProps((x) => { x.fit = v as ImageProps['fit']; })} />
        </Field>
        {/* Each picture needs a description of its own. */}
        {images.length === 1 && <Field label="Alt text"><TextInput ariaLabel="Alt text" value={images[0].alt ?? ''} placeholder="Describe the picture" onChange={(v) => setProps((x) => { x.alt = v; })} /></Field>}
      </div>
      <span className="ribbon-group-title">{groupTitle('Picture', images.length)}</span>
    </div>
  );
}

function ButtonGroup({ buttons, setProps, mutate }: { buttons: ButtonProps[]; setProps: SetProps<ButtonProps>; mutate: Mutate }) {
  return (
    <div className="ribbon-group">
      <div className="ribbon-items" style={{ gap: 10, alignItems: 'flex-end' }}>
        {buttons.length === 1 && <Field label="Label"><TextInput ariaLabel="Button label" value={buttons[0].label} onChange={(v) => setProps((x) => { x.label = v; })} /></Field>}
        <Field label="Size"><SharedNumber ariaLabel="Button text size" value={shared(buttons, (p) => p.fontSize)} min={8} max={120} onChange={(v) => setProps((x) => { x.fontSize = Math.max(8, v); })} /></Field>
        <Field label="Fill"><SharedColor ariaLabel="Button fill" value={shared(buttons, (p) => p.fill ?? '#3ddc97')} onChange={(v) => setProps((x) => { x.fill = v; })} /></Field>
        <Field label="Text"><SharedColor ariaLabel="Button text color" value={shared(buttons, (p) => p.textColor ?? '#0b1220')} onChange={(v) => setProps((x) => { x.textColor = v; })} /></Field>
        <Field label="Font">
          <SharedSelect ariaLabel="Button font" value={shared(buttons, (p) => p.fontFamily ?? '')} options={fontOptions()} onChange={(v) => { addFont(mutate, v); setProps((x) => { x.fontFamily = v || undefined; }); }} />
        </Field>
      </div>
      <span className="ribbon-group-title">{groupTitle('Button', buttons.length)}</span>
    </div>
  );
}

function SizeGroup({ blocks, set }: { blocks: Block[]; set: SetBlocks }) {
  const many = blocks.length > 1;
  const dis = blocks.every((b) => b.locked);
  // Locked objects keep their size and place.
  const setFree: SetBlocks = (fn) => set((b) => { if (!b.locked) fn(b); });
  return (
    <div className="ribbon-group">
      <div className="ribbon-items" style={{ gap: 8 }}>
        {/* One X for all would stack them: lining up is on the Arrange tab. */}
        {!many && <Field label="X"><NumberInput ariaLabel="Left" value={Math.round(blocks[0].x)} disabled={dis} onChange={(v) => setFree((b) => { b.x = v; })} /></Field>}
        {!many && <Field label="Y"><NumberInput ariaLabel="Top" value={Math.round(blocks[0].y)} disabled={dis} onChange={(v) => setFree((b) => { b.y = v; })} /></Field>}
        <Field label="W"><SharedNumber ariaLabel="Width" value={shared(blocks, (b) => Math.round(b.w))} min={1} disabled={dis} onChange={(v) => setFree((b) => { b.w = Math.max(1, v); })} /></Field>
        <Field label="H"><SharedNumber ariaLabel="Height" value={shared(blocks, (b) => Math.round(b.h))} min={1} disabled={dis} onChange={(v) => setFree((b) => { b.h = Math.max(1, v); })} /></Field>
        <Field label="Turn"><SharedNumber ariaLabel="Rotation" value={shared(blocks, (b) => b.rotation ?? 0)} step={15} disabled={dis} onChange={(v) => setFree((b) => { b.rotation = v ? ((v % 360) + 360) % 360 : undefined; })} /></Field>
      </div>
      <span className="ribbon-group-title">{many ? 'Size' : 'Size and position'}</span>
    </div>
  );
}
