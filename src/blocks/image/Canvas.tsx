import type { CanvasRendererProps } from '../blockApi';
import type { ImageProps, StyledState } from '../../schema/types';
import { ClippedImage, pictureInState } from './Runtime';

// Double-click and file drop are wired on the editor canvas (EditorCanvas,
// editor/imageReplace): every image block works as a picture placeholder.
export function ImageCanvas({ block, selected }: CanvasRendererProps) {
  const base = block.props as ImageProps;
  // A picture that starts in a state with its own picture or look (a
  // character that starts Waving) shows that on the slide too.
  const start = block.initialState;
  const props = pictureInState(base, start?.startsWith('custom:') ? block.customStates?.[start.slice(7)] : start ? block.stateStyles?.[start as StyledState] : undefined);
  if (!props.src) {
    return (
      <div className="image-placeholder" style={props.clipKind === 'ellipse' ? { borderRadius: '50%' } : undefined}>
        <span>{props.placeholder ? 'Picture placeholder' : 'No image yet'}</span>
        <span className="image-placeholder-sub">Double-click or drop an image</span>
      </div>
    );
  }
  return (
    <>
      <ClippedImage props={props} />
      {props.placeholder && selected && (
        <span className="image-placeholder-badge">Double-click or drop to replace</span>
      )}
    </>
  );
}
