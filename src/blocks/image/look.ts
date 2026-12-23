// How a picture is shown: cropped, turned over, recolored, brighter. The
// picture file itself is never changed. The editor canvas, the player and the
// Storyline import and export all read ImageProps.look through these helpers.
import type { CSSProperties } from 'react';
import type { ImageProps, PictureLook, VideoCrop } from '../../schema/types';
import { cleanCrop, croppedAspect } from '../video/edit';

type Rgb = [number, number, number];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const numOr = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);

// "#rrggbb" to 0..1 channels. Theme references are resolved before drawing.
export function channels(hex: string | undefined): Rgb {
  const m = /^#?([0-9a-f]{6})/i.exec(hex ?? '');
  const n = m ? parseInt(m[1], 16) : 0;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

// The Office color changes behind Storyline's "dark" and "light" recolor
// presets: mix toward white (tint) or black (shade) in linear light, then
// multiply the saturation.
function officeShift(c: Rgb, how: 'tint' | 'shade', keep: number, sat: number): Rgb {
  const mixed = c.map((v) => toSrgb(clamp01(how === 'tint' ? toLinear(v) * keep + (1 - keep) : toLinear(v) * keep))) as Rgb;
  const max = Math.max(...mixed), min = Math.min(...mixed), l = (max + min) / 2, d = max - min;
  if (d < 1e-6) return mixed;
  const s0 = d / (1 - Math.abs(2 * l - 1)), k = clamp01(s0 * sat) / s0;
  return mixed.map((v) => clamp01(l + (v - l) * k)) as Rgb;
}

// What black and white turn into, per channel; null leaves the colors alone.
export function recolorRamp(r: PictureLook['recolor']): { from: Rgb; to: Rgb } | null {
  if (!r) return null;
  const c = channels(r.color);
  switch (r.kind) {
    case 'grayscale': return { from: [0, 0, 0], to: [1, 1, 1] };
    case 'color': return { from: [0, 0, 0], to: c };
    case 'dark': return { from: [0, 0, 0], to: officeShift(c, 'tint', 0.45, 4) };
    case 'light': return { from: officeShift(c, 'shade', 0.45, 1.35), to: [1, 1, 1] };
    default: return null;
  }
}

// The steps of the SVG filter that draws the look, as plain data.
export interface FilterSteps {
  blend: string[] | null;                       // the color laid over it comes first
  gray: boolean;                                // turn to gray by brightness first
  tables: string[] | null;                      // feFunc table values for R, G, B
  linear: { slope: number; intercept: number } | null;
}

const pair = (a: number, b: number) => `${Number(a.toFixed(4))} ${Number(b.toFixed(4))}`;

export function filterSteps(look: PictureLook | undefined): FilterSteps | null {
  if (!look) return null;
  const ramp = recolorRamp(look.recolor);
  const b = Math.min(100, Math.max(-100, numOr(look.brightness, 0))) / 100;
  const c = Math.min(100, Math.max(-100, numOr(look.contrast, 0))) / 100;
  const slope = c > 0 ? 1 / Math.max(0.01, 1 - c) : 1 + c;
  const mix = look.blend ? channels(look.blend.color) : null;
  if (!ramp && !b && !c && !mix) return null;
  return {
    // Storyline's overlay goes by the color on top: a dark channel of it
    // multiplies the picture, a light one screens it.
    blend: mix ? mix.map((v) => (look.blend?.mode !== 'overlay' ? pair(0, v) : v < 0.5 ? pair(0, 2 * v) : pair(2 * v - 1, 1))) : null,
    gray: Boolean(ramp),
    tables: ramp && look.recolor?.kind !== 'grayscale' ? ramp.from.map((v, i) => pair(v, ramp.to[i])) : null,
    linear: b || c ? { slope: Number(slope.toFixed(4)), intercept: Number((0.5 - 0.5 * slope + b).toFixed(4)) } : null
  };
}

export const ROUND_CORNER = 0.1667; // Storyline's own default, of the shorter side

// Rounded corners as a CSS clip. The radius follows the shorter side of the
// box, so it is measured in cqmin and needs a container around it.
export function cornerClip(corners: PictureLook['corners']): string | undefined {
  if (!corners) return undefined;
  const [a, b] = corners.map((v) => Number((Math.min(0.5, Math.max(0, numOr(v, 0))) * 100).toFixed(2)));
  return a || b ? `inset(0 round ${a}cqmin ${b}cqmin ${a}cqmin ${b}cqmin)` : undefined;
}

// The window a cropped picture shows through, and the whole picture placed
// behind it so only the kept part shows.
export function cropWindow(c: VideoCrop, fit: ImageProps['fit']): { window: CSSProperties; picture: CSSProperties } {
  const kw = 1 - c.l - c.r, kh = 1 - c.t - c.b;
  const ar = fit !== 'fill' && c.ar && c.ar > 0 ? Number(croppedAspect(c.ar, c).toFixed(5)) : 0;
  const pick = fit === 'cover' ? 'max' : 'min';
  const pc = (v: number) => `${Number(v.toFixed(4))}%`;
  return {
    window: {
      position: 'relative', overflow: 'hidden', flex: 'none',
      width: ar ? `${pick}(100cqw, calc(100cqh * ${ar}))` : '100%', height: ar ? `${pick}(100cqh, calc(100cqw / ${ar}))` : '100%'
    },
    picture: { position: 'absolute', display: 'block', width: pc(100 / kw), height: pc(100 / kh), left: pc((-c.l / kw) * 100), top: pc((-c.t / kh) * 100), maxWidth: 'none', objectFit: 'fill' }
  };
}

export function flipTransform(look: PictureLook | undefined): string | undefined {
  return look?.flipH || look?.flipV ? `scale(${look.flipH ? -1 : 1}, ${look.flipV ? -1 : 1})` : undefined;
}

// A look with the settings that do nothing left out; undefined when none is left.
export function cleanLook(look: PictureLook | undefined): PictureLook | undefined {
  if (!look) return undefined;
  const out: PictureLook = {};
  const crop = cleanCrop(look.crop);
  if (crop) out.crop = crop;
  if (look.flipH) out.flipH = true;
  if (look.flipV) out.flipV = true;
  if (look.corners?.some((v) => v > 0)) out.corners = look.corners;
  if (look.recolor) out.recolor = look.recolor;
  if (look.brightness) out.brightness = look.brightness;
  if (look.contrast) out.contrast = look.contrast;
  if (look.blend) out.blend = look.blend;
  return Object.keys(out).length ? out : undefined;
}

// Change one setting of a picture's look, dropping the look when it is empty.
export function setLook(p: ImageProps, change: Partial<PictureLook>): void {
  const next = cleanLook({ ...p.look, ...change });
  if (next) p.look = next; else delete p.look;
}
