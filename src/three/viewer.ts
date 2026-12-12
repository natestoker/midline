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
import type { EngineViewer, EngineViewerOptions, ModelFormat, ModelLook, ModelView, PosterResult, SurfaceHit, Vec3 } from './engineApi';

const FOV = 35;
// Camera distance that frames a radius-1 sphere, with a little margin.
const BASE_DIST = 1.02 / Math.sin(THREE.MathUtils.degToRad(FOV / 2));
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 3;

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

function placeCamera(cam: THREE.PerspectiveCamera, v: ModelView) {
  const yaw = THREE.MathUtils.degToRad(v.yaw);
  const pitch = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(v.pitch, -85, 85));
  const d = BASE_DIST * THREE.MathUtils.clamp(v.zoom || 1, MIN_ZOOM, MAX_ZOOM);
  cam.position.set(d * Math.cos(pitch) * Math.sin(yaw), d * Math.sin(pitch), d * Math.cos(pitch) * Math.cos(yaw));
  cam.lookAt(0, 0, 0);
}

function viewOf(cam: THREE.PerspectiveCamera): ModelView {
  const p = cam.position;
  const d = p.length();
  return {
    yaw: round1(THREE.MathUtils.radToDeg(Math.atan2(p.x, p.z))),
    pitch: round1(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(p.y / d, -1, 1)))),
    zoom: Math.round((d / BASE_DIST) * 100) / 100
  };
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
    const pins = hotspots.map((hs) => {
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

// Puts points that may float off the model (an AI assistant guessing
// positions) onto its surface. Each point is moved along the line from the
// model's centre through it to the nearest surface on that line; a point
// already on the surface stays put, so pins in hollows (an ear canal) keep
// their place. A line that meets no surface leaves the point as it is (null).
export function snapToSurface(look: ModelLook, points: Vec3[]): Promise<(Vec3 | null)[]> {
  const job = posterQueue.then(async () => {
    const loaded = cloneLoaded(await loadCached(look.src, look.format, look.color ?? '#b8c4cc'));
    const scene = new THREE.Scene();
    const pivot = normalise(loaded.root);
    scene.add(pivot);
    scene.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const origin = pivot.localToWorld(new THREE.Vector3(0, 0, 0));
    return points.map((pt) => {
      const world = pivot.localToWorld(new THREE.Vector3(...pt));
      const dir = world.clone().sub(origin);
      const len = dir.length();
      if (len < 1e-4) dir.set(0, 0, 1); else dir.normalize();
      // Every surface on the line that faces outward, looking in from far
      // away on both sides (faces are hit from the front only).
      const ds: number[] = [];
      const R = 10;
      ray.set(origin.clone().addScaledVector(dir, R), dir.clone().negate());
      for (const h of ray.intersectObject(pivot, true)) ds.push(R - h.distance);
      ray.set(origin.clone().addScaledVector(dir, -R), dir);
      for (const h of ray.intersectObject(pivot, true)) ds.push(h.distance - R);
      if (!ds.length) return null;
      const best = ds.reduce((a, b) => (Math.abs(b - len) < Math.abs(a - len) ? b : a));
      if (Math.abs(best - len) < 0.01) return pt;
      const local = pivot.worldToLocal(origin.clone().addScaledVector(dir, best));
      return [r3(local.x), r3(local.y), r3(local.z)] as Vec3;
    });
  });
  posterQueue = job.catch(() => undefined);
  return job;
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
    this.setInteraction(opts.allowOrbit ?? true, opts.allowZoom ?? true);
    // Any drag or wheel cancels a running view tween.
    this.controls.addEventListener('start', () => { this.tween = null; });
    placeCamera(this.camera, opts.startView);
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

  setInteraction(orbit: boolean, zoom: boolean) {
    this.controls.enableRotate = orbit;
    this.controls.enableZoom = zoom;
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

  goToView(v: ModelView, animate = true) {
    if (!animate) { this.tween = null; placeCamera(this.camera, v); this.controls.update(); return; }
    this.tween = { from: viewOf(this.camera), to: v, t0: performance.now(), dur: 800 };
  }
  currentView(): ModelView { return viewOf(this.camera); }

  // Turn the camera by a step (keyboard access).
  nudge(dYaw: number, dPitch: number, zoomFactor = 1) {
    const v = viewOf(this.camera);
    if (!this.controls.enableRotate) { dYaw = 0; dPitch = 0; }
    if (!this.controls.enableZoom) zoomFactor = 1;
    this.goToView({ yaw: v.yaw + dYaw, pitch: v.pitch + dPitch, zoom: v.zoom * zoomFactor }, true);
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

  setHotspots(list: { id: string; position: Vec3 }[]) { this.hotspots = list; this.occluded.clear(); }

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
    const cur = viewOf(this.camera);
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
      placeCamera(this.camera, {
        yaw: from.yaw + dy * e,
        pitch: from.pitch + (to.pitch - from.pitch) * e,
        zoom: from.zoom + (to.zoom - from.zoom) * e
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
