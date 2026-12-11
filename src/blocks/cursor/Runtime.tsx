import { useEffect, useRef, useState } from 'react';
import type { RuntimeRendererProps } from '../blockApi';
import type { CursorProps } from '../../schema/types';
import { CLICK_TIME, CURSOR_GLYPHS, CursorGlyph, DOUBLE_GAP, cursorOffset } from './glyph';
import { playCursorClick } from './clickSound';

const reducedMotion = () => {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

// A pointer that travels to the block's position and clicks. Where it is
// depends only on the timeline time, so scrubbing the seekbar moves it back.
export function CursorRuntime({ block, t }: RuntimeRendererProps) {
  const p = block.props as CursorProps;
  // On a slide with no timeline the pointer runs on its own clock.
  const [own, setOwn] = useState(0);
  useEffect(() => {
    if (t !== undefined) return;
    let raf = 0;
    const t0 = performance.now();
    const end = Math.max(0.1, p.duration) + 1.2;
    const tick = () => {
      const s = (performance.now() - t0) / 1000;
      setOwn(s);
      if (s < end) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [t === undefined, p.duration]);

  const still = reducedMotion();
  const now = t ?? own;
  const start = t === undefined ? 0 : block.timing?.start ?? 0;
  const dur = Math.max(0.1, p.duration);
  const arrive = start + dur;
  const off = still ? { x: 0, y: 0 } : cursorOffset(p, (now - start) / dur);

  // The click sound plays as the timeline passes the arrival time going
  // forward, not when the learner drags the seekbar across it.
  const last = useRef(now);
  useEffect(() => {
    const before = last.current;
    last.current = now;
    if (!p.clickSound || p.click === 'none' || still) return;
    if (before < arrive && now >= arrive && now - before < 0.3) playCursorClick(p.click === 'double');
  }, [now, arrive, p.clickSound, p.click, still]);

  const hot = (CURSOR_GLYPHS[p.style] ?? CURSOR_GLYPHS.arrow).hot;
  const rings = p.click === 'none' || still ? [] : p.click === 'double' ? [0, DOUBLE_GAP] : [0];
  return (
    <div className="cur-block" aria-hidden="true" style={{ transform: `translate(${off.x.toFixed(2)}px, ${off.y.toFixed(2)}px)` }}>
      {rings.map((delay, i) => {
        const q = (now - arrive - delay) / CLICK_TIME;
        if (q < 0 || q > 1) return null;
        return (
          <span
            key={i} className="cur-ring"
            style={{ left: `${hot[0] * 100}%`, top: `${hot[1] * 100}%`, borderColor: p.clickColor, opacity: 1 - q, transform: `translate(-50%, -50%) scale(${(0.3 + q * 1.2).toFixed(3)})` }}
          />
        );
      })}
      <CursorGlyph p={p} />
    </div>
  );
}
