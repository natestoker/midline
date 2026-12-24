import { useRef } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import type { StoryOriginalReport } from '../publish/storyExport';
import { Modal } from './Modal';
import { saveAsStory } from './saveStory';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
// What became of the slides of the file the course was opened from.
function originalLines(o: StoryOriginalReport): string[] {
  return [
    ...(o.same ? [`${count(o.same, 'slide is', 'slides are')} exactly as Storyline saved ${o.same === 1 ? 'it' : 'them'}.`] : []),
    ...(o.patched ? [`${count(o.patched, 'edited slide', 'edited slides')}: only what you changed was written.`] : []),
    ...(o.added ? [`${count(o.added, 'new slide was', 'new slides were')} added.`] : []),
    ...(o.removed ? [`${count(o.removed, 'slide was', 'slides were')} taken out.`] : []),
    ...(o.rebuilt.length ? [`${count(o.rebuilt.length, 'edited slide was', 'edited slides were')} written new, so anything Midline has no equivalent for is gone from ${o.rebuilt.length === 1 ? 'it' : 'them'}: ${o.rebuilt.map((x) => `${x.slide} (${x.why})`).join('; ')}.`] : [])
  ];
}

// Shown once after a Storyline file opens: what came across, and the list of
// things that could not be converted, grouped by slide.
export function StoryImportReport() {
  const report = useUiStore((s) => s.storyImportReport);
  const pick = useRef<HTMLInputElement>(null);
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
            ? report.original ? 'Your changes were written into the original Storyline file. Everything you did not change is as it was, with its masters, question banks and publish settings.' : (report.warnings.length === 0 ? 'Everything in the project had a Storyline form.' : 'A few things were saved differently or left out; they are listed below. Open the file in Storyline to check it.')
            : report.warnings.length === 0
            ? 'Everything in the file had an equivalent.'
            : `${report.warnings.length} ${report.warnings.length === 1 ? 'thing needs' : 'things need'} a look. Triggers that could not be converted are kept as JavaScript triggers that say what the original did.`}
        </p>
        {report.original && (
          <div className="story-report-kept story-report-original">
            <h3>Saved over {report.original.fileName}</h3>
            <ul>{originalLines(report.original).map((l, i) => <li key={i}>{l}</li>)}</ul>
          </div>
        )}
        {report.needsOriginal && (
          <div className="story-report-kept story-report-original" role="note">
            <h3>Saved without the original file</h3>
            <p>This course was opened from {report.needsOriginal}, which is not in this browser any more. The saved file starts from a blank Storyline project, so player settings, masters and anything Midline has no equivalent for are missing. Pick the original to save again with everything in place.</p>
            <input ref={pick} type="file" accept=".story" hidden aria-label="Original Storyline file" onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void saveAsStory(useProjectStore.getState().project, file);
            }} />
            <button className="btn" onClick={() => pick.current?.click()}>Pick the original and save again</button>
          </div>
        )}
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
              (report.original ? `## Saved over ${report.original.fileName}\n\n${originalLines(report.original).map((l) => `- ${l}`).join('\n')}\n\n` : '') +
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
