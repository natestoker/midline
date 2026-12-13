// The contract between the 3D engine bundle (three.js plus viewer.ts) and
// the code that uses it. Type-only, so importing it never pulls three into
// the player bundle. The engine installs itself on window.__midlineThree.

export type ModelFormat = 'glb' | 'gltf' | 'obj' | 'stl' | 'fbx';
export type ModelLighting = 'studio' | 'soft' | 'dramatic' | 'flat';
export type Vec3 = [number, number, number];

// A camera position around the model: degrees of turn and tilt, and a zoom.
// Zoom is the camera's distance: 1 frames the whole model, 0.5 is twice as
// close, 2 twice as far (0.45 to 3 round the centre). target is a point the
// camera looks at and turns round (model space); with one, zoom can go down
// to 0.08 for a close-up of that part. Absent = the model's centre.
export interface ModelView { yaw: number; pitch: number; zoom: number; target?: Vec3 }

// A point on the model's surface and the way the surface faces there.
export interface SurfaceHit { position: Vec3; normal: Vec3 }

export interface ModelLook {
  src: string;
  format?: ModelFormat;
  color?: string;       // material colour for OBJ / STL, which carry none
  lighting: ModelLighting;
  exposure?: number;
  background?: string;  // absent = transparent
}

export interface EngineViewerOptions {
  startView: ModelView;
  allowOrbit?: boolean;
  allowZoom?: boolean;
  // Slide the model side to side and up and down (right-drag, Shift-drag,
  // two fingers, or pan()). Absent = off.
  allowPan?: boolean;
  hotspotLayer?: HTMLElement; // children with data-hotspot-id are positioned
  onFrame?: () => void;
}

export interface EngineViewer {
  load(): Promise<{ clips: string[] }>;
  setLook(look: ModelLook): void;
  setInteraction(orbit: boolean, zoom: boolean, pan?: boolean): void;
  // Slide the view by a step across the screen (keyboard access): dx right,
  // dy up, in parts of the view's width. Does nothing when panning is off.
  pan?(dx: number, dy: number): void;
  setAutoRotate(on: boolean, degPerSec?: number): void;
  readonly autoRotating: boolean;
  playAnimation(name?: string, loop?: boolean): void;
  pauseAnimation(): void;
  readonly animating: boolean;
  goToView(v: ModelView, animate?: boolean): void;
  currentView(): ModelView;
  nudge(dYaw: number, dPitch: number, zoomFactor?: number): void;
  rotateModel(deg: number, animate?: boolean): void;
  resetModel(): void;
  setHotspots(list: { id: string; position: Vec3 }[]): void;
  pick(clientX: number, clientY: number): Vec3 | null;
  pickSurface(clientX: number, clientY: number): SurfaceHit | null;
  setMarker(hit: SurfaceHit | null, kind?: 'hover' | 'active'): void;
  focusOn(position: Vec3, animate?: boolean): void;
  dispose(): void;
}

// behind: the model hides the hotspot from this view.
export interface PosterResult { url: string; pins: { id: string; x: number; y: number; behind?: boolean }[] }

export interface MidlineThreeEngine {
  version: string;
  createViewer(container: HTMLElement, look: ModelLook, opts: EngineViewerOptions): EngineViewer;
  // A still image of the model (the editor canvas), plus where each hotspot
  // lands on it in percent of the image.
  renderPoster(look: ModelLook, view: ModelView, width: number, height: number, hotspots?: { id: string; position: Vec3 }[]): Promise<PosterResult>;
  // The point on the model under a spot of that still (percent of its width
  // and height), in model space; null where the spot misses the model.
  // Optional: an older engine bundle may not have it.
  pickPoster?(look: ModelLook, view: ModelView, width: number, height: number, xPct: number, yPct: number): Promise<Vec3 | null>;
  snapToSurface?(look: ModelLook, points: Vec3[]): Promise<(Vec3 | null)[]>;
  // The nearest surface point to each point, how far off it the point was,
  // and a clear camera angle for a close-up there. Optional, like pickPoster.
  // parts: per point, a part name (from modelParts) whose surface it goes on.
  surfaceSpots?(look: ModelLook, points: Vec3[], zoom?: number, parts?: (string | undefined)[]): Promise<(SurfaceSpot | null)[]>;
  // The model's named parts, biggest first. Optional, like pickPoster.
  modelParts?(look: ModelLook): Promise<ModelPart[]>;
}

// A named part of a model, in model space: the centre of its box, half its
// box's diagonal, and a spot on its own surface facing out from the model.
export interface ModelPart { name: string; centre: Vec3; size: number; spot: Vec3 }

// gap: how far the point was from the surface, in model units (the model
// fits a ball of radius 1). aim: yaw and pitch that see the spot unblocked.
export interface SurfaceSpot { position: Vec3; normal: Vec3; gap: number; aim: { yaw: number; pitch: number } }

declare global {
  interface Window { __midlineThree?: MidlineThreeEngine; __midlineEngineSource?: () => Promise<string> }
}

// Three finite numbers. The engine skips hotspots and points that are not.
export function isVec3(p: unknown): p is Vec3 {
  return Array.isArray(p) && p.length === 3 && p.every((n) => typeof n === 'number' && Number.isFinite(n));
}

export function getEngine(): MidlineThreeEngine | null {
  return typeof window !== 'undefined' ? window.__midlineThree ?? null : null;
}

// The engine, waiting for it if needed. A published course carries it
// inline; the standalone player.html next to dist/three-engine.js (the
// editor's handoff page) fetches that file the first time a model shows.
let sibling: Promise<MidlineThreeEngine | null> | null = null;
export function ensureEngine(): Promise<MidlineThreeEngine | null> {
  const now = getEngine();
  if (now) return Promise.resolve(now);
  // A published course carries the engine inline or has no model; it never
  // fetches anything.
  if (typeof document === 'undefined' || window.FORGE_PUBLISH) return Promise.resolve(null);
  sibling ??= new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = new URL('three-engine.js', document.baseURI).href;
    s.onload = () => resolve(getEngine());
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
  return sibling;
}

// Does WebGL work here at all? (Some locked-down LMS browsers turn it off.)
let webgl: boolean | null = null;
export function webglAvailable(): boolean {
  if (webgl !== null) return webgl;
  try {
    const c = document.createElement('canvas');
    webgl = Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    webgl = false;
  }
  return webgl;
}
