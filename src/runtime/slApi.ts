import { gsap } from 'gsap';
import type { Action, Block, BlockState, Slide, VariableValue } from '../schema/types';
import type { Runtime } from '../engine/runtime';
import { builtInDef } from '../engine/builtins';
import { sceneGroups } from '../engine/scenes';

// Storyline 360's JavaScript API, for Execute JavaScript and code blocks, so
// scripts written for (or imported from) Storyline run in Midline as they
// are. Names and units follow Articulate's "Advanced JavaScript API" page:
// object('id') with x, y, scale, rotation, opacity (0-100), depth, state,
// style and pointer handlers; getVar / setVar; pointerX / pointerY; layer,
// slide, scene and timeline functions; update() and key handlers. The legacy
// GetPlayer().GetVar / SetVar works too.
//
// Everything a script sets up on a slide (update loops, key handlers) stops
// when the learner leaves that slide, as in Storyline.

export interface SlHost {
  runtime: Runtime;
  // The scaled stage element that holds the slide's blocks.
  stage: () => HTMLElement | null;
  // The block whose trigger ran the script, for triggerObject.
  sourceBlockId?: string;
}

interface Shared {
  pointer: { x: number; y: number };
  held: Record<string, boolean>;
  keys: { down?: { slide: string; fn: (e: KeyboardEvent) => void }; up?: { slide: string; fn: (e: KeyboardEvent) => void } };
}

// Per runtime: the pointer, held keys and the slide's key handlers, with one
// set of document listeners.
const shared = new WeakMap<Runtime, Shared>();
function sharedFor(host: SlHost): Shared {
  let s = shared.get(host.runtime);
  if (s) return s;
  const made: Shared = { pointer: { x: 0, y: 0 }, held: {}, keys: {} };
  s = made;
  shared.set(host.runtime, made);
  const here = () => host.runtime.currentSlide().id;
  document.addEventListener('pointermove', (e) => {
    const st = host.stage();
    if (!st) return;
    const r = st.getBoundingClientRect();
    const slide = host.runtime.currentSlide();
    const k = r.width / (slide.width || 1) || 1;
    made.pointer = { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  }, { passive: true });
  document.addEventListener('keydown', (e) => {
    made.held[e.key] = true;
    const h = made.keys.down;
    if (h && h.slide === here()) h.fn(e); else if (h) made.keys.down = undefined;
  });
  document.addEventListener('keyup', (e) => {
    made.held[e.key] = false;
    const h = made.keys.up;
    if (h && h.slide === here()) h.fn(e); else if (h) made.keys.up = undefined;
  });
  window.addEventListener('blur', () => { made.held = {}; });
  return made;
}

const walk = (blocks: Block[]): Block[] => blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));

const BUILT_IN_STATES: BlockState[] = ['normal', 'hover', 'down', 'selected', 'visited', 'disabled', 'hidden'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// One handler per event per object: the last one set wins.
const handlers = new WeakMap<Element, Map<string, EventListener>>();
function on(el: Element, type: string, fn: (e: Event) => void): void {
  let m = handlers.get(el);
  if (!m) { m = new Map(); handlers.set(el, m); }
  const old = m.get(type);
  if (old) el.removeEventListener(type, old);
  const wrapped: EventListener = (e) => { try { fn(e); } catch (err) { console.error('Midline object handler error', err); } };
  m.set(type, wrapped);
  el.addEventListener(type, wrapped);
  // Player blocks ignore the pointer unless something listens; this does now.
  const h = el as HTMLElement;
  h.style.pointerEvents = 'auto';
  if (type === 'click') {
    h.style.cursor = 'pointer';
    // Keyboard users can press it too.
    if (!h.hasAttribute('role')) { h.setAttribute('role', 'button'); h.tabIndex = 0; }
    h.removeAttribute('aria-hidden');
    if (!m.has('keydown')) {
      const key: EventListener = (e) => {
        const k = (e as KeyboardEvent).key;
        if (k === 'Enter' || k === ' ') { e.preventDefault(); h.click(); }
      };
      m.set('keydown', key);
      el.addEventListener('keydown', key);
    }
  }
}

export function createSlApi(host: SlHost): Record<string, unknown> {
  const { runtime } = host;
  const s = sharedFor(host);
  const slide = (): Slide => runtime.currentSlide();
  const startSlide = slide().id;
  const act = (a: Action) => runtime.runAction(a);

  const findBlock = (key: string): Block | undefined => {
    const all = slide().layers.flatMap((l) => walk(l.blocks));
    return all.find((b) => b.id === key) ?? all.find((b) => b.storyId === key) ?? all.find((b) => b.name === key);
  };
  const elementOf = (id: string): HTMLElement | null => {
    const root = host.stage() ?? document;
    return root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`) ?? document.getElementById(`b-${id}`);
  };

  function object(key: string) {
    const b = findBlock(String(key));
    if (!b) { console.warn(`object('${key}'): no object with that id or name on this slide`); return undefined; }
    const el = () => elementOf(b.id);
    // Script moves go on the FX layer, the element GSAP already owns, so
    // they add to the block's own place instead of fighting React's styles.
    const fx = () => { const e = el(); return (e?.querySelector<HTMLElement>('.block-fx') ?? e) || null; };
    const get = (prop: string, fallback: number) => { const f = fx(); return f ? Number(gsap.getProperty(f, prop)) : fallback; };
    const set = (vars: gsap.TweenVars) => { const f = fx(); if (f) gsap.set(f, vars); };
    const base = { x: b.x, y: b.y, rotation: b.rotation ?? 0 };
    const api = {
      id: b.id,
      name: b.name ?? b.id,
      get x() { return base.x + get('x', 0); },
      set x(v: number) { set({ x: Number(v) - base.x }); },
      get y() { return base.y + get('y', 0); },
      set y(v: number) { set({ y: Number(v) - base.y }); },
      get rotation() { return base.rotation + get('rotation', 0); },
      set rotation(v: number) { set({ rotation: Number(v) - base.rotation }); },
      get scaleX() { return get('scaleX', 1) * 100; },
      set scaleX(v: number) { set({ scaleX: Number(v) / 100 }); },
      get scaleY() { return get('scaleY', 1) * 100; },
      set scaleY(v: number) { set({ scaleY: Number(v) / 100 }); },
      get scale() { return get('scaleX', 1) * 100; },
      set scale(v: number) { set({ scaleX: Number(v) / 100, scaleY: Number(v) / 100 }); },
      get opacity() { return get('opacity', 1) * 100; },
      set opacity(v: number) { set({ opacity: Math.max(0, Math.min(100, Number(v))) / 100 }); },
      get depth() { return Number(el()?.style.zIndex || 0); },
      set depth(v: number) { const e = el(); if (e) e.style.zIndex = String(Math.round(Number(v))); },
      get width() { return b.w * get('scaleX', 1); },
      get height() { return b.h * get('scaleY', 1); },
      get state() {
        const st = runtime.getBlockState(b.id);
        return st.startsWith('custom:') ? st.slice(7) : cap(st);
      },
      set state(v: string) {
        const want = String(v);
        const builtIn = BUILT_IN_STATES.find((x) => x === want.toLowerCase());
        const custom = Object.keys(b.customStates ?? {}).find((n) => n.toLowerCase() === want.toLowerCase());
        if (custom) runtime.setBlockState(b.id, `custom:${custom}` as BlockState);
        else if (builtIn) runtime.setBlockState(b.id, builtIn);
        else console.warn(`object('${key}').state: no state named "${want}"`);
      },
      get style() { return fx()?.style ?? ({} as CSSStyleDeclaration); },
      click(fn: (e: Event) => void) { const e = el(); if (e) { on(e, 'click', fn); if (!e.getAttribute('aria-label')) e.setAttribute('aria-label', b.name ?? 'Button'); } },
      pointerup(fn: (e: Event) => void) { api.click(fn); },
      pointerdown(fn: (e: Event) => void) { const e = el(); if (e) on(e, 'pointerdown', fn); },
      pointerover(fn: (e: Event) => void) { const e = el(); if (e) on(e, 'pointerenter', fn); },
      pointerout(fn: (e: Event) => void) { const e = el(); if (e) on(e, 'pointerleave', fn); },
      animate(keyframes: Keyframe[] | PropertyIndexedKeyframes, options?: number | KeyframeAnimationOptions) {
        return fx()?.animate(keyframes, options);
      }
    };
    return api;
  }

  const variableValue = (name: string): VariableValue | undefined => {
    const v = runtime.project.variables.find((x) => x.name === name);
    if (v) return runtime.variableById(v.id);
    if (builtInDef(name)) return runtime.builtInValue(name);
    return undefined;
  };
  const getVar = (name: string) => variableValue(String(name));
  const setVar = (name: string, value: VariableValue) => {
    const n = String(name);
    if (builtInDef(n)) { console.warn(`setVar: ${n} is read-only`); return; }
    if (!runtime.project.variables.some((x) => x.name === n)) { console.warn(`setVar: no variable named "${n}"`); return; }
    runtime.setVariableByName(n, value);
  };
  const player = { GetVar: getVar, SetVar: setVar };

  const layerByKey = (key: string | number) => {
    const sl = slide();
    const others = sl.layers.slice(1);
    if (typeof key === 'number') return others[key - 1];
    return sl.layers.find((l) => l.name === key);
  };
  const slideByKey = (key: string | number) => {
    const k = String(key);
    const m = /^(\d+)\.(\d+)$/.exec(k);
    if (m) return sceneGroups(runtime.project)[Number(m[1]) - 1]?.slides[Number(m[2]) - 1];
    return runtime.project.slides.find((x) => x.name === k);
  };

  // Each update() loop runs once a frame until the learner leaves the slide.
  const update = (fn: (dt: number) => void) => {
    let last = performance.now();
    const tick = (now: number) => {
      if (slide().id !== startSlide) return;
      try { fn(now - last); } catch (err) { console.error('Midline update() error', err); return; }
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  const src = host.sourceBlockId ? object(host.sourceBlockId) : undefined;
  const triggerObject = src ?? { id: slide().id, kind: 'slide' };

  const api: Record<string, unknown> = {
    object, triggerObject, player,
    GetPlayer: () => player,
    getVar, setVar,
    pointerX: () => s.pointer.x,
    pointerY: () => s.pointer.y,
    hidePointer: () => { const st = host.stage(); if (st) st.style.cursor = 'none'; },
    showPointer: () => { const st = host.stage(); if (st) st.style.cursor = ''; },
    slideWidth: () => slide().width,
    slideHeight: () => slide().height,
    keydown: (fn: (e: KeyboardEvent) => void) => { s.keys.down = { slide: startSlide, fn }; },
    keyup: (fn: (e: KeyboardEvent) => void) => { s.keys.up = { slide: startSlide, fn }; },
    getKeyDown: () => ({ ...s.held }),
    update,
    // Midline plays the animation; it does not follow the seekbar yet.
    addToTimeline: <T>(animation: T) => animation,
    jumpToSlide: (key: string | number) => { const t = slideByKey(key); if (t) act({ type: 'goToSlide', slideId: t.id }); else console.warn(`jumpToSlide: no slide "${key}"`); },
    jumpToScene: (key: string | number) => {
      const groups = sceneGroups(runtime.project);
      const g = typeof key === 'number' ? groups[key - 1] : groups.find((x) => x.scene?.name === key);
      const first = g?.slides[0];
      if (first) act({ type: 'goToSlide', slideId: first.id }); else console.warn(`jumpToScene: no scene "${key}"`);
    },
    jumpToNextSlide: () => act({ type: 'nextSlide' }),
    jumpToPreviousSlide: () => act({ type: 'prevSlide' }),
    showLayer: (key: string | number) => { const l = layerByKey(key); if (l) act({ type: 'showLayer', layerId: l.id }); else console.warn(`showLayer: no layer "${key}"`); },
    hideLayer: (key: string | number) => { const l = layerByKey(key); if (l) act({ type: 'hideLayer', layerId: l.id }); else console.warn(`hideLayer: no layer "${key}"`); },
    pauseTimeline: () => act({ type: 'pauseTimeline' }),
    resumeTimeline: () => act({ type: 'resumeTimeline' }),
    replayTimeline: () => act({ type: 'restartTimeline' }),
    seekTimeline: (seconds: number) => act({ type: 'seekTimeline', seconds: Number(seconds) || 0 })
  };
  return api;
}
