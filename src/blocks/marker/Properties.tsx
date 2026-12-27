import type { PropertiesRendererProps } from '../blockApi';
import type { MarkerIcon, MarkerLabelPos, MarkerProps } from '../../schema/types';
import { uid } from '../../schema/factory';
import { labelText, linkAddress, slideLink, SLIDE_LINK, wordsAt } from '../../shared/links';
import { useProjectStore } from '../../state/projectStore';
import { CheckboxInput, ColorInput, Field, ImagePicker, NumberInput, SelectInput, TextArea, TextInput } from '../../editor/fields';

const ICONS: { value: MarkerIcon; label: string }[] = [
  { value: 'plus', label: 'Plus' }, { value: 'info', label: 'Info' }, { value: 'question', label: 'Question mark' },
  { value: 'pin', label: 'Pin' }, { value: 'star', label: 'Star' }, { value: 'dot', label: 'Dot' }, { value: 'number', label: 'Number' }, { value: 'none', label: 'No icon' }, { value: 'image', label: 'Picture' }
];
const POSITIONS: { value: MarkerLabelPos; label: string }[] = [
  { value: 'auto', label: 'Automatic (side with more room)' }, { value: 'tr', label: 'Above, to the right' },
  { value: 'tl', label: 'Above, to the left' }, { value: 'br', label: 'Below, to the right' }, { value: 'bl', label: 'Below, to the left' }
];

// The links in the label: which words, and where each one leads.
function LabelLinks({ p, set }: { p: MarkerProps; set: (fn: (m: MarkerProps) => void) => void }) {
  const slides = useProjectStore((s) => s.project.slides);
  const links = p.links ?? [];
  const edit = (id: string, fn: (l: NonNullable<MarkerProps['links']>[number]) => void) => set((m) => { const l = m.links?.find((x) => x.id === id); if (l) fn(l); });
  const targets = [
    { value: 'page', label: 'Web page or email' }, { value: 'next', label: 'Next slide' }, { value: 'previous', label: 'Previous slide' },
    ...slides.filter((s) => !s.master).map((s, i) => ({ value: `id:${s.id}`, label: `${i + 1}. ${s.name}` }))
  ];
  return (
    <div className="mk-links" role="group" aria-label="Links in the label">
      <div className="field-label">Links in the label</div>
      {links.map((l, i) => {
        const slide = slideLink(l.to);
        const kind = !slide ? 'page' : typeof slide === 'string' ? slide : `id:${slide.slideId}`;
        const missing = l.words.trim() !== '' && wordsAt(labelText(p.title, p.body), l) < 0;
        const badAddress = !slide && l.to.trim() !== '' && !linkAddress(l.to);
        return (
          <div key={l.id} className="mk-link" role="group" aria-label={`Link ${i + 1}`}>
            <Field label="Words">
              <TextInput value={l.words} placeholder="Words from the label" onChange={(v) => edit(l.id, (x) => { x.words = v; delete x.nth; })} />
            </Field>
            <Field label="Leads to">
              <SelectInput ariaLabel={`Link ${i + 1} leads to`} value={targets.some((t) => t.value === kind) ? kind : ''} options={targets.some((t) => t.value === kind) ? targets : [{ value: '', label: 'A deleted slide' }, ...targets]}
                onChange={(v) => edit(l.id, (x) => { x.to = v === 'page' ? '' : SLIDE_LINK + v.replace(/^id:/, ''); })} />
            </Field>
            {!slide && (
              <Field label="Address">
                <TextInput value={l.to} placeholder="https://example.com" onChange={(v) => edit(l.id, (x) => { x.to = v; })} />
              </Field>
            )}
            {missing && <p className="hint">These words are not in the title or text, so there is no link yet.</p>}
            {badAddress && <p className="hint">That is not a web or email address.</p>}
            <button type="button" className="btn btn-sm" aria-label={`Remove link ${i + 1}`} onClick={() => set((m) => { m.links = m.links?.filter((x) => x.id !== l.id); if (!m.links?.length) delete m.links; })}>Remove link</button>
          </div>
        );
      })}
      <button type="button" className="btn btn-sm" onClick={() => set((m) => { m.links = [...(m.links ?? []), { id: uid('lnk'), words: '', to: '' }]; })}>Add a link</button>
    </div>
  );
}

export function MarkerProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const p = block.props as MarkerProps;
  const set = (fn: (m: MarkerProps) => void) => onUpdateProps((m: MarkerProps) => fn(m));
  return (
    <>
      <Field label="Label title">
        <TextInput value={p.title} onChange={(v) => set((m) => { m.title = v; })} />
      </Field>
      <Field label="Label text">
        <TextArea value={p.body} rows={4} onChange={(v) => set((m) => { m.body = v; })} />
      </Field>
      <LabelLinks p={p} set={set} />
      <Field label="Icon">
        <SelectInput ariaLabel="Icon" value={p.icon} options={ICONS} onChange={(v) => set((m) => { m.icon = v as MarkerIcon; })} />
      </Field>
      {p.icon === 'number' && (
        <Field label="Number (1 to 10)">
          <NumberInput ariaLabel="Marker number" value={p.iconNumber ?? 1} min={1} max={10} onChange={(v) => set((m) => { m.iconNumber = Math.max(1, Math.min(10, Math.round(v || 1))); })} />
        </Field>
      )}
      {p.icon === 'image' && (
        <Field label="Icon picture">
          <ImagePicker src={p.iconSrc ?? ''} onChange={(v) => set((m) => { m.iconSrc = v; })} />
        </Field>
      )}
      <Field label="Marker color">
        <ColorInput ariaLabel="Marker color" value={p.color} onChange={(v) => set((m) => { m.color = v; })} />
      </Field>
      <Field label="Icon color">
        <ColorInput ariaLabel="Icon color" value={p.iconColor} onChange={(v) => set((m) => { m.iconColor = v; })} />
      </Field>
      <Field label="Open the label on">
        <SelectInput ariaLabel="Open the label on" value={p.openOn} options={[{ value: 'click', label: 'Click' }, { value: 'hover', label: 'Hover' }]} onChange={(v) => set((m) => { m.openOn = v as 'click' | 'hover'; })} />
      </Field>
      <Field label="Label position">
        <SelectInput ariaLabel="Label position" value={p.labelPos} options={POSITIONS} onChange={(v) => set((m) => { m.labelPos = v as MarkerLabelPos; })} />
      </Field>
      <Field label="Label width">
        <NumberInput ariaLabel="Label width" value={p.labelW} min={120} max={900} onChange={(v) => set((m) => { m.labelW = Math.max(120, v || 280); })} />
      </Field>
      <Field label="Label height (0 fits the text)">
        <NumberInput ariaLabel="Label height" value={p.labelH ?? 0} min={0} max={700} onChange={(v) => set((m) => { m.labelH = v > 0 ? v : undefined; })} />
      </Field>
      <Field label="Label text size">
        <NumberInput ariaLabel="Label text size" value={p.fontSize ?? 15} min={9} max={48} onChange={(v) => set((m) => { m.fontSize = v || 15; })} />
      </Field>
      <Field label="Label fill">
        <ColorInput ariaLabel="Label fill" value={p.labelFill} onChange={(v) => set((m) => { m.labelFill = v; })} />
      </Field>
      <Field label="Label border">
        <ColorInput ariaLabel="Label border" value={p.labelBorder} onChange={(v) => set((m) => { m.labelBorder = v; })} />
      </Field>
      <Field label="Label text color">
        <ColorInput ariaLabel="Label text color" value={p.labelText} onChange={(v) => set((m) => { m.labelText = v; })} />
      </Field>
      <CheckboxInput label="Pulse until opened" checked={Boolean(p.pulse)} onChange={(v) => set((m) => { m.pulse = v; })} />
      <p className="hint">Resize the block to change the marker's size. Opening the label sets the variable mk_{'{'}id{'}'}_done.</p>
    </>
  );
}
