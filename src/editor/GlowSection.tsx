import type { Block, GlowSpec } from '../schema/types';
import { ColorInput, Field, NumberInput, RangeInput, Row, CheckboxInput } from './fields';

// Glow and soft edges, PowerPoint's and Storyline's shape effects of the same
// names.
export const DEFAULT_GLOW: GlowSpec = { color: '#4a90e2', opacity: 0.4, size: 11 };
const DEFAULT_SOFT_EDGE = 7;

export function GlowFields({ glow, onChange }: { glow: GlowSpec; onChange: (g: GlowSpec) => void }) {
  return (
    <>
      <Row>
        <Field label="Glow color">
          <ColorInput value={glow.color} onChange={(v) => onChange({ ...glow, color: v })} />
        </Field>
        <Field label="Glow size (px)">
          <NumberInput value={glow.size} min={1} max={100} onChange={(v) => onChange({ ...glow, size: Math.max(1, Math.min(100, v)) })} />
        </Field>
      </Row>
      <Field label="Glow strength">
        <RangeInput value={Math.round(glow.opacity * 100)} min={5} max={100} step={5} format={(v) => `${v}%`} onChange={(v) => onChange({ ...glow, opacity: v / 100 })} />
      </Field>
    </>
  );
}

export function GlowSection({ block, onUpdate }: {
  block: Block;
  onUpdate: (fn: (b: Block) => void) => void;
}) {
  return (
    <>
      <CheckboxInput label="Glow" checked={Boolean(block.glow)} onChange={(v) => onUpdate((b) => { b.glow = v ? { ...DEFAULT_GLOW } : undefined; })} />
      {block.glow && <GlowFields glow={block.glow} onChange={(g) => onUpdate((b) => { b.glow = g; })} />}
      <CheckboxInput label="Soft edges" checked={Boolean(block.softEdge)} onChange={(v) => onUpdate((b) => { b.softEdge = v ? DEFAULT_SOFT_EDGE : undefined; })} />
      {Boolean(block.softEdge) && (
        <>
          <Field label="Soft edge size (px)">
            <NumberInput value={block.softEdge!} min={1} max={100} onChange={(v) => onUpdate((b) => { b.softEdge = Math.max(1, Math.min(100, v)); })} />
          </Field>
          <p className="hint">A Storyline file keeps one of three soft edge sizes, so the nearest one is saved.</p>
        </>
      )}
    </>
  );
}
