import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { useKept } from '../useKept';
import type { RuntimeRendererProps } from '../blockApi';
import type { MarkerProps } from '../../schema/types';
import { markerDoneVariableName } from '../../schema/factory';
import { linkedParts, slideLink, type TextPart } from '../../shared/links';
import { MarkerGlyph, labelSide } from './glyph';

// A Storyline-style marker: the icon is a button; its label opens beside it
// on click (or hover), closes with Escape, the close button, a click outside,
// or a second click on the icon. Opening it once sets mk_{blockId}_done.
export function MarkerRuntime({ block, runtime }: RuntimeRendererProps) {
  const p = block.props as MarkerProps;
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useKept<boolean>(runtime, block.id, 'seen', false);
  const rootRef = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const slide = runtime.currentSlide();
  const side = labelSide(p.labelPos, block.x, block.y, block.w, block.h, slide.width, slide.height);

  const show = (v: boolean) => {
    setOpen(v);
    if (v && !seen) {
      setSeen(true);
      runtime.setVariableByName(markerDoneVariableName(block.id), true);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown, true); };
  }, [open]);

  const hover = p.openOn === 'hover';
  const words = linkedParts(p.title, p.body, p.links);
  // A page opens beside the course; a slide link is the player's to follow.
  const said = (parts: TextPart[]) => parts.map((part, i) => {
    if (!part.to) return part.text;
    const slide = slideLink(part.to);
    if (!slide) return <a key={i} href={part.to} {...(/^mailto:/i.test(part.to) ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>{part.text}</a>;
    const follow = (e: MouseEvent) => { e.preventDefault(); setOpen(false); runtime.followSlideLink(slide); };
    return <a key={i} href={part.to} onClick={follow} onAuxClick={(e) => e.preventDefault()}>{part.text}</a>;
  });
  const gap = 10;
  return (
    <div
      ref={rootRef}
      className={`mk-block live ${open ? 'open' : ''}`}
      onPointerEnter={hover ? () => show(true) : undefined}
      onPointerLeave={hover ? () => setOpen(false) : undefined}
    >
      <button
        type="button"
        className={`mk-icon ${p.pulse && !seen ? 'pulse' : ''} ${seen ? 'seen' : ''}`}
        style={{ background: p.icon === 'image' && p.iconSrc ? `center / cover no-repeat url("${p.iconSrc}")` : p.color, color: p.iconColor }}
        aria-expanded={open}
        aria-controls={open ? labelId : undefined}
        aria-label={block.accLabel || p.title || 'More information'}
        onClick={() => show(!open)}
        onFocus={hover ? () => show(true) : undefined}
      >
        {p.icon !== 'image' && <MarkerGlyph icon={p.icon} number={p.iconNumber} />}
      </button>
      {open && (
        <div
          id={labelId}
          className="mk-label"
          role="dialog"
          aria-label={p.title || 'More information'}
          style={{
            width: p.labelW,
            ...(p.labelH ? { height: p.labelH } : {}),
            background: p.labelFill,
            borderColor: p.labelBorder,
            color: p.labelText,
            fontSize: p.fontSize ?? 15,
            ...(side.right ? { left: `calc(50% + ${gap}px)` } : { right: `calc(50% + ${gap}px)` }),
            ...(side.down ? { top: `calc(50% + ${gap}px)` } : { bottom: `calc(50% + ${gap}px)` })
          }}
        >
          <div className="mk-label-head">
            {p.title && <b>{said(words.title)}</b>}
            <button type="button" className="mk-label-close" onClick={() => setOpen(false)} aria-label="Close">×</button>
          </div>
          {p.body && <p>{said(words.body)}</p>}
        </div>
      )}
    </div>
  );
}
