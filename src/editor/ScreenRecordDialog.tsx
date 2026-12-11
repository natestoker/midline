import { useEffect, useRef, useState } from 'react';
import { useCurrentSlide, useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import type { VideoProps } from '../schema/types';
import { placeSize } from './mediaLibrary';
import { BIG_RECORDING, MAX_RECORD_SECONDS, clockLabel, explainRecordError, fixWebmDuration, pickRecordType, sizeLabel } from './screenRecord';
import { CheckboxInput } from './fields';
import { Modal } from './Modal';

// Screen recording (Insert > Video > Record the screen, or Ctrl+K). The
// browser asks which screen, window or tab to share; the recording is
// previewed and then added to the slide as an ordinary video, which Edit
// video can trim and crop.

const close = () => useUiStore.getState().setTool(null);

interface Take { url: string; blob: Blob; seconds: number; w: number; h: number }
interface Live { rec: MediaRecorder; streams: MediaStream[]; ctx: AudioContext | null; started: number; timer: number }

export function ScreenRecordDialog() {
  const tool = useUiStore((s) => s.tool);
  if (tool !== 'screenRecord') return null;
  return <Inner />;
}

function Inner() {
  const slide = useCurrentSlide();
  const addBlock = useProjectStore((s) => s.addBlock);
  const [mic, setMic] = useState(false);
  const [sound, setSound] = useState(true);
  const [phase, setPhase] = useState<'ready' | 'asking' | 'recording' | 'finishing' | 'review' | 'adding'>('ready');
  const [elapsed, setElapsed] = useState(0);
  const [bytes, setBytes] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [take, setTake] = useState<Take | null>(null);
  const live = useRef<Live | null>(null);
  const takeUrl = useRef('');
  const can = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia) && typeof MediaRecorder !== 'undefined';

  const release = () => {
    const l = live.current;
    live.current = null;
    if (!l) return;
    window.clearInterval(l.timer);
    l.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    if (l.ctx) void l.ctx.close();
  };
  // Closing the dialog mid-take stops sharing and drops the take.
  useEffect(() => () => {
    const l = live.current;
    if (l) { l.rec.ondataavailable = null; l.rec.onstop = null; try { if (l.rec.state !== 'inactive') l.rec.stop(); } catch { /* already stopped */ } }
    release();
    if (takeUrl.current) URL.revokeObjectURL(takeUrl.current);
  }, []);

  const start = async () => {
    setError(''); setNote('');
    setPhase('asking');
    const streams: MediaStream[] = [];
    let ctx: AudioContext | null = null;
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: sound });
      streams.push(display);
      let voice: MediaStream | null = null;
      if (mic) {
        try { voice = await navigator.mediaDevices.getUserMedia({ audio: true }); streams.push(voice); }
        catch { setNote('The microphone was not available, so this take has no voice.'); }
      }
      const tracks: MediaStreamTrack[] = [...display.getVideoTracks()];
      const heard = [display, voice].filter((s): s is MediaStream => Boolean(s && s.getAudioTracks().length));
      if (heard.length === 1) tracks.push(heard[0].getAudioTracks()[0]);
      else if (heard.length > 1) {
        // Screen sound and voice go into one track.
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctx = new AC();
        const out = ctx.createMediaStreamDestination();
        for (const s of heard) ctx.createMediaStreamSource(new MediaStream(s.getAudioTracks())).connect(out);
        tracks.push(out.stream.getAudioTracks()[0]);
      }
      const type = pickRecordType((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(new MediaStream(tracks), { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 2_500_000 });
      const chunks: Blob[] = [];
      let size = 0;
      rec.ondataavailable = (e) => { if (e.data.size) { chunks.push(e.data); size += e.data.size; setBytes(size); } };
      rec.onstop = () => {
        const seconds = (performance.now() - started) / 1000;
        const settings = display.getVideoTracks()[0]?.getSettings() ?? {};
        release();
        void finish(new Blob(chunks, { type: rec.mimeType || type || 'video/webm' }), seconds, settings.width ?? 0, settings.height ?? 0);
      };
      // The browser's own "Stop sharing" button ends the take too.
      display.getVideoTracks()[0]?.addEventListener('ended', () => stop());
      const started = performance.now();
      rec.start(1000);
      const timer = window.setInterval(() => {
        const s = (performance.now() - started) / 1000;
        setElapsed(s);
        if (s >= MAX_RECORD_SECONDS) stop();
      }, 250);
      live.current = { rec, streams, ctx, started, timer };
      setElapsed(0); setBytes(0);
      setPhase('recording');
    } catch (err) {
      streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
      if (ctx) void ctx.close();
      setError(explainRecordError(err));
      setPhase('ready');
    }
  };

  const stop = () => {
    const l = live.current;
    if (!l || l.rec.state === 'inactive') return;
    setPhase('finishing');
    try { l.rec.stop(); } catch { release(); setPhase('ready'); }
  };

  const finish = async (blob: Blob, seconds: number, w: number, h: number) => {
    if (!blob.size) { setError('Nothing was recorded. Try again, and keep sharing for at least a second.'); setPhase('ready'); return; }
    // The plain type only: a codec list has a comma in it, which would cut
    // a data: address short.
    const type = (blob.type || 'video/webm').split(';')[0];
    let out = new Blob([blob], { type });
    if (/webm/i.test(type)) {
      try {
        const fixed = fixWebmDuration(new Uint8Array(await blob.arrayBuffer()), seconds * 1000);
        out = new Blob([fixed as unknown as BlobPart], { type });
      } catch { /* keep the take as recorded */ }
    }
    if (takeUrl.current) URL.revokeObjectURL(takeUrl.current);
    takeUrl.current = URL.createObjectURL(out);
    setTake({ url: takeUrl.current, blob: out, seconds, w, h });
    setPhase('review');
  };

  const add = (thenTrim: boolean) => {
    if (!take) return;
    setPhase('adding');
    const reader = new FileReader();
    reader.onerror = () => { setError('The recording could not be added to the course.'); setPhase('review'); };
    reader.onload = () => {
      const src = String(reader.result);
      const size = placeSize(take.w, take.h, slide.width, slide.height);
      addBlock('video', (b) => {
        b.name = 'Screen recording';
        b.w = size.w;
        b.h = size.h;
        const p = b.props as VideoProps;
        p.src = src;
        p.controls = true;
      }, { x: slide.width / 2, y: slide.height / 2 });
      if (thenTrim) { useUiStore.getState().setTool('videoEdit'); return; }
      useUiStore.getState().setToast({ message: 'Screen recording added. Edit video trims its start and end.' });
      close();
    };
    reader.readAsDataURL(take.blob);
  };

  const again = () => {
    if (takeUrl.current) { URL.revokeObjectURL(takeUrl.current); takeUrl.current = ''; }
    setTake(null); setError(''); setNote('');
    setPhase('ready');
  };

  return (
    <Modal title="Record the screen" onClose={close} width="680px">
      <div className="ai-job screen-rec">
        {!can ? (
          <p className="ai-lead" role="status">This browser can't record the screen. Chrome, Edge and Firefox on a computer can. Phones and tablets can't.</p>
        ) : phase === 'review' || phase === 'adding' ? (
          take && (
            <>
              <p className="ai-lead">Here is the take. Add it to the slide, or record it again.</p>
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <video className="screen-rec-preview" src={take.url} controls playsInline aria-label="The screen recording" />
              <p className="ai-status" role="status">
                {clockLabel(take.seconds)} long, {sizeLabel(take.blob.size)}.
                {take.blob.size > BIG_RECORDING ? ' That is a large file to carry inside a course. A shorter take, or a smaller window, keeps the course quick to load.' : ''}
              </p>
              {note && <p className="ai-note">{note}</p>}
              <p className="ai-note">It is added as a video. It has no captions yet: the video's properties can make them from its sound.</p>
            </>
          )
        ) : phase === 'recording' || phase === 'finishing' ? (
          <>
            <p className="ai-lead">Recording. Switch to what you are showing; come back here to stop, or use the browser's Stop sharing button.</p>
            <p className="screen-rec-clock" role="timer" aria-label={`Recording time ${clockLabel(elapsed)}`}><span className="screen-rec-dot" aria-hidden="true" />{clockLabel(elapsed)} <span className="screen-rec-size">{bytes ? sizeLabel(bytes) : ''}</span></p>
            {note && <p className="ai-note">{note}</p>}
            <p className="ai-note">A take stops by itself after {MAX_RECORD_SECONDS / 60} minutes.</p>
          </>
        ) : (
          <>
            <p className="ai-lead">Record a screen, a window or a browser tab and put it on this slide as a video. The browser asks what to share when you start.</p>
            <fieldset className="ai-field">
              <legend>Sound</legend>
              <CheckboxInput label="Record my voice with the microphone" checked={mic} onChange={setMic} />
              <CheckboxInput label="Record the sound of the tab or screen, where the browser offers it" checked={sound} onChange={setSound} />
            </fieldset>
            <p className="ai-note">For a clean take, share another window or tab, not this one. The mouse pointer is recorded as the browser shows it.</p>
            {phase === 'asking' && <p className="ai-status" role="status">Waiting for you to choose what to share...</p>}
          </>
        )}
        {error && <p className="tr-result err" role="alert">{error}</p>}
        <div className="modal-actions">
          {can && phase === 'ready' && <button type="button" className="btn btn-accent" onClick={() => { void start(); }}>Start recording</button>}
          {can && phase === 'asking' && <button type="button" className="btn btn-accent" disabled>Start recording</button>}
          {(phase === 'recording' || phase === 'finishing') && <button type="button" className="btn btn-danger-solid" disabled={phase === 'finishing'} onClick={stop}>{phase === 'finishing' ? 'Finishing...' : 'Stop recording'}</button>}
          {(phase === 'review' || phase === 'adding') && (
            <>
              <button type="button" className="btn btn-accent" disabled={phase === 'adding'} onClick={() => add(false)}>{phase === 'adding' ? 'Adding...' : 'Add to this slide'}</button>
              <button type="button" className="btn" disabled={phase === 'adding'} onClick={() => add(true)}>Add and trim</button>
              <button type="button" className="btn" disabled={phase === 'adding'} onClick={again}>Record again</button>
            </>
          )}
          <button type="button" className="btn" onClick={close}>{phase === 'ready' || phase === 'asking' ? 'Close' : 'Cancel'}</button>
        </div>
      </div>
    </Modal>
  );
}
