import type { CanvasRendererProps } from '../blockApi';
import type { ImageProps } from '../../schema/types';
import { ClippedImage } from './Runtime';

// Double-click and file drop are wired on the editor canvas (EditorCanvas,
// editor/imageReplace): every image block works as a picture placeholder.
export function ImageCanvas({ block, selected }: CanvasRendererProps) {
  const base = block.props as ImageProps;
  // A picture that starts in a state with its own picture (a character that
  // starts Waving) shows that picture on the slide too.
  const start = block.initialState?.startsWith('custom:') ? block.customStates?.[block.initialState.slice(7)]?.src : undefined;
  const props = start ? { ...base, src: start } : base;
  if (!props.src) {
    return (
      <div className="image-placeholder">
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
