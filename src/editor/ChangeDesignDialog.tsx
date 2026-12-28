import { useEffect, useMemo, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { SLIDE_DESIGNS, designSlide, suggestedFamily, whyNoDesign, type DesignInfo } from '../shared/slideDesigns';
import { Modal } from './Modal';
import { SlidePreview } from './SlidePreview';
import { textMeasurer } from './measureText';

// Change design: the slide on the stage, with its own words, in every design.
export function ChangeDesignDialog() {
  const open = useUiStore((s) => s.tool === 'changeDesign');
  if (!open) return null;
  return <Inner />;
}

const TABS: { id: DesignInfo['family']; label: string }[] = [
  { id: 'title', label: 'Title slides' },
  { id: 'content', label: 'Slides with points' }
];

function Inner() {
  const project = useProjectStore((s) => s.project);
  const slideId = useProjectStore((s) => s.selection.slideId);
  const slide = project.slides.find((s) => s.id === slideId);
  const close = () => useUiStore.getState().setTool(null);
  const no = !slide ? 'Pick a slide first.'
    : project.viewing ? 'You\'re looking at a translation. Switch to the original language to change the design.'
      : whyNoDesign(slide);
  const [family, setFamily] = useState<DesignInfo['family']>(() => (slide && !no ? suggestedFamily(slide) : 'title'));
  // Measured again once the theme's fonts are in.
  const [fonts, setFonts] = useState(0);
  // A translation belongs to its text box, so a list stays one box in a
  // course with more languages.
  const splitLists = !project.languages?.length;
  const made = useMemo(() => {
    if (!slide || no) return [];
    const { measure, done } = textMeasurer();
    try {
      return SLIDE_DESIGNS.filter((d) => d.family === family).map((info) => ({ info, result: designSlide(slide, info.id, project.theme, measure, { splitLists }) }));
    } finally { done(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide, no, family, project.theme, splitLists, fonts]);
  useEffect(() => {
    let on = true;
    void document.fonts?.ready.then(() => { if (on) setFonts((n) => n + 1); });
    return () => { on = false; };
  }, [family]);

  return (
    <Modal title="Change design" onClose={close} width="980px">
      {no ? <p className="hint">{no}</p> : (
        <>
          <p className="hint">Your slide's own words, pictures and buttons in other layouts. Triggers and animations stay on them. Plain shapes are drawn again, and one undo puts the old layout back.</p>
          <div className="cd-tabs" role="group" aria-label="Kind of slide">
            {TABS.map((t) => (
              <button key={t.id} type="button" className="btn" aria-pressed={family === t.id} onClick={() => setFamily(t.id)}>{t.label}</button>
            ))}
          </div>
          {made.every((m) => !m.result) ? (
            <p className="hint">These need two or more points on the slide, such as a list or a few short headings with text under them. Try Title slides instead.</p>
          ) : (
            <div className="ns-grid cd-grid">
              {made.map(({ info, result }) => result && (
                <div key={info.id} className="ns-card" data-design={info.id}>
                  <div className="ns-thumb" style={{ aspectRatio: `${result.slide.width} / ${result.slide.height}` }}><SlidePreview slide={result.slide} /></div>
                  <button type="button" className="ns-name" disabled={!result.fits} onClick={() => {
                    useProjectStore.getState().applyDesign(result.slide);
                    close();
                    useUiStore.getState().setToast({ message: `Design changed to ${info.name}`, action: { label: 'Undo', run: () => useProjectStore.getState().undo() } });
                  }}>{info.name}</button>
                  {!result.fits && <span className="ns-about">Too much text for this one</span>}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
