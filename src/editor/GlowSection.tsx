import type { Block, GlowSpec } from '../schema/types';
import { ColorInput, Field, NumberInput, RangeInput, Row, CheckboxInput } from './fields';

// Glow and soft edges, PowerPoint's and Storyline's shape effects of the same
// names.
const DEFAULT_GLOW: GlowSpec = { color: '#4a90e2', opacity: 0.4, size: 11 };
const DEFAULT_SOFT_EDGE = 7;

export function GlowSection({ block, onUpdate }: {
  block: Block;
  onUpdate: (fn: (b: Block) => void) => void;
}) {
  const g = block.glow;
  const write = (patch: Partial<GlowSpec>) => onUpdate((b) => { b.glow = { ...(b.glow ?? DEFAULT_GLOW), ...patch }; });
  return (
    <>
      <CheckboxInput label="Glow" checked={Boolean(g)} onChange={(v) => onUpdate((b) => { b.glow = v ? { ...DEFAULT_GLOW } : undefined; })} />
      {g && (
        <>
          <Row>
            <Field label="Glow color">
              <ColorInput value={g.color} onChange={(v) => write({ color: v })} />
            </Field>
            <Field label="Glow size (px)">
              <NumberInput value={g.size} min={1} max={100} onChange={(v) => write({ size: Math.max(1, Math.min(100, v)) })} />
            </Field>
          </Row>
          <Field label="Glow strength">
            <RangeInput value={Math.round(g.opacity * 100)} min={5} max={100} step={5} format={(v) => `${v}%`} onChange={(v) => write({ opacity: v / 100 })} />
          </Field>
        </>
      )}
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
