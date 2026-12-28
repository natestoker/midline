import type { Slide } from '../schema/types';
import { blockStateAt, styleFor } from '../engine/timeline';

// Plays a slide's entrances in one of its pictures. The picture's children are
// the objects of the layers it shows, in order.
const running = new WeakMap<Element, () => void>();

export function playEntrances(stage: Element | null | undefined, slide: Slide): void {
  if (!stage || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  running.get(stage)?.();
  const els = [...stage.children] as HTMLElement[];
  // Only the base layer moves; its objects come first.
  const moving = slide.layers[0].blocks.filter((b) => !b.editorHidden).map((block, i) => ({ block, el: els[i] })).filter((x) => x.el && x.block.timing?.animIn);
  if (!moving.length) return;
  const rest = moving.map(({ el }) => ({ transform: el.style.transform, opacity: el.style.opacity, clipPath: el.style.clipPath, filter: el.style.filter }));
  const end = Math.max(...moving.map(({ block: b }) => b.timing!.start + b.timing!.animIn!.duration)) + 0.05;
  const t0 = performance.now();
  let raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    moving.forEach(({ el }, i) => Object.assign(el.style, rest[i]));
    running.delete(stage);
  };
  running.set(stage, stop);
  const tick = () => {
    const t = (performance.now() - t0) / 1000;
    if (t >= end || !stage.isConnected) { stop(); return; }
    moving.forEach(({ block, el }, i) => {
      const s = styleFor(blockStateAt(t, block.timing, end + 1));
      el.style.opacity = String(s.opacity ?? 1);
      el.style.transform = [s.transform, rest[i].transform].filter(Boolean).join(' ');
      el.style.clipPath = String(s.clipPath ?? '');
      el.style.filter = String(s.filter ?? '');
    });
    raf = requestAnimationFrame(tick);
  };
  tick();
}
