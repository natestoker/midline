import { useMemo, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { BUCKET_LABEL, buildCourseReport, filterReport, reportJson, reportMarkdown, type ReportBucket, type ReportItem } from '../publish/courseReport';
import { runFixes } from './runFixes';
import { Modal } from './Modal';
import { Lucide } from './lucide';

// Course report (the Report button beside the issues count, or Ctrl+K
// "Course report"): every publish check and the Test course results in three
// buckets, read by issue or by slide, searchable, and saved as Markdown or
// JSON. Each finding jumps to its slide, object or trigger.

const BUCKETS: ReportBucket[] = ['fix', 'check', 'ok'];
const BUCKET_NOTE: Record<ReportBucket, string> = {
  fix: 'Changes what learners can do. Fix these first.',
  check: 'May change how the course looks or works. Look in Preview.',
  ok: 'Checked and fine.'
};
const TARGETS = [
  { value: 'scorm12', label: 'SCORM 1.2' },
  { value: 'scorm2004', label: 'SCORM 2004' },
  { value: 'xapi', label: 'xAPI' },
  { value: 'cmi5', label: 'cmi5' },
  { value: 'aicc', label: 'AICC' },
  { value: 'web', label: 'Web' }
];

function download(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'course';
}

export function CourseReport() {
  const open = useUiStore((s) => s.tool === 'report');
  if (!open) return null;
  return <CourseReportBody />;
}

function CourseReportBody() {
  const project = useProjectStore((s) => s.project);
  const select = useProjectStore((s) => s.select);
  const ui = useUiStore.getState();
  const close = () => useUiStore.getState().setTool(null);
  const [target, setTarget] = useState('scorm12');
  const [view, setView] = useState<'issue' | 'slide'>('issue');
  const [query, setQuery] = useState('');
  const [showOk, setShowOk] = useState(false);
  const [note, setNote] = useState('');
  const report = useMemo(() => buildCourseReport(project, target), [project, target]);
  const shown = useMemo(() => filterReport(report.items, query), [report, query]);
  const count = (b: ReportBucket) => report.items.filter((i) => i.bucket === b).length;

  const go = (i: ReportItem) => {
    const slide = project.slides.find((s) => s.id === i.slideId);
    if (!slide) return;
    select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: i.blockId ?? null, blockIds: i.blockId ? [i.blockId] : [] });
    if (i.triggerId) { ui.setRightTab('triggers'); ui.setFocusTriggerId(i.triggerId); }
    else ui.setRightTab('inspect');
    close();
  };

  const groups = useMemo(() => {
    const list = shown.filter((i) => showOk || i.bucket !== 'ok');
    const key = (i: ReportItem) => (view === 'issue' ? i.group : i.where);
    const out = new Map<string, ReportItem[]>();
    for (const i of list) out.set(key(i), [...(out.get(key(i)) ?? []), i]);
    // By slide: in slide order, whole-course findings first.
    const entries = [...out.entries()];
    if (view === 'slide') {
      const pos = (w: string) => (w === 'Whole course' ? -1 : Number(/^Slide (\d+)/.exec(w)?.[1] ?? 9999));
      entries.sort((a, b) => pos(a[0]) - pos(b[0]));
    }
    return entries;
  }, [shown, view, showOk]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(reportMarkdown(report)); setNote('Report copied as Markdown.'); }
    catch { setNote('The browser blocked the clipboard. Use Save instead.'); }
  };

  return (
    <Modal title="Course report" onClose={close} width="860px">
      <div className="cr-root">
        <div className="cr-head">
          <p className="cr-stats">
            {[[report.stats.slides, 'slide'], [report.stats.objects, 'object'], [report.stats.triggers, 'trigger'], [report.stats.assets, 'media file']].map(([n, w]) => `${n} ${w}${n === 1 ? '' : 's'}`).join(' · ')}
          </p>
          <label className="cr-target">
            <span>Check for</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {TARGETS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
        </div>

        <div className="cr-buckets" role="list">
          {BUCKETS.map((b) => (
            <div key={b} role="listitem" className={`cr-bucket cr-${b}`}>
              <span className="cr-bucket-label"><span className="cr-dot" aria-hidden="true" />{BUCKET_LABEL[b]}</span>
              <span className="cr-bucket-count">{count(b)} {count(b) === 1 ? (b === 'ok' ? 'check' : 'issue') : (b === 'ok' ? 'checks' : 'issues')}</span>
              <span className="cr-bucket-note">{BUCKET_NOTE[b]}</span>
            </div>
          ))}
        </div>

        <div className="cr-bar">
          <div className="cr-seg" role="group" aria-label="Group the report">
            <button type="button" aria-pressed={view === 'issue'} className={view === 'issue' ? 'on' : ''} onClick={() => setView('issue')}>By issue</button>
            <button type="button" aria-pressed={view === 'slide'} className={view === 'slide' ? 'on' : ''} onClick={() => setView('slide')}>By slide</button>
          </div>
          <input className="input cr-search" type="search" placeholder="Search by slide, object or issue" aria-label="Search the report" value={query} onChange={(e) => setQuery(e.target.value)} />
          <label className="cr-showok"><input type="checkbox" checked={showOk} onChange={(e) => setShowOk(e.target.checked)} /> Show passed checks</label>
        </div>

        <div className="cr-list">
          {groups.length === 0 && <p className="cr-empty">{query ? 'Nothing matches that search.' : 'Nothing to report.'}</p>}
          {groups.map(([name, list]) => (
            <section key={name} className="cr-group">
              {(view === 'slide' || list.length > 1 || list[0].title !== name) && (
                <h3 className="cr-group-title">{name}<span className="cr-group-count">{list.length}</span></h3>
              )}
              <ul className="cr-items">
                {list.map((i, k) => (
                  <li key={k} className={`cr-item cr-${i.bucket}`}>
                    <Lucide name={i.bucket === 'fix' ? 'circle-x' : i.bucket === 'check' ? 'triangle-alert' : 'circle-check'} size={15} className="cr-icon" />
                    <div className="cr-main">
                      <span className="cr-title">{view === 'slide' && i.group !== i.title ? `${i.group}: ${i.title}` : i.title}</span>
                      {(i.detail && (view === 'slide' || i.title !== i.group || list.length === 1)) && <span className="cr-detail">{i.detail}</span>}
                      <span className="cr-meta">{view === 'issue' ? i.where : i.source}</span>
                    </div>
                    <span className="cr-acts">
                    {i.op && <button type="button" className="btn cr-go" aria-label={i.opLabel ?? `Fix: ${i.title}`} onClick={() => runFixes([i.op!])}>{i.opLabel ?? 'Fix'}</button>}
                    {i.slideId && <button type="button" className="btn btn-ghost cr-go" onClick={() => go(i)}>{i.triggerId ? 'Open trigger' : i.blockId ? 'Select it' : 'Go to slide'}</button>}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="cr-foot">
          <span className="cr-fine">Test course plays a model of a learner: no media plays and author JavaScript does not run. Passing this report does not prove an LMS will accept the course.</span>
          <span role="status" className="cr-note">{note}</span>
          <button type="button" className="btn" onClick={copy}>Copy report</button>
          <button type="button" className="btn" onClick={() => download(`${slug(report.title)}-report.json`, reportJson(report), 'application/json')}>Save JSON</button>
          <button type="button" className="btn btn-primary" onClick={() => download(`${slug(report.title)}-report.md`, reportMarkdown(report), 'text/markdown')}>Save report</button>
        </div>
      </div>
    </Modal>
  );
}
