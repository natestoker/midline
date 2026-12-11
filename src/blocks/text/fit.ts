import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';

// Shrink text on overflow: zoom the content down until it fits its box.
// Skipped when the learner picked a bigger text size in the player (the box
// scrolls then, which is the point of that choice).
export function fitText(outer: HTMLElement, inner: HTMLElement): number {
  inner.style.zoom = '';
  if (outer.closest('.player.learner-text')) return 1;
  const vertical = getComputedStyle(outer).writingMode.startsWith('vertical');
  const over = () => vertical ? outer.scrollWidth - outer.clientWidth : outer.scrollHeight - outer.clientHeight;
  if (over() <= 1) return 1;
  const avail = vertical ? outer.clientWidth : outer.clientHeight;
  const need = avail + over();
  let z = Math.max(0.2, avail / need);
  inner.style.zoom = String(z);
  for (let i = 0; i < 12 && over() > 1 && z > 0.2; i++) {
    z = Math.max(0.2, z * 0.95);
    inner.style.zoom = String(z);
  }
  return z;
}

export function useShrinkFit(outer: RefObject<HTMLElement | null>, inner: RefObject<HTMLElement | null>, on: boolean, deps: unknown[]) {
  useLayoutEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    if (!on) { i.style.zoom = ''; return; }
    let frame = 0;
    const run = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => fitText(o, i)); };
    fitText(o, i);
    const ro = new ResizeObserver(run);
    ro.observe(o);
    document.fonts?.ready.then(run).catch(() => {});
    return () => { ro.disconnect(); cancelAnimationFrame(frame); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, ...deps]);
}
