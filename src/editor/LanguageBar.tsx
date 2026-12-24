import { useMemo } from 'react';
import { ownCounts, languageName, sourceCode, type SlotKind, matchOriginal } from '../engine/languages';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';

// Status bar: which of the course's languages is on the canvas.
export function LanguagePicker() {
  const project = useProjectStore((s) => s.project);
  const viewLanguage = useProjectStore((s) => s.viewLanguage);
  if (!project.languages?.length) return null;
  return (
    <select
      className="status-language" aria-label="Language on the canvas" title="Language on the canvas"
      value={project.viewing?.code ?? ''}
      onChange={(e) => (e.target.value === 'manage' ? useUiStore.getState().setTool('translate') : viewLanguage(e.target.value || null))}
    >
      <option value="">{languageName(sourceCode(project))}, original</option>
      {project.languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
      <option value="manage">Languages and translation...</option>
    </select>
  );
}

const MATCH: { kind: SlotKind; label: string; hint: string }[] = [
  { kind: 'timing', label: 'Timing', hint: 'Use the original timing on this slide again' },
  { kind: 'media', label: 'Media', hint: 'Use the original pictures, video, sound and captions on this slide again' },
  { kind: 'place', label: 'Size and position', hint: 'Use the original sizes, positions and font sizes on this slide again' }
];

// Above the canvas while working in another language: what belongs to it, and
// the way back.
export function LanguageStrip() {
  const project = useProjectStore((s) => s.project);
  const slideId = useProjectStore((s) => s.selection.slideId);
  const mutate = useProjectStore((s) => s.mutate);
  const viewLanguage = useProjectStore((s) => s.viewLanguage);
  const counts = useMemo(() => ownCounts(project, slideId), [project, slideId]);
  const language = project.languages?.find((l) => l.code === project.viewing?.code);
  if (!language) return null;
  return (
    <section className="lang-strip" aria-label="Working in another language">
      <p><strong>{language.name}.</strong> Text, media, timing, size and position, and resources you change here are for this language only. Anything else changes in every language.</p>
      <div className="lang-strip-match" role="group" aria-label="Match the original on this slide">
        <span>Match the original:</span>
        {MATCH.map((m) => (
          <button key={m.kind} type="button" className="btn" disabled={!counts[m.kind]} title={m.hint} onClick={() => mutate((p) => matchOriginal(p, slideId, m.kind))}>{m.label}</button>
        ))}
      </div>
      <button type="button" className="btn btn-accent" onClick={() => viewLanguage(null)}>Back to the original</button>
    </section>
  );
}
