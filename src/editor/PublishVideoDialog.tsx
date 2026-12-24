import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { shownLanguage } from '../engine/languages';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { buildPublishedHtml, publishAvailable } from '../publish/packager';
import { DEFAULT_SLIDE_SECONDS, MAX_SLIDE_SECONDS, MIN_SLIDE_SECONDS, videoCopy, videoFilename, videoSeconds, videoSlides } from '../publish/videoCopy';
import { BIG_RECORDING, clockLabel, explainRecordError, pickRecordType, sealRecording, sizeLabel } from './screenRecord';
import { Modal } from './Modal';

// Publish to video (Ctrl+K, or the Publish dialog). The course plays by
// itself, edge to edge, in this tab while the browser records the tab; the
// result is a video file to download. The browser asks before it records.

const close = () => useUiStore.getState().setTool(null);

interface Take { url: string; blob: Blob; seconds: number; early: boolean; reached: number; of: number }
interface Live { rec: MediaRecorder | null; stream: MediaStream; started: number; chunks: Blob[]; early: boolean; guard: number }

export function PublishVideoDialog() {
  const tool = useUiStore((s) => s.tool);
  if (tool !== 'publishVideo') return null;
  return <Inner />;
}

function Inner() {
  // A video is in one language: the one on screen.
  const shown = useProjectStore((s) => s.project);
  const project = useMemo(() => shownLanguage(shown), [shown]);
  const [each, setEach] = useState(DEFAULT_SLIDE_SECONDS);
  const [phase, setPhase] = useState<'ready' | 'asking' | 'recording' | 'finishing' | 'review'>('ready');
  const [error, setError] = useState('');
  const [take, setTake] = useState<Take | null>(null);
  const [courseUrl, setCourseUrl] = useState('');
  const live = useRef<Live | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const at = useRef({ slide: 0, of: 0 });
  const urls = useRef<string[]>([]);
  const silent = useRef(false);
  const plan = useMemo(() => videoSeconds(project, { seconds: each }), [project, each]);
  const can = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia) && typeof MediaRecorder !== 'undefined' && publishAvailable();

  const release = () => {
    const l = live.current;
    live.current = null;
    if (!l) return;
    window.clearTimeout(l.guard);
    l.stream.getTracks().forEach((t) => t.stop());
  };
  useEffect(() => () => {
    const l = live.current;
    if (l?.rec) { l.rec.ondataavailable = null; l.rec.onstop = null; try { if (l.rec.state !== 'inactive') l.rec.stop(); } catch { /* already stopped */ } }
    release();
    urls.current.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const stop = (early: boolean) => {
    const l = live.current;
    if (!l) return;
    l.early = l.early || early;
    setPhase('finishing');
    if (l.rec && l.rec.state !== 'inactive') { try { l.rec.stop(); return; } catch { /* fall through */ } }
    // Stopped before the course had loaded: nothing to keep.
    release();
    setCourseUrl('');
    setPhase('ready');
  };

  const start = async () => {
    setError('');
    silent.current = false;
    setPhase('asking');
    let stream: MediaStream;
    // This tab, with its sound, without the mouse pointer.
    const ask = (audio: boolean) => navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30, cursor: 'never' }, audio, preferCurrentTab: true, selfBrowserSurface: 'include' } as DisplayMediaStreamOptions);
    try {
      try { stream = await ask(true); }
      catch (err) {
        // Some systems can't hand over a tab's sound: record the picture.
        if ((err as { name?: string } | null)?.name !== 'NotReadableError') throw err;
        stream = await ask(false);
        silent.current = true;
      }
    } catch (err) {
      setError(explainRecordError(err));
      setPhase('ready');
      return;
    }
    const html = buildPublishedHtml(videoCopy(project, { seconds: each }), 'web', { video: true });
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    urls.current.push(url);
    at.current = { slide: 0, of: videoSlides(project).length };
    // If the course never says it is done (a slide that waits on something
    // that never comes), stop well after it should have ended.
    const guard = window.setTimeout(() => stop(true), (plan.seconds * 2 + 90) * 1000);
    live.current = { rec: null, stream, started: 0, chunks: [], early: false, guard };
    stream.getVideoTracks()[0]?.addEventListener('ended', () => stop(true));
    setCourseUrl(url);
    setPhase('recording');
  };

  // The course has loaded in the overlay: record from its first frame.
  const onCourseLoad = async () => {
    const l = live.current;
    if (!l || l.rec) return;
    const track = l.stream.getVideoTracks()[0] as MediaStreamTrack & { cropTo?: (target: unknown) => Promise<void> };
    const CropTarget = (window as unknown as { CropTarget?: { fromElement: (el: Element) => Promise<unknown> } }).CropTarget;
    // Where the browser can, keep only the course itself, without the
    // black bars beside it.
    if (CropTarget && track?.cropTo && frame.current) {
      try { await track.cropTo(await CropTarget.fromElement(frame.current)); } catch { /* the whole tab is recorded */ }
    }
    try { frame.current?.contentWindow?.addEventListener('keydown', (e) => { if (e.key === 'Escape') stop(true); }); } catch { /* not reachable */ }
    const type = pickRecordType((t) => MediaRecorder.isTypeSupported(t), true);
    const rec = new MediaRecorder(l.stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 5_000_000 });
    rec.ondataavailable = (e) => { if (e.data.size) l.chunks.push(e.data); };
    rec.onstop = () => {
      const seconds = (performance.now() - l.started) / 1000;
      const early = l.early;
      release();
      setCourseUrl('');
      void (async () => {
        const raw = new Blob(l.chunks, { type: rec.mimeType || type || 'video/webm' });
        if (!raw.size) { setError('Nothing was recorded. Try again.'); setPhase('ready'); return; }
        const blob = await sealRecording(raw, seconds);
        const u = URL.createObjectURL(blob);
        urls.current.push(u);
        setTake({ url: u, blob, seconds, early, reached: at.current.slide, of: at.current.of });
        setPhase('review');
      })();
    };
    l.rec = rec;
    l.started = performance.now();
    rec.start(1000);
  };

  // The course reports each slide, and the end of the last one.
  useEffect(() => {
    if (phase !== 'recording') return;
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { source?: string; done?: boolean; slide?: number; of?: number } | null;
      if (!d || d.source !== 'midline-video' || e.source !== frame.current?.contentWindow) return;
      if (d.slide) at.current = { slide: d.slide, of: d.of ?? at.current.of };
      // Hold the last frame for a moment so the video does not end abruptly.
      if (d.done) window.setTimeout(() => stop(false), 600);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); stop(true); } };
    window.addEventListener('message', onMessage);
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('message', onMessage); window.removeEventListener('keydown', onKey, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const save = () => {
    if (!take) return;
    const a = document.createElement('a');
    a.href = take.url;
    a.download = videoFilename(project, take.blob.type);
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const slides = plan.slides;
  // The frame takes the shape of the slides, so a browser that can crop
  // the recording to it leaves no black bars.
  const first = videoSlides(project)[0];
  const shape = first && first.width > 0 && first.height > 0 ? (first.width / first.height).toFixed(5) : '1.77778';
  return (
    <>
      {courseUrl && createPortal(
        <div className="video-pub-stage" role="status" aria-label="Recording the course. Press Escape to stop.">
          <iframe ref={frame} className="video-pub-frame" title="The course, playing for the recording" src={courseUrl} onLoad={() => { void onCourseLoad(); }} allow="autoplay" style={{ width: `min(100vw, calc(100vh * ${shape}))`, height: `min(100vh, calc(100vw / ${shape}))` }} />
        </div>,
        document.body
      )}
      <Modal title="Publish to video" onClose={close} width="680px">
        <div className="ai-job video-pub">
          {!can ? (
            <p className="ai-lead" role="status">This browser can't record a video of the course. Chrome and Edge on a computer can.</p>
          ) : phase === 'review' && take ? (
            <>
              <p className="ai-lead">{take.early ? `The recording was stopped early, on slide ${Math.max(1, take.reached)} of ${take.of}.` : 'The whole course was recorded.'} Watch it, then download it.</p>
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <video className="screen-rec-preview" src={take.url} controls playsInline aria-label="The video of the course" />
              <p className="ai-status" role="status">
                {clockLabel(take.seconds)} long, {sizeLabel(take.blob.size)}, {/mp4/i.test(take.blob.type) ? 'MP4' : 'WebM'}.
                {take.blob.size > BIG_RECORDING * 4 ? ' That is a large file to send around.' : ''}
              </p>
              {silent.current && <p className="ai-note">The browser could not hand over this tab's sound, so the video has no sound.</p>}
              {!/mp4/i.test(take.blob.type) && <p className="ai-note">This browser writes WebM. It plays in browsers and most players; a free converter such as HandBrake turns it into MP4 where one is needed.</p>}
            </>
          ) : phase === 'recording' || phase === 'finishing' ? (
            <p className="ai-lead" role="status">{phase === 'finishing' ? 'Finishing the video...' : 'Recording the course...'}</p>
          ) : (
            <>
              <p className="ai-lead">Make a video of the course playing from the first slide to the last. The course fills this tab and plays by itself while the browser records the tab, so it takes as long as the course does.</p>
              <div className="audio-edit-row">
                <label htmlFor="vp-each">Seconds on a slide that has no timeline</label>
                <input id="vp-each" className="input ai-count" type="number" min={MIN_SLIDE_SECONDS} max={MAX_SLIDE_SECONDS} step={1} value={each} onChange={(e) => setEach(Math.min(MAX_SLIDE_SECONDS, Math.max(MIN_SLIDE_SECONDS, Number(e.target.value) || DEFAULT_SLIDE_SECONDS)))} />
              </div>
              <p className="ai-status" role="status">
                {slides === 0 ? 'This course has no slides to record.' : `${slides} ${slides === 1 ? 'slide' : 'slides'}, about ${clockLabel(plan.seconds)}${plan.narrated ? ' (longer where narration runs past a slide\'s timeline)' : ''}.`}
              </p>
              <ul className="ai-note video-pub-notes">
                <li>When the browser asks what to share, choose this tab, and keep the sound on to record narration.</li>
                <li>Leave the tab in front until it finishes. Press Esc to stop early and keep what was recorded.</li>
                <li>Nothing is clicked: timelines, animations, narration and videos play, but layers, quizzes and branches that wait for a learner stay as they first appear.</li>
              </ul>
              {phase === 'asking' && <p className="ai-status" role="status">Waiting for you to choose this tab...</p>}
            </>
          )}
          {error && <p className="tr-result err" role="alert">{error}</p>}
          <div className="modal-actions">
            {can && (phase === 'ready' || phase === 'asking') && <button type="button" className="btn btn-accent" disabled={phase === 'asking' || slides === 0} onClick={() => { void start(); }}>Start recording</button>}
            {phase === 'review' && take && (
              <>
                <button type="button" className="btn btn-accent" onClick={save}>Download video</button>
                <button type="button" className="btn" onClick={() => { setTake(null); setPhase('ready'); }}>Record again</button>
              </>
            )}
            <button type="button" className="btn" onClick={close}>Close</button>
          </div>
        </div>
      </Modal>
    </>
  );
}
