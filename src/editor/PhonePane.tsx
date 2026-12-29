import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Block, GroupProps, Project, Slide } from '../schema/types';
import { BLOCKS } from '../blocks/registry';
import { Runtime } from '../engine/runtime';
import { isSymbolSlide } from '../engine/symbols';
import { realSlides } from '../engine/masters';
import { BlockFx } from '../runtime/BlockFx';
import { phoneBlockStyle, phoneColumn, phoneLayoutFor, reflowBackdrop } from '../runtime/phoneLayout';
import { learnerAccent } from '../shared/accent';
import { slideBackgroundStyle } from '../shared/background';
import { blockDisplayName } from '../shared/blockName';
import { fontStack, themeFontVars } from '../shared/fonts';
import { Scaled } from '../shared/Scaled';
import { shadowStyle } from '../shared/shadow';
import { resolveThemeRefs } from '../shared/theme';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { SelectInput } from './fields';
import { Lucide } from './lucide';
import { SlidePreview } from './SlidePreview';

// The phone view beside the slide: the open slide as a phone held upright
// draws it, redrawn on every edit. It shares the column's rules and styles
// with the player (runtime/phoneLayout.ts), and never plays: no sound, no
// triggers. A click picks the object on the slide.
const PHONE = 390;

// Drawn the way the canvas does: these would start playing, load a page or
// have no score yet.
const STILL = new Set(['video', 'audio', 'model3d', 'panorama', 'timer', 'code', 'symbol', 'results']);
const still = (b: Block): boolean => STILL.has(b.type) || (b.type === 'group' && (b.props as GroupProps).blocks.some(still));

// Just this slide and its neighbors, for the "same as Next" rule. Only click
// triggers stay, because the column asks which objects have one.
function quiet(project: Project, slide: Slide): Project {
  const real = realSlides(project), i = real.findIndex((s) => s.id === slide.id);
  const near = i < 0 ? [slide] : real.slice(Math.max(0, i - 1), i + 2);
  const slides = [...near, ...project.slides.filter((s) => s.master || isSymbolSlide(s))];
  return { ...project, banks: [], quizzes: undefined, slides: slides.map((s) => ({ ...s, timeline: undefined, triggers: s.triggers.filter((t) => t.event === 'onClick') })) };
}

export function PhonePane() {
  const project = useDeferredValue(useProjectStore((s) => s.project));
  const selection = useProjectStore((s) => s.selection);
  const mutate = useProjectStore((s) => s.mutate);
  const select = useProjectStore((s) => s.select);
  const slide = project.slides.find((s) => s.id === selection.slideId) ?? project.slides[0];
  const { runtime, shown } = useMemo(() => {
    const rt = new Runtime(resolveThemeRefs(quiet(project, slide), project.theme));
    rt.enterSlide(slide.id);
    return { runtime: rt, shown: rt.project.slides.find((s) => s.id === slide.id) ?? slide };
  }, [project, slide]);
  const decision = phoneLayoutFor(shown);
  const column = decision.mode === 'reflow';

  const change = (f: (s: Slide) => void) => mutate((p) => { const s = p.slides.find((x) => x.id === slide.id); if (s) f(s); });
  const nextId = (project.player?.next?.show ?? true) ? runtime.neighborSlideId(slide.id, 1) : undefined;
  const layers = shown.layers.filter((l, i) => i === 0 || l.visibleByDefault || l.id === selection.layerId);
  // The layer whose order the arrows change: the one the picked object is on.
  const own = slide.layers.find((l) => l.blocks.some((b) => b.id === selection.blockId));
  const picked = own?.blocks.find((b) => b.id === selection.blockId);
  const list = own && column ? phoneColumn(own.blocks, slide, nextId) : [];
  const at = list.findIndex((b) => b.id === picked?.id);
  const move = (d: -1 | 1) => {
    const ids = list.map((b) => b.id);
    [ids[at], ids[at + d]] = [ids[at + d], ids[at]];
    // Other layers keep the order they show now.
    const rest = slide.layers.filter((l) => l !== own).flatMap((l) => phoneColumn(l.blocks, slide, nextId).map((b) => b.id));
    change((s) => { s.phoneOrder = [...ids, ...rest]; });
  };
  const hidden = slide.layers.flatMap((l) => l.blocks).filter((b) => slide.phoneHidden?.includes(b.id));

  // The phone keeps its real width and is shrunk as a whole to fit the pane.
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.7);
  const [tall, setTall] = useState(0);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => { const z = Math.min(1, el.clientWidth / PHONE) || 0.7; setZoom(z); setTall(Math.floor(el.clientHeight / z)); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pickAt = (e: React.MouseEvent) => {
    const hit = [...(frame.current?.querySelectorAll<HTMLElement>('[data-phone-block]') ?? [])].reverse()
      .find((el) => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; });
    const id = hit?.dataset.phoneBlock;
    const layer = slide.layers.find((l) => l.blocks.some((b) => b.id === id));
    if (layer && id) select({ layerId: layer.id, blockId: id, blockIds: [] });
  };

  const accent = project.player?.accent ?? project.theme?.accent;
  const block = (b: Block) => {
    const def = BLOCKS[b.type];
    if (!def) return null;
    return (
      <div key={b.id} data-phone-block={b.id} className={`player-block${b.id === selection.blockId ? ' phone-picked' : ''}`} style={phoneBlockStyle(b, shown)}>
        <BlockFx>
          <div style={{ width: '100%', height: '100%', ...shadowStyle(b) }}>
            <Scaled scale={b.scale}>
              {still(b) ? <div style={{ minHeight: b.type === 'model3d' || b.type === 'panorama' ? undefined : Math.min(b.h, 240) }}><def.Canvas block={b} selected={false} onUpdateProps={() => {}} /></div> : <def.Runtime block={b} runtime={runtime} />}
            </Scaled>
          </div>
        </BlockFx>
      </div>
    );
  };

  return (
    <aside className="phone-pane" aria-label="Phone view" data-part="phone">
      <div className="phone-pane-head">
        <b>Phone</b>
        <button type="button" className="btn btn-ghost" title="Play this slide at phone size" onClick={() => { const ui = useUiStore.getState(); ui.setPreviewPhone(true); ui.setPreviewOpen(true, slide.id); }}><Lucide name="play" size={13} />Try it</button>
        <button type="button" className="btn btn-ghost btn-icon" aria-label="Close the phone view" title="Close" onClick={() => useUiStore.getState().setPhoneView(false)}><Lucide name="x" size={14} /></button>
      </div>
      {!slide.master && (
        <div className="phone-pane-set">
          <SelectInput ariaLabel="Layout on a phone" value={slide.phoneLayout ?? ''}
            options={[
              { value: '', label: `Auto (${phoneLayoutFor({ ...shown, phoneLayout: undefined }).mode === 'reflow' ? 'one column' : 'wide layout'})` },
              { value: 'reflow', label: 'One column' }, { value: 'fit', label: 'Wide layout' }
            ]}
            onChange={(v) => change((s) => { s.phoneLayout = v === '' ? undefined : (v as 'reflow' | 'fit'); })} />
          {column && (
            <div className="phone-pane-tools" role="group" aria-label="The selected object on a phone">
              <span>{picked ? blockDisplayName(picked) : 'Pick an object'}</span>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Move up on phones" title="Move up on phones" disabled={at < 1} onClick={() => move(-1)}><Lucide name="arrow-up" size={13} /></button>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Move down on phones" title="Move down on phones" disabled={at < 0 || at >= list.length - 1} onClick={() => move(1)}><Lucide name="arrow-down" size={13} /></button>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Leave out on phones" title="Leave out on phones" disabled={at < 0} onClick={() => change((s) => { s.phoneHidden = [...(s.phoneHidden ?? []), picked!.id]; })}><Lucide name="eye-off" size={13} /></button>
            </div>
          )}
        </div>
      )}
      <div className="phone-pane-frame" ref={frame}>
        {column ? (
          <div className="phone-pane-scroll" tabIndex={0} role="group" aria-label="The slide on a phone">
            <div className="player phone phone-pane-player dark-scope" {...({ inert: '' } as object)}
              style={{ width: PHONE, zoom, ...(learnerAccent(accent) as unknown as CSSProperties), ...(project.player?.pageColor ? { '--player-page': project.player.pageColor } : {}), ...(project.player?.font ? { '--player-font': fontStack(project.player.font) } : {}) } as CSSProperties}>
              <div className="player-stage reflow" style={{ minHeight: tall, ...slideBackgroundStyle(shown.background), ...reflowBackdrop(shown), ...(themeFontVars(project.theme?.fonts) as CSSProperties) }}>
                {layers.map((l) => <div key={l.id} className="player-layer">{phoneColumn(l.blocks.filter((b) => !b.editorHidden), shown, nextId).map(block)}</div>)}
              </div>
            </div>
            <div className="phone-pane-catch" aria-hidden="true" onClick={pickAt} />
          </div>
        ) : (
          <div className="phone-pane-wide"><div style={{ aspectRatio: `${shown.width} / ${shown.height}` }}><SlidePreview slide={slide} /></div></div>
        )}
      </div>
      {!column && !slide.master && <p className="hint">{slide.phoneLayout === 'fit' ? 'The whole slide, small, because you chose the wide layout.' : `The whole slide, small, because ${decision.reason}.`} Learners are told to turn the phone sideways.</p>}
      {column && slide.phoneOrder?.length ? <button type="button" className="btn btn-ghost phone-pane-reset" onClick={() => change((s) => { delete s.phoneOrder; })}>Back to the slide's order</button> : null}
      {column && hidden.length > 0 && (
        <ul className="phone-pane-hidden" aria-label="Left out on phones">
          {hidden.map((b) => (
            <li key={b.id}><span>{blockDisplayName(b)}</span>
              <button type="button" className="btn btn-ghost" aria-label={`Show ${blockDisplayName(b)} on phones`} onClick={() => change((s) => { s.phoneHidden = s.phoneHidden?.filter((id) => id !== b.id); if (!s.phoneHidden?.length) delete s.phoneHidden; })}>Show</button></li>
          ))}
        </ul>
      )}
    </aside>
  );
}
