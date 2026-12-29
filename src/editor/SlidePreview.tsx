import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { learnerAccent } from '../shared/accent';
import { Scaled } from '../shared/Scaled';
import type { Block, Slide } from '../schema/types';
import { BLOCKS } from '../blocks/registry';
import { objectInk, slideBackgroundStyle } from '../shared/background';
import { usePreviewProject } from '../state/previewProject';
import { composeSlide } from '../engine/masters';
import { resolveThemeRefs } from '../shared/theme';

// A real (not wireframe) preview of a slide: the same Canvas renderers the
// editing stage uses, scaled down and made inert. Three things keep it cheap
// in a big deck:
//  - it only renders once it scrolls near the viewport,
//  - it re-renders after the author pauses (not per keystroke), and only when
//    the slide actually changed (a fingerprint that ignores the bulk of long
//    strings such as embedded images),
//  - video and audio are drawn as placeholders, never loaded.

const noop = () => {};

function fingerprint(slide: Slide): string {
  return JSON.stringify(slide, (_k, v) =>
    typeof v === 'string' && v.length > 256 ? `${v.length}:${v.slice(0, 32)}:${v.slice(-32)}` : v
  );
}

export function PreviewBlock({ block: raw, drawn }: { block: Block; drawn?: Block[] }) {
  const theme = usePreviewProject((p) => p.theme);
  const block = resolveThemeRefs(raw, theme);
  if (block.editorHidden) return null;
  const def = BLOCKS[block.type];
  const heavy = block.type === 'video' || block.type === 'audio';
  return (
    <div
      style={{
        position: 'absolute',
        left: block.x,
        top: block.y,
        width: block.w,
        height: block.h,
        ...(drawn && objectInk(block, drawn)),
        transform: block.rotation ? `rotate(${block.rotation}deg)` : undefined,
        pointerEvents: 'none'
      }}
    >
      {heavy || !def ? (
        <div style={{ width: '100%', height: '100%', background: 'rgba(147,165,152,0.25)', borderRadius: 8 }} />
      ) : (
        <Scaled scale={block.scale}><def.Canvas block={block} selected={false} preview onUpdateProps={noop} /></Scaled>
      )}
    </div>
  );
}

export function SlidePreview({ slide: own }: { slide: Slide }) {
  // A slide is drawn with its master's objects under its own.
  const slide = usePreviewProject((p) => resolveThemeRefs(composeSlide(p, own), p.theme));
  const host = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [scale, setScale] = useState(0.1);
  const [shown, setShown] = useState<Slide>(slide);
  const lastSig = useRef<string>('');
  const accent = usePreviewProject((p) => p.player?.accent ?? p.theme?.accent);

  // Lazy: render only when close to the viewport.
  useEffect(() => {
    const el = host.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Fit the slide to whatever width the panel gives the thumbnail.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / slide.width || 0.1);
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [slide.width]);

  // Debounced refresh, only when the slide's content changed.
  useEffect(() => {
    if (!near) return;
    const first = lastSig.current === '';
    const t = setTimeout(() => {
      const sig = fingerprint(slide);
      if (sig !== lastSig.current) { lastSig.current = sig; setShown(slide); }
    }, first ? 0 : 450);
    return () => clearTimeout(t);
  }, [slide, near]);

  const layers = shown.layers.filter((l, i) => i === 0 || l.visibleByDefault);
  return (
    <div ref={host} className="slide-preview" aria-hidden="true" {...({ inert: "" } as object)}>
      {near && (
        <div
          className="slide-preview-stage canvas-content dark-scope"
          style={{ width: shown.width, height: shown.height, transform: `scale(${scale})`, ...(learnerAccent(accent) as unknown as CSSProperties), ...slideBackgroundStyle(shown.background) }}
        >
          {layers.flatMap((l) => l.blocks).map((b, _i, all) => <PreviewBlock key={b.id} block={b} drawn={all} />)}
        </div>
      )}
    </div>
  );
}
