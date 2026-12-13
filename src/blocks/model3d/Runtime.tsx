import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Model3dView } from '../../schema/types';
import { useFocusTrap } from '../../shared/useFocusTrap';
import type { RuntimeRendererProps } from '../blockApi';
import type { Model3dProps } from '../../schema/types';
import { model3dDoneVariableName } from '../../schema/factory';
import { ensureEngine, webglAvailable, type EngineViewer } from '../../three/engineApi';
import { liveModels, lookOf, placedHotspots, prefersReducedMotion, type ModelController } from './shared';
import { CameraFollower } from './cameraTrack';
import { pinClass, pinVars, placeBeside, viewedMarks, viewedText } from './pinLook';
import { ViewCube } from './ViewCube';
import { PinFace } from './PinFace';

// A live, turnable model. Keyboard: arrows turn, + and - zoom, Home goes back
// to the start view. Hotspots are real buttons laid over the canvas, so they
// are in the tab order and read by screen readers. Opening every hotspot once
// sets m3d_{blockId}_done.
//
// With allowLargeView the learner can open the same model in a large window
// over the player. It is a second viewer: it starts where the small one was
// looking, takes over the model's trigger actions while open (so a hotspot
// that moves the camera moves the one the learner is looking at), and hands
// its view back when it closes.
export function Model3dRuntime({ block, runtime }: RuntimeRendererProps) {
  const raw = block.props as Model3dProps;
  // Only hotspots with a place on the model: one without can't be shown or
  // opened, so it must not hold back the "all opened" variable either.
  const props = useMemo(() => ({ ...raw, hotspots: placedHotspots(raw) }), [raw]);
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  const [large, setLarge] = useState<Model3dView | null>(null);
  const inlineRef = useRef<EngineViewer | null>(null);
  const largeRef = useRef<EngineViewer | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, Boolean(large));

  const onSeen = (id: string) => setSeen((s) => {
    if (s[id]) return s;
    const next = { ...s, [id]: true };
    if (props.hotspots.every((h) => next[h.id])) runtime.setVariableByName(model3dDoneVariableName(block.id), true);
    return next;
  });
  const openLarge = () => setLarge(inlineRef.current?.currentView() ?? props.startView);
  const closeLarge = () => {
    const v = largeRef.current?.currentView();
    if (v) inlineRef.current?.goToView(v, false);
    setLarge(null);
  };

  if (!props.src) return null;
  // Over the player itself, so it keeps the player's font and stays inside
  // its window; the document body when there is none.
  const portalTo = (rootRef.current?.closest('.player') as HTMLElement | null) ?? document.body;
  return (
    <div ref={rootRef} className="m3d-root">
      <ModelView block={block} runtime={runtime} seen={seen} onSeen={onSeen} viewerOut={inlineRef}
        startView={props.startView} onExpand={props.allowLargeView ? openLarge : undefined} />
      {large && createPortal(
        <div className="m3d-big-backdrop learner" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) closeLarge(); }}>
          <div ref={dialogRef} className="m3d-big learner" role="dialog" aria-modal="true" aria-label={`${props.alt || '3D model'}, large view`}>
            <ModelView block={block} runtime={runtime} seen={seen} onSeen={onSeen} viewerOut={largeRef}
              startView={large} onClose={closeLarge} />
          </div>
        </div>,
        portalTo
      )}
    </div>
  );
}

function ModelView({ block, runtime, seen, onSeen, viewerOut, startView, onExpand, onClose }: RuntimeRendererProps & {
  seen: Record<string, boolean>;
  onSeen: (id: string) => void;
  viewerOut: React.MutableRefObject<EngineViewer | null>;
  startView: Model3dView;
  onExpand?: () => void;   // the small view: show the button that opens the large one
  onClose?: () => void;    // the large view: show its close button
}) {
  const raw = block.props as Model3dProps;
  const props = useMemo(() => ({ ...raw, hotspots: placedHotspots(raw) }), [raw]);
  const isLarge = Boolean(onClose);
  const hostRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const viewerRef = viewerOut;
  const [status, setStatus] = useState<'loading' | 'ready' | 'error' | 'unsupported'>('loading');
  const [openId, setOpenId] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [hasClips, setHasClips] = useState(false);
  const reduced = prefersReducedMotion();
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    if (!props.src) return;
    let live = true;
    let viewer: EngineViewer | null = null;
    setStatus('loading');
    const syncMoving = () => { if (viewer) setMoving(viewer.animating || viewer.autoRotating); };

    // Resolves with the viewer once the model has loaded, or null.
    const ready: Promise<EngineViewer | null> = ensureEngine().then(async (engine) => {
      const host = hostRef.current;
      if (!live || !host) return null;
      if (!engine || !webglAvailable()) { setStatus('unsupported'); return null; }
      const v = engine.createViewer(host, lookOf(props), {
        startView,
        allowOrbit: props.allowOrbit,
        allowZoom: props.allowZoom,
        allowPan: props.allowPan ?? false,
        hotspotLayer: layerRef.current ?? undefined
      });
      viewer = v;
      viewerRef.current = v;
      v.setHotspots(props.hotspots);
      try {
        const { clips } = await v.load();
        if (live) setHasClips(clips.length > 0);
      } catch {
        if (live) setStatus('error');
        return null;
      }
      if (!live) return null;
      setStatus('ready');
      // Reduced motion: nothing starts moving on its own.
      if (props.autoRotate && !reduced) v.setAutoRotate(true, props.autoRotateSpeed ?? 20);
      if (props.animationAutoplay && !reduced) v.playAnimation(props.animation, props.animationLoop);
      syncMoving();
      return v;
    });

    // Registered at once so a slide-load trigger finds it; each action waits
    // for the model to finish loading.
    const later = (fn: (v: EngineViewer) => void) => { ready.then((v) => { if (v && live) { fn(v); syncMoving(); } }); };
    // Camera moves on the slide timeline. Ticks before the model has loaded
    // only remember the time; once it is ready the camera goes straight to
    // where the timeline says it should be.
    let follower: CameraFollower | null = null;
    let lastT: number | null = null;
    ready.then((v) => {
      if (!v || !live) return;
      follower = new CameraFollower((view) => v.goToView(view, false), () => v.currentView());
      if (lastT !== null) follower.tick(propsRef.current, lastT, true, reduced);
    });
    // The large view stands in for the small one while it is open; the
    // slide timeline still drives the small one underneath.
    const before = isLarge ? liveModels.get(block.id) : undefined;
    const mine: ModelController = {
      goToView: (id) => later((v) => v.goToView(props.views.find((x) => x.id === id) ?? props.startView, !reduced)),
      rotate: (deg) => later((v) => v.rotateModel(deg, !reduced)),
      play: (clip) => later((v) => v.playAnimation(clip || props.animation, props.animationLoop)),
      pause: () => later((v) => v.pauseAnimation()),
      autoRotate: (on) => later((v) => v.setAutoRotate(on, props.autoRotateSpeed ?? 20)),
      reset: () => later((v) => { v.resetModel(); v.goToView(props.startView, !reduced); }),
      timeline: (t: number, jumped: boolean) => {
        if (isLarge) { before?.timeline?.(t, jumped); return; }
        lastT = t;
        follower?.tick(propsRef.current, t, jumped, reduced);
      }
    };
    liveModels.set(block.id, mine);
    return () => {
      live = false;
      if (liveModels.get(block.id) === mine) {
        if (before) liveModels.set(block.id, before);
        else liveModels.delete(block.id);
      }
      viewer?.dispose();
      viewerRef.current = null;
    };
    // The viewer is rebuilt only when the model or its look changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block.id, props.src, props.format, props.color, props.lighting, props.exposure, props.background]);

  useEffect(() => { viewerRef.current?.setHotspots(props.hotspots); }, [props.hotspots]);

  // An open popup sits beside its pin and follows it as the model turns.
  const popupRef = useRef<HTMLDivElement>(null);
  const beside = props.pinStyle?.popup !== 'corner';
  useEffect(() => {
    if (!openId || !beside) return;
    let raf = 0;
    const follow = () => {
      const pop = popupRef.current;
      const pin = layerRef.current?.querySelector<HTMLElement>(`[data-hotspot-id="${openId}"]`);
      const area = pop?.parentElement;
      if (pop && pin && area && pin.style.display !== 'none') {
        const at = placeBeside(
          { x: pin.offsetLeft, y: pin.offsetTop, size: pin.offsetWidth },
          { w: pop.offsetWidth, h: pop.offsetHeight },
          { w: area.clientWidth, h: area.clientHeight }
        );
        pop.style.left = `${at.left}px`;
        pop.style.top = `${at.top}px`;
      }
      raf = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(raf);
  }, [openId, beside]);

  // One hotspot's audio at a time; it stops when its popup closes.
  // A hotspot with no popup plays its audio to the end.
  const soundRef = useRef<{ el: HTMLAudioElement; id: string; withPopup: boolean } | null>(null);
  const stopSound = () => { soundRef.current?.el.pause(); soundRef.current = null; };
  useEffect(() => stopSound, []);
  useEffect(() => {
    const s = soundRef.current;
    if (s && s.withPopup && s.id !== openId) stopSound();
  }, [openId]);
  const getViewer = useCallback(() => viewerRef.current, []);

  const open = (id: string) => {
    const h = props.hotspots.find((x) => x.id === id);
    stopSound();
    if (h?.audio && (h.popup === false || openId !== id)) {
      const el = new Audio(h.audio);
      soundRef.current = { el, id, withPopup: h.popup !== false };
      el.play().catch(() => undefined);
    }
    // A hotspot with its popup off only runs its triggers.
    if (h?.popup !== false) setOpenId((cur) => (cur === id ? null : id));
    else setOpenId(null);
    runtime.clickHotspot(block.id, id);
    onSeen(id);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const v = viewerRef.current;
    if (!v || e.target !== e.currentTarget) return;
    const step = e.shiftKey ? 45 : 15;
    let handled = true;
    // Ctrl (or Cmd) and an arrow slides the model, when the author allows it.
    const panKey = (e.ctrlKey || e.metaKey) && props.allowPan;
    switch (e.key) {
      case 'ArrowLeft': if (panKey) v.pan?.(-0.1, 0); else v.nudge(-step, 0); break;
      case 'ArrowRight': if (panKey) v.pan?.(0.1, 0); else v.nudge(step, 0); break;
      case 'ArrowUp': if (panKey) v.pan?.(0, 0.1); else v.nudge(0, step); break;
      case 'ArrowDown': if (panKey) v.pan?.(0, -0.1); else v.nudge(0, -step); break;
      case '+': case '=': v.nudge(0, 0, 0.85); break;
      case '-': case '_': v.nudge(0, 0, 1 / 0.85); break;
      case 'Home': v.resetModel(); v.goToView(props.startView, !reduced); break;
      default: handled = false;
    }
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  };

  const toggleMotion = () => {
    const v = viewerRef.current;
    if (!v) return;
    if (v.animating || v.autoRotating) {
      v.pauseAnimation();
      v.setAutoRotate(false);
    } else {
      if (props.autoRotate) v.setAutoRotate(true, props.autoRotateSpeed ?? 20);
      v.playAnimation(props.animation, props.animationLoop);
    }
    setMoving(v.animating || v.autoRotating);
  };

  if (!props.src) return null;
  const current = props.hotspots.find((h) => h.id === openId);
  const marks = viewedMarks(props.pinStyle);
  const seenCount = props.hotspots.filter((h) => seen[h.id]).length;
  const keys = [props.allowOrbit && 'arrow keys turn it', props.allowPan && 'Ctrl and arrow keys move it', props.allowZoom && 'plus and minus zoom', 'Home resets the view'].filter(Boolean).join(', ');
  const hasMotion = props.autoRotate || hasClips;

  return (
    <div className={`m3d-block live ${isLarge ? 'm3d-big-stage' : ''}`} style={{ background: props.background || undefined, ...pinVars(props.pinStyle) } as React.CSSProperties}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={isLarge ? (e) => {
        // Keys stay in the large view: the slide's key triggers wait.
        if (e.key === 'Tab') return;
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); if (openId) setOpenId(null); else onClose?.(); }
      } : undefined}>
      <div
        ref={hostRef}
        className="m3d-stage"
        tabIndex={0}
        role="application"
        aria-roledescription="3D model"
        aria-label={`${props.alt || '3D model'}. ${keys.charAt(0).toUpperCase() + keys.slice(1)}.`}
        onKeyDown={onKey}
        // Right-drag slides the model: not a right-click on the slide.
        onContextMenu={props.allowPan ? (e) => { e.preventDefault(); e.stopPropagation(); } : undefined}
      />
      <div ref={layerRef} className="m3d-hotspots">
        {status === 'ready' && props.hotspots.map((h, i) => (
          <button
            key={h.id}
            data-hotspot-id={h.id}
            className={`m3d-pin live ${pinClass(props.pinStyle)} ${openId === h.id ? 'open' : ''} ${seen[h.id] ? 'seen' : ''}`}
            onClick={() => open(h.id)}
            aria-expanded={h.popup !== false ? openId === h.id : undefined}
            aria-label={`Hotspot ${i + 1}: ${h.title}${seen[h.id] ? ', viewed' : ''}`}
          ><PinFace look={props.pinStyle} index={i} title={h.title} /></button>
        ))}
      </div>
      {status === 'ready' && marks.count && props.hotspots.length > 0 && (
        <div className={`m3d-progress ${seenCount >= props.hotspots.length ? 'done' : ''}`} role="status">{viewedText(seenCount, props.hotspots.length)}</div>
      )}
      {current && (
        <div ref={popupRef} className={`m3d-popup ${beside ? 'beside' : ''}`} role="dialog" aria-label={current.title}>
          <div className="m3d-popup-head">
            <b>{current.title}</b>
            <button className="m3d-popup-close" onClick={() => setOpenId(null)} aria-label="Close">×</button>
          </div>
          {current.body && <p>{current.body}</p>}
        </div>
      )}
      {status === 'ready' && props.showNavCube && (props.allowOrbit || props.allowZoom) && (
        <ViewCube viewer={getViewer} turn={props.allowOrbit} zoom={props.allowZoom} animate={!reduced} />
      )}
      {isLarge && (
        <button type="button" className="m3d-tool m3d-big-close" onClick={onClose} aria-label="Close large view" title="Close large view"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg></button>
      )}
      {onExpand && status === 'ready' && !props.showControls && (
        <div className="m3d-tools">
          <button type="button" className="m3d-tool" onClick={onExpand} aria-label="Open large view" title="Open large view"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></svg></button>
        </div>
      )}
      {status === 'ready' && props.showControls && (
        <div className="m3d-tools">
          {onExpand && <button type="button" className="m3d-tool" onClick={onExpand} aria-label="Open large view" title="Open large view"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" /></svg></button>}
          <button type="button" className="m3d-tool" onClick={() => { viewerRef.current?.resetModel(); viewerRef.current?.goToView(props.startView, !reduced); }} aria-label="Reset view" title="Reset view"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4" /></svg></button>
          {hasMotion && (
            <button type="button" className="m3d-tool" onClick={toggleMotion} aria-label={moving ? 'Pause motion' : 'Play motion'} title={moving ? 'Pause motion' : 'Play motion'}><svg viewBox="0 0 24 24" aria-hidden="true">{moving ? <path d="M8 5v14M16 5v14" /> : <path d="M7 5l12 7-12 7z" />}</svg></button>
          )}
        </div>
      )}
      {status === 'loading' && <div className="m3d-status">Loading 3D model...</div>}
      {status === 'error' && <div className="m3d-status">This 3D model could not be loaded.</div>}
      {status === 'unsupported' && <div className="m3d-status">{props.alt || '3D model'} (3D view is not available in this browser.)</div>}
    </div>
  );
}
