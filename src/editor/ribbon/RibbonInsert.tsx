import { notify, notifyFailure } from '../notify';
import { tut, type TutTarget } from '../tutorials/targets';
import { symbolSlides } from '../../engine/symbols';
import { saveSelectionAsSymbol } from '../symbolNav';
import { makeDial, makeEssay, makeHowMany, makeScrollPanel, makeSurvey, makeTrueFalse } from '../../schema/factory';
import { useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../../state/projectStore';
import { useUiStore } from '../../state/uiStore';
import { Block, BlockType, ShapeKind, ShapeProps } from '../../schema/types';
import { ShapePicker } from '../../blocks/shape/ShapePicker';
import { ShapeSvg } from '../../blocks/shape/Canvas';
import { SHAPE_LABELS } from '../../blocks/shape/geometry';
import { Lucide } from '../lucide';
import { insertSvgText } from '../svgInsert';

// Insert shelf, laid out per the design artifact: horizontal groups with a
// compact icon+label button per insertable. The shape grid shows the core
// presets two rows deep; the full picker lives behind "All shapes".

const CORE_SHAPES: ShapeKind[] = [
  'rectangle', 'roundedRectangle', 'ellipse', 'triangle',
  'diamond', 'pentagon', 'hexagon', 'star',
  'arrowRight', 'arrowLeft', 'chevron', 'parallelogram',
  'plus', 'heart', 'lightningBolt', 'cloud'
];

const ICON_NAMES: Record<string, string> = {
  text: 'type',
  textEntry: 'text-cursor-input',
  image: 'image',
  video: 'video',
  audio: 'audio-lines',
  button: 'rectangle-horizontal',
  hotspot: 'mouse-pointer-click',
  multipleChoice: 'circle-dot',
  trueFalse: 'circle-check',
  matching: 'arrow-left-right',
  fillBlank: 'text-cursor',
  dragDrop: 'move',
  tabs: 'panels-top-left',
  statement: 'message-square',
  progress: 'gauge',
  timer: 'timer',
  code: 'code',
  line: 'minus',
  arrow: 'arrow-up-right',
  pen: 'pen-tool',
  svg: 'upload',
  flashcards: 'layers',
  sequence: 'list-ordered',
  slider: 'sliders-horizontal',
  checklist: 'list-checks',
  likert: 'chart-column',
  marker: 'circle-dot',
  table: 'table',
  cursor: 'mouse-pointer',
  zoomRegion: 'zoom-in',
  survey: 'message-square',
  results: 'chart-column',
  varDisplay: 'hash',
  labeledGraphic: 'map-pin',
  scenario: 'git-fork',
  model3d: 'box',
  panorama: 'globe',
  symbol: 'component'
};

// One icon family (Lucide) across the editor.
const ICONS = new Proxy({} as Record<string, JSX.Element>, {
  get: (_t, key: string) => <Lucide name={ICON_NAMES[key] ?? 'box'} size={18} />
});

function insertLine(addBlock: (type: BlockType, init?: (b: Block) => void) => void, withArrow: boolean) {
  addBlock('shape', (b) => {
    const p = b.props as ShapeProps;
    p.isLine = true;
    p.points = '0,50 100,50';
    p.fill = 'transparent';
    p.borderWidth = 3;
    if (withArrow) p.lineEnd = { type: 'triangle', size: 'md' };
    b.w = 260;
    b.h = 40;
  });
}

function MBtn({ icon, label, name, onClick }: { icon: string; label: string; name?: TutTarget; onClick: () => void }) {
  return (
    <button className="rbn-mbtn" {...(name && tut(name))} onClick={onClick}>
      {ICONS[icon]}
      <span>{label}</span>
    </button>
  );
}

// A ribbon button that opens a short menu of related inserts.
function MenuBtn({ icon, label, items }: { icon: string; label: string; items: { label: string; onClick: () => void }[] }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const onDown = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAt(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAt(null); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [at]);
  return (
    <div className="menu-anchor" ref={ref}>
      <button
        className="rbn-mbtn"
        aria-haspopup="menu"
        aria-expanded={!!at}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt((cur) => (cur ? null : { left: r.left, top: r.bottom + 4 }));
        }}
      >
        {ICONS[icon]}
        <span>{label} {'\u25BE'}</span>
      </button>
      {at && (
        <div className="menu" role="menu" style={{ position: 'fixed', left: at.left, top: at.top }}>
          {items.map((it) => (
            <button key={it.label} className="menu-item" role="menuitem" onClick={() => { setAt(null); it.onClick(); }}>{it.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function RibbonInsert() {
  const addBlock = useProjectStore((s) => s.addBlock);
  const project = useProjectStore((s) => s.project);
  const symbols = symbolSlides(project).filter((s) => s.id !== useProjectStore.getState().selection.slideId);
  // With a 3D model selected, Hotspot means a pin on the model, not a flat
  // click area dropped on top of it.
  const insertHotspot = () => {
    const st = useProjectStore.getState();
    const id = st.selection.blockId;
    const slide = st.project.slides.find((s) => s.id === st.selection.slideId);
    const sel = id ? slide?.layers.flatMap((l) => l.blocks).find((b) => b.id === id) : undefined;
    if (sel?.type === 'model3d' && (sel.props as { src?: string }).src) {
      const ui = useUiStore.getState();
      ui.setM3dPlacing(sel.id);
      ui.setRightTab('inspect');
      ui.setToast({
        message: 'Click the 3D model to add a hotspot on it.',
        action: { label: 'Add a flat hotspot instead', run: () => { useUiStore.getState().setM3dPlacing(null); addBlock('hotspot'); } }
      });
      return;
    }
    addBlock('hotspot');
  };
  const svgInput = useRef<HTMLInputElement>(null);
  // The shelf clips overflow (overflow-x: auto), so the popover renders with
  // position: fixed at the button's screen position instead of absolute.
  const [allShapesOpen, setAllShapesOpen] = useState<{ left: number; top: number } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!allShapesOpen) return;
    const onDown = (e: PointerEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setAllShapesOpen(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAllShapesOpen(null); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [allShapesOpen]);

  const pickShape = (kind: ShapeKind) => {
    addBlock('shape', (b) => { (b.props as ShapeProps).kind = kind; });
    setAllShapesOpen(null);
  };

  return (
    <>
      <div className="ribbon-group">
        <div className="ribbon-items">
          <div className="rbn-col">
            <MBtn icon="text" label="Text" name="insert-text" onClick={() => addBlock('text')} />
            <MBtn icon="table" label="Table" onClick={() => addBlock('table')} />
            <MenuBtn icon="marker" label="Marker" items={[
              { label: 'Marker', onClick: () => addBlock('marker') },
              { label: 'Mouse pointer', onClick: () => addBlock('cursor') },
              { label: 'Zoom region', onClick: () => addBlock('zoomRegion', (b) => {
                // Half the slide, in the slide's own shape.
                const st = useProjectStore.getState();
                const s = st.project.slides.find((x) => x.id === st.selection.slideId);
                if (s) { b.w = Math.round(s.width / 2); b.h = Math.round(s.height / 2); b.x = Math.round(s.width / 4); b.y = Math.round(s.height / 4); }
              }) }
            ]} />
          </div>
        </div>
        <span className="ribbon-group-title">Text</span>
      </div>

      <div className="ribbon-group">
        <div className="ribbon-items" style={{ alignItems: 'flex-start', gap: 10 }}>
          <div className="rbn-shape-grid" {...tut('insert-shapes')}>
            {CORE_SHAPES.map((kind) => (
              <button
                key={kind}
                className="rbn-shape-tile"
                title={SHAPE_LABELS[kind]}
                aria-label={SHAPE_LABELS[kind]}
                onClick={() => pickShape(kind)}
              >
                <ShapeSvg props={{ kind, fill: 'transparent', borderColor: 'currentColor', borderWidth: 1.5, cornerRadius: 2 }} />
              </button>
            ))}
          </div>
          <div className="rbn-grid2 rbn-shape-actions">
            <MBtn icon="line" label="Line" onClick={() => insertLine(addBlock, false)} />
            <MBtn icon="arrow" label="Arrow" onClick={() => insertLine(addBlock, true)} />
            <MBtn icon="svg" label="SVG" onClick={() => svgInput.current?.click()} />
            <input
              ref={svgInput}
              type="file"
              accept=".svg,image/svg+xml"
              hidden
              aria-label="Import an SVG file as shapes"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const { notes, shapes } = insertSvgText(await f.text());
                  if (notes.length) notify('SVG imported', `Added ${shapes} shape${shapes === 1 ? '' : 's'}. A few things came in differently:`, notes);
                } catch (err) {
                  notifyFailure('That SVG could not be imported', (err as Error).message || 'Save it again as a plain SVG and try once more.');
                }
              }}
            />
            <MBtn
              icon="pen"
              label="Custom"
              onClick={() => {
                addBlock('shape', (b) => { b.w = 300; b.h = 300; });
                const id = useProjectStore.getState().selection.blockId;
                if (id) useUiStore.getState().openPenEditor(id, 'shape');
              }}
            />
            <div className="menu-anchor rbn-span2" ref={popRef}>
              <button
                className="rbn-mbtn"
                aria-haspopup="menu"
                aria-expanded={!!allShapesOpen}
                onClick={(e) => {
                  if (allShapesOpen) { setAllShapesOpen(null); return; }
                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  setAllShapesOpen({ left: Math.round(r.left), top: Math.round(r.bottom + 4) });
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
                </svg>
                <span>All shapes {'▾'}</span>
              </button>
              {allShapesOpen && (
                <div
                  className="menu rbn-shapes-menu"
                  role="menu"
                  style={{ position: 'fixed', left: allShapesOpen.left, top: allShapesOpen.top }}
                >
                  <ShapePicker onPick={pickShape} />
                </div>
              )}
            </div>
          </div>
        </div>
        <span className="ribbon-group-title">Shapes</span>
      </div>

      <div className="ribbon-group">
        <div className="ribbon-items">
          <div className="rbn-col">
            <MenuBtn icon="image" label="Image" items={[
              { label: 'Image', onClick: () => addBlock('image') },
              { label: '3D model', onClick: () => addBlock('model3d') },
              { label: '360-degree picture', onClick: () => addBlock('panorama') },
              { label: 'Make a picture with AI', onClick: () => useUiStore.getState().setTool('aiPicture') },
              { label: 'Free media library', onClick: () => useUiStore.getState().setTool('mediaLibrary') },
              { label: 'Character', onClick: () => useUiStore.getState().setTool('character') },
              { label: 'Saved characters', onClick: () => useUiStore.getState().openCharacterLibrary() }
            ]} />
            <MenuBtn icon="video" label="Video" items={[
              { label: 'Video', onClick: () => addBlock('video') },
              { label: 'Record the screen', onClick: () => useUiStore.getState().setTool('screenRecord') },
              { label: 'Screen simulation', onClick: () => useUiStore.getState().setTool('simulation') }
            ]} />
            <MenuBtn icon="audio" label="Audio" items={[
              { label: 'Audio', onClick: () => addBlock('audio') },
              { label: 'Make a sound effect with AI', onClick: () => useUiStore.getState().setTool('aiSound') }
            ]} />
          </div>
        </div>
        <span className="ribbon-group-title">Media</span>
      </div>

      <div className="ribbon-group">
        <div className="ribbon-items">
          <div className="rbn-grid4">
            <MBtn icon="button" label="Button" name="insert-button" onClick={() => addBlock('button')} />
            <MBtn icon="hotspot" label="Hotspot" onClick={insertHotspot} />
            <MBtn icon="multipleChoice" label="Quiz" name="insert-quiz" onClick={() => addBlock('multipleChoice')} />
            <MBtn icon="trueFalse" label="True/False" onClick={() => addBlock('multipleChoice', makeTrueFalse)} />
            <MBtn icon="matching" label="Match" onClick={() => addBlock('matching')} />
            <MenuBtn icon="fillBlank" label="Fill Blank" items={[
              { label: 'Fill in the blank', onClick: () => addBlock('fillBlank') },
              { label: 'Text entry field', onClick: () => addBlock('textEntry') }
            ]} />
            <MBtn icon="dragDrop" label="Drag & Drop" onClick={() => addBlock('dragDrop')} />
            <MBtn icon="flashcards" label="Flashcards" onClick={() => addBlock('flashcards')} />
            <MBtn icon="sequence" label="Sequence" onClick={() => addBlock('sequence')} />
            <MBtn icon="labeledGraphic" label="Labeled Graphic" onClick={() => addBlock('labeledGraphic')} />
            <MBtn icon="scenario" label="Scenario" onClick={() => addBlock('scenario')} />
            <MenuBtn icon="survey" label="Survey" items={[
              { label: 'Survey question', onClick: () => addBlock('multipleChoice', makeSurvey) },
              { label: 'Essay', onClick: () => addBlock('fillBlank', makeEssay) },
              { label: 'How many', onClick: () => addBlock('fillBlank', makeHowMany) },
              { label: 'Likert scale', onClick: () => addBlock('likert') }
            ]} />
          </div>
        </div>
        <span className="ribbon-group-title">Interactive</span>
      </div>

      <div className="ribbon-group">
        <div className="ribbon-items">
          <div className="rbn-grid3">
            <MenuBtn icon="tabs" label="Panels" items={[
              { label: 'Tabs', onClick: () => addBlock('tabs') },
              { label: 'Scrolling panel', onClick: () => addBlock('group', makeScrollPanel) }
            ]} />
            <MBtn icon="statement" label="Statement" onClick={() => addBlock('statement')} />
            <MBtn icon="progress" label="Progress" onClick={() => addBlock('progress')} />
            <MBtn icon="timer" label="Timer" onClick={() => addBlock('timer')} />
            <MBtn icon="code" label="Code" onClick={() => addBlock('code')} />
            <MenuBtn icon="slider" label="Slider" items={[
              { label: 'Slider bar', onClick: () => addBlock('slider') },
              { label: 'Dial', onClick: () => addBlock('slider', makeDial) }
            ]} />
            <MBtn icon="checklist" label="Checklist" onClick={() => addBlock('checklist')} />
            <MenuBtn icon="results" label="Results" items={[
              { label: 'Results', onClick: () => addBlock('results') },
              { label: 'Score or value', onClick: () => addBlock('varDisplay') }
            ]} />
            <MenuBtn icon="symbol" label="Symbol" items={[
            ...symbols.map((s) => ({ label: s.name, onClick: () => { useProjectStore.getState().insertSymbol(s.id); } })),
            { label: 'Save selection as symbol', onClick: () => {
              if (!useProjectStore.getState().selection.blockId) { useUiStore.getState().setToast({ message: 'Select the objects to reuse first, then save them as a symbol.' }); return; }
              saveSelectionAsSymbol();
            } }
          ]} />
          </div>
        </div>
        <span className="ribbon-group-title">Widgets</span>
      </div>

    </>
  );
}
