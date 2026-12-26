import { useMemo } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { SLIDE_TEMPLATES, buildTemplateSlide } from '../shared/slideTemplates';
import type { Slide } from '../schema/types';
import { Modal } from './Modal';
import { SlidePreview } from './SlidePreview';

// Add a ready-made slide: a gallery of common slides in the course's own
// colors and fonts, then the author's saved templates.
export function NewSlideDialog() {
  const open = useUiStore((s) => s.tool === 'newSlide');
  if (!open) return null;
  return <Inner />;
}

const GROUPS = ['Content', 'Interactive', 'Question'] as const;

function Inner() {
  const saved = useProjectStore((s) => s.project.templates);
  const { addReadyMadeSlide, addSlideFromTemplate } = useProjectStore.getState();
  const close = () => useUiStore.getState().setTool(null);
  const slides = useMemo(() => new Map(SLIDE_TEMPLATES.map((t) => [t.id, buildTemplateSlide(t.id)!.slide])), []);

  return (
    <Modal title="Add a ready-made slide" onClose={close} width="860px">
      <p className="hint">The slides use your theme's colors and fonts. The new slide goes after the one you're on.</p>
      {GROUPS.map((g) => (
        <section key={g} className="ns-group" aria-label={g}>
          <h3 className="ns-head">{g}</h3>
          <div className="ns-grid">
            {SLIDE_TEMPLATES.filter((t) => t.group === g).map((t) => (
              <Card key={t.id} name={t.name} about={t.about} slide={slides.get(t.id)!} add={() => { addReadyMadeSlide(t.id); close(); }} />
            ))}
          </div>
        </section>
      ))}
      {!!saved?.length && (
        <section className="ns-group" aria-label="Your templates">
          <h3 className="ns-head">Your templates</h3>
          <div className="ns-grid">
            {saved.map((t) => (
              <Card key={t.id} name={t.name} slide={t.slide} add={() => { addSlideFromTemplate(t.id); close(); }} />
            ))}
          </div>
        </section>
      )}
    </Modal>
  );
}

// The button covers the whole card. The picture of the slide is not inside
// it, because a slide can hold buttons and fields of its own.
function Card({ name, about, slide, add }: { name: string; about?: string; slide: Slide; add: () => void }) {
  return (
    <div className="ns-card">
      <div className="ns-thumb" style={{ aspectRatio: `${slide.width} / ${slide.height}` }}><SlidePreview slide={slide} /></div>
      <button type="button" className="ns-name" onClick={add}>{name}</button>
      {about && <span className="ns-about">{about}</span>}
    </div>
  );
}
