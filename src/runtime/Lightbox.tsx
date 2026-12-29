import { useEffect, useRef, useState } from 'react';
import { Scaled } from '../shared/Scaled';
import type { Runtime } from '../engine/runtime';
import { playerLabels } from './playerLabels';
import type { Block, Slide } from '../schema/types';
import { BLOCKS } from '../blocks/registry';
import { blockStateAt, styleFor, timelineDuration } from '../engine/timeline';
import { ownTiming } from '../shared/paragraphs';
import { motionReduced } from '../blocks/emphasis';
import { accessibilityFor, takesKeyboard } from './accessibility';
import { blockDisplayName } from '../shared/blockName';
import { objectInk, slideBackgroundStyle } from '../shared/background';
import { shadowStyle } from '../shared/shadow';
import { useFocusTrap } from '../shared/useFocusTrap';
import { Lucide } from '../editor/lucide';
import { TimelineClock } from './TimelineClock';
import { BlockFx } from './BlockFx';

function allBlocks(slide: Slide): Block[] {
  const walk = (blocks: Block[]): Block[] =>
    blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));
  return slide.layers.flatMap((l) => walk(l.blocks));
}

// A lightbox slide shown as a popup over the current slide. It draws the
// slide's visible layers and blocks, runs its own timeline (entrances, exits,
// motion paths and looping emphasis play as they do on a normal slide), and
// routes clicks to its own triggers. Escape or the close button closes it;
// keyboard focus stays inside while it is open.
// The lightbox sits outside the scaled stage (so the stage's own click
// handlers never see its clicks), so it applies the stage's scale itself:
// stageScale is how much the player scales the slide on screen.
export function Lightbox({ runtime, slide, stageW, stageH, stageScale = 1 }: { runtime: Runtime; slide: Slide; stageW: number; stageH: number; stageScale?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') runtime.closeLightbox(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [runtime]);

  // Its own clock: starts at 0 each time the lightbox opens.
  const duration = timelineDuration(slide.timeline, allBlocks(slide));
  const hasTimeline = duration > 0;
  const [t, setT] = useState(0);
  useEffect(() => {
    setT(0);
    if (!hasTimeline) return;
    const clock = new TimelineClock({
      duration,
      narrationSrc: slide.timeline?.narrationSrc,
      onTick: setT,
      onPlayState: () => { /* no transport in a lightbox */ },
      onEnd: () => { /* stays open at its end state */ }
    });
    clock.play();
    return () => clock.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.id, hasTimeline]);

  // At most 92% of the slide it opens over, then scaled with that slide.
  const fit = stageScale * Math.min(1, (stageW * 0.92) / slide.width, (stageH * 0.92) / slide.height);
  return (
    <div className="player-lightbox-backdrop">
      <div
        ref={ref}
        className="player-lightbox"
        role="dialog"
        aria-modal="true"
        aria-label={slide.name}
        style={{
          width: slide.width,
          height: slide.height,
          // Centered in the stage area, which also centers the slide.
          left: '50%',
          top: '50%',
          transform: `translate(-50%, -50%) scale(${fit})`,
          transformOrigin: 'center',
          ...slideBackgroundStyle(slide.background)
        }}
      >
        {slide.layers.map((layer) =>
          runtime.isLayerVisible(layer.id) ? (
            <div key={layer.id} className="player-layer">
              {layer.blocks.map((block) => {
                if (!runtime.isBlockVisible(block.id)) return null;
                const state = runtime.getBlockState(block.id);
                if (state === 'hidden') return null;
                const def = BLOCKS[block.type];
                const acc = accessibilityFor(block);
                const clickable = state !== 'disabled' && runtime.blockHasInteractionTrigger(block.id);
                const stateStyle = state.startsWith('custom:') ? block.customStates?.[state.slice(7)]
                  : state !== 'normal' ? block.stateStyles?.[state as 'selected' | 'visited' | 'disabled' | 'hover' | 'down'] : undefined;
                const tState = hasTimeline ? blockStateAt(t, ownTiming(block), duration, block.motion, motionReduced()) : null;
                const timed = tState ? styleFor(tState) : {};
                return (
                  <div
                    key={block.id}
                    data-block-id={block.id}
                    data-model-id={block.storyId}
                    className={`player-block ${clickable ? 'clickable' : ''}`}
                    style={{
                      left: block.x, top: block.y, width: block.w, height: block.h,
                      ...objectInk(block, layer === slide.layers[0] ? layer.blocks : [...slide.layers[0].blocks, ...layer.blocks]),
                      ...timed,
                      ...(block.rotation ? { transform: `${timed.transform ?? ''} rotate(${block.rotation}deg)`.trim() } : {}),
                      ...(stateStyle?.opacity !== undefined ? { opacity: stateStyle.opacity } : {})
                    }}
                    tabIndex={clickable ? 0 : undefined}
                    role={clickable ? 'button' : undefined}
                    aria-hidden={(acc.hidden && !clickable && !takesKeyboard(block, (id) => runtime.blockHasInteractionTrigger(id))) || undefined}
                    aria-label={acc.label ?? (clickable ? blockDisplayName(block) : undefined)}
                    onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); runtime.clickBlock(block.id); } } : undefined}
                    onPointerEnter={() => runtime.hoverBlock(block.id)}
                    onPointerLeave={() => runtime.leaveBlock(block.id)}
                    onClick={clickable ? () => runtime.clickBlock(block.id) : undefined}
                    onDoubleClick={() => runtime.doubleClickBlock(block.id)}
                    onContextMenu={(e) => {
                      if (!runtime.hasRightClickTrigger(block.id)) return;
                      e.preventDefault();
                      e.stopPropagation();
                      runtime.rightClickBlock(block.id);
                    }}
                  >
                    <BlockFx emphasis={stateStyle?.emphasis ?? block.emphasis}>
                      <div style={{ width: '100%', height: '100%', ...shadowStyle(block, stateStyle) }}>
                        <Scaled scale={block.scale}><def.Runtime block={block} runtime={runtime} stateStyle={stateStyle} t={hasTimeline ? t : undefined} tState={tState} /></Scaled>
                      </div>
                    </BlockFx>
                  </div>
                );
              })}
            </div>
          ) : null
        )}
        <button type="button" className="player-lightbox-close" aria-label={playerLabels(runtime.project.player).close} onClick={() => runtime.closeLightbox()}>
          <Lucide name="x" size={18} />
        </button>
      </div>
    </div>
  );
}
