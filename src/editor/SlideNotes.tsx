import { useCurrentSlide, useProjectStore } from '../state/projectStore';

// The slide's speaker notes in the space a timeline would take, for a slide
// without one. The same words as Speaker notes in the Slide settings.
export function SlideNotes() {
  const slide = useCurrentSlide();
  const mutate = useProjectStore((s) => s.mutate);
  if (!slide || slide.master) return null;
  return (
    <label className="timeline-notes">
      <span>Speaker notes</span>
      <textarea
        className="input textarea"
        aria-label="Speaker notes under the slide"
        placeholder="What to say on this slide. Bake narration can read it aloud, and learners see it if the Notes tab is on."
        value={slide.notes ?? ''}
        onChange={(e) => mutate((p) => { const s = p.slides.find((x) => x.id === slide.id); if (s) s.notes = e.target.value || undefined; })}
      />
    </label>
  );
}
