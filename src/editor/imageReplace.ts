import type { ImageProps } from '../schema/types';
import { useProjectStore } from '../state/projectStore';
import { setLook } from '../blocks/image/look';
import { readFileAsDataUrl } from './fields';

// Picture placeholders (the PowerPoint / Storyline kind): double-click an
// image block on the canvas, or drop a picture file on it, and the new
// picture takes the block's place. Size, position, clip shape and fit stay;
// only the picture changes.

// True when the image is cut to a shape (preset, pen path or legacy polygon).
export function isClipped(p: ImageProps): boolean {
  return Boolean(p.clipKind || p.clipNodes?.length || p.clipPoints);
}

// Put a new picture into an image's props. A clipped image that still has the
// default fit (or none) switches to "cover" so the photo fills the shape
// instead of leaving gaps inside a circle. "fill" (stretch) and "cover" are
// author choices and stay as they are.
export function applyPicture(p: ImageProps, src: string, name?: string): void {
  if (p.look?.crop && src !== p.src) setLook(p, { crop: undefined }); // the crop was made for the old picture
  p.src = src;
  if (name) p.alt = name;
  if (isClipped(p) && p.fit !== 'cover' && p.fit !== 'fill') p.fit = 'cover';
}

// Read a picture file and put it into an image block as one undo step.
export async function replacePictureFromFile(blockId: string, file: File): Promise<void> {
  const src = await readFileAsDataUrl(file);
  const name = file.name.replace(/\.[^.]+$/, '');
  useProjectStore.getState().updateBlock(blockId, (b) => {
    if (b.type === 'image') applyPicture(b.props as ImageProps, src, name);
  });
}

// Open the system file dialog for one picture and put it into the block.
export function pickPictureInto(blockId: string): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.style.display = 'none';
  input.setAttribute('data-picture-for', blockId);
  const done = () => input.remove();
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    done();
    if (file && file.type.startsWith('image/')) void replacePictureFromFile(blockId, file);
  });
  input.addEventListener('cancel', done);
  document.body.appendChild(input);
  input.click();
}

// The same for a video or sound block that has no file yet.
export function pickMediaInto(blockId: string, kind: 'video' | 'audio'): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = `${kind}/*`;
  input.style.display = 'none';
  input.setAttribute('data-media-for', blockId);
  const done = () => input.remove();
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    done();
    if (file && file.type.startsWith(`${kind}/`)) void readFileAsDataUrl(file).then((src) => useProjectStore.getState().updateBlock(blockId, (b) => { (b.props as { src: string }).src = src; }));
  });
  input.addEventListener('cancel', done);
  document.body.appendChild(input);
  input.click();
}
