import type { CanvasRendererProps } from '../blockApi';
import type { CSSProperties } from 'react';
import type { TextEntryProps } from '../../schema/types';
import { fontStack } from '../../shared/fonts';

// The imported look, shared by the canvas and the player.
export function textEntryLook(props: TextEntryProps): CSSProperties {
  return {
    ...(props.fill ? { background: props.fill } : {}),
    ...(props.textColor ? { color: props.textColor } : {}),
    ...(props.fontFamily ? { fontFamily: fontStack(props.fontFamily) } : {}),
    ...(props.borderColor ? { borderColor: props.borderColor } : {}),
    ...(props.inset ? { padding: `${props.inset.top}px ${props.inset.right}px ${props.inset.bottom}px ${props.inset.left}px` } : {})
  };
}

export function TextEntryCanvas({ block }: CanvasRendererProps) {
  const props = block.props as TextEntryProps;
  return (
    <div className="text-entry-canvas" style={{ fontSize: props.fontSize, ...textEntryLook(props) }}>
      {props.placeholder || 'Text entry'}
    </div>
  );
}
