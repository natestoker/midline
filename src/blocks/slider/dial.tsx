import type { CSSProperties, ReactNode } from 'react';
import type { Block, ShapeProps, SliderProps } from '../../schema/types';

// Dial geometry. Angles are degrees, 0 at 12 o'clock, clockwise positive.
// The turn is centered on 12 o'clock; a full 360 starts at 12 o'clock.

export function dialSweep(p: Pick<SliderProps, 'sweep'>): number {
  return Math.max(30, Math.min(360, p.sweep ?? 270));
}

export function dialStart(sweep: number): number {
  return sweep >= 360 ? 0 : -sweep / 2;
}

export function snapValue(v: number, min: number, max: number, step: number): number {
  const lo = Math.min(min, max), hi = Math.max(min, max);
  const s = step > 0 ? step : 1;
  const snapped = min + Math.round((v - min) / s) * s;
  // Round off float noise (0.1 steps) to the step's own decimals.
  const decimals = (String(s).split('.')[1] ?? '').length;
  return Math.max(lo, Math.min(hi, Number(snapped.toFixed(Math.min(10, decimals)))));
}

export function angleForValue(v: number, min: number, max: number, sweep: number): number {
  const t = max === min ? 0 : (v - min) / (max - min);
  return dialStart(sweep) + Math.max(0, Math.min(1, t)) * sweep;
}

// The value under a pointer at (dx, dy) from the dial's center (screen
// axes, y down). Outside the turn, it goes to the nearer end.
export function valueAtPoint(dx: number, dy: number, p: Pick<SliderProps, 'min' | 'max' | 'step' | 'sweep'>): number {
  const sweep = dialSweep(p);
  const start = dialStart(sweep);
  let a = (Math.atan2(dx, -dy) * 180) / Math.PI;
  while (a < start) a += 360;
  while (a >= start + 360) a -= 360;
  let t: number;
  if (a <= start + sweep) t = (a - start) / sweep;
  else t = a - (start + sweep) < start + 360 - a ? 1 : 0;
  return snapValue(p.min + t * (p.max - p.min), p.min, p.max, p.step);
}

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(rad), cy - r * Math.cos(rad)];
}

export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  if (a1 - a0 >= 359.99) {
    // A full circle as two halves (one arc command cannot close on itself).
    const [x0, y0] = polar(cx, cy, r, a0), [x1, y1] = polar(cx, cy, r, a0 + 180);
    return `M ${x0} ${y0} A ${r} ${r} 0 1 1 ${x1} ${y1} A ${r} ${r} 0 1 1 ${x0} ${y0}`;
  }
  const [x0, y0] = polar(cx, cy, r, a0), [x1, y1] = polar(cx, cy, r, a1);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}

// A dial's knob shape as a shape block in the dial's place, for the shape
// renderers and Save as Storyline.
export function knobShapeBlock(b: Block, shape: ShapeProps): Block {
  return { ...b, type: 'shape', rotation: undefined, props: shape };
}

// The dial's face, shared by the editor canvas and the player.
// `art` is the drawn knob shape, when it has one.
export function DialFace({ p, value, style, art }: { p: SliderProps; value: number; style?: CSSProperties; art?: ReactNode }) {
  const sweep = dialSweep(p);
  const start = dialStart(sweep);
  const at = angleForValue(value, p.min, p.max, sweep);
  const [ix, iy] = polar(50, 50, 22, at);
  const color = p.color || 'var(--player-accent, var(--accent))';
  // A picture dial turns the whole picture, as Storyline does.
  if (art) return <div className="dial-shape" style={{ ...style, transform: `rotate(${at + (p.knobTurn ?? 0)}deg)` }}>{art}</div>;
  if (p.knobImage) return <img className="dial-picture" src={p.knobImage} alt="" draggable={false} style={{ ...style, transform: `rotate(${at + (p.knobTurn ?? 0)}deg)` }} />;
  return (
    <svg className="dial-face" viewBox="0 0 100 100" aria-hidden="true" focusable="false" style={style}>
      <path d={arcPath(50, 50, 44, start, start + sweep)} fill="none" stroke="rgba(127,127,127,0.3)" strokeWidth="6" strokeLinecap="round" />
      {at > start + 0.01 && <path d={arcPath(50, 50, 44, start, at)} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" />}
      <circle cx="50" cy="50" r="33" className="dial-knob" />
      <line x1="50" y1="50" x2={ix} y2={iy} stroke={color} strokeWidth="5" strokeLinecap="round" />
      <circle cx="50" cy="50" r="4" fill={color} />
    </svg>
  );
}
