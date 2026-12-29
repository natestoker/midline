import { tut } from './tutorials/targets';
import React, { Fragment, useEffect, useRef, useState } from 'react';
import { Lucide } from './lucide';
import { SlideNotes } from './SlideNotes';
import { selectedIds, useCurrentSlide, useProjectStore, walkBlocks } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { timelineDuration } from '../engine/timeline';
import { paragraphStarts } from '../shared/paragraphs';
import { blockDisplayName } from '../shared/blockName';
import type { Block, Layer, Model3dProps } from '../schema/types';
import { useWaveform } from '../shared/useWaveform';
import { ScrubAudio } from './scrubAudio';
import { uid } from '../schema/factory';
import { accessibilityFor } from '../runtime/accessibility';

// Storyline-style timeline strip.
// Uses a clean, aligned two-column layout:
// - Left: Locked headers column (Z-ordering, visibility, block name, and expand/collapse).
// - Right: Scrollable lane grid (timing bars, ramps, waveform).
// Both sides render recursively to stay perfectly synchronized.

const ROW_H = 26;
const SNAP = 0.1;

type GestureMode = 'move' | 'trim' | 'trimStart' | 'animIn' | 'animOut';

export function TimelinePanel({ maxHeight, onCollapse, onPopOut, onDock }: { maxHeight?: number; onCollapse?: () => void; onPopOut?: () => void; onDock?: () => void }) {
  const slide = useCurrentSlide();
  const selection = useProjectStore((s) => s.selection);
  const select = useProjectStore((s) => s.select);
  const record = useProjectStore((s) => s.record);
  const updateBlock = useProjectStore((s) => s.updateBlock);
  const moveBlockZ = useProjectStore((s) => s.moveBlockZ);
  
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [barMenu, setBarMenu] = useState<{ x: number; y: number; blockId: string } | null>(null);

  // Dismiss the bar context menu on any click elsewhere.
  useEffect(() => {
    if (!barMenu) return;
    const close = () => setBarMenu(null);
    tlWin().addEventListener('pointerdown', close);
    return () => tlWin().removeEventListener('pointerdown', close);
  }, [barMenu]);

  const toggleGroup = (e: React.PointerEvent | React.MouseEvent, id: string) => {
    e.stopPropagation();
    setExpandedGroups((prev: Set<string>) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const mutate = useProjectStore((s) => s.mutate);
  const snap = useUiStore((s) => s.timelineSnap);
  const setSnap = useUiStore((s) => s.setTimelineSnap);
  const scrubT = useUiStore((s) => s.scrubT);
  const setScrubT = useUiStore((s) => s.setScrubT);
  const trackRef = useRef<HTMLDivElement>(null);
  // The window this panel is drawn in: the editor, or the timeline's own
  // window when it is popped out. Drags and prompts must use that one.
  const [namingCue, setNamingCue] = useState<string | null>(null);
  const tlWin = () => trackRef.current?.ownerDocument.defaultView ?? window;

  // The playhead is per-slide-visit state: switching slides clears it.
  useEffect(() => { setScrubT(null); }, [slide.id, setScrubT]);

  // Audio scrubbing: dragging the playhead plays synchronized snippets of
  // narration / audio blocks / attached audio, so animation can be timed
  // to speech by ear. Sources reload when the slide (or its audio) changes.
  const scrubAudioRef = useRef<ScrubAudio | null>(null);
  if (!scrubAudioRef.current) scrubAudioRef.current = new ScrubAudio();
  useEffect(() => () => scrubAudioRef.current?.dispose(), []);

  // Timeline playback: previews animations AND audio right on the canvas
  // (via the scrub playhead), no full Preview needed. rAF drives the clock;
  // ScrubAudio keeps every source in sync.
  const [playing, setPlaying] = useState(false);
  const playRef = useRef<number | null>(null);
  const stopPlay = (at?: number) => {
    if (playRef.current !== null) cancelAnimationFrame(playRef.current);
    playRef.current = null;
    scrubAudioRef.current?.pauseAll();
    setPlaying(false);
    if (at !== undefined) setScrubT(at);
  };
  useEffect(() => { stopPlay(); /* slide switch kills playback */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.id]);
  const gesture = useRef<{
    blockId: string; mode: GestureMode;
    startX: number; origStart: number; origEnd: number | undefined;
    origIn: number; origOut: number;
    // For a 'move' on a multi-selection: every selected bar's original span,
    // so they all slide by the same delta.
    moveTargets?: { id: string; origStart: number; origEnd: number | undefined }[];
  } | null>(null);

  // Layer-timeline mode: when the SELECTED layer has its own timeline, this
  // panel edits that timeline - rows come only from the layer, Length writes
  // the layer's duration, and times are relative to the layer's reveal.
  // Select the base layer (or a layer without one) to edit the slide timeline.
  const selLayer = slide.layers.find((l) => l.id === selection.layerId);
  const layerMode = Boolean(selLayer && slide.layers[0]?.id !== selLayer.id && selLayer.timeline);
  const activeTl = layerMode ? selLayer!.timeline! : slide.timeline;

  if (!activeTl) {
    return (
      <section aria-label="Timeline" data-part="timeline" className="timeline-panel empty" style={maxHeight ? { maxHeight, height: maxHeight } : undefined}>
        <div {...tut('timeline')} className="timeline-head">
          <span className="timeline-title">Timeline</span>
          <button
            className="btn"
            onClick={() =>
              mutate((p) => {
                const s = p.slides.find((sl) => sl.id === slide.id);
                if (s) s.timeline = { duration: 10, autoAdvance: false };
              })
            }
          >
            Add a timeline
          </button>
          <span className="hint">Gives this slide a clock, animation timing, and narration.</span>
        </div>
        {maxHeight && <SlideNotes />}
      </section>
    );
  }

  // Find all blocks recursively (including grouped blocks)
  const shownLayers = layerMode ? [selLayer!] : slide.layers;
  const blocks = walkBlocks(shownLayers.flatMap((l) => l.blocks));
  const duration = timelineDuration(activeTl, blocks);
  // The AUTHOR-DECLARED length (the red "set" line/Length field) - distinct
  // from `duration` above, which grows to include whatever already overflows
  // it. Clamping/pinning must anchor to this, not the extended value: if
  // several blocks already share the same overflow point, they collectively
  // define `duration`, so checking a drag against `duration` makes every one
  // of them look "pinned to the end" at that shared (accidental) point
  // instead of the real one.
  const setDuration = activeTl.duration;
  const driven = Boolean(activeTl.narrationSrc);
  const selectedRowIds = new Set(selectedIds(selection));
  const cues = activeTl.cues ?? [];
  // Writes go to whichever timeline this panel is editing.
  const mutateTl = (fn: (tl: NonNullable<typeof activeTl>) => void) =>
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      const target = layerMode ? s?.layers.find((l) => l.id === selLayer!.id)?.timeline : s?.timeline;
      if (target) fn(target);
    });

  const pxPerSec = () => ((trackRef.current?.clientWidth ?? 600) * timelineZoom) / duration;
  const q = (v: number) => (snap ? Math.round(v / SNAP) * SNAP : Math.round(v * 100) / 100);

  const blockLayer = (blockId: string): Layer | undefined =>
    slide.layers.find((l) => walkBlocks(l.blocks).some((b) => b.id === blockId));
  const rowLocked = (b: Block): boolean => Boolean(b.locked || blockLayer(b.id)?.locked);

  const onDown = (e: React.PointerEvent, blockId: string, mode: GestureMode) => {
    e.stopPropagation();
    const b = blocks.find((x) => x.id === blockId);
    if (!b) return;
    // A plain drag on a bar that's part of the current multi-selection keeps
    // that selection (so a move slides them all); otherwise it selects just
    // this block. Trims are always single-block.
    const curSel = selectedIds(useProjectStore.getState().selection);
    const inMulti = mode === 'move' && curSel.length > 1 && curSel.includes(blockId);
    if (!inMulti) select({ blockId, blockIds: [] });
    if (rowLocked(b)) return; // locked rows select but never retime
    record();
    if (!b.timing) {
      updateBlock(blockId, (blk) => { blk.timing = { start: 0, end: duration }; }, false);
    }
    const t = b.timing;
    // Build the set of bars that move together (only for a multi move).
    const moveTargets = inMulti
      ? curSel.map((id) => {
          const bb = blocks.find((x) => x.id === id);
          const tt = bb?.timing;
          return { id, origStart: tt?.start ?? 0, origEnd: tt?.end ?? (tt ? undefined : duration) };
        }).filter((m) => { const bb = blocks.find((x) => x.id === m.id); return bb && !rowLocked(bb); })
      : undefined;
    gesture.current = {
      blockId, mode,
      startX: e.clientX,
      origStart: t?.start ?? 0,
      origEnd: t?.end ?? (t ? undefined : duration),
      origIn: t?.animIn?.duration ?? 0,
      origOut: t?.animOut?.duration ?? 0,
      moveTargets
    };
    // Shift-drag snaps a bar's edge to the nearest cue point, Storyline/AE
    // style - a forgiving pixel radius (not seconds) so it works at any zoom.
    const SNAP_PX = 10;
    const nearestCueDelta = (times: number[], active: boolean): number => {
      if (!active || !cues.length) return 0;
      const thresh = SNAP_PX / pxPerSec();
      let bestDelta = 0;
      let bestDist = thresh;
      for (const target of times) {
        for (const c of cues) {
          const d = Math.abs(c.time - target);
          if (d < bestDist) { bestDist = d; bestDelta = c.time - target; }
        }
      }
      return bestDelta;
    };
    // Slide one bar by dSec, PRESERVING its length - EXCEPT a non-audio bar
    // that's already pinned to the DECLARED end (end === setDuration, the red
    // "set" line) stays pinned: dragging it only moves the start (like
    // trimStart), so its end never lifts off the boundary. That reads better
    // than a move that's simply capped in place, which used to make an
    // end-anchored bar feel stuck - now you can still shorten/lengthen it
    // from the left while the out-point holds.
    //
    // A regular block already sitting ENTIRELY PAST setDuration (pre-existing
    // overflow - an old project, an import, or state from before this cap
    // existed) is exempt from the cap altogether and moves completely freely,
    // the same as audio. The cap only exists to stop a drag from newly
    // introducing overflow on a block that doesn't have any yet; a block
    // that's already past the boundary isn't "reaching the end" when you drag
    // it further, so nothing should hold it in place. (Anchoring the cap to
    // `origEnd` instead of exempting it entirely was tried and is wrong: for
    // a bar whose end already equals its cap, `cap - len` collapses to
    // exactly its original start, freezing it - it could never move right
    // again.)
    const slideBar = (blk: Block, origStart: number, origEnd: number | undefined, dSec: number, snapActive: boolean) => {
      if (!blk.timing) return;
      const pinnedToEnd = blk.type !== 'audio' && origEnd !== undefined && Math.abs(origEnd - setDuration) < 0.05;
      if (pinnedToEnd) {
        let ns = origStart + dSec;
        ns += nearestCueDelta([ns], snapActive);
        blk.timing.start = Math.max(0, Math.min(q(ns), setDuration - 0.2));
        blk.timing.end = setDuration;
        return;
      }
      const len = (origEnd ?? duration) - origStart;
      let ns = Math.max(0, origStart + dSec);
      ns += nearestCueDelta([ns, ns + len], snapActive);
      ns = Math.max(0, q(ns));
      const alreadyOverflowing = origEnd !== undefined && origEnd > setDuration + 0.05;
      if (blk.type !== 'audio' && !alreadyOverflowing) {
        ns = Math.min(ns, Math.max(0, setDuration - len));
      }
      blk.timing.start = ns;
      if (origEnd !== undefined) blk.timing.end = q(ns + len);
    };
    const onMove = (ev: PointerEvent) => {
      const g = gesture.current;
      if (!g) return;
      const dSec = (ev.clientX - g.startX) / pxPerSec();
      const snapActive = ev.shiftKey;
      if (g.mode === 'move' && g.moveTargets) {
        // Move the whole selection by the same delta.
        for (const mt of g.moveTargets) {
          updateBlock(mt.id, (blk) => slideBar(blk, mt.origStart, mt.origEnd, dSec, snapActive), false);
        }
        return;
      }
      updateBlock(g.blockId, (blk) => {
        if (!blk.timing) return;
        const end = blk.timing.end ?? duration;
        const span = end - blk.timing.start;
        if (g.mode === 'move') {
          slideBar(blk, g.origStart, g.origEnd, dSec, snapActive);
        } else if (g.mode === 'trim') {
          const base = g.origEnd ?? duration;
          let ne = base + dSec;
          ne += nearestCueDelta([ne], snapActive);
          // Same reasoning as the move cap above: a bar already past
          // setDuration is exempt (it's already overflowing, so trimming it
          // further out isn't "reaching the end" - capping at its own
          // current position would just freeze it there). Only a bar that's
          // currently within bounds gets capped at setDuration.
          const alreadyOverflowing = base > setDuration + 0.05;
          const cap = (blk.type === 'audio' || alreadyOverflowing) ? Infinity : setDuration;
          blk.timing.end = Math.max(blk.timing.start + 0.2, Math.min(q(ne), cap));
        } else if (g.mode === 'trimStart') {
          const endFixed = g.origEnd ?? duration;
          let ns = g.origStart + dSec;
          ns += nearestCueDelta([ns], snapActive);
          blk.timing.start = Math.max(0, Math.min(q(ns), endFixed - 0.2));
          if (g.origEnd !== undefined) blk.timing.end = endFixed;
        } else if (g.mode === 'animIn') {
          const dur = Math.max(0, Math.min(q(g.origIn + dSec), span));
          blk.timing.animIn = dur > 0.01
            ? { type: blk.timing.animIn && blk.timing.animIn.type !== 'none' ? blk.timing.animIn.type : 'fade', duration: dur, ease: blk.timing.animIn?.ease ?? 'power2.out' }
            : undefined;
        } else if (g.mode === 'animOut') {
          const dur = Math.max(0, Math.min(q(g.origOut - dSec), span));
          blk.timing.animOut = dur > 0.01
            ? { type: blk.timing.animOut && blk.timing.animOut.type !== 'none' ? blk.timing.animOut.type : 'fade', duration: dur, ease: blk.timing.animOut?.ease ?? 'power2.in' }
            : undefined;
        }
      }, false);
    };
    const onUp = () => {
      gesture.current = null;
      tlWin().removeEventListener('pointermove', onMove);
      tlWin().removeEventListener('pointerup', onUp);
    };
    tlWin().addEventListener('pointermove', onMove);
    tlWin().addEventListener('pointerup', onUp);
  };

  // Ruler labels: pick a step wide enough that labels never touch, and drop
  // any label a cue flag would sit on. Widths come from the last layout; the
  // first render falls back to a typical track width.
  const rulerWidth = (trackRef.current?.querySelector('.timeline-grid-scroll-content') as HTMLElement | null)?.clientWidth || 600;
  const rulerPx = rulerWidth / Math.max(duration, 0.001);
  const baseStep = duration > 30 ? 5 : duration > 12 ? 2 : 1;
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300].find((n) => n >= baseStep && n * rulerPx >= 34) ?? 300;
  const cueSpans = cues.map((c) => {
    const x = Math.min(c.time, duration) * rulerPx;
    return [x - 14, x + (c.name.length + 2) * 6.5 + 14] as const;
  });
  const ticks: number[] = [];
  for (let s = 0; s <= duration; s += step) {
    const x = s * rulerPx;
    if (!cueSpans.some(([a, b]) => x > a && x < b)) ticks.push(s);
  }

  const pct = (sec: number) => `${(sec / duration) * 100}%`;

  // Scrub: press/drag on the ruler places the playhead; the canvas previews
  // every block's presence and animation at that time.
  const scrubFromEvent = (e: { clientX: number }) => {
    const content = trackRef.current?.querySelector('.timeline-grid-scroll-content') as HTMLElement | null;
    if (!content) return;
    const r = content.getBoundingClientRect();
    const t = Math.max(0, Math.min(duration, ((e.clientX - r.left) / r.width) * duration));
    const snapped = Math.round(t * 20) / 20;
    setScrubT(snapped);
    scrubAudioRef.current?.scrub(snapped);
  };
  const startPlay = () => {
    const from = scrubT !== null && scrubT < duration - 0.05 ? scrubT : 0;
    scrubAudioRef.current?.load(slide, duration);
    scrubAudioRef.current?.playFrom(from);
    setPlaying(true);
    const wall = performance.now();
    const tick = () => {
      const t = from + (performance.now() - wall) / 1000;
      if (t >= duration) { stopPlay(duration); return; }
      setScrubT(Math.round(t * 100) / 100);
      scrubAudioRef.current?.syncPlaying(t);
      playRef.current = requestAnimationFrame(tick);
    };
    playRef.current = requestAnimationFrame(tick);
  };

  const onRulerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    stopPlay();
    // (Re)load this slide's audio sources at drag start; the pointer press
    // is the user gesture autoplay policies want.
    scrubAudioRef.current?.load(slide, duration);
    scrubFromEvent(e);
    const onMove = (ev: PointerEvent) => scrubFromEvent(ev);
    const onUp = () => {
      scrubAudioRef.current?.pauseAll();
      tlWin().removeEventListener('pointermove', onMove);
      tlWin().removeEventListener('pointerup', onUp);
    };
    tlWin().addEventListener('pointermove', onMove);
    tlWin().addEventListener('pointerup', onUp);
  };

  const addCue = () => {
    const at = scrubT !== null ? scrubT : 0;
    const id = uid('cue');
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      if (s?.timeline) {
        s.timeline.cues = [...(s.timeline.cues ?? []), { id, name: `Cue ${cues.length + 1}`, time: Math.round(at * 100) / 100 }]
          .sort((a, b) => a.time - b.time);
      }
    });
    setNamingCue(id);
  };
  const removeCue = (id: string) => {
    const name = cues.find((c) => c.id === id)?.name;
    mutate((p) => {
      const s = p.slides.find((sl) => sl.id === slide.id);
      if (s?.timeline?.cues) s.timeline.cues = s.timeline.cues.filter((c) => c.id !== id);
    });
    useUiStore.getState().setToast({ message: `Deleted the cue "${name}".`, action: { label: 'Undo', run: () => useProjectStore.getState().undo() } });
  };
  const renameCue = (id: string, name: string) =>
    mutate((p) => {
      const c = p.slides.find((sl) => sl.id === slide.id)?.timeline?.cues?.find((x) => x.id === id);
      if (c) c.name = name;
    });
  // Drag a cue flag along the ruler to retime it (px -> seconds).
  const startCueDrag = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    const content = trackRef.current?.querySelector('.timeline-grid-scroll-content') as HTMLElement | null;
    if (!content) return;
    let recorded = false;
    const onMove = (ev: PointerEvent) => {
      const r = content.getBoundingClientRect();
      const t = Math.max(0, Math.min(duration, ((ev.clientX - r.left) / r.width) * duration));
      if (!recorded) { record(); recorded = true; }
      mutate((p) => {
        const c = p.slides.find((sl) => sl.id === slide.id)?.timeline?.cues?.find((x) => x.id === id);
        if (c) c.time = Math.round(t * 100) / 100;
      }, false);
    };
    const onUp = () => {
      // Keep cues sorted after a move.
      mutate((p) => { const tl = p.slides.find((sl) => sl.id === slide.id)?.timeline; if (tl?.cues) tl.cues.sort((a, b) => a.time - b.time); }, false);
      tlWin().removeEventListener('pointermove', onMove);
      tlWin().removeEventListener('pointerup', onUp);
    };
    tlWin().addEventListener('pointermove', onMove);
    tlWin().addEventListener('pointerup', onUp);
  };

  // Drag a 3D camera move's mark along the model's row to retime it.
  const startCamDrag = (e: React.PointerEvent, blockId: string, moveId: string) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const content = trackRef.current?.querySelector('.timeline-grid-scroll-content') as HTMLElement | null;
    if (!content) return;
    const r0 = content.getBoundingClientRect();
    const blk = walkBlocks(slide.layers.flatMap((l) => l.blocks)).find((x) => x.id === blockId);
    const m0 = (blk?.props as Model3dProps | undefined)?.cameraMoves?.find((x) => x.id === moveId);
    if (!m0) return;
    const grab = ((e.clientX - r0.left) / r0.width) * duration - m0.at;
    let recorded = false;
    const onMove = (ev: PointerEvent) => {
      const r = content.getBoundingClientRect();
      const t = Math.max(0, Math.min(duration, ((ev.clientX - r.left) / r.width) * duration - grab));
      if (!recorded) { record(); recorded = true; }
      mutate((p) => {
        const sl = p.slides.find((x) => x.id === slide.id);
        const b = sl && walkBlocks(sl.layers.flatMap((l) => l.blocks)).find((x) => x.id === blockId);
        const m = (b?.props as Model3dProps | undefined)?.cameraMoves?.find((x) => x.id === moveId);
        if (m) m.at = Math.round(t * 10) / 10;
      }, false);
    };
    const onUp = () => {
      tlWin().removeEventListener('pointermove', onMove);
      tlWin().removeEventListener('pointerup', onUp);
    };
    tlWin().addEventListener('pointermove', onMove);
    tlWin().addEventListener('pointerup', onUp);
  };

  // Shift/Cmd/Ctrl-click a row to add it to (or remove it from) the timeline
  // selection - the same multi-selection the canvas and property panels use.
  // Returns true if it handled a multi-select (so the caller skips the drag).
  const multiSelectRow = (e: React.PointerEvent | React.MouseEvent, blockId: string): boolean => {
    if (!(e.shiftKey || e.metaKey || e.ctrlKey)) return false;
    e.stopPropagation();
    const sel = useProjectStore.getState().selection;
    const cur = new Set(selectedIds(sel));
    if (cur.has(blockId)) cur.delete(blockId);
    else cur.add(blockId);
    const ids = [...cur];
    if (ids.length === 0) select({ blockId: null, blockIds: [] });
    else select({ blockId: ids[ids.length - 1], blockIds: ids.slice(0, -1) });
    return true;
  };

  // Row drag-reorder: dragging a header row (its grip or name) restacks the
  // block within its sibling list live - z-order updates as you drag, like
  // AE/Premiere. Multi-selected siblings travel together as a chunk.
  const startRowDrag = (e: React.PointerEvent, b: Block, parent: { layerId?: string; groupId?: string }, dispIdx: number, count: number) => {
    if (e.button !== 0) return;
    if (multiSelectRow(e, b.id)) return; // shift/cmd-click = select, not drag
    e.stopPropagation();
    e.preventDefault();
    // Without pointer capture, a trackpad drag that moves fast enough can be
    // reinterpreted by the browser as a scroll/pan gesture partway through -
    // it fires a pointercancel and the row silently stops following the
    // cursor. Capturing the pointer on the row itself keeps every move/up
    // event routed here regardless of what's under the cursor or how the
    // browser wants to treat the gesture.
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    stopPlay(); // Stop timeline playback when user starts dragging rows
    const sel = useProjectStore.getState().selection;
    const ids = selectedIds(sel).includes(b.id) ? selectedIds(sel) : [b.id];
    select({ blockId: b.id, blockIds: ids.filter((id) => id !== b.id) });
    const startY = e.clientY;
    let recorded = false;
    let cur = dispIdx;
    const apply = (target: number) => {
      mutate((p) => {
        const s = p.slides.find((sl) => sl.id === slide.id);
        if (!s) return;
        let arr: Block[] | undefined;
        if (parent.layerId) arr = s.layers.find((l) => l.id === parent.layerId)?.blocks;
        else if (parent.groupId) {
          const g = s.layers.flatMap((l) => walkBlocks(l.blocks)).find((x) => x.id === parent.groupId);
          arr = g ? ((g.props as { blocks: Block[] }).blocks) : undefined;
        }
        if (!arr) return;
        const disp = [...arr].reverse(); // rows list top-most first
        const moving = disp.filter((x) => ids.includes(x.id));
        const rest = disp.filter((x) => !ids.includes(x.id));
        rest.splice(Math.max(0, Math.min(target, rest.length)), 0, ...moving);
        arr.splice(0, arr.length, ...rest.reverse());
      }, false);
    };
    const onMove = (ev: PointerEvent) => {
      const target = Math.max(0, Math.min(count - 1, dispIdx + Math.round((ev.clientY - startY) / ROW_H)));
      if (target === cur) return;
      if (!recorded) { record(); recorded = true; }
      cur = target;
      apply(target);
    };
    const onUp = () => {
      tlWin().removeEventListener('pointermove', onMove);
      tlWin().removeEventListener('pointerup', onUp);
    };
    tlWin().addEventListener('pointermove', onMove);
    tlWin().addEventListener('pointerup', onUp);
  };

  // Render the left-hand column track info recursively
  const renderHeaderRow = (b: Block, layerBlocks: Block[], depth: number, parent: { layerId?: string; groupId?: string }): React.ReactNode => {
    const idx = layerBlocks.indexOf(b);
    const selected = selectedRowIds.has(b.id);
    const locked = rowLocked(b);
    return (
      <Fragment key={b.id}>
        <div
          className={`timeline-header-row ${selected ? 'selected' : ''} ${locked ? 'locked' : ''}`}
          style={{ height: ROW_H, paddingLeft: depth * 16 + 8 }}
          // The WHOLE row is a drag handle for z-order: press anywhere that
          // isn't one of the action buttons / expander and drag up or down.
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            startRowDrag(e, b, parent, idx, layerBlocks.length);
          }}
        >
          <span className="tl-grip" title="Drag the row up or down to restack (selected rows move together)" aria-hidden="true">
            <Lucide name="grip-vertical" size={14} />
          </span>
          {b.type === 'group' ? (
            <button
              className="tl-expand-btn"
              onPointerDown={(e) => toggleGroup(e, b.id)}
              title={expandedGroups.has(b.id) ? 'Collapse group' : 'Expand group'}
            >
              {expandedGroups.has(b.id) ? '\u25BC' : '\u25B6'}
            </button>
          ) : (
            <span className="tl-expand-spacer" />
          )}

          <span className="tl-block-name" title={blockDisplayName(b)}>
            {blockDisplayName(b)}
          </span>

          <div className="tl-row-actions">
            <button
              className={`tl-row-action-btn ${b.locked ? 'on' : ''}`}
              title={b.locked ? 'Unlock (allow editing)' : 'Lock (prevent moves, resizes, retiming)'}
              aria-label={b.locked ? 'Unlock object' : 'Lock object'}
              onPointerDown={(e) => { e.stopPropagation(); updateBlock(b.id, (blk) => { blk.locked = blk.locked ? undefined : true; }); }}
            >
              <Lucide name={b.locked ? 'lock' : 'lock-open'} size={14} />
            </button>
            <button className="tl-row-action-btn" style={{ opacity: b.editorHidden ? 0.5 : 1 }} title="Toggle visibility in editor" aria-label="Toggle visibility in editor" onPointerDown={(e) => { e.stopPropagation(); updateBlock(b.id, blk => { blk.editorHidden = !blk.editorHidden; }, false); }}>
              <Lucide name={b.editorHidden ? 'eye-off' : 'eye'} size={14} />
            </button>
            {(() => {
              // Screen reader toggle, like Storyline's accessibility column.
              // Auto blocks show their computed exposure; a click pins the
              // opposite choice so the author always sees the effect.
              const read = !accessibilityFor(b).hidden;
              const label = read ? 'Hide from screen readers' : 'Read by screen readers';
              return (
                <button
                  className={`tl-row-action-btn tl-acc-btn ${read ? '' : 'off'}`}
                  title={`${read ? 'Read by screen readers' : 'Hidden from screen readers'}${b.aria && b.aria !== 'auto' ? '' : ' (auto)'}. Click to change.`}
                  aria-label={label}
                  aria-pressed={read}
                  data-acc={read ? 'read' : 'hidden'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); updateBlock(b.id, (blk) => { blk.aria = read ? 'exclude' : 'include'; }); }}
                >
                  <Lucide name="accessibility" size={14} />
                </button>
              );
            })()}
            {/* Rows list top-most first (the lists are reversed), so index 0
                is already frontmost - it can't come further forward. */}
          </div>
        </div>
        {b.type === 'group' && expandedGroups.has(b.id) && (
          <Fragment key={b.id + '_children_headers'}>
            {/* Reversed like top-level rows: top of the list = paints on top. */}
            {[...((b.props as any).blocks as Block[])].reverse().map((child, _i, arr) => renderHeaderRow(child, arr, depth + 1, { groupId: b.id }))}
          </Fragment>
        )}
      </Fragment>
    );
  };

  // Render the right-hand column lanes recursively
  const renderLaneRow = (b: Block, _layerBlocks: Block[], depth = 0): React.ReactNode => {
    const start = b.timing?.start ?? 0;
    const end = b.timing?.end ?? duration;
    const selected = selectedRowIds.has(b.id);
    const untimed = !b.timing;
    const locked = rowLocked(b);
    const span = Math.max(0.2, end - start);
    const animIn = b.timing?.animIn?.duration ?? 0;
    const animOut = b.timing?.animOut?.duration ?? 0;
    return (
      <Fragment key={b.id}>
        <div className={`timeline-lane-row ${selected ? 'selected' : ''}`} style={{ height: ROW_H }} onPointerDown={(e) => { if (!multiSelectRow(e, b.id)) select({ blockId: b.id, blockIds: [] }); }}>
          <div
            className={`timeline-bar ${selected ? 'selected' : ''} ${untimed ? 'untimed' : ''} ${locked ? 'locked' : ''}`}
            style={{ left: pct(start), width: pct(span) }}
            onPointerDown={(e) => onDown(e, b.id, 'move')}
            onContextMenu={(e) => {
              if (untimed || locked) return;
              e.preventDefault();
              e.stopPropagation();
              setBarMenu({ x: e.clientX, y: e.clientY, blockId: b.id });
            }}
            title={locked ? 'Locked - unlock to retime' : untimed ? 'Whole slide - drag to add timing' : `${start.toFixed(1)}s - ${end.toFixed(1)}s`}
          >
            {!untimed && animIn > 0 && <div className="tl-ramp tl-ramp-in" style={{ width: `${(animIn / span) * 100}%` }} />}
            {!untimed && animOut > 0 && <div className="tl-ramp tl-ramp-out" style={{ width: `${(animOut / span) * 100}%` }} />}
            {(paragraphStarts(b) ?? []).slice(1).map((s, i) => <div key={`p${i}`} className="tl-para" style={{ left: `${(s / span) * 100}%` }} />)}
            {b.type === 'audio' && <BarWaveform src={(b.props as { src?: string }).src} />}

            {/* Anim handles (hidden while locked - keyframes can't be dragged) */}
            {!untimed && !locked && (
              <div className="tl-ramp-strip" onPointerDown={(e) => e.stopPropagation()}>
                <span className="tl-ramp-handle in" style={{ left: `${(animIn / span) * 100}%` }} onPointerDown={(e) => onDown(e, b.id, 'animIn')} title="Drag to set animate-in length" />
                <span className="tl-ramp-handle out" style={{ right: `${(animOut / span) * 100}%` }} onPointerDown={(e) => onDown(e, b.id, 'animOut')} title="Drag to set animate-out length" />
              </div>
            )}
            {!locked && <span className="timeline-bar-handle start" onPointerDown={(e) => onDown(e, b.id, 'trimStart')} title="Drag to change the start (trims, doesn't move)" />}
            {!locked && <span className="timeline-bar-handle" onPointerDown={(e) => onDown(e, b.id, 'trim')} title="Drag to trim the end" />}
          </div>
          {/* 3D camera moves run on the slide clock, so they show on the
              slide timeline only, not on a layer's own one. */}
          {b.type === 'model3d' && !layerMode && ((b.props as Model3dProps).cameraMoves ?? []).map((m, i) => {
            const mp = b.props as Model3dProps;
            const name = mp.views.find((v) => v.id === m.viewId)?.name ?? 'Start view';
            return (
              <span
                key={m.id}
                className={`tl-cam-move ${locked ? 'locked' : ''}`}
                data-camera-move={m.id}
                style={{ left: pct(m.at), width: pct(Math.max(0, Math.min(m.duration, duration - m.at))) }}
                title={`Camera move ${i + 1}: ${name} at ${m.at.toFixed(1)}s over ${m.duration.toFixed(1)}s${locked ? '' : ' - drag to retime'}`}
                onPointerDown={(e) => { if (!locked) startCamDrag(e, b.id, m.id); }}
              >
                <span className="tl-cam-move-mark" aria-hidden="true" />
              </span>
            );
          })}
        </div>
        {b.type === 'group' && expandedGroups.has(b.id) && (
          <Fragment key={b.id + '_children_lanes'}>
            {[...((b.props as any).blocks as Block[])].reverse().map((child, _i, arr) => renderLaneRow(child, arr, depth + 1))}
          </Fragment>
        )}
      </Fragment>
    );
  };

  return (
    <section aria-label="Timeline" data-part="timeline" className="timeline-panel" style={maxHeight ? { maxHeight, height: maxHeight } : undefined}>
      <div {...tut('timeline')} className="timeline-head">
        <span className="timeline-title">
          {layerMode ? <>Timeline <span className="tl-layer-chip" title="Editing this layer's own timeline. It starts when the layer is shown. Select the base layer to edit the slide timeline.">\u23f1 {selLayer!.name}</span></> : 'Timeline'}
        </span>
        {layerMode && (
          <label className="checkbox tiny" title="Pause the base timeline while this layer is visible (resumes when it hides)">
            <input
              type="checkbox"
              checked={!!selLayer!.pauseBase}
              onChange={(e) =>
                mutate((p) => {
                  const l = p.slides.find((sl) => sl.id === slide.id)?.layers.find((x) => x.id === selLayer!.id);
                  if (l) l.pauseBase = e.target.checked || undefined;
                })
              }
            />
            <span>pause base</span>
          </label>
        )}
        {onCollapse && <button className="btn btn-ghost btn-icon" onClick={onCollapse} title="Hide the timeline">{'\u2013'}</button>}
        {onPopOut && <button className="btn btn-ghost btn-icon tl-popout" onClick={onPopOut} title="Open the timeline in its own window" aria-label="Open the timeline in its own window"><Lucide name="app-window" size={14} /></button>}
        {onDock && <button className="btn tl-dock" onClick={onDock} title="Put the timeline back in the editor window"><Lucide name="panels-top-left" size={14} /> Bring back</button>}
        <button
          className={`btn btn-icon tl-play ${playing ? 'on' : ''}`}
          title={playing ? 'Pause the preview' : 'Play the timeline: previews animations and audio on the canvas (from the playhead, or the start)'}
          onClick={() => (playing ? stopPlay(scrubT ?? undefined) : startPlay())}
        >
          <Lucide name={playing ? 'pause' : 'play'} size={14} />
        </button>
        <button
          className="btn btn-ghost btn-icon"
          title="Add a cue marker at the playhead (usable in triggers)"
          onClick={addCue}
        >
          <Lucide name="flag" size={14} />
        </button>
        <button
          className="btn btn-ghost tl-sync"
          title="Sync to narration: start each object when the narration says its words (needs captions on the slide)"
          onClick={() => useUiStore.getState().setTool('syncNarration')}
        >
          <Lucide name="audio-lines" size={14} /> Sync
        </button>
        <label className="timeline-length" title="How many seconds this slide's timeline runs">
          Length (s)
          <input
            className="input"
            type="number"
            min={1}
            step={0.5}
            value={activeTl.duration}
            disabled={driven}
            onChange={(e) => mutateTl((tl) => { tl.duration = Math.max(1, Number(e.target.value) || 1); })}
          />
          s
        </label>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 10, color: 'var(--muted)' }}>Zoom</span>
          <input type="range" aria-label="Timeline zoom" min="1" max="5" step="0.1" value={timelineZoom} onChange={(e) => setTimelineZoom(parseFloat(e.target.value))} style={{ width: 60 }} />
        </div>
        <label className="tl-snap">
          <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
          snap
        </label>
        <button
          className={`btn btn-ghost tl-row-action-btn ${slide.layers.every((l) => l.locked) ? 'on' : ''}`}
          title={slide.layers.every((l) => l.locked) ? 'Unlock all layers' : 'Lock all layers (prevents every move, resize, and retime)'}
          onClick={() =>
            mutate((p) => {
              const s = p.slides.find((sl) => sl.id === slide.id);
              if (!s) return;
              const lockAll = !s.layers.every((l) => l.locked);
              s.layers.forEach((l) => { l.locked = lockAll ? true : undefined; });
            })
          }
        >
          <Lucide name={slide.layers.every((l) => l.locked) ? 'lock' : 'lock-open'} size={14} />{' '}all
        </button>
        {scrubT !== null && (
          <button
            className="btn btn-ghost tl-playhead-chip"
            title="Clear the playhead (show everything at rest)"
            onClick={() => setScrubT(null)}
          >
            <Lucide name="timer" size={13} /> {scrubT.toFixed(1)}s <Lucide name="x" size={12} />
          </button>
        )}
        <span
          className="tl-help"
          tabIndex={0}
          role="img"
          aria-label={driven ? 'Length is set by the narration on this slide.' : 'Drag bars to move; ends to trim; the ticks set animate-in/out. Hold Shift while dragging to snap to cue points.'}
          title={driven ? 'Length is set by the narration on this slide.' : 'Drag bars to move; ends to trim; the ticks set animate-in/out. Hold Shift while dragging to snap to cue points.'}
        >
          <Lucide name="info" size={15} />
        </span>
      </div>

      <div className="timeline-container">
        {/* Left locked headers column */}
        <div className="timeline-headers-col">
          <div className="timeline-header-cell ruler-header">
            <span>Blocks</span>
          </div>
          {shownLayers.map((layer, li) => {
            const ordered = [...layer.blocks].reverse();
            return (
              <div key={layer.id}>
                <div className="timeline-layer-header-name">
                  <span>{layer.name}{!layerMode && li === 0 ? ' (base)' : layerMode ? ' (own timeline)' : ''}</span>
                  <button
                    className={`tl-row-action-btn ${layer.locked ? 'on' : ''}`}
                    title={layer.locked ? 'Unlock this layer' : 'Lock this whole layer'}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      mutate((p) => {
                        const l = p.slides.find((sl) => sl.id === slide.id)?.layers.find((x) => x.id === layer.id);
                        if (l) l.locked = l.locked ? undefined : true;
                      });
                    }}
                  >
                    <Lucide name={layer.locked ? 'lock' : 'lock-open'} size={14} />
                  </button>
                </div>
                {ordered.map((b) => renderHeaderRow(b, ordered, 0, { layerId: layer.id }))}
              </div>
            );
          })}
        </div>

        {/* Right scrollable grid column */}
        <div className="timeline-grid-col" ref={trackRef} onPointerDown={() => select({ blockId: null, blockIds: [] })}>
          <div className="timeline-grid-scroll-content" style={{ width: `${timelineZoom * 100}%` }}>
            {/* Ruler: click or drag to place the playhead */}
            <div
              className="timeline-ruler scrubbable"
              style={{ position: 'sticky', top: 0, height: 20, left: 'auto', right: 'auto', zIndex: 8, background: 'var(--panel-2)' }}
              title="Click or drag to seek - the canvas previews this moment"
              onPointerDown={onRulerDown}
            >
              {ticks.map((s) => (
                <span key={s} className="timeline-tick" style={{ left: pct(s) }}>{s}s</span>
              ))}
              {cues.map((c) => (namingCue === c.id ? (
                <input key={c.id} className="input timeline-cue-name" aria-label="Cue name" autoFocus defaultValue={c.name} maxLength={60}
                  style={{ left: pct(Math.min(c.time, duration)) }}
                  onFocus={(e) => e.target.select()} onPointerDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = c.name; e.currentTarget.blur(); } }}
                  onBlur={(e) => { const n = e.currentTarget.value.trim(); if (n && n !== c.name) renameCue(c.id, n); setNamingCue(null); }} />
              ) : (
                <span
                  key={c.id}
                  className="timeline-cue-flag"
                  style={{ left: pct(Math.min(c.time, duration)) }}
                  title={`${c.name} @ ${c.time.toFixed(1)}s — drag to move, double-click to rename, right-click to delete`}
                  onPointerDown={(e) => { setScrubT(c.time); startCueDrag(e, c.id); }}
                  onDoubleClick={(e) => { e.stopPropagation(); setNamingCue(c.id); }}
                  onContextMenu={(e) => { e.preventDefault(); removeCue(c.id); }}
                >
                  ◇ {c.name}
                </span>
              )))}
            </div>

            {/* Cue guide lines down the lane grid */}
            {cues.map((c) => (
              <div key={c.id} className="timeline-cue-line" style={{ left: pct(Math.min(c.time, duration)) }} />
            ))}

            {scrubT !== null && (
              <div className="timeline-playhead" style={{ left: pct(Math.min(scrubT, duration)) }}>
                <div className="timeline-playhead-cap" />
              </div>
            )}

            {/* Overflow Shading & Setmark */}
            {duration > setDuration + 0.01 && (
              <>
                <div className="timeline-overflow" style={{ left: pct(setDuration) }} />
                <div className="timeline-setmark" style={{ left: pct(setDuration) }} title={`Set length: ${setDuration}s (content runs to ${duration.toFixed(1)}s)`}>
                  <span className="timeline-setmark-label">set {setDuration}s</span>
                </div>
              </>
            )}

            {/* Narration audio that drives this timeline (slide or layer)
                doesn't live on a block, so draw its waveform as a faint band
                behind the lanes - you can see where the voice is. */}
            {driven && activeTl.narrationSrc && (
              <div
                className="timeline-narration-band"
                style={{ width: `${Math.min(100, (activeTl.duration / duration) * 100)}%` }}
                title="Narration audio drives this timeline"
              >
                <span className="tl-narr-label">{layerMode ? 'Layer narration' : 'Narration'}</span>
                <BarWaveform src={activeTl.narrationSrc} />
              </div>
            )}

            {/* Lanes */}
            {shownLayers.map((layer) => {
              const ordered = [...layer.blocks].reverse();
              return (
                <div key={layer.id}>
                  <div className="timeline-layer-lane-spacer" />
                  {ordered.map((b) => renderLaneRow(b, ordered, 0))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {barMenu && (
        <div className="ctx-menu" style={{ left: barMenu.x, top: barMenu.y }} onPointerDown={(e) => e.stopPropagation()}>
          <button
            onClick={() => {
              record();
              updateBlock(barMenu.blockId, (b) => { if (b.timing) b.timing.end = undefined; }, false);
              setBarMenu(null);
            }}
          >
            Show until end
          </button>
        </div>
      )}
    </section>
  );
}

// A faint waveform drawn across an audio bar so timing to the sound is easy.
function BarWaveform({ src }: { src?: string }) {
  const peaks = useWaveform(src, 60);
  if (!peaks) return null;
  return (
    <svg className="tl-wave" viewBox="0 0 100 20" preserveAspectRatio="none">
      {peaks.map((h, i) => {
        const x = (i / peaks.length) * 100;
        const barH = Math.max(1, h * 18);
        return <rect key={i} x={x} y={(20 - barH) / 2} width={100 / peaks.length * 0.7} height={barH} />;
      })}
    </svg>
  );
}
