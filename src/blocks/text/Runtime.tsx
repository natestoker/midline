import { useEffect, useLayoutEffect, useRef, type MouseEvent, type SyntheticEvent } from 'react';
import type { RuntimeRendererProps } from '../blockApi';
import type { TextProps } from '../../schema/types';
import { textStyle, textContentStyle } from './Canvas';
import { buildUnits, applyTextAnim, type TextUnit } from './textAnim';
import { useShrinkFit } from './fit';
import { paragraphElements, paragraphStarts, showParagraphs } from '../../shared/paragraphs';
import { motionReduced } from '../emphasis';
import { openLinksOutside, slideLink } from '../../shared/links';

export function TextRuntime({ block, runtime, t }: RuntimeRendererProps) {
  const props = block.props as TextProps;
  const ref = useRef<HTMLDivElement>(null);
  const outerRef = useRef<HTMLDivElement>(null);
  const unitsRef = useRef<TextUnit[] | null>(null);
  const parasRef = useRef<HTMLElement[]>([]);
  const byParagraph = t !== undefined && !!paragraphStarts(block);
  const anim = props.textAnim ?? 'none';
  const animated = anim !== 'none';

  // Storyline-style references: %VariableName% and built-ins like
  // %SlideNumber% resolve to live values. The Player re-renders on every
  // runtime change, so the text stays current as variables move.
  const html = runtime ? runtime.substituteReferences(props.html) : props.html;

  // Own the innerHTML imperatively so React's reconciler never wipes the
  // per-unit spans we inject for the animation. Rebuild whenever the content
  // or animation changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = html;
    openLinksOutside(el);
    parasRef.current = byParagraph ? paragraphElements(el) : [];
    unitsRef.current = animated ? buildUnits(el, anim) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, anim, byParagraph]);

  // Before the paint, so a paragraph that has not started never flashes.
  useLayoutEffect(() => {
    if (byParagraph) showParagraphs(parasRef.current, block, t!, motionReduced());
  }, [html, anim, byParagraph, block, t]);

  // Recompute animation state on every t change. Stateless: progress is a
  // pure function of t, so scrubbing the seekbar reverses it.
  useEffect(() => {
    if (!ref.current || !animated) return;
    const start = block.timing?.start ?? 0;
    const win = 0.8;
    let p = 1;
    if (t === undefined) p = 1;
    else if (t < start) p = 0;
    else p = Math.min(1, (t - start) / win);
    applyTextAnim(ref.current, anim, p, unitsRef.current);
  }, [t, anim, animated, block.timing?.start]);

  useShrinkFit(outerRef, ref, props.autofit === 'shrink', [html, props.fontSize, props.fontFamily, props.columns, props.direction, props.lineHeight, block.w, block.h]);

  // A link in the words of an object that can be clicked or dragged is still a
  // link: the object doesn't react to it.
  const ownLink = (e: SyntheticEvent) => { if ((e.target as HTMLElement).closest?.('a[href]')) e.stopPropagation(); };
  const follow = (e: MouseEvent) => {
    ownLink(e);
    const to = slideLink((e.target as HTMLElement).closest?.('a[href]')?.getAttribute('href'));
    if (!to) return;
    e.preventDefault();
    runtime?.followSlideLink(to);
  };

  // ref points at the inner content element (normal block flow), so animated
  // word/letter spans flow inline; the outer .text-block handles valign.
  return (
    <div ref={outerRef} className="text-block" data-theme-font={props.fontFamily ? undefined : ''} style={textStyle(props)} onClick={follow} onAuxClick={(e) => { if (slideLink((e.target as HTMLElement).closest?.('a[href]')?.getAttribute('href'))) e.preventDefault(); }} onPointerDown={ownLink} onKeyDown={(e) => { if (e.key === 'Enter') ownLink(e); }}>
      <div ref={ref} className="text-content" style={textContentStyle(props)} />
    </div>
  );
}
