import { useRef } from 'react';
import type { CanvasRendererProps } from '../blockApi';
import type { CursorProps } from '../../schema/types';
import { CursorGlyph, cursorPathD } from './glyph';
import { useProjectStore } from '../../state/projectStore';

// The pointer sits where it ends. When selected, a dashed line shows its
// trip and a round handle at the far end sets where it starts.
export function CursorCanvas({ block, selected, onUpdateProps }: CanvasRendererProps) {
  const p = block.props as CursorProps;
  const host = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; fx: number; fy: number; k: number } | null>(null);

  const down = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const box = host.current?.getBoundingClientRect();
    const k = box && box.width ? block.w / box.width : 1;
    // One undo step for the whole drag.
    useProjectStore.getState().beginGesture();
    drag.current = { x: e.clientX, y: e.clientY, fx: p.fromX, fy: p.fromY, k };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const fx = Math.round(d.fx + (e.clientX - d.x) * d.k), fy = Math.round(d.fy + (e.clientY - d.y) * d.k);
    onUpdateProps((c: CursorProps) => { c.fromX = fx; c.fromY = fy; });
  };
  const up = () => { if (drag.current) useProjectStore.getState().endGesture(); drag.current = null; };
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const by: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = by[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    onUpdateProps((c: CursorProps) => { c.fromX += d[0]; c.fromY += d[1]; });
  };

  return (
    <div className="cur-block" ref={host}>
      {selected && (
        <>
          <svg className="cur-guide" aria-hidden="true" focusable="false">
            <path d={cursorPathD(p)} />
          </svg>
          <div className="cur-ghost" style={{ transform: `translate(${p.fromX}px, ${p.fromY}px)` }}><CursorGlyph p={p} /></div>
          <button
            type="button" className="cur-start" aria-label="Start point of the pointer. Arrow keys move it."
            title="Drag to set where the pointer starts"
            style={{ transform: `translate(${p.fromX}px, ${p.fromY}px) translate(-50%, -50%)` }}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
            onClick={(e) => e.stopPropagation()}
          />
        </>
      )}
      <CursorGlyph p={p} />
    </div>
  );
}
