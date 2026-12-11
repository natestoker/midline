import { useUiStore } from '../state/uiStore';
import { Modal } from './Modal';

// Shown once after a Storyline file opens: what came across, and the list of
// things that could not be converted, grouped by slide.
export function StoryImportReport() {
  const report = useUiStore((s) => s.storyImportReport);
  const close = () => useUiStore.getState().setStoryImportReport(null);
  if (!report) return null;
  const bySlide = new Map<string, string[]>();
  for (const w of report.warnings) {
    const i = w.indexOf(': ');
    const slide = i > 0 ? w.slice(0, i) : 'Course';
    bySlide.set(slide, [...(bySlide.get(slide) ?? []), i > 0 ? w.slice(i + 2) : w]);
  }
  return (
    <Modal title={`${report.saved ? 'Saved' : 'Opened'} ${report.fileName}`} onClose={close} width="min(680px, 92vw)">
      <div className="story-report">
        <p className="story-report-lead">
          {report.slides} {report.slides === 1 ? 'slide' : 'slides'} {report.saved ? 'saved' : 'imported'}.{' '}
          {report.saved
            ? (report.warnings.length === 0 ? 'Everything in the project had a Storyline form.' : 'A few things were saved differently or left out; they are listed below. Open the file in Storyline to check it.')
            : report.warnings.length === 0
            ? 'Everything in the file had an equivalent.'
            : `${report.warnings.length} ${report.warnings.length === 1 ? 'thing needs' : 'things need'} a look. Triggers that could not be converted are kept as JavaScript triggers that say what the original did.`}
        </p>
        {report.kept && report.kept.length > 0 && (
          <div className="story-report-kept">
            <h3>Kept as JavaScript triggers</h3>
            <p>Storyline has no built-in form for these, so each object got a JavaScript trigger that plays them. Nothing was lost. They play in the published course (Storyline 360 build 3.98 or later), not in Storyline's preview.</p>
            <ul>{report.kept.map((k, i) => <li key={i}>{k}</li>)}</ul>
          </div>
        )}
        {bySlide.size > 0 && (
          <div className="story-report-list">
            {[...bySlide].map(([slide, notes]) => (
              <section key={slide}>
                <h3>{slide}</h3>
                <ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
              </section>
            ))}
          </div>
        )}
        <div className="story-report-foot">
          <button className="btn" onClick={() => { void navigator.clipboard?.writeText(report.warnings.join('\n')); }}>Copy list</button>
          <button className="btn" title="Save this report as a Markdown file to keep with the course" onClick={() => {
            const md = `# ${report.saved ? 'Saved' : 'Opened'} ${report.fileName}\n\n${report.slides} ${report.slides === 1 ? 'slide' : 'slides'}. ${report.warnings.length} ${report.warnings.length === 1 ? 'note' : 'notes'}.\n\n` +
              (report.kept?.length ? `## Kept as JavaScript triggers (play when published)\n\n${report.kept.map((k) => `- ${k}`).join('\n')}\n\n` : '') +
              [...bySlide].map(([slide, notes]) => `## ${slide}\n\n${notes.map((n) => `- ${n}`).join('\n')}\n`).join('\n');
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
            a.download = `${report.fileName.replace(/\.[^.]+$/, '')}-report.md`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 4000);
          }}>Save report</button>
          <button className="btn btn-accent" onClick={close}>Done</button>
        </div>
      </div>
    </Modal>
  );
}
