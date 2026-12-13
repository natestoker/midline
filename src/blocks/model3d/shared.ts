import type { Model3dProps } from '../../schema/types';
import type { ModelLook } from '../../three/engineApi';

// A hotspot's position is three finite numbers. One without (an AI that
// left it out) is kept in the project but not drawn, so it cannot stop the
// model from showing.
export function hasPosition(h: { position?: unknown }): boolean {
  return Array.isArray(h.position) && h.position.length === 3 && h.position.every((n) => typeof n === 'number' && Number.isFinite(n));
}
export function placedHotspots(p: Model3dProps): Model3dProps['hotspots'] {
  return (p.hotspots ?? []).filter(hasPosition);
}

export function lookOf(p: Model3dProps): ModelLook {
  return { src: p.src, format: p.format, color: p.color, lighting: p.lighting, exposure: p.exposure, background: p.background };
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Live model viewers in the player, by block id, so trigger actions can reach
// them (the Player's effect handler calls controlModel).
export interface ModelController {
  goToView(viewId?: string): void;
  rotate(degrees: number): void;
  play(clip?: string): void;
  pause(): void;
  autoRotate(on: boolean): void;
  reset(): void;
  // The slide clock moved: follow the camera moves on the timeline. jumped =
  // a seek, replay or resume rather than normal play.
  timeline?(t: number, jumped: boolean): void;
}
export const liveModels = new Map<string, ModelController>();

export const MODEL_ACCEPT = '.glb,.gltf,.obj,.stl,.fbx,model/gltf-binary,model/gltf+json';

export function formatFromName(name: string): Model3dProps['format'] {
  const ext = name.split('.').pop()?.toLowerCase();
  return ext === 'glb' || ext === 'gltf' || ext === 'obj' || ext === 'stl' || ext === 'fbx' ? ext : undefined;
}

// Rough size of an embedded model in bytes (base64 is 4/3 of the file).
export function embeddedBytes(src: string): number {
  if (!src.startsWith('data:')) return 0;
  const comma = src.indexOf(',');
  return Math.round(((src.length - comma - 1) * 3) / 4);
}
