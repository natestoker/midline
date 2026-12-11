// Video edits that are kept beside the file, not baked into it: trim, crop,
// volume, brightness and contrast. The editor's canvas and the player both
// read them through these helpers, so they always agree.
import type { CSSProperties } from 'react';
import type { VideoCrop, VideoProps } from '../../schema/types';

export interface VideoEdits {
  start: number;          // seconds into the file where playing starts
  end: number | null;     // seconds into the file where it stops; null = the end
  gain: number;           // 0..1, multiplied with the learner's own volume
  brightness: number;     // percent, 100 = as filmed
  contrast: number;       // percent, 100 = as filmed
  crop: VideoCrop | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const numOr = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);

export const LOOK_MIN = 20, LOOK_MAX = 200;
export const MAX_CROP = 0.9; // the most that can be cut from one direction, both sides together

export function cleanCrop(c: VideoCrop | undefined | null): VideoCrop | null {
  if (!c) return null;
  let l = clamp(numOr(c.l, 0), 0, MAX_CROP), r = clamp(numOr(c.r, 0), 0, MAX_CROP);
  let t = clamp(numOr(c.t, 0), 0, MAX_CROP), b = clamp(numOr(c.b, 0), 0, MAX_CROP);
  if (l + r > MAX_CROP) { const k = MAX_CROP / (l + r); l *= k; r *= k; }
  if (t + b > MAX_CROP) { const k = MAX_CROP / (t + b); t *= k; b *= k; }
  if (l + r + t + b < 0.0005) return null;
  const ar = numOr(c.ar, 0);
  return { l, t, r, b, ...(ar > 0 ? { ar } : {}) };
}

export function videoEdits(p: VideoProps): VideoEdits {
  const start = Math.max(0, numOr(p.trimStart, 0));
  const rawEnd = numOr(p.trimEnd, 0);
  return {
    start,
    end: rawEnd > start + 0.05 ? rawEnd : null,
    gain: clamp(numOr(p.volume, 1), 0, 1),
    brightness: clamp(numOr(p.brightness, 100), LOOK_MIN, LOOK_MAX),
    contrast: clamp(numOr(p.contrast, 100), LOOK_MIN, LOOK_MAX),
    crop: cleanCrop(p.crop)
  };
}

export function hasVideoEdits(p: VideoProps): boolean {
  const e = videoEdits(p);
  return e.start > 0 || e.end !== null || e.gain < 1 || e.brightness !== 100 || e.contrast !== 100 || e.crop !== null;
}

export function videoFilter(e: Pick<VideoEdits, 'brightness' | 'contrast'>): string | undefined {
  const parts: string[] = [];
  if (e.brightness !== 100) parts.push(`brightness(${e.brightness}%)`);
  if (e.contrast !== 100) parts.push(`contrast(${e.contrast}%)`);
  return parts.length ? parts.join(' ') : undefined;
}

// Width over height of what is left after the crop. `natural` is the
// file's own width over height.
export function croppedAspect(natural: number, c: VideoCrop | null): number {
  if (!c) return natural;
  return (natural * (1 - c.l - c.r)) / (1 - c.t - c.b);
}

// A cropped video is drawn as a window onto the full frame: an outer box
// that fills the block, a window of the cropped shape centered in it, and
// the video stretched behind the window so only the kept part shows.
export function cropStyles(c: VideoCrop): { outer: CSSProperties; window: CSSProperties; video: CSSProperties } {
  const kw = 1 - c.l - c.r, kh = 1 - c.t - c.b;
  const ar = c.ar && c.ar > 0 ? croppedAspect(c.ar, c) : 0;
  return {
    outer: { width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', containerType: 'size', overflow: 'hidden' },
    window: ar
      ? { position: 'relative', overflow: 'hidden', flex: 'none', width: `min(100cqw, calc(100cqh * ${ar.toFixed(5)}))`, height: `min(100cqh, calc(100cqw / ${ar.toFixed(5)}))` }
      : { position: 'relative', overflow: 'hidden', flex: 'none', width: '100%', height: '100%' },
    video: { position: 'absolute', width: `${(100 / kw).toFixed(4)}%`, height: `${(100 / kh).toFixed(4)}%`, left: `${((-c.l / kw) * 100).toFixed(4)}%`, top: `${((-c.t / kh) * 100).toFixed(4)}%`, objectFit: 'fill', maxWidth: 'none' }
  };
}

// What the element carries so the player's clock, volume and stop action
// can honor the edits without knowing about video blocks.
export function editAttrs(e: VideoEdits): Record<string, string | undefined> {
  return {
    'data-trim-start': e.start > 0 ? String(e.start) : undefined,
    'data-trim-end': e.end !== null ? String(e.end) : undefined,
    'data-gain': e.gain < 1 ? String(e.gain) : undefined
  };
}

// Read back from any media element (audio has none, so the defaults apply).
export function trimOf(el: { dataset: DOMStringMap; duration: number }): { start: number; end: number } {
  const start = Math.max(0, Number(el.dataset.trimStart) || 0);
  const dur = isFinite(el.duration) ? el.duration : Infinity;
  const end = Number(el.dataset.trimEnd) || 0;
  return { start, end: end > start ? Math.min(end, dur) : dur };
}
export const gainOf = (el: { dataset: DOMStringMap }): number => {
  const g = Number(el.dataset.gain);
  return el.dataset.gain !== undefined && isFinite(g) ? clamp(g, 0, 1) : 1;
};
