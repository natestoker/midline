import type { Block, Slide, ZoomRegionProps } from '../schema/types';

// Zoom regions: boxes on the base layer that the player zooms in to while
// they are on the timeline. The camera is a pure function of timeline time,
// so the seekbar moves it both ways.

export interface Camera { x: number; y: number; scale: number }
export const NO_ZOOM: Camera = { x: 0, y: 0, scale: 1 };
const MAX_ZOOM = 8;
// Two regions this close together (seconds) pan from one to the next
// without zooming out in between.
const CHAIN_GAP = 0.1;

export function zoomBlocks(slide: Pick<Slide, 'layers'>): Block[] {
  return (slide.layers[0]?.blocks ?? []).filter((b) => b.type === 'zoomRegion');
}

// The part of the slide a region shows: the slide's own shape, fitted round
// the box and kept on the slide.
export function zoomView(b: Pick<Block, 'x' | 'y' | 'w' | 'h'>, W: number, H: number): { x: number; y: number; w: number } {
  const scale = Math.max(1, Math.min(MAX_ZOOM, W / Math.max(1, b.w), H / Math.max(1, b.h)));
  const w = W / scale, h = H / scale;
  const x = Math.max(0, Math.min(W - w, b.x + b.w / 2 - w / 2));
  const y = Math.max(0, Math.min(H - h, b.y + b.h / 2 - h / 2));
  return { x, y, w };
}

const smooth = (v: number) => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };

export function cameraAt(slide: Pick<Slide, 'layers' | 'width' | 'height'>, t: number, duration: number, opts: { instant?: boolean } = {}): Camera {
  const blocks = zoomBlocks(slide);
  if (!blocks.length) return NO_ZOOM;
  const W = slide.width, H = slide.height;
  const regs = blocks.map((b) => {
    const start = b.timing?.start ?? 0;
    const end = Math.max(start, b.timing?.end ?? duration);
    const want = opts.instant ? 0 : Math.max(0, (b.props as ZoomRegionProps).transition ?? 1);
    return { start, end, r: Math.min(want, (end - start) / 2), view: zoomView(b, W, H) };
  }).sort((a, b) => a.start - b.start);

  let sum = 0, x = 0, y = 0, w = 0;
  regs.forEach((g, i) => {
    const next = regs[i + 1];
    const chained = next && Math.abs(next.start - g.end) <= CHAIN_GAP;
    const rise = t < g.start ? 0 : g.r > 0 ? smooth((t - g.start) / g.r) : 1;
    let fall: number;
    if (chained) fall = t < next.start ? 1 : next.r > 0 ? 1 - smooth((t - next.start) / next.r) : 0;
    else fall = t >= g.end ? 0 : g.r > 0 ? 1 - smooth((t - (g.end - g.r)) / g.r) : 1;
    const k = Math.min(rise, fall);
    if (k <= 0) return;
    sum += k; x += k * g.view.x; y += k * g.view.y; w += k * g.view.w;
  });
  if (sum <= 0) return NO_ZOOM;
  if (sum > 1) { x /= sum; y /= sum; w /= sum; sum = 1; }
  const vw = w + (1 - sum) * W;
  return { x, y, scale: W / vw };
}
