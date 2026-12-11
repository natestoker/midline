import type { PropertiesRendererProps } from '../blockApi';
import type { CursorProps, CursorStyle } from '../../schema/types';
import { CheckboxInput, ColorInput, Field, NumberInput, SelectInput } from '../../editor/fields';
import { CURSOR_LABELS } from './glyph';

const STYLES = (Object.keys(CURSOR_LABELS) as CursorStyle[]).map((value) => ({ value, label: CURSOR_LABELS[value] }));
const CLICKS = [{ value: 'none', label: 'No click' }, { value: 'single', label: 'Click' }, { value: 'double', label: 'Double click' }];
const num = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));

export function CursorProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const p = block.props as CursorProps;
  const set = (fn: (c: CursorProps) => void) => onUpdateProps((c: CursorProps) => fn(c));
  return (
    <>
      <p className="hint">The pointer ends where this object sits. Drag the round handle on the slide to set where it starts. It sets off when the object starts on the timeline.</p>
      <Field label="Pointer">
        <SelectInput ariaLabel="Pointer" value={p.style} options={STYLES} onChange={(v) => set((c) => { c.style = v as CursorStyle; })} />
      </Field>
      <Field label="Color"><ColorInput ariaLabel="Pointer color" value={p.color} onChange={(v) => set((c) => { c.color = v; })} /></Field>
      <Field label="Outline"><ColorInput ariaLabel="Pointer outline color" value={p.outline} onChange={(v) => set((c) => { c.outline = v; })} /></Field>

      <h4 className="panel-subtitle">Movement</h4>
      <Field label="Starts left or right (px)">
        <NumberInput ariaLabel="Start, px to the right of the end" value={p.fromX} step={10} onChange={(v) => set((c) => { c.fromX = num(v, -4000, 4000); })} />
      </Field>
      <Field label="Starts above or below (px)">
        <NumberInput ariaLabel="Start, px below the end" value={p.fromY} step={10} onChange={(v) => set((c) => { c.fromY = num(v, -4000, 4000); })} />
      </Field>
      <Field label="Travel time (seconds)">
        <NumberInput ariaLabel="Travel time in seconds" value={p.duration} min={0.1} max={20} step={0.1} onChange={(v) => set((c) => { c.duration = num(v, 0.1, 20); })} />
      </Field>
      <Field label="Curve (%)">
        <NumberInput ariaLabel="Curve of the path, percent" value={p.bend} min={-60} max={60} step={5} onChange={(v) => set((c) => { c.bend = num(v, -60, 60); })} />
      </Field>

      <h4 className="panel-subtitle">Click</h4>
      <Field label="At the end">
        <SelectInput ariaLabel="Click at the end" value={p.click} options={CLICKS} onChange={(v) => set((c) => { c.click = v as CursorProps['click']; })} />
      </Field>
      {p.click !== 'none' && (
        <>
          <Field label="Ring color"><ColorInput ariaLabel="Click ring color" value={p.clickColor} onChange={(v) => set((c) => { c.clickColor = v; })} /></Field>
          <CheckboxInput label="Play a click sound" checked={p.clickSound} onChange={(v) => set((c) => { c.clickSound = v; })} />
        </>
      )}
      <p className="hint">The pointer is a picture of a mouse, so screen readers skip it. Say what it shows in the slide's text or narration.</p>
    </>
  );
}
