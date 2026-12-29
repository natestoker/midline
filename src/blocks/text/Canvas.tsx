import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { CanvasRendererProps } from '../blockApi';
import type { TextProps } from '../../schema/types';
import { ensureFont, fontStack, substituteFont, weightFromName } from '../../shared/fonts';
import { getMathRenderer } from '../../shared/mathHook';
import { useShrinkFit } from './fit';
import { paragraphElements, paragraphStarts, showParagraphs } from '../../shared/paragraphs';
import { linkAddress, slideLink, SLIDE_LINK } from '../../shared/links';
import { useProjectStore } from '../../state/projectStore';
import { PreviewProject } from '../../state/previewProject';
import { useUiStore } from '../../state/uiStore';
import { Lucide } from '../../editor/lucide';

// Inline rich text via contentEditable with a small formatting toolbar.
// Double-click to edit; a floating toolbar offers bold/italic/underline,
// lists, and links through document.execCommand (adequate for course copy
// and keeps the block a lightweight island of HTML). Blur commits as one
// undo step.

// The outer box handles sizing, overflow, and VERTICAL alignment (a flex
// column). The text content itself lives in a separate inner element
// (textContentStyle) so that inline word/letter spans injected for text
// animations flow horizontally - if they were direct children of the flex
// column, each word became a flex item on its own line.
export function textStyle(props: TextProps): CSSProperties {
  if (props.fontFamily) { ensureFont(props.fontFamily); const sub = substituteFont(props.fontFamily); if (sub) ensureFont(sub); }
  const valign = props.valign ?? 'top';
  return {
    width: '100%',
    height: '100%',
    // A box with its own margins (imported, or set in Properties) uses
    // only those; the 8 px .text-block padding is for boxes without.
    ...(props.inset ? { padding: 0 } : {}),
    overflowY: props.scroll ? 'auto' : 'visible',
    overflowX: props.scroll ? 'hidden' : 'visible',
    display: 'flex',
    flexDirection: 'column',
    // `safe` keeps the START of the text visible when the content is taller
    // than the box: without it, flex centering/end-alignment pushes the first
    // line up out of view (top "pushed down", bottom "pushed up") once the
    // box is too short. safe falls back to flex-start in that overflow case.
    justifyContent: valign === 'top' ? 'flex-start' : valign === 'bottom' ? 'safe flex-end' : 'safe center',
    // Sideways and stacked text: the box keeps its place and size; the
    // lines run top to bottom. Rotate 270 is the 90 one turned over.
    ...(props.direction ? {
      writingMode: 'vertical-rl' as const,
      ...(props.direction === 'stacked' ? { textOrientation: 'upright' as const } : {}),
      ...(props.direction === 'rot270' ? { transform: 'rotate(180deg)' } : {})
    } : {}),
    ...(props.rtl ? { direction: 'rtl' as const } : {})
  };
}

export function textContentStyle(props: TextProps): CSSProperties {
  if (props.fontFamily) { ensureFont(props.fontFamily); const sub = substituteFont(props.fontFamily); if (sub) ensureFont(sub); }
  return {
    fontSize: props.fontSize,
    color: props.color || undefined,
    // A weight family ("Gotham Black") keeps its weight in the stand-in font.
    fontWeight: props.fontWeight ?? (props.bold ? 700 : (props.fontFamily ? weightFromName(props.fontFamily) ?? undefined : undefined)),
    fontFamily: props.fontFamily ? fontStack(props.fontFamily) : undefined,
    textAlign: props.align,
    ...(props.direction ? { height: '100%' } : { width: '100%' }),
    ...(props.columns && props.columns > 1 ? { columnCount: props.columns, columnGap: props.columnGap ?? 24 } : {}),
    lineHeight: props.lineHeight ?? 1.35,
    letterSpacing: props.letterSpacing ? `${props.letterSpacing}px` : undefined,
    paddingTop: props.inset?.top || undefined,
    paddingRight: props.inset?.right || undefined,
    paddingBottom: props.inset?.bottom || undefined,
    paddingLeft: props.inset?.left || undefined
  };
}

// What createBlock puts in a new text box.
const PROMPT_TEXT = 'Type your text here';

function exec(cmd: string, value?: string) {
  document.execCommand(cmd, false, value);
}

// Rewrite presentational tags the browser's execCommand emits into the
// semantic equivalents so exported/authored HTML uses correct elements:
// <b>->'<strong>', <i>->'<em>', <font>-color spans stay as-is. Runs once on
// commit so editing stays fast.
function toSemanticHtml(html: string): string {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const swap = (from: string, to: string) => {
    tmp.querySelectorAll(from).forEach((el) => {
      const rep = document.createElement(to);
      while (el.firstChild) rep.appendChild(el.firstChild);
      for (const a of Array.from(el.attributes)) rep.setAttribute(a.name, a.value);
      el.replaceWith(rep);
    });
  };
  swap('b', 'strong');
  swap('i', 'em');
  return tmp.innerHTML;
}

// onHeight: what "Resize box to fit text" changes; a shape with words passes its
// own, since its words may fill only part of it.
export function TextCanvas({ block, preview, onUpdateProps, onHeight }: CanvasRendererProps & { onHeight?: (h: number) => void }) {
  const props = block.props as TextProps;
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // A box that was just added from Insert opens ready to type in.
  const newId = useUiStore((s) => s.editNewTextId);
  useEffect(() => {
    if (newId === block.id && !preview) { useUiStore.getState().setEditNewTextId(null); setEditing(true); }
  }, [newId, block.id, preview]);
  // The selection inside the editable, saved on every keyboard/mouse move.
  // The format <select> steals focus when opened, collapsing the live
  // selection, so we restore this range before applying formatBlock.
  const savedRange = useRef<Range | null>(null);
  // Autofit: shrink the words to the box, or grow the box to the words.
  const otherProject = useContext(PreviewProject);
  const viewOuter = useRef<HTMLDivElement>(null);
  const viewInner = useRef<HTMLDivElement>(null);
  const fitDeps = [editing, props.html, props.fontSize, props.fontFamily, props.columns, props.direction, props.lineHeight, props.inset, block.w, block.h];
  useShrinkFit(viewOuter, viewInner, props.autofit === 'shrink' && !editing, fitDeps);
  useLayoutEffect(() => {
    // A cover or an earlier version is only looked at.
    if (props.autofit !== 'grow' || editing || props.direction || otherProject) return;
    const o = viewOuter.current, i = viewInner.current;
    if (!o || !i) return;
    const run = () => {
      const pad = parseFloat(getComputedStyle(o).paddingTop) + parseFloat(getComputedStyle(o).paddingBottom);
      const need = Math.ceil(i.getBoundingClientRect().height / (o.getBoundingClientRect().height / o.offsetHeight || 1) + pad);
      if (!(need > 0 && Math.abs(need - block.h) > 1)) return;
      if (onHeight) onHeight(need);
      else useProjectStore.getState().updateBlock(block.id, (b) => { b.h = need; }, false);
    };
    run();
    document.fonts?.ready.then(run).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, fitDeps);
  // Scrubbing the timeline shows the paragraphs that have come in by then.
  const byParagraph = !preview && !editing && !!paragraphStarts(block);
  const scrubT = useUiStore((s) => (byParagraph ? s.scrubT : null));
  useLayoutEffect(() => {
    const root = viewInner.current;
    if (!root || !byParagraph || scrubT === null) return;
    const els = paragraphElements(root);
    showParagraphs(els, block, scrubT);
    return () => showParagraphs(els, block, null);
  }, [byParagraph, scrubT, block]);
  // Equation popover: LaTeX in, MathML out (editor only, see mathHook).
  const mathRender = getMathRenderer();
  const [link, setLink] = useState<{ to: string; had: boolean; bad: boolean } | null>(null);
  const [math, setMath] = useState<{ latex: string; display: boolean; target: HTMLElement | null } | null>(null);
  const insertMath = () => {
    if (!math || !mathRender || !math.latex.trim()) { setMath(null); return; }
    const html = mathRender(math.latex.trim(), math.display);
    ref.current?.focus();
    if (math.target && ref.current?.contains(math.target)) {
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      math.target.replaceWith(tmp.firstChild!);
    } else {
      restoreRange();
      exec('insertHTML', html + '\u200B');
    }
    setMath(null);
  };

  useEffect(() => {
    if (editing && ref.current) {
      ref.current.innerHTML = props.html;
      ref.current.focus();
      // The starting words are only a prompt: typing replaces them.
      if (ref.current.textContent === PROMPT_TEXT) window.getSelection()?.selectAllChildren(ref.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  // The toolbar sits inside the scaled slide; undo that scale so its buttons
  // keep their real size, and keep it inside the canvas.
  const canvasScale = useUiStore((s) => s.canvasScale) || 1;
  const barRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = barRef.current;
    const area = bar?.closest('.canvas-area')?.getBoundingClientRect();
    if (!editing || !bar || !area) return;
    bar.style.left = '0px';
    bar.style.top = '';
    bar.classList.remove('below');
    const r = bar.getBoundingClientRect();
    const over = r.right - (area.right - 8);
    if (over > 0) bar.style.left = `${-Math.min(over, Math.max(0, r.left - area.left - 8)) / canvasScale}px`;
    if (r.top < area.top) bar.classList.add('below');
  }, [editing, canvasScale]);

  const saveRange = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) {
      savedRange.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreRange = () => {
    const sel = window.getSelection();
    if (sel && savedRange.current) {
      sel.removeAllRanges();
      sel.addRange(savedRange.current);
    }
  };

  // Wrap the current block in a semantic tag (P, H1..H6). formatBlock needs a
  // live selection inside the editable, so refocus + restore first.
  const setBlockTag = (tag: string) => {
    if (!tag) return;
    ref.current?.focus();
    restoreRange();
    exec('formatBlock', tag);
  };

  // A link that leads to a slide: "next", "previous" or a slide's id. The
  // whole of a link is changed, not only the part that is selected.
  const linkToSlide = (to: string) => {
    ref.current?.focus();
    restoreRange();
    const at = window.getSelection()?.anchorNode;
    const link = (at instanceof Element ? at : at?.parentElement)?.closest('a');
    if (link && ref.current?.contains(link)) window.getSelection()?.selectAllChildren(link);
    exec('createLink', SLIDE_LINK + to);
    saveRange();
  };

  // Empty takes the link away.
  const applyLink = (typed: string) => {
    const to = linkAddress(typed);
    if (typed.trim() && !to) { setLink((l) => l && { ...l, bad: true }); return; }
    setLink(null);
    ref.current?.focus();
    restoreRange();
    if (to) exec('createLink', to); else exec('unlink');
    saveRange();
  };

  const commit = () => {
    const html = toSemanticHtml(ref.current?.innerHTML ?? props.html);
    onUpdateProps((p: TextProps) => { p.html = html; });
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="text-edit-wrap" style={{ width: '100%', height: '100%', '--unscale': 1 / canvasScale } as CSSProperties}>
        {/* Toolbar uses onMouseDown+preventDefault so the selection in the
            editable is not lost when a button is pressed. */}
        <div ref={barRef} className="rte-toolbar" onMouseDown={(e) => e.preventDefault()} onPointerDown={(e) => e.stopPropagation()}>
          {/* Block-level semantic tag. The <select> takes focus (unlike the
              mousedown-prevented buttons), so onBlur below is guarded to not
              commit when focus lands on the toolbar. */}
          <select
            className="rte-select"
            defaultValue=""
            title="Paragraph / heading style"
            onMouseDown={(e) => e.stopPropagation()}
            onChange={(e) => { setBlockTag(e.target.value); e.target.selectedIndex = 0; }}
          >
            <option value="" disabled>Style…</option>
            <option value="P">Paragraph</option>
            <option value="H1">Heading 1</option>
            <option value="H2">Heading 2</option>
            <option value="H3">Heading 3</option>
            <option value="H4">Heading 4</option>
            <option value="H5">Heading 5</option>
            <option value="H6">Heading 6</option>
          </select>
          <span className="rte-sep" />
          <button onClick={() => exec('bold')} title="Strong (bold)"><b>B</b></button>
          <button onClick={() => exec('italic')} title="Emphasis (italic)"><i>I</i></button>
          <button onClick={() => exec('underline')} title="Underline"><u>U</u></button>
          <span className="rte-sep" />
          <button onClick={() => exec('insertUnorderedList')} title="Bulleted list" aria-label="Bulleted list"><Lucide name="list" size={15} /></button>
          <button onClick={() => exec('insertOrderedList')} title="Numbered list" aria-label="Numbered list"><Lucide name="list-ordered" size={15} /></button>
          <span className="rte-sep" />
          <button onClick={() => exec('justifyLeft')} title="Align left" aria-label="Align left"><Lucide name="align-left" size={15} /></button>
          <button onClick={() => exec('justifyCenter')} title="Center" aria-label="Center"><Lucide name="align-center" size={15} /></button>
          <button onClick={() => exec('justifyRight')} title="Align right" aria-label="Align right"><Lucide name="align-right" size={15} /></button>
          <span className="rte-sep" />
          <button
            onClick={() => {
              const at = window.getSelection()?.anchorNode;
              const link = (at instanceof Element ? at : at?.parentElement)?.closest('a');
              const inside = !!link && !!ref.current?.contains(link);
              // The whole link is changed, not only the part that is selected.
              if (inside) window.getSelection()?.selectAllChildren(link!);
              saveRange();
              const href = inside ? link!.getAttribute('href') : null;
              setMath(null);
              setLink({ to: slideLink(href) ? '' : (href ?? '').replace(/^mailto:/, ''), had: inside, bad: false });
            }}
            title="Link"
            aria-label="Link"
          ><Lucide name="link" size={15} /></button>
          <select
            className="rte-select rte-slide-link"
            defaultValue=""
            title="Link the selected words to a slide"
            aria-label="Link to a slide"
            onMouseDown={(e) => { e.stopPropagation(); saveRange(); }}
            onChange={(e) => { if (e.target.value) linkToSlide(e.target.value); e.target.selectedIndex = 0; }}
          >
            <option value="" disabled>To slide…</option>
            <option value="next">Next slide</option>
            <option value="previous">Previous slide</option>
            {useProjectStore.getState().project.slides.map((s, i) => <option key={s.id} value={s.id}>{`${i + 1}. ${s.name}`}</option>)}
          </select>
          <button onClick={() => exec('removeFormat')} title="Clear formatting" aria-label="Clear formatting"><Lucide name="remove-formatting" size={15} /></button>
          {mathRender && (
            <>
              <span className="rte-sep" />
              <button onClick={() => { saveRange(); setMath({ latex: '', display: false, target: null }); }} title="Insert an equation (LaTeX)" aria-label="Insert equation">{'\u221A'}x</button>
            </>
          )}
        </div>
        {link && (
          <div className="rte-math rte-link" role="group" aria-label="Link" onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}
            onBlur={(e) => {
              const wrap = e.currentTarget.closest('.text-edit-wrap');
              if (wrap && e.relatedTarget && wrap.contains(e.relatedTarget as Node)) return;
              setLink(null);
              commit();
            }}>
            <label>Web page or email address
              <input className="input" autoFocus spellCheck={false} placeholder="https://example.com" value={link.to} aria-invalid={link.bad} aria-describedby={link.bad ? 'rte-link-bad' : undefined}
                onChange={(e) => setLink({ ...link, to: e.target.value, bad: false })}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') { e.preventDefault(); applyLink(link.to); }
                  if (e.key === 'Escape') { e.preventDefault(); setLink(null); ref.current?.focus(); restoreRange(); }
                }} />
            </label>
            {link.bad && <p id="rte-link-bad" role="alert">That is not a web or email address.</p>}
            <div className="rte-link-row">
              {link.had && <button type="button" className="btn btn-sm" onClick={() => applyLink('')}>Remove link</button>}
              <button type="button" className="btn btn-sm btn-accent" onClick={() => applyLink(link.to)}>{link.had ? 'Update' : 'Add link'}</button>
            </div>
          </div>
        )}
        {math && (
          <div className="rte-math" role="group" aria-label="Equation" onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
            <textarea
              className="input rte-math-input"
              autoFocus
              rows={2}
              spellCheck={false}
              aria-label="Equation in LaTeX"
              placeholder={'\\frac{a}{b} + x^2'}
              value={math.latex}
              onChange={(e) => setMath({ ...math, latex: e.target.value })}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); insertMath(); }
                if (e.key === 'Escape') { e.preventDefault(); setMath(null); ref.current?.focus(); }
              }}
              onBlur={(e) => {
                // Leaving the text altogether from here still saves it.
                const wrap = e.currentTarget.closest('.text-edit-wrap');
                if (wrap && e.relatedTarget && wrap.contains(e.relatedTarget as Node)) return;
                setMath(null);
                commit();
              }}
            />
            {math.latex.trim() && <div className="rte-math-preview" aria-hidden="true" dangerouslySetInnerHTML={{ __html: mathRender!(math.latex, math.display) }} />}
            <label className="rte-math-display"><input type="checkbox" checked={math.display} onChange={(e) => setMath({ ...math, display: e.target.checked })} /> On its own line</label>
            <button type="button" className="btn btn-sm btn-accent" onClick={insertMath}>{math.target ? 'Update' : 'Insert'}</button>
          </div>
        )}
        <div
          ref={ref}
          className="text-block editing"
          data-theme-font={props.fontFamily ? undefined : ''}
          // Editing is a single element: merge outer + content styling. It is a
          // plain block, so the words keep their place from top to bottom.
          style={{ ...textStyle(props), ...textContentStyle(props), display: 'block', alignContent: props.valign === 'bottom' ? 'safe end' : props.valign === 'center' ? 'safe center' : 'start' }}
          contentEditable
          suppressContentEditableWarning
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            // F1 goes on to the editor, so a tutorial can be reached while typing.
            if (e.key !== 'F1') e.stopPropagation();
            // Escape: keep the words and go back to the object.
            if (e.key === 'Escape') {
              e.preventDefault();
              const stage = e.currentTarget.closest<HTMLElement>('.stage');
              commit();
              stage?.focus({ preventScroll: true });
            }
          }}
          onKeyUp={saveRange}
          onMouseUp={() => { if (ref.current?.textContent === PROMPT_TEXT) window.getSelection()?.selectAllChildren(ref.current); saveRange(); }}
          onDoubleClick={(e) => {
            // Double-click an equation to change it.
            const hit = (e.target as HTMLElement).closest('.ml-math') as HTMLElement | null;
            if (hit && mathRender) { e.preventDefault(); setMath({ latex: hit.dataset.latex ?? '', display: hit.dataset.display === '1', target: hit }); }
          }}
          onBlur={(e) => {
            // Interacting with the toolbar (the format select) blurs the
            // editable; don't commit/teardown while focus is still inside our
            // own edit wrapper.
            const wrap = e.currentTarget.closest('.text-edit-wrap');
            if (wrap && e.relatedTarget && wrap.contains(e.relatedTarget as Node)) return;
            commit();
          }}
        />
      </div>
    );
  }

  return (
    <div
      ref={viewOuter}
      className="text-block"
      data-theme-font={props.fontFamily ? undefined : ''}
      style={textStyle(props)}
      onDoubleClick={() => setEditing(true)}
    >
      <div ref={viewInner} className="text-content no-links" style={textContentStyle(props)} dangerouslySetInnerHTML={{ __html: props.html }} />
    </div>
  );
}
