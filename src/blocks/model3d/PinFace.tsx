import type { Model3dPinStyle } from '../../schema/types';
import { pinText, showsName } from './pinLook';

// What goes inside a hotspot pin: its number, a plus, nothing (a dot), or a
// dot with the hotspot's name beside it.
export function PinFace({ look, index, title }: { look: Model3dPinStyle | undefined; index: number; title: string }) {
  return (
    <>
      <span className="m3d-pin-text">{pinText(look, index)}</span>
      {showsName(look) && <span className="m3d-pin-name">{title || `Hotspot ${index + 1}`}</span>}
    </>
  );
}
