import { useEffect, useMemo, useRef, useState } from 'react';
import { realSlides } from '../engine/masters';
import { useFocusTrap } from '../shared/useFocusTrap';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import type { PublishTarget } from '../tracking';
import { buildPackage, downloadBlob, packageFilename, playerRuntimeBytes, publishAvailable, threeEngineBytes, usesThree } from '../publish/packager';
import { fixesOf, runFixes } from './runFixes';
import { formatBytes, learnerSlideCount, runChecks, sizeEstimate, SIZE_LIMIT_BYTES } from '../publish/checks';
import { runAutopilot, type AutopilotReport } from '../engine/autopilot';
import type { Check } from '../publish/checks';
import { storylineSnippet } from '../publish/storylineSnippet';
import { enterLanguage, leaveLanguage, sourceView } from '../engine/languages';
import { compressForPublish, compressMedia, getAtPath, setAtPath, QUALITY } from '../publish/compress';
import { asksAboutPass, gradedBlockIds, passingScoreOf } from '../engine/scoring';
import { sayPass } from './useAskAboutPass';
import type { CompletionMode, Scorm12StatusPair } from '../schema/types';
import { Lucide } from './lucide';

type DialogTarget = PublishTarget | 'rise';

const TARGETS: { value: DialogTarget; name: string; sub: string; icon: string; note?: string }[] = [
  { value: 'web', name: 'Web', sub: 'Standalone HTML, no LMS', icon: 'globe',
    note: 'Web exports do not report to an LMS, so completion and pass or fail are not sent. The course still resumes in the same browser.' },
  { value: 'scorm12', name: 'SCORM 1.2', sub: 'Broadest LMS support', icon: 'package' },
  { value: 'scorm2004', name: 'SCORM 2004', sub: '4th edition', icon: 'package-check' },
  { value: 'xapi', name: 'xAPI', sub: 'Statements to an LRS', icon: 'radio-tower' },
  { value: 'cmi5', name: 'cmi5', sub: 'xAPI with LMS launch rules', icon: 'radio-tower',
    note: 'For an LMS that imports cmi5 packages. The LMS sets the pass mark it sends at launch; if it sends none, the course pass mark is used when completion depends on passing.' },
  { value: 'aicc', name: 'AICC', sub: 'HACP, for older LMSes', icon: 'library',
    note: 'AICC reports status, score, time and resume data. Question-by-question results are not sent. The course must be hosted where it can reach the LMS address it is given.' },
  { value: 'storyline', name: 'Storyline web object', sub: 'Embed in a .story', icon: 'app-window',
    note: 'Results are posted to the Storyline page that embeds this course (bridge code below). The Storyline course decides what the LMS records.' },
  { value: 'rise', name: 'Rise', sub: 'ZIP for a Rise Code block', icon: 'layout-list',
    note: 'Upload the ZIP to a Code block in Rise as it is. Set completion in the block\'s own settings in Rise; Rise decides what the LMS records.' }
];

const COMPLETIONS: { value: CompletionMode; name: string; sub: string }[] = [
  { value: 'allSlides', name: 'All slides viewed', sub: 'Complete when every slide has been visited' },
  { value: 'slideCount', name: 'Number of slides viewed', sub: 'Complete once the learner has seen a set number of slides' },
  { value: 'explicit', name: 'Explicit trigger', sub: 'Complete when a "Complete course" action runs' },
  { value: 'passed', name: 'Passed quiz', sub: 'Complete when the score meets the pass mark' },
  { value: 'viewedAndPassed', name: 'Viewed and passed', sub: 'Both conditions must be met' }
];

const SEV = {
  error: { icon: 'circle-x', cls: 'err' },
  warn: { icon: 'triangle-alert', cls: 'warn' },
  pass: { icon: 'circle-check', cls: 'pass' }
} as const;

export function PublishDialog({ onClose }: { onClose: () => void }) {
  const shown = useProjectStore((s) => s.project);
  const project = useMemo(() => sourceView(shown), [shown]);
  const mutate = useProjectStore((s) => s.mutate);
  const select = useProjectStore((s) => s.select);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const setFocusTriggerId = useUiStore((s) => s.setFocusTriggerId);

  const [target, setTarget] = useState<DialogTarget>('scorm12');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  // Publish quality: what the compress step is doing, and what it saved.
  const [stage, setStage] = useState('');
  const [saved, setSaved] = useState('');
  const [message, setMessage] = useState('');
  const ready = publishAvailable();
  const rootRef = useRef<HTMLDivElement>(null);
  // Media compression: which file is being shrunk, how far along, and what the
  // last one saved. Video can take as long as it plays, so it can be cancelled.
  const [squeeze, setSqueeze] = useState<{ key: string; pct: number } | null>(null);
  const [squeezed, setSqueezed] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  useFocusTrap(rootRef);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const mode: CompletionMode = project.completion?.mode ?? 'allSlides';
  const autoScore = !!project.completion?.autoScore;
  const maxAttempts = project.completion?.maxAttempts ?? 0;
  const slidesToView = project.completion?.slidesToView ?? learnerSlideCount(project);
  const pass = passingScoreOf(project);
  const graded = gradedBlockIds(project).length;
  const info = TARGETS.find((t) => t.value === target)!;
  const quizMode = mode === 'passed' || mode === 'viewedAndPassed';

  const checks = useMemo(() => runChecks(project, target), [project, target]);
  // Test course: the autopilot plays the course on demand (it is quick, but
  // not something to redo on every keystroke).
  const [autopilot, setAutopilot] = useState<AutopilotReport | null>(null);
  const size = useMemo(() => sizeEstimate(project, playerRuntimeBytes(), usesThree(project) ? threeEngineBytes() : 0), [project]);
  const nErr = checks.filter((c) => c.sev === 'error').length;
  const nWarn = checks.filter((c) => c.sev === 'warn').length;
  const nPass = checks.length - nErr - nWarn;
  const pct = Math.round((size.total / SIZE_LIMIT_BYTES) * 100);
  const filename = packageFilename(project, target);

  const setCompletion = (patch: Record<string, unknown>) =>
    mutate((p) => { p.completion = { mode, ...p.completion, ...patch } as typeof p.completion; }, false);

  const publish = async () => {
    setBusy(true);
    setMessage('');
    setDone(null);
    setSaved('');
    try {
      let source = project;
      if (project.publishQuality) {
        setStage('Compressing media…');
        const sq = await compressForPublish(project, project.publishQuality, (n, total) => setStage(`Compressing media, ${n} of ${total}…`));
        source = sq.project;
        if (sq.files) setSaved(sq.after < sq.before ? `Media compressed from ${formatBytes(sq.before)} to ${formatBytes(sq.after)}.` : 'The media was already compact.');
      }
      setStage('');
      const result = await buildPackage(source, target);
      downloadBlob(result);
      setDone(result.filename);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setStage('');
      setBusy(false);
    }
  };

  const compress = async (c: Check) => {
    if (!c.compress || squeeze) return;
    const key = c.compress.path.join('.');
    const original = getAtPath(project, c.compress.path);
    if (typeof original !== 'string') return;
    const abort = new AbortController();
    abortRef.current = abort;
    setSqueeze({ key, pct: 0 });
    setMessage('');
    try {
      const res = await compressMedia(original, (f) => setSqueeze({ key, pct: Math.round(f * 100) }), abort.signal, project.mediaQuality ?? 'standard');
      if (res.after < res.before) {
        // One undo step: replace just that file inside the project.
        mutate((p) => {
          const code = p.viewing?.code;
          leaveLanguage(p);
          setAtPath(p, c.compress!.path, res.dataUrl);
          if (code) enterLanguage(p, code);
        });
        setSqueezed((s) => [`${c.compress!.mime}: ${formatBytes(res.before)} to ${formatBytes(res.after)}`, ...s]);
      } else {
        setMessage(res.note ?? 'Nothing to save: it is already compact.');
      }
    } catch (err) {
      setMessage(err instanceof DOMException && err.name === 'AbortError' ? 'Compression canceled.' : (err instanceof Error ? err.message : 'Compression failed.'));
    } finally {
      abortRef.current = null;
      setSqueeze(null);
    }
  };

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(storylineSnippet(project));
      setMessage('Bridge code copied to the clipboard.');
    } catch {
      setMessage('Clipboard blocked; the code is also inside the zip as storyline-bridge.js.');
    }
  };

  const fix = (c: Check) => {
    if (!c.fix) return;
    const slide = project.slides.find((s) => s.id === c.fix!.slideId);
    if (!slide) return;
    select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: c.fix.blockId ?? null });
    if (c.fix.triggerId) { setRightTab('triggers'); setFocusTriggerId(c.fix.triggerId); }
    else setRightTab('inspect');
    onClose();
  };

  let status = nErr ? `Resolve ${nErr} error${nErr > 1 ? 's' : ''} to publish`
    : nWarn ? `${nWarn} warning${nWarn > 1 ? 's' : ''}. You can still publish.` : 'Ready to publish';
  let statusCls = nErr ? 'err' : '';
  if (busy) { status = stage || 'Building package…'; statusCls = ''; }
  else if (done) { status = saved ? `Package ready. ${saved}` : `Package ready · ${formatBytes(size.total)}`; statusCls = 'ok'; }
  else if (message) { status = message; statusCls = /failed|blocked/i.test(message) ? 'err' : ''; }
  else if (!ready) { status = 'Publishing needs the built app: run npm run build and publish from dist/index.html.'; statusCls = 'err'; }

  const canPublish = nErr === 0 && ready && !busy;

  return (
    <div className="pd-overlay" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pd-root" ref={rootRef} role="dialog" aria-modal="true" aria-labelledby="pd-title">
        <div className="pd-head">
          <div className="pd-head-text">
            <div id="pd-title" className="pd-title">Publish course</div>
            <div className="pd-sub">{project.title} · {realSlides(project).length} slide{realSlides(project).length === 1 ? '' : 's'}</div>
          </div>
          <button type="button" className="pd-close" aria-label="Close" onClick={onClose}><Lucide name="x" size={16} /></button>
        </div>

        <div className="pd-body">
          <div className="pd-col">
            <section className="pd-section">
              <div className="pd-label">Target</div>
              <div className="pd-targets" role="radiogroup" aria-label="Target">
                {TARGETS.map((t) => {
                  const sel = t.value === target;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      role="radio"
                      aria-checked={sel}
                      className={`pd-target${sel ? ' sel' : ''}`}
                      onClick={() => { setTarget(t.value); setDone(null); setMessage(''); }}
                    >
                      <Lucide name={t.icon} size={18} className="pd-target-icon" />
                      <span className="pd-target-name">{t.name}</span>
                      <span className="pd-target-sub">{t.sub}</span>
                    </button>
                  );
                })}
              </div>
              {target === 'storyline' && (
                <button type="button" className="pd-btn" onClick={copySnippet}>Copy Storyline bridge code</button>
              )}
            </section>

            <section className="pd-section">
              <div className="pd-label">Tracking</div>
              {info.note && (
                <div className="pd-note"><Lucide name="info" size={15} /><span>{info.note}</span></div>
              )}
              {target !== 'web' && asksAboutPass(project) && (
                <div className="pd-card pd-ask" role="group" aria-labelledby="pd-ask">
                  <div id="pd-ask" className="pd-card-title">Do learners have to pass to complete this course?</div>
                  <div className="pd-help">It has {graded} scored question{graded === 1 ? '' : 's'}, but right now anyone who sees every slide completes it, whatever they answer.</div>
                  <div className="pd-ask-row">
                    <button type="button" className="btn btn-accent" onClick={() => sayPass(true)}>Yes, with {pass}% or more</button>
                    <button type="button" className="btn" onClick={() => sayPass(false)}>No, seeing every slide is enough</button>
                  </div>
                </div>
              )}
              {target !== 'web' && (
                <div className="pd-radios" role="radiogroup" aria-label="Completion rule">
                  <div className="pd-card-title pd-radios-title">Completion rule</div>
                  {COMPLETIONS.map((c) => {
                    const sel = c.value === mode;
                    return (
                      <button
                        key={c.value}
                        type="button"
                        role="radio"
                        aria-checked={sel}
                        className={`pd-radio${sel ? ' sel' : ''}`}
                        onClick={() => setCompletion({ mode: c.value, passAsked: true })}
                      >
                        <span className="pd-radio-ring"><span className="pd-radio-dot" /></span>
                        <span className="pd-radio-text"><span>{c.name}</span><span className="pd-radio-sub">{c.sub}</span></span>
                      </button>
                    );
                  })}
                </div>
              )}
              {target !== 'web' && mode === 'slideCount' && (
                <div className="pd-card">
                  <label htmlFor="pd-slide-count" className="pd-card-title">Slides to view</label>
                  <div className="pd-num">
                    <input
                      id="pd-slide-count"
                      type="number" min={1} max={learnerSlideCount(project)}
                      value={slidesToView}
                      onChange={(e) => setCompletion({ slidesToView: Math.max(1, Math.min(learnerSlideCount(project), Math.round(Number(e.target.value) || 1))) })}
                    />
                    <span>of {learnerSlideCount(project)} each learner sees</span>
                  </div>
                </div>
              )}
              {(target === 'scorm12' || target === 'aicc') && (
                <div className="pd-card">
                  <label htmlFor="pd-status" className="pd-card-title">LMS status</label>
                  <select id="pd-status" className="input" value={project.completion?.scorm12Status ?? ''} onChange={(e) => setCompletion({ scorm12Status: (e.target.value || undefined) as Scorm12StatusPair | undefined })}>
                    <option value="">Automatic (passed or failed with a quiz, else completed)</option>
                    <option value="passed-failed">Passed / Failed</option>
                    <option value="passed-incomplete">Passed / Incomplete</option>
                    <option value="completed-incomplete">Completed / Incomplete</option>
                    <option value="completed-failed">Completed / Failed</option>
                  </select>
                  <div className="pd-help">What {target === 'aicc' ? 'AICC' : 'SCORM 1.2'} reports when the learner finishes or passes, and when they fail. Incomplete lets a learner who failed try again.</div>
                </div>
              )}

              {target === 'scorm2004' && (
                <div className="pd-card">
                  <label htmlFor="pd-edition" className="pd-card-title">SCORM 2004 edition</label>
                  <select id="pd-edition" className="input" value={String(project.completion?.scorm2004Edition ?? 4)} onChange={(e) => setCompletion({ scorm2004Edition: e.target.value === '3' ? 3 : e.target.value === '2' ? 2 : undefined })}>
                    <option value="4">4th edition</option>
                    <option value="3">3rd edition</option>
                    <option value="2">2nd edition</option>
                  </select>
                  <div className="pd-help">Pick 3rd or 2nd only if your LMS asks for it. The course works the same in all three, but 2nd edition keeps much less resume data.</div>
                </div>
              )}
              <div className="pd-card">
                <label htmlFor="pd-publish-quality" className="pd-card-title">Media quality</label>
                <select id="pd-publish-quality" className="input" value={project.publishQuality ?? ''} onChange={(e) => mutate((p) => { p.publishQuality = (e.target.value || undefined) as typeof p.publishQuality; })}>
                  <option value="">As authored: no compression</option>
                  {(Object.keys(QUALITY) as (keyof typeof QUALITY)[]).map((k) => <option key={k} value={k}>{QUALITY[k].label}</option>)}
                </select>
                <div className="pd-help">
                  {project.publishQuality
                    ? `Every picture is published at up to ${QUALITY[project.publishQuality].imageMax} pixels and every audio file as ${QUALITY[project.publishQuality].audioKbps} kbps MP3. Your project keeps the originals. Video is not changed.`
                    : 'Pick a level to compress every picture and audio file in the published copy. Your project keeps the originals.'}
                </div>
              </div>
              <div className="pd-pair">
                {target !== 'web' && (
                  <div className="pd-card">
                    <label htmlFor="pd-pass" className="pd-card-title">Pass mark</label>
                    <div className="pd-pass-row">
                      <input
                        id="pd-pass"
                        type="range" min={0} max={100} step={5}
                        value={pass}
                        onChange={(e) => setCompletion({ passingScore: Number(e.target.value) })}
                      />
                      <div className="pd-num">
                        <input
                          aria-label="Pass mark percent"
                          type="number" min={0} max={100}
                          value={pass}
                          onChange={(e) => setCompletion({ passingScore: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                        />
                        <span>%</span>
                      </div>
                    </div>
                    <div className="pd-help">
                      {quizMode ? 'Score needed to pass the quiz.' : 'Also sets passed or failed in the LMS when a score is reported.'}
                    </div>
                    <label className="pd-check pd-check-inline">
                      <input
                        type="checkbox"
                        checked={!project.completion?.exactScore}
                        onChange={(e) => setCompletion({ exactScore: e.target.checked ? undefined : true })}
                      />
                      Round the score to a whole percent
                    </label>
                    <div className="pd-help">
                      {project.completion?.exactScore ? 'Two of three right is 66.66%, so a 67% pass mark fails it.' : 'Two of three right is 67%. Storyline calls this "round score up".'}
                    </div>
                  </div>
                )}
                <div className="pd-card">
                  <span className="pd-card-title">Max attempts</span>
                  <div className="pd-stepper">
                    <button type="button" aria-label="Fewer attempts" onClick={() => setCompletion({ maxAttempts: Math.max(0, maxAttempts - 1) })}><Lucide name="minus" size={14} /></button>
                    <div className="pd-stepper-val" aria-live="polite">{maxAttempts === 0 ? 'Unlimited' : String(maxAttempts)}</div>
                    <button type="button" aria-label="More attempts" onClick={() => setCompletion({ maxAttempts: Math.min(10, maxAttempts + 1) })}><Lucide name="plus" size={14} /></button>
                  </div>
                  <div className="pd-help">Answers allowed per question. After the last one the question locks. 0 = unlimited.</div>
                </div>
              </div>

              <label className="pd-card pd-check">
                <input
                  type="checkbox"
                  checked={autoScore}
                  onChange={(e) => setCompletion({ autoScore: e.target.checked })}
                />
                <span className="pd-check-text">
                  <span className="pd-card-title">Calculate score from answers</span>
                  <span className="pd-help">
                    {autoScore
                      ? `Percent of the ${graded} scored question${graded === 1 ? '' : 's'} (multiple choice, fill-in, drag-drop, sequence, matching) answered correctly. Unanswered counts as wrong; a retry replaces the earlier answer.`
                      : 'Off: the score only changes when a Set score trigger runs.'}
                  </span>
                </span>
              </label>
            </section>
          </div>

          <div className="pd-col">
            <section className="pd-section">
              <div className="pd-checks-head">
                <span className="pd-label pd-grow">Publish checks</span>
                <span className="pd-count err" title="Problems that block publishing" aria-label={`${nErr} errors`}><Lucide name="circle-x" size={13} />{nErr}</span>
                <span className="pd-count warn" title="Warnings" aria-label={`${nWarn} warnings`}><Lucide name="triangle-alert" size={13} />{nWarn}</span>
                <span className="pd-count pass" title="Checks passed" aria-label={`${nPass} passed`}><Lucide name="circle-check" size={13} />{nPass}</span>
              </div>
              {checks.some((c) => c.compress) && (
                <label className="pd-quality">
                  <span>Compress quality</span>
                  <select className="input" value={project.mediaQuality ?? 'standard'} onChange={(e) => mutate((p) => { p.mediaQuality = e.target.value === 'standard' ? undefined : (e.target.value as 'high'); })}>
                    {(Object.keys(QUALITY) as (keyof typeof QUALITY)[]).map((k) => <option key={k} value={k}>{QUALITY[k].label}</option>)}
                  </select>
                </label>
              )}
              <div className="pd-checks">
                {squeezed.map((s, i) => (
                  <div key={'sq' + i} className="pd-check-row pass">
                    <Lucide name="circle-check" size={16} className="pd-check-icon" />
                    <div className="pd-check-main"><span className="pd-check-title">Compressed {s}</span></div>
                  </div>
                ))}
                {checks.map((c, i) => (
                  <div key={i} className={`pd-check-row ${SEV[c.sev].cls}`}>
                    <Lucide name={SEV[c.sev].icon} size={16} className="pd-check-icon" />
                    <div className="pd-check-main">
                      <span className={`pd-check-title${c.sev === 'pass' ? '' : ' strong'}`}>{c.title}</span>
                      {c.detail && <span className="pd-check-detail">{c.detail}</span>}
                    </div>
                    {fixesOf(c).length > 0 && <button type="button" className="pd-fix" aria-label={c.opLabel ?? `Fix ${fixesOf(c).length}: ${c.title}`} onClick={() => runFixes(fixesOf(c))}>{c.opLabel ?? (fixesOf(c).length === 1 ? 'Fix' : `Fix ${fixesOf(c).length}`)}</button>}
                    {c.settings && <button type="button" className="pd-fix" onClick={() => { onClose(); useUiStore.getState().setCourseSettings(c.settings!.section); }}>{c.settings.label}</button>}
                    {c.fix && <button type="button" className="pd-fix" onClick={() => fix(c)}>{c.fix.label}</button>}
                    {c.compress && (squeeze && squeeze.key === c.compress.path.join('.')
                      ? (
                        <span className="pd-squeeze">
                          <span role="status">{squeeze.pct}%</span>
                          <button type="button" className="pd-fix" onClick={() => abortRef.current?.abort()}>Cancel</button>
                        </span>
                      )
                      : <button type="button" className="pd-fix" disabled={!!squeeze} onClick={() => compress(c)}>Compress</button>)}
                  </div>
                ))}
              </div>
            </section>

            <section className="pd-section pd-autopilot">
              <div className="pd-checks-head">
                <span className="pd-label pd-grow">Test course</span>
                <button type="button" className="pd-fix" onClick={() => setAutopilot(runAutopilot(project, target))}>
                  {autopilot ? 'Test again' : 'Test the course'}
                </button>
              </div>
              {!autopilot && (
                <div className="pd-help">Plays the course the way a learner would, once with every answer right and once with every answer wrong, then checks completion, score, resume and where a learner could get stuck. No media plays and author JavaScript does not run.</div>
              )}
              {autopilot && (
                <div className="pd-checks" role="status">
                  {autopilot.runs.map((r) => (
                    <div key={r.mode} className={`pd-check-row ${r.ending === 'finished' || r.ending === 'exited' ? 'pass' : 'err'}`}>
                      <Lucide name={r.ending === 'finished' || r.ending === 'exited' ? 'circle-check' : 'circle-x'} size={16} className="pd-check-icon" />
                      <div className="pd-check-main">
                        <span className="pd-check-title strong">{r.mode === 'pass' ? 'Every answer right' : 'Every answer wrong'}</span>
                        <span className="pd-check-detail">
                          {r.path.length} slide{r.path.length === 1 ? '' : 's'} visited · {r.completed ? 'completed' : 'not completed'}{r.score !== null ? ` · score ${r.score}%` : ''}{r.ending === 'stuck' ? ' · got stuck' : r.ending === 'loop' ? ' · went in circles' : ''}
                        </span>
                      </div>
                    </div>
                  ))}
                  {autopilot.issues.map((is, i) => (
                    <div key={'ap' + i} className={`pd-check-row ${SEV[is.sev].cls}`}>
                      <Lucide name={SEV[is.sev].icon} size={16} className="pd-check-icon" />
                      <div className="pd-check-main">
                        <span className="pd-check-title strong">{is.title}</span>
                        <span className="pd-check-detail">{is.detail}</span>
                      </div>
                      {is.slideId && <button type="button" className="pd-fix" onClick={() => fix({ sev: is.sev, title: is.title, fix: { label: 'Go to slide', slideId: is.slideId! } })}>Go to slide</button>}
                    </div>
                  ))}
                  {autopilot.issues.length === 0 && (
                    <div className="pd-check-row pass">
                      <Lucide name="circle-check" size={16} className="pd-check-icon" />
                      <div className="pd-check-main"><span className="pd-check-title">No problems found. Resume data at the end: {autopilot.suspendChars.toLocaleString()} characters.</span></div>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="pd-section">
              <div className="pd-label">Package size</div>
              <div className="pd-size">
                <div className="pd-size-top">
                  <span className="pd-size-total">{formatBytes(size.total)}</span>
                  <span className="pd-size-limit">of {formatBytes(SIZE_LIMIT_BYTES)} typical LMS upload limit</span>
                  <span className={`pd-size-pct${pct > 80 ? ' warn' : ''}`}>{pct}%</span>
                </div>
                <div className="pd-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)} aria-label="Package size">
                  {size.parts.map((p) => (
                    <div key={p.label} style={{ width: `${Math.min(100, (p.bytes / SIZE_LIMIT_BYTES) * 100).toFixed(2)}%`, background: p.color }} />
                  ))}
                </div>
                <div className="pd-legend">
                  {size.parts.map((p) => (
                    <div key={p.label} className="pd-legend-row">
                      <span className="pd-swatch" style={{ background: p.color }} />
                      <span className="pd-legend-label">{p.label}</span>
                      <span className="pd-legend-size">{formatBytes(p.bytes)}</span>
                    </div>
                  ))}
                </div>
                <div className="pd-help">Estimate from the embedded media. The final file can differ slightly.</div>
              </div>
            </section>
          </div>
        </div>

        <div className="pd-foot">
          <div className="pd-foot-text">
            <span className="pd-file">{filename}</span>
            <span className={`pd-status ${statusCls}`} role="status">{status}</span>
          </div>
          <button type="button" className="pd-btn" title="A video file of the course playing from start to finish" onClick={() => { onClose(); useUiStore.getState().setTool('publishVideo'); }}>Publish to video</button>
          <button type="button" className="pd-btn" onClick={onClose}>{done ? 'Close' : 'Cancel'}</button>
          {canPublish ? (
            <button type="button" className="pd-publish" onClick={publish}>
              <Lucide name={done ? 'check' : 'upload'} size={15} />{done ? 'Publish again' : `Publish ${info.name}`}
            </button>
          ) : (
            <button type="button" className="pd-publish locked" aria-disabled="true" title={busy ? 'Building the package' : nErr ? 'Resolve errors to publish' : 'Publishing needs the built app'}>
              <Lucide name={busy ? 'package' : 'lock'} size={14} />{busy ? 'Building…' : `Publish ${info.name}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
