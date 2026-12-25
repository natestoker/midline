// Storyline's Convert to Dial: a picture or a shape that the learner turns.
import type { Block, ImageProps, ShapeProps, SliderProps } from '../../schema/types';
import { dialStart, dialSweep } from './dial';

export const canBecomeDial = (b: Block): boolean =>
  (b.type === 'image' && !!(b.props as ImageProps).src) || (b.type === 'shape' && !(b.props as ShapeProps).isLine && !(b.props as ShapeProps).openPath);

// Changes the block in place. The dial starts at its lowest value, looking
// just as the object was placed.
export function toDial(b: Block): void {
  if (!canBecomeDial(b)) return;
  const props: SliderProps = { kind: 'dial', label: '', min: 0, max: 10, step: 1, defaultValue: 0, showValue: false, sweep: 270 };
  if (b.type === 'image') props.knobImage = (b.props as ImageProps).src;
  else props.knobShape = b.props as ShapeProps;
  const turn = (((b.rotation ?? 0) - dialStart(dialSweep(props))) % 360 + 360) % 360;
  if (turn) props.knobTurn = turn;
  b.type = 'slider';
  b.rotation = undefined;
  b.props = props;
}

// A dial made from a shape as the plain shape again, to edit its words and
// outline. It stands as the knob does at its lowest value.
export function toShape(b: Block): void {
  const p = b.props as SliderProps;
  if (b.type !== 'slider' || !p.knobShape) return;
  const turn = dialStart(dialSweep(p)) + (p.knobTurn ?? 0);
  b.type = 'shape';
  b.rotation = ((turn % 360) + 360) % 360 || undefined;
  b.props = p.knobShape;
}
