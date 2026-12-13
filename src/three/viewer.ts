// The 3D model viewer. This file (and everything it imports from three) is
// built into its own bundle, dist/three-engine.js, by the FORGE_ENTRY=engine
// build. The player never imports it: a published course only carries the
// engine when it contains a 3D model (see publish/packager.ts), so courses
// without one stay the size they were. The editor imports it directly.
//
// Model space: every model is centred on the origin and scaled so its
// bounding sphere has radius 1. Hotspot positions and saved views are stored
// in that space, so they survive resizing the block or swapping the camera.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { isVec3 } from './engineApi';
import type { EngineViewer, EngineViewerOptions, ModelFormat, ModelLook, ModelPart, ModelView, PosterResult, SurfaceHit, SurfaceSpot, Vec3 } from './engineApi';

const FOV = 35;
// Camera distance that frames a radius-1 sphere, with a little margin.
const BASE_DIST = 1.02 / Math.sin(THREE.MathUtils.degToRad(FOV / 2));
// Zoom is the camera's distance as a share of BASE_DIST: 1 frames the whole
// model, smaller is closer. Looking at the centre, the camera stops at 0.45
// (closer would put it inside most models). A view with a focus point (a
// spot on the surface it looks at) can close in much further.
export const MIN_ZOOM = 0.45;
export const MIN_FOCUS_ZOOM = 0.08;
// How far from the model's centre panning may take the focus point (the
// model fits a ball of radius 1).
const PAN_LIMIT = 1.2;
export const MAX_ZOOM = 3;
const hasTarget = (v: { target?: Vec3 }) => Array.isArray(v.target) && v.target.some((n) => Math.abs(n) > 1e-4);
export function clampZoom(v: { zoom: number; target?: Vec3 }): number {
  return THREE.MathUtils.clamp(v.zoom || 1, hasTarget(v) ? MIN_FOCUS_ZOOM : MIN_ZOOM, MAX_ZOOM);
}

// ---------------------------------------------------------------------------
// Loading

interface Loaded { root: THREE.Object3D; clips: THREE.AnimationClip[] }

export function sniffFormat(buf: ArrayBuffer, hint?: string): ModelFormat {
  const h = (hint || '').toLowerCase();
  if (h === 'glb' || h === 'gltf' || h === 'obj' || h === 'stl' || h === 'fbx') return h;
  const head = new Uint8Array(buf, 0, Math.min(64, buf.byteLength));
  const ascii = String.fromCharCode(...head);
  if (ascii.startsWith('glTF')) return 'glb';
  if (ascii.startsWith('Kaydara FBX') || /^\s*; FBX/.test(ascii)) return 'fbx';
  if (/^\s*\{/.test(ascii)) return 'gltf';
  if (/^\s*solid\b/.test(ascii)) return 'stl';
  // Binary STL: 80-byte header, uint32 count, 50 bytes per triangle.
  if (buf.byteLength > 84) {
    const n = new DataView(buf).getUint32(80, true);
    if (84 + n * 50 === buf.byteLength) return 'stl';
  }
  return 'obj';
}

async function srcToBuffer(src: string): Promise<ArrayBuffer> {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`Could not load the model (${res.status})`);
  return res.arrayBuffer();
}

function defaultMaterial(color: string): THREE.Material {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.55, metalness: 0.1 });
}

async function parseModel(buf: ArrayBuffer, format: ModelFormat, color: string): Promise<Loaded> {
  switch (format) {
    case 'glb':
    case 'gltf': {
      const loader = new GLTFLoader();
      const data: ArrayBuffer | string = format === 'gltf' ? new TextDecoder().decode(buf) : buf;
      const gltf = await loader.parseAsync(data, '');
      return { root: gltf.scene, clips: gltf.animations ?? [] };
    }
    case 'fbx': {
      const root = new FBXLoader().parse(buf, '');
      return { root, clips: root.animations ?? [] };
    }
    case 'stl': {
      const geo = new STLLoader().parse(buf);
      geo.computeVertexNormals();
      return { root: new THREE.Mesh(geo, defaultMaterial(color)), clips: [] };
    }
    case 'obj': {
      const root = new OBJLoader().parse(new TextDecoder().decode(buf));
      // OBJ without an .mtl comes in with a flat default material; give it
      // a lit one in the author's colour so lighting presets read.
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = defaultMaterial(color);
      });
      return { root, clips: [] };
    }
  }
}

// Wrap the model in a pivot that centres it and scales it to radius 1.
function normalise(root: THREE.Object3D): THREE.Group {
  const box = new THREE.Box3().setFromObject(root);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const r = sphere.radius > 0 ? sphere.radius : 1;
  const holder = new THREE.Group();
  holder.position.copy(sphere.center).negate();
  holder.add(root);
  const scaler = new THREE.Group();
  scaler.add(holder);
  scaler.scale.setScalar(1 / r);
  const pivot = new THREE.Group();
  pivot.add(scaler);
  return pivot;
}

// Parsed models are cached by source so the editor poster, the properties
// viewer and the preview don't each parse a 20 MB file. Each user clones.
const cache = new Map<string, Promise<Loaded>>();
function loadCached(src: string, format: string | undefined, color: string): Promise<Loaded> {
  const key = `${format ?? ''}|${color}|${src}`;
  let p = cache.get(key);
  if (!p) {
    p = srcToBuffer(src).then((buf) => parseModel(buf, sniffFormat(buf, format), color));
    p.catch(() => cache.delete(key));
    cache.set(key, p);
    // Keep the cache small: models are big.
    if (cache.size > 6) cache.delete(cache.keys().next().value as string);
  }
  return p;
}

function cloneLoaded(l: Loaded): Loaded {
  // SkeletonUtils.clone rebinds skinned meshes to the cloned bones, so every
  // viewer gets its own copy it can move and animate. Clips are shared.
  return { root: skeletonClone(l.root), clips: l.clips };
}

// ---------------------------------------------------------------------------
// Lighting

function applyLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer, look: ModelLook, envTex: THREE.Texture) {
  scene.children.filter((c) => c.userData.midlineLight).forEach((c) => scene.remove(c));
  const add = (l: THREE.Light) => { l.userData.midlineLight = true; scene.add(l); return l; };
  renderer.toneMappingExposure = look.exposure ?? 1;
  scene.background = look.background ? new THREE.Color(look.background) : null;
  switch (look.lighting) {
    case 'soft':
      scene.environment = envTex;
      scene.environmentIntensity = 0.7;
      add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.2));
      break;
    case 'dramatic': {
      scene.environment = envTex;
      scene.environmentIntensity = 0.12;
      const key = add(new THREE.DirectionalLight(0xfff2e0, 3.2));
      key.position.set(3, 4, 2);
      const rim = add(new THREE.DirectionalLight(0x99bbff, 1.6));
      rim.position.set(-3, 1.5, -3);
      add(new THREE.AmbientLight(0xffffff, 0.08));
      break;
    }
    case 'flat':
      scene.environment = null;
      add(new THREE.AmbientLight(0xffffff, 2.4));
      break;
    case 'studio':
    default: {
      scene.environment = envTex;
      scene.environmentIntensity = 1;
      const key = add(new THREE.DirectionalLight(0xffffff, 1.4));
      key.position.set(2, 3, 2.5);
      break;
    }
  }
}

function makeRenderer(canvas?: HTMLCanvasElement, preserve = false): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: preserve });
  r.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral keeps authored colours close to what the artist picked (ACES
  // washes out saturated reds and oranges).
  r.toneMapping = THREE.NeutralToneMapping;
  r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  return r;
}

function envFor(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return tex;
}

// Puts the camera for a view and returns the point it looks at (world).
// toWorld turns the view's focus point (model space) into world space; the
// still renders leave the model unturned, so model space is world space.
function placeCamera(cam: THREE.PerspectiveCamera, v: ModelView, toWorld?: (p: THREE.Vector3) => THREE.Vector3): THREE.Vector3 {
  const yaw = THREE.MathUtils.degToRad(v.yaw);
  const pitch = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(v.pitch, -85, 85));
  const d = BASE_DIST * clampZoom(v);
  const t = hasTarget(v) ? new THREE.Vector3(...v.target!) : new THREE.Vector3();
  if (toWorld && hasTarget(v)) toWorld(t);
  cam.position.set(t.x + d * Math.cos(pitch) * Math.sin(yaw), t.y + d * Math.sin(pitch), t.z + d * Math.cos(pitch) * Math.cos(yaw));
  cam.lookAt(t);
  return t;
}

// The view the camera is at, looking at `target` (world). toLocal turns that
// point back into model space for the saved view.
function viewOf(cam: THREE.PerspectiveCamera, target?: THREE.Vector3, toLocal?: (p: THREE.Vector3) => THREE.Vector3): ModelView {
  const t = target ?? new THREE.Vector3();
  const p = cam.position.clone().sub(t);
  const d = p.length() || 1e-6;
  const view: ModelView = {
    yaw: round1(THREE.MathUtils.radToDeg(Math.atan2(p.x, p.z))),
    pitch: round1(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(p.y / d, -1, 1)))),
    zoom: Math.round((d / BASE_DIST) * 100) / 100
  };
  if (t.lengthSq() > 1e-8) {
    const local = toLocal ? toLocal(t.clone()) : t.clone();
    view.target = [r3(local.x), r3(local.y), r3(local.z)];
  }
  return view;
}
const round1 = (n: number) => Math.round(n * 10) / 10;

// ---------------------------------------------------------------------------
// Posters: one shared renderer draws still images for the editor canvas, so
// a course with many models never runs out of WebGL contexts.

let posterRenderer: THREE.WebGLRenderer | null = null;
let posterEnv: THREE.Texture | null = null;
let posterQueue: Promise<unknown> = Promise.resolve();

export function renderPoster(look: ModelLook, view: ModelView, width: number, height: number, hotspots: { id: string; position: Vec3 }[] = []): Promise<PosterResult> {
  const job = posterQueue.then(async () => {
    const loaded = cloneLoaded(await loadCached(look.src, look.format, look.color ?? '#b8c4cc'));
    if (!posterRenderer) {
      posterRenderer = makeRenderer(undefined, true);
      posterRenderer.setPixelRatio(1);
      posterEnv = envFor(posterRenderer);
    }
    const r = posterRenderer;
    const w = Math.max(16, Math.round(width));
    const h = Math.max(16, Math.round(height));
    r.setSize(w, h, false);
    const scene = new THREE.Scene();
    applyLighting(scene, r, look, posterEnv!);
    const pivot = normalise(loaded.root);
    scene.add(pivot);
    const cam = new THREE.PerspectiveCamera(FOV, w / h, 0.01, 100);
    placeCamera(cam, view);
    r.setClearColor(0x000000, 0);
    r.render(scene, cam);
    const url = r.domElement.toDataURL('image/png');
    scene.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const pins = hotspots.filter((hs) => isVec3(hs.position)).map((hs) => {
      const world = pivot.localToWorld(new THREE.Vector3(...hs.position));
      // Behind the model from this view: something else is hit first.
      const dir = world.clone().sub(cam.position);
      const dist = dir.length();
      ray.set(cam.position, dir.normalize());
      const hit = ray.intersectObject(pivot, true)[0];
      const behind = Boolean(hit && hit.distance < dist - 0.02);
      const p = world.project(cam);
      return { id: hs.id, x: ((p.x + 1) / 2) * 100, y: ((1 - p.y) / 2) * 100, behind };
    });
    return { url, pins };
  });
  posterQueue = job.catch(() => undefined);
  return job;
}

// The point on the model under a spot of a poster (x and y in percent of the
// image), in model space, or null where the spot misses the model. The
// editor uses it to place and move hotspots straight on the slide.
export function pickPoster(look: ModelLook, view: ModelView, width: number, height: number, xPct: number, yPct: number): Promise<Vec3 | null> {
  const job = posterQueue.then(async () => {
    const loaded = cloneLoaded(await loadCached(look.src, look.format, look.color ?? '#b8c4cc'));
    const w = Math.max(16, Math.round(width));
    const h = Math.max(16, Math.round(height));
    const scene = new THREE.Scene();
    const pivot = normalise(loaded.root);
    scene.add(pivot);
    const cam = new THREE.PerspectiveCamera(FOV, w / h, 0.01, 100);
    placeCamera(cam, view);
    scene.updateMatrixWorld(true);
    cam.updateMatrixWorld(); // not in the scene, so not updated with it
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((xPct / 100) * 2 - 1, -((yPct / 100) * 2 - 1)), cam);
    const hit = ray.intersectObject(pivot, true)[0];
    if (!hit) return null;
    const local = pivot.worldToLocal(hit.point.clone());
    return [r3(local.x), r3(local.y), r3(local.z)] as Vec3;
  });
  posterQueue = job.catch(() => undefined);
  return job;
}

// Every triangle of the model in world space (the pivot unturned, so world
// is model space), with a bounding sphere each for a quick reject.
interface TriSoup { tri: Float32Array; ball: Float32Array; count: number }
function triangles(pivot: THREE.Object3D, only?: (m: THREE.Mesh) => boolean): TriSoup {
  const out: number[] = [];
  const v = new THREE.Vector3();
  pivot.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    if (only && !only(m)) return;
    const geo = m.geometry as THREE.BufferGeometry;
    const pos = geo.getAttribute('position');
    if (!pos) return;
    const index = geo.getIndex();
    const n = index ? index.count : pos.count;
    const at = (i: number) => {
      // getVertexPosition follows bones and morphs, as the raycaster does.
      m.getVertexPosition(index ? index.getX(i) : i, v);
      v.applyMatrix4(m.matrixWorld);
      out.push(v.x, v.y, v.z);
    };
    for (let i = 0; i + 2 < n; i += 3) { at(i); at(i + 1); at(i + 2); }
  });
  const tri = new Float32Array(out);
  const count = tri.length / 9;
  const ball = new Float32Array(count * 4);
  for (let t = 0; t < count; t++) {
    const o = t * 9;
    const cx = (tri[o] + tri[o + 3] + tri[o + 6]) / 3;
    const cy = (tri[o + 1] + tri[o + 4] + tri[o + 7]) / 3;
    const cz = (tri[o + 2] + tri[o + 5] + tri[o + 8]) / 3;
    let r = 0;
    for (let k = 0; k < 9; k += 3) r = Math.max(r, Math.hypot(tri[o + k] - cx, tri[o + k + 1] - cy, tri[o + k + 2] - cz));
    ball.set([cx, cy, cz, r], t * 4);
  }
  return { tri, ball, count };
}

// The nearest point of the model's surface to p, and that face's normal.
function nearestOnSurface(soup: TriSoup, p: THREE.Vector3): { point: THREE.Vector3; normal: THREE.Vector3; gap: number } | null {
  const { tri, ball, count } = soup;
  const T = new THREE.Triangle();
  const q = new THREE.Vector3();
  let best = Infinity;
  let bestT = -1;
  const point = new THREE.Vector3();
  for (let t = 0; t < count; t++) {
    const b = t * 4;
    const dc = Math.hypot(p.x - ball[b], p.y - ball[b + 1], p.z - ball[b + 2]) - ball[b + 3];
    if (dc > best) continue;
    const o = t * 9;
    T.a.set(tri[o], tri[o + 1], tri[o + 2]);
    T.b.set(tri[o + 3], tri[o + 4], tri[o + 5]);
    T.c.set(tri[o + 6], tri[o + 7], tri[o + 8]);
    T.closestPointToPoint(p, q);
    const d = q.distanceTo(p);
    if (d < best) { best = d; bestT = t; point.copy(q); }
  }
  if (bestT < 0) return null;
  const o = bestT * 9;
  T.a.set(tri[o], tri[o + 1], tri[o + 2]);
  T.b.set(tri[o + 3], tri[o + 4], tri[o + 5]);
  T.c.set(tri[o + 6], tri[o + 7], tri[o + 8]);
  return { point, normal: T.getNormal(new THREE.Vector3()), gap: best };
}

// A way to look at a surface point from `zoom` away that nothing of the
// model blocks: off the surface, out from the centre, or a blend, tilted
// round if those are hidden. Yaw and pitch as views use them.
function clearAim(pivot: THREE.Object3D, point: THREE.Vector3, normal: THREE.Vector3, zoom: number): { yaw: number; pitch: number } {
  const out = point.lengthSq() > 1e-8 ? point.clone().normalize() : new THREE.Vector3(0, 0, 1);
  const n = normal.lengthSq() > 1e-8 ? normal.clone().normalize() : out.clone();
  const blend = out.clone().add(n);
  if (blend.lengthSq() < 1e-6) blend.copy(out);
  blend.normalize();
  const tries = [blend, n, out];
  // Then rings round the blend, 30 and 60 degrees off it.
  const side = new THREE.Vector3(0, 1, 0).cross(blend);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  for (const tilt of [30, 60]) {
    for (let k = 0; k < 8; k++) {
      const d = blend.clone().applyAxisAngle(side, THREE.MathUtils.degToRad(tilt)).applyAxisAngle(blend, (k * Math.PI) / 4);
      tries.push(d);
    }
  }
  const dist = BASE_DIST * THREE.MathUtils.clamp(zoom, MIN_FOCUS_ZOOM, MAX_ZOOM);
  const ray = new THREE.Raycaster();
  const angles = (d: THREE.Vector3) => ({
    yaw: round1(THREE.MathUtils.radToDeg(Math.atan2(d.x, d.z))),
    pitch: round1(THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(d.y, -1, 1))), -80, 80))
  });
  for (const d of tries) {
    if (Math.abs(d.y) > 0.985) continue; // straight up or down: the camera cannot pitch past 85
    const cam = point.clone().addScaledVector(d, dist);
    ray.set(cam, d.clone().negate());
    ray.far = dist - 0.015;
    // Blocked if any face (from either side) lies between the camera and the point.
    let blocked = false;
    pivot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (blocked || !m.isMesh) return;
      const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[];
      const sides = mats.map((x) => x.side);
      mats.forEach((x) => { x.side = THREE.DoubleSide; });
      if (ray.intersectObject(m, false).length) blocked = true;
      mats.forEach((x, i) => { x.side = sides[i]; });
    });
    if (!blocked) return angles(d);
  }
  return angles(blend);
}

// For each point: the nearest point on the model's surface, the normal
// there, how far off the surface the point was (gap, in model units: the
// model fits a ball of radius 1), and a clear camera angle for a close-up
// of that spot at `zoom`. Null when the model has no surface at all.
// parts: for each point, the name of a part of the model (as modelParts
// lists them) whose surface it goes on, instead of the whole model's.
export function surfaceSpots(look: ModelLook, points: Vec3[], zoom = 0.3, parts?: (string | undefined)[]): Promise<(SurfaceSpot | null)[]> {
  const job = posterQueue.then(async () => {
    const loaded = cloneLoaded(await loadCached(look.src, look.format, look.color ?? '#b8c4cc'));
    const scene = new THREE.Scene();
    const pivot = normalise(loaded.root);
    scene.add(pivot);
    scene.updateMatrixWorld(true);
    const whole = triangles(pivot);
    const soups = new Map<string, TriSoup>();
    const soupFor = (part: string | undefined) => {
      if (!part) return whole;
      const key = partKey(part);
      let soup = soups.get(key);
      if (!soup) {
        soup = triangles(pivot, (m) => partKey(partName(m, pivot)) === key);
        soups.set(key, soup);
      }
      return soup.count ? soup : whole;
    };
    return points.map((pt, i) => {
      if (!isVec3(pt)) return null;
      const near = nearestOnSurface(soupFor(parts?.[i]), new THREE.Vector3(...pt));
      if (!near) return null;
      const local = pivot.worldToLocal(near.point.clone());
      return {
        position: [r3(local.x), r3(local.y), r3(local.z)] as Vec3,
        normal: [r3(near.normal.x), r3(near.normal.y), r3(near.normal.z)] as Vec3,
        gap: r3(near.gap),
        aim: clearAim(pivot, near.point, near.normal, zoom)
      };
    });
  });
  posterQueue = job.catch(() => undefined);
  return job;
}

// The part a mesh belongs to: its own name, or the nearest named node
// above it inside the model. Empty when nothing is named.
function partName(o: THREE.Object3D, pivot: THREE.Object3D): string {
  for (let n: THREE.Object3D | null = o; n && n !== pivot; n = n.parent) if (n.name) return n.name;
  return '';
}
// Names compared without case, spaces, underscores or dashes: GLTF loaders
// turn spaces into underscores.
export const partKey = (name: string) => name.toLowerCase().replace(/[\s_.-]+/g, '');

// The named parts of a model (meshes, or the named nodes they sit under),
// for something that cannot see it: where each is (centre of its box), how
// big (half its box's diagonal), and a spot on its own surface facing out
// from the model's centre, which is a good place for a hotspot on it. In
// model space: the model is centred on 0, 0, 0 and fits a ball of radius 1.
// Empty when the model names none of its parts, or only one.
export function modelParts(look: ModelLook): Promise<ModelPart[]> {
  const job = posterQueue.then(async () => {
    const loaded = cloneLoaded(await loadCached(look.src, look.format, look.color ?? '#b8c4cc'));
    const scene = new THREE.Scene();
    const pivot = normalise(loaded.root);
    scene.add(pivot);
    scene.updateMatrixWorld(true);
    const boxes = new Map<string, { name: string; box: THREE.Box3 }>();
    pivot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      const name = partName(m, pivot);
      if (!name) return;
      const key = partKey(name);
      const box = new THREE.Box3().setFromObject(m);
      if (box.isEmpty()) return;
      const had = boxes.get(key);
      if (had) had.box.union(box);
      else boxes.set(key, { name, box });
    });
    if (boxes.size < 2) return [];
    const out: ModelPart[] = [];
    for (const [key, { name, box }] of boxes) {
      const centre = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3()).length() / 2;
      const soup = triangles(pivot, (m) => partKey(partName(m, pivot)) === key);
      const out1 = centre.lengthSq() > 1e-6 ? centre.clone().normalize() : new THREE.Vector3(0, 0, 1);
      const near = nearestOnSurface(soup, centre.clone().addScaledVector(out1, size + 0.5));
      const spot = pivot.worldToLocal((near ? near.point : centre).clone());
      const c = pivot.worldToLocal(centre.clone());
      out.push({ name, centre: [r3(c.x), r3(c.y), r3(c.z)], size: r3(size), spot: [r3(spot.x), r3(spot.y), r3(spot.z)] });
    }
    // Biggest first: the parts an author is likeliest to mean.
    return out.sort((a, b) => b.size - a.size);
  });
  posterQueue = job.catch(() => undefined);
  return job;
}

// Puts points that may float off the model (an AI assistant guessing
// positions) onto its surface: each moves to the nearest point of the
// surface. A point already on the surface stays put, so pins in hollows
// (an ear canal) keep their place. Null where the model has no surface.
export async function snapToSurface(look: ModelLook, points: Vec3[]): Promise<(Vec3 | null)[]> {
  const spots = await surfaceSpots(look, points);
  return spots.map((s, i) => (s ? (s.gap < 0.005 ? points[i] : s.position) : null));
}

// ---------------------------------------------------------------------------
// The live viewer

export class Viewer implements EngineViewer {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
  private controls: OrbitControls;
  private env: THREE.Texture;
  private pivot: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private clips: THREE.AnimationClip[] = [];
  private action: THREE.AnimationAction | null = null;
  private clock = new THREE.Timer();
  private resizeObs: ResizeObserver;
  private visObs: IntersectionObserver | null = null;
  private onScreen = true;
  private disposed = false;
  private tween: { from: ModelView; to: ModelView; t0: number; dur: number } | null = null;
  private spin: { from: number; to: number; t0: number; dur: number } | null = null;
  private hotspots: { id: string; position: Vec3 }[] = [];
  private raycaster = new THREE.Raycaster();
  private frame = 0;
  private occluded = new Map<string, boolean>();
  private canvas: HTMLCanvasElement;
  private opts: EngineViewerOptions;
  private look: ModelLook;
  private marker: THREE.Group | null = null;

  constructor(container: HTMLElement, look: ModelLook, opts: EngineViewerOptions) {
    this.opts = opts;
    this.look = look;
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;outline:none;touch-action:none';
    this.canvas.setAttribute('aria-hidden', 'true');
    container.prepend(this.canvas);
    this.renderer = makeRenderer(this.canvas);
    this.env = envFor(this.renderer);
    applyLighting(this.scene, this.renderer, look, this.env);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.enablePan = false;
    this.controls.minDistance = BASE_DIST * MIN_ZOOM;
    this.controls.maxDistance = BASE_DIST * MAX_ZOOM;
    this.controls.screenSpacePanning = true;
    this.setInteraction(opts.allowOrbit ?? true, opts.allowZoom ?? true, opts.allowPan ?? false);
    // Panning slides the focus point; keep it near the model so it can't be
    // lost off the side, and let the camera come close round it.
    this.controls.addEventListener('change', () => this.keepNear());
    // Any drag or wheel cancels a running view tween.
    this.controls.addEventListener('start', () => { this.tween = null; });
    this.place(opts.startView);
    this.controls.update();

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    if ('IntersectionObserver' in window) {
      this.visObs = new IntersectionObserver((entries) => { this.onScreen = entries.some((e) => e.isIntersecting); });
      this.visObs.observe(container);
    }
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  async load(): Promise<{ clips: string[] }> {
    const loaded = cloneLoaded(await loadCached(this.look.src, this.look.format, this.look.color ?? '#b8c4cc'));
    if (this.disposed) return { clips: [] };
    this.pivot = normalise(loaded.root);
    this.scene.add(this.pivot);
    this.clips = loaded.clips;
    if (this.clips.length) this.mixer = new THREE.AnimationMixer(loaded.root);
    return { clips: this.clips.map((c, i) => c.name || `Animation ${i + 1}`) };
  }

  setLook(look: ModelLook) {
    this.look = look;
    applyLighting(this.scene, this.renderer, look, this.env);
  }

  setInteraction(orbit: boolean, zoom: boolean, pan = this.controls.enablePan) {
    this.controls.enableRotate = orbit;
    this.controls.enableZoom = zoom;
    this.controls.enablePan = pan;
  }

  private keepNear() {
    const t = this.controls.target;
    const len = t.length();
    if (len > PAN_LIMIT) {
      const back = t.clone().multiplyScalar(PAN_LIMIT / len - 1);
      t.add(back);
      this.camera.position.add(back);
    }
    if (len > 0.001) this.controls.minDistance = BASE_DIST * MIN_FOCUS_ZOOM;
  }

  pan(dx: number, dy: number) {
    if (!this.controls.enablePan) return;
    this.tween = null;
    const dist = this.camera.position.distanceTo(this.controls.target);
    const h = 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const w = h * this.camera.aspect;
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
    const move = right.multiplyScalar(-dx * w).add(up.multiplyScalar(-dy * h));
    this.controls.target.add(move);
    this.camera.position.add(move);
    this.keepNear();
    this.controls.update();
  }

  setAutoRotate(on: boolean, degPerSec = 20) {
    this.controls.autoRotate = on;
    // OrbitControls: speed 1 = one turn per 60 s = 6 deg/s.
    this.controls.autoRotateSpeed = degPerSec / 6;
  }
  get autoRotating() { return this.controls.autoRotate; }

  playAnimation(name?: string, loop = true) {
    if (!this.mixer || !this.clips.length) return;
    const clip = (name && this.clips.find((c, i) => (c.name || `Animation ${i + 1}`) === name)) || this.clips[0];
    const next = this.mixer.clipAction(clip);
    if (this.action && this.action !== next) this.action.stop();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    if (!next.isRunning() && (next.time >= clip.duration || !loop)) next.reset();
    next.paused = false;
    next.play();
    this.action = next;
  }
  pauseAnimation() { if (this.action) this.action.paused = true; }
  get animating() { return Boolean(this.action && this.action.isRunning() && !this.action.paused); }

  // ms: how long the turn takes (a timeline camera move keeps its own length).
  goToView(v: ModelView, animate = true, ms = 800) {
    if (!animate || ms <= 0) { this.tween = null; this.place(v); this.controls.update(); return; }
    this.tween = { from: this.currentView(), to: v, t0: performance.now(), dur: ms };
  }
  currentView(): ModelView { return viewOf(this.camera, this.controls.target, this.toLocal); }

  // Model space (where views and hotspots live) to world and back. The
  // pivot only turns (trigger "rotate"); before the model loads they match.
  private toWorld = (p: THREE.Vector3) => (this.pivot ? this.pivot.localToWorld(p) : p);
  private toLocal = (p: THREE.Vector3) => (this.pivot ? this.pivot.worldToLocal(p) : p);

  // Puts the camera at a view: it orbits and zooms round the view's focus
  // point, or the model's centre when it has none.
  private place(v: ModelView) {
    const t = placeCamera(this.camera, v, this.toWorld);
    this.controls.target.copy(t);
    this.controls.minDistance = BASE_DIST * (hasTarget(v) ? MIN_FOCUS_ZOOM : MIN_ZOOM);
  }

  // Turn the camera by a step (keyboard access).
  nudge(dYaw: number, dPitch: number, zoomFactor = 1) {
    const v = this.currentView();
    if (!this.controls.enableRotate) { dYaw = 0; dPitch = 0; }
    if (!this.controls.enableZoom) zoomFactor = 1;
    this.goToView({ ...v, yaw: v.yaw + dYaw, pitch: v.pitch + dPitch, zoom: v.zoom * zoomFactor }, true);
    this.tween!.dur = 220;
  }

  // Turn the model itself (trigger "rotate"), relative, in degrees.
  rotateModel(deg: number, animate = true) {
    if (!this.pivot) return;
    const from = this.pivot.rotation.y;
    const to = from + THREE.MathUtils.degToRad(deg);
    if (!animate) { this.pivot.rotation.y = to; return; }
    this.spin = { from, to, t0: performance.now(), dur: 700 };
  }
  resetModel() { if (this.pivot) { this.spin = null; this.pivot.rotation.set(0, 0, 0); } }

  setHotspots(list: { id: string; position: Vec3 }[]) { this.hotspots = list.filter((h) => isVec3(h.position)); this.occluded.clear(); }

  // Point on the model under a client position, in model space, or null.
  pick(clientX: number, clientY: number): Vec3 | null {
    return this.pickSurface(clientX, clientY)?.position ?? null;
  }

  // Like pick, plus the surface normal there (model space, unit length), so
  // the editor can draw a marker lying flat on the surface.
  pickSurface(clientX: number, clientY: number): SurfaceHit | null {
    if (!this.pivot) return null;
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObject(this.pivot, true).find((h) => !this.isMarker(h.object));
    if (!hit) return null;
    const local = this.pivot.worldToLocal(hit.point.clone());
    let normal: THREE.Vector3;
    if (hit.face) {
      normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    } else {
      normal = this.camera.position.clone().sub(hit.point);
    }
    // World direction into pivot space (the pivot only turns, never scales).
    const inv = this.pivot.getWorldQuaternion(new THREE.Quaternion()).invert();
    normal.applyQuaternion(inv).normalize();
    // A face seen from behind (open meshes) still gets a marker facing us.
    const toCam = this.pivot.worldToLocal(this.camera.position.clone()).sub(local);
    if (normal.dot(toCam) < 0) normal.negate();
    return { position: [r3(local.x), r3(local.y), r3(local.z)], normal: [r3(normal.x), r3(normal.y), r3(normal.z)] };
  }

  // The editor's placing marker: a ring lying on the surface, or null to hide.
  setMarker(hit: SurfaceHit | null, kind: 'hover' | 'active' = 'hover') {
    if (!this.pivot) return;
    if (!hit) { if (this.marker) this.marker.visible = false; return; }
    if (!this.marker) this.marker = makeMarker();
    if (this.marker.parent !== this.pivot) this.pivot.add(this.marker);
    this.marker.visible = true;
    this.marker.position.set(...hit.position);
    this.marker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...hit.normal));
    const color = kind === 'active' ? 0xffb020 : 0x2f80ed;
    this.marker.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (m && 'color' in m) m.color.setHex(color);
    });
  }

  // Turn the camera so it looks straight at a point on the model, keeping
  // the zoom. Used by the hotspot editor's "Turn to it".
  focusOn(position: Vec3, animate = true) {
    if (!this.pivot) return;
    const world = this.pivot.localToWorld(new THREE.Vector3(...position));
    if (world.lengthSq() < 1e-6) return;
    world.normalize();
    const cur = this.currentView();
    const target: ModelView = {
      yaw: round1(THREE.MathUtils.radToDeg(Math.atan2(world.x, world.z))),
      pitch: round1(THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.asin(world.y)), -80, 80)),
      zoom: cur.zoom
    };
    this.goToView(target, animate);
  }

  private isMarker(o: THREE.Object3D): boolean {
    for (let n: THREE.Object3D | null = o; n; n = n.parent) if (n === this.marker) return true;
    return false;
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObs.disconnect();
    this.visObs?.disconnect();
    this.controls.dispose();
    this.mixer?.stopAllAction();
    this.renderer.dispose();
    this.env.dispose();
    this.canvas.remove();
  }

  private resize() {
    const el = this.canvas.parentElement;
    if (!el) return;
    const w = el.clientWidth || 1;
    const h = el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private tick() {
    this.clock.update();
    const dt = Math.min(0.1, this.clock.getDelta());
    if (!this.onScreen) return;
    const now = performance.now();
    if (this.tween) {
      const k = Math.min(1, (now - this.tween.t0) / this.tween.dur);
      const e = 1 - Math.pow(1 - k, 3);
      const { from, to } = this.tween;
      const dy = ((to.yaw - from.yaw) % 360 + 540) % 360 - 180; // shortest way round
      const a = from.target ?? [0, 0, 0];
      const b = to.target ?? [0, 0, 0];
      const target: Vec3 = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e];
      this.place({
        yaw: from.yaw + dy * e,
        pitch: from.pitch + (to.pitch - from.pitch) * e,
        zoom: from.zoom + (to.zoom - from.zoom) * e,
        target
      });
      if (k >= 1) this.tween = null;
    }
    if (this.spin && this.pivot) {
      const k = Math.min(1, (now - this.spin.t0) / this.spin.dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.pivot.rotation.y = this.spin.from + (this.spin.to - this.spin.from) * e;
      if (k >= 1) this.spin = null;
    }
    this.controls.update(dt);
    this.mixer?.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.placeHotspots();
    this.opts.onFrame?.();
  }

  // Move the HTML hotspot buttons to their projected positions. Occlusion
  // (is the point behind the model?) is a raycast, done every few frames.
  private placeHotspots() {
    const layer = this.opts.hotspotLayer;
    if (!layer || !this.pivot || !this.hotspots.length) return;
    this.frame++;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const check = this.frame % 6 === 0;
    for (const hs of this.hotspots) {
      const el = layer.querySelector<HTMLElement>(`[data-hotspot-id="${hs.id}"]`);
      if (!el) continue;
      const world = this.pivot.localToWorld(new THREE.Vector3(...hs.position));
      if (check) {
        const dir = world.clone().sub(this.camera.position);
        const dist = dir.length();
        this.raycaster.set(this.camera.position, dir.normalize());
        const hit = this.raycaster.intersectObject(this.pivot, true)[0];
        this.occluded.set(hs.id, Boolean(hit && hit.distance < dist - 0.03));
      }
      const p = world.project(this.camera);
      const off = p.z > 1;
      el.style.left = `${((p.x + 1) / 2) * w}px`;
      el.style.top = `${((1 - p.y) / 2) * h}px`;
      el.style.display = off ? 'none' : '';
      el.classList.toggle('behind', this.occluded.get(hs.id) === true);
    }
  }
}
const r3 = (n: number) => Math.round(n * 1000) / 1000;

// A flat ring with a dot in the middle, drawn on top of the model so it is
// never hidden by the surface it lies on. Sized in model space (radius 1).
function makeMarker(): THREE.Group {
  const g = new THREE.Group();
  const mat = () => new THREE.MeshBasicMaterial({ color: 0x2f80ed, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.05, 40), mat());
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.012, 20), mat());
  // A short stick out of the surface shows which way it faces.
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 8), mat());
  stick.rotation.x = Math.PI / 2;
  stick.position.z = 0.04;
  for (const m of [ring, dot, stick]) { m.renderOrder = 999; m.raycast = () => {}; g.add(m); }
  g.visible = false;
  return g;
}
