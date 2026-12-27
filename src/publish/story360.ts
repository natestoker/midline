// The markers on Storyline's own 360-degree picture (<threesixtyimage>), read
// from a file made in Storyline (Dec 2026). They sit in the picture's
// backingSlide, one threeSixtyDegMediaMarker each, with their looks and words
// in a JSON attribute. A place is a point on a sphere about 950 across its
// radius: +x is a quarter of the way across the picture, where the view
// starts, x turning toward +z goes right, and y is up. A drawn hotspot keeps
// its corners in hotspotData, relative to an origin on the sphere and turned
// by a quaternion.
import type { PanoramaProps } from '../schema/types';

type Pin = PanoramaProps['pins'][number];
type Vec = { x: number; y: number; z: number };
export interface PinJump { pin: Pin; to: 'next' | 'prev' | { g: string } }

const kidsOf = (el: Element | undefined, name: string) => Array.from(el?.children ?? []).filter((k) => k.localName === name);
const kidOf = (el: Element | undefined, name: string) => kidsOf(el, name)[0];

export function sphereToView({ x, y, z }: Vec): { yaw: number; pitch: number } {
  const len = Math.hypot(x, y, z) || 1;
  const yaw = (Math.atan2(z, x) * 180) / Math.PI - 90;
  return { yaw: Math.round((yaw < -180 ? yaw + 360 : yaw) * 10) / 10, pitch: Math.round(((Math.asin(y / len) * 180) / Math.PI) * 10) / 10 };
}

// v turned by the quaternion q.
function turned(v: Vec, q: Vec & { w: number }): Vec {
  const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
  return { x: v.x + q.w * tx + q.y * tz - q.z * ty, y: v.y + q.w * ty + q.z * tx - q.x * tz, z: v.z + q.w * tz + q.x * ty - q.y * tx };
}
function hotspotCenter(data: string): Vec | null {
  try {
    const { points, origin, quat } = JSON.parse(atob(data)) as { points: Vec[]; origin: Vec; quat: Vec & { w: number } };
    const mid = (k: keyof Vec) => points.reduce((sum, p) => sum + p[k], 0) / points.length;
    const at = turned({ x: mid('x'), y: mid('y'), z: mid('z') }, quat);
    const out = { x: at.x + origin.x, y: at.y + origin.y, z: at.z + origin.z };
    return [out.x, out.y, out.z].every(Number.isFinite) ? out : null;
  } catch { return null; }
}

// Plain words: the label is HTML that Storyline's editor wrote.
const plain = (html: unknown) => (typeof html !== 'string' ? '' : new DOMParser().parseFromString(html.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '$&\n'), 'text/html').body.textContent ?? '').trim();

export function panoramaPins(shape: Element, id: () => string): { pins: Pin[]; jumps: PinJump[]; other: boolean; hotspots: number; color?: string; textColor?: string } {
  const pins: Pin[] = [], jumps: PinJump[] = [];
  let other = false, hotspots = 0;
  let color: string | undefined, textColor: string | undefined;
  const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined);
  const markers = kidsOf(kidOf(kidOf(shape, 'backingSlide'), 'shapeLst'), 'threeSixtyDegMediaMarker')
    .sort((a, b) => Number(a.getAttribute('navigationOrder') ?? 0) - Number(b.getAttribute('navigationOrder') ?? 0));
  for (const el of markers) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let data: any;
    try { data = JSON.parse(el.getAttribute('markerDataJson') ?? ''); } catch { other = true; continue; }
    const props = data?.props ?? {}, panel = props.panel ?? {};
    const at = (props.type === 'hotspot' && typeof props.hotspotData === 'string' && hotspotCenter(props.hotspotData)) || { x: Number(data?.xPos) || 0, y: Number(data?.yPos) || 0, z: Number(data?.zPos) || 0 };
    if (props.type === 'hotspot') hotspots += 1;
    // Midline's pins share one color: the first marker's.
    color ??= hex(props.bgColor);
    textColor ??= hex(props.fgColor);
    const pin: Pin = { id: id(), ...sphereToView(at), title: plain(panel.title?.innerHTML), body: plain(panel.body?.innerHTML) };
    if (panel.media && Object.values(panel.media).some(Boolean)) other = true;
    for (const trig of kidsOf(kidOf(el, 'trigLst'), 'trig')) {
      const t = kidOf(trig, 'data');
      const kind = t?.getAttribute('actSubType'), g = kidOf(t, 'slide')?.getAttribute('jumpG') ?? '';
      const to = kind === 'next' || kind === 'prev' ? kind : g && !g.startsWith('00000000') ? { g } : null;
      if (t?.getAttribute('event') === 'OnClick' && t.getAttribute('action') === 'jumpToSlide' && to && !jumps.some((j) => j.pin === pin)) jumps.push({ pin, to });
      else other = true;
    }
    pins.push(pin);
  }
  return { pins, jumps, other, hotspots, ...(color ? { color } : {}), ...(textColor ? { textColor } : {}) };
}
