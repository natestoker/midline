import { useEffect, useRef, useState } from 'react';
import { useCurrentSlide, useProjectStore, walkBlocks } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import type { VideoCrop, VideoProps } from '../schema/types';
import { videoEmbed } from '../blocks/video/embed';
import { LOOK_MAX, LOOK_MIN, MAX_CROP, cleanCrop, croppedAspect, videoEdits, videoFilter } from '../blocks/video/edit';
import { Modal } from './Modal';

// The video editor: trim, crop, volume, brightness and contrast for a video
// on the slide. The file is never changed; the choices are kept beside it
// and the canvas and the player both follow them, so Reset or Ctrl+Z brings
// the whole video back.

const close = () => useUiStore.getState().setTool(null);
const secs = (t: number) => `${(Math.round(t * 10) / 10).toFixed(1)} s`;
const round2 = (t: number) => Math.round(t * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface Draft {
  start: number;
  end: number;      // the same as the length = play to the end
  volume: number;   // percent
  brightness: number;
  contrast: number;
  l: number; t: number; r: number; b: number; // percent cut from each side
}
const SIDES: { key: 'l' | 't' | 'r' | 'b'; label: string }[] = [
  { key: 'l', label: 'Left' }, { key: 't', label: 'Top' }, { key: 'r', label: 'Right' }, { key: 'b', label: 'Bottom' }
];

export function VideoEditDialog() {
  const tool = useUiStore((s) => s.tool);
  if (tool !== 'videoEdit') return null;
  return <Inner />;
}

function Inner() {
  const slide = useCurrentSlide();
  const blockId = useProjectStore((s) => s.selection.blockId);
  const block = slide.layers.flatMap((l) => walkBlocks(l.blocks)).find((b) => b.id === blockId && b.type === 'video');
  const props = block?.props as VideoProps | undefined;
  const src = props?.src ?? '';
  const embed = src ? videoEmbed(src) : null;

  const video = useRef<HTMLVideoElement>(null);
  const [meta, setMeta] = useState<{ length: number; aspect: number } | null>(null);
  const [error, setError] = useState('');
  const [d, setD] = useState<Draft | null>(null);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const set = (patch: Partial<Draft>) => setD((x) => (x ? { ...x, ...patch } : x));

  // The file's length and shape, then the edits it already has.
  const onMeta = () => {
    const v = video.current;
    if (!v || !props) return;
    const start = () => {
      const length = isFinite(v.duration) ? v.duration : 0;
      const e = videoEdits(props);
      setMeta({ length, aspect: v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9 });
      const st = length ? Math.min(e.start, Math.max(0, length - 0.1)) : e.start;
      setD({
        start: round2(st),
        end: round2(e.end !== null && (!length || e.end < length) ? e.end : length),
        volume: Math.round(e.gain * 100), brightness: e.brightness, contrast: e.contrast,
        l: Math.round((e.crop?.l ?? 0) * 100), t: Math.round((e.crop?.t ?? 0) * 100), r: Math.round((e.crop?.r ?? 0) * 100), b: Math.round((e.crop?.b ?? 0) * 100)
      });
      v.currentTime = st;
      setNow(st);
    };
    // A recording made in the browser can report no length until it is
    // sought past its end once.
    if (isFinite(v.duration)) { start(); return; }
    const fix = () => { v.removeEventListener('durationchange', fix); start(); };
    v.addEventListener('durationchange', fix);
    v.currentTime = 1e7;
  };

  // Preview plays only the kept part.
  useEffect(() => {
    const v = video.current;
    if (!v || !d) return;
    v.volume = clamp(d.volume / 100, 0, 1);
    const onTime = () => {
      setNow(v.currentTime);
      if (!v.paused && d.end > d.start && v.currentTime >= d.end) { v.pause(); v.currentTime = d.end; }
    };
    const onState = () => setPlaying(!v.paused);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('seeked', onTime);
    v.addEventListener('play', onState);
    v.addEventListener('pause', onState);
    return () => { v.removeEventListener('timeupdate', onTime); v.removeEventListener('seeked', onTime); v.removeEventListener('play', onState); v.removeEventListener('pause', onState); };
  }, [d]);

  const length = meta?.length ?? 0;
  const play = () => {
    const v = video.current;
    if (!v || !d) return;
    if (v.currentTime < d.start || v.currentTime >= d.end - 0.05) v.currentTime = d.start;
    v.play().catch(() => { /* the browser would not play it */ });
  };
  const seek = (t: number) => { const v = video.current; if (v) { v.pause(); v.currentTime = t; setNow(t); } };

  // Typing a trim point shows that frame, so the author sees where it lands.
  const setStart = (t: number) => { if (!d) return; const v = round2(clamp(t, 0, Math.max(0, d.end - 0.1))); set({ start: v }); seek(v); };
  const setEnd = (t: number) => { if (!d) return; const v = round2(clamp(t, d.start + 0.1, length || t)); set({ end: v }); seek(v); };
  const setSide = (key: 'l' | 't' | 'r' | 'b', value: number) => {
    if (!d) return;
    const other = key === 'l' ? d.r : key === 'r' ? d.l : key === 't' ? d.b : d.t;
    set({ [key]: Math.round(clamp(value, 0, MAX_CROP * 100 - other)) } as Partial<Draft>);
  };

  const whole: Draft | null = d ? { start: 0, end: length, volume: 100, brightness: 100, contrast: 100, l: 0, t: 0, r: 0, b: 0 } : null;
  const isWhole = !!d && !!whole && (Object.keys(whole) as (keyof Draft)[]).every((k) => Math.abs(d[k] - whole[k]) < 0.005);
  const crop: VideoCrop | null = d && meta ? cleanCrop({ l: d.l / 100, t: d.t / 100, r: d.r / 100, b: d.b / 100, ar: meta.aspect }) : null;
  const kept = d ? Math.max(0, d.end - d.start) : 0;

  const save = () => {
    if (!d || !meta || !block) return;
    video.current?.pause();
    const before = cleanCrop(props?.crop);
    const reshaped = JSON.stringify(before ? [before.l, before.t, before.r, before.b] : null) !== JSON.stringify(crop ? [crop.l, crop.t, crop.r, crop.b] : null);
    useProjectStore.getState().mutate((p) => {
      const s = p.slides.find((x) => x.id === slide.id);
      const b = s?.layers.flatMap((l) => walkBlocks(l.blocks)).find((x) => x.id === block.id);
      if (!s || !b) return;
      const v = b.props as VideoProps;
      v.trimStart = d.start > 0.005 ? d.start : undefined;
      v.trimEnd = length && d.end < length - 0.005 ? d.end : undefined;
      v.volume = d.volume < 100 ? d.volume / 100 : undefined;
      v.brightness = d.brightness !== 100 ? d.brightness : undefined;
      v.contrast = d.contrast !== 100 ? d.contrast : undefined;
      v.crop = crop ?? undefined;
      // A new crop changes the picture's shape: keep the width and fit the
      // height, so no black bars appear around it.
      if (reshaped) {
        const h = Math.round(b.w / croppedAspect(meta.aspect, crop));
        b.h = clamp(h, 20, Math.max(20, s.height));
        if (b.y + b.h > s.height) b.y = Math.max(0, s.height - b.h);
      }
    });
    useUiStore.getState().setToast({ message: 'Video edits saved. The file itself is unchanged; Ctrl+Z undoes them.' });
    close();
  };

  const name = `"${block?.name || 'Video'}"`;
  const pctOf = (t: number) => (length ? `${clamp(t / length * 100, 0, 100)}%` : '0%');

  return (
    <Modal title="Edit video" onClose={close} width="720px">
      <div className="ai-job video-edit">
        {!block || !src ? (
          <p className="ai-lead" role="status">Select a video that has a file in it first.</p>
        ) : embed ? (
          <p className="ai-lead" role="status">This is a {embed.kind === 'youtube' ? 'YouTube' : 'Vimeo'} video. It plays in the platform's own player, so it can't be trimmed or cropped here.</p>
        ) : (
          <>
            <p className="ai-lead">Changes to {name}. The file is not changed: the editor and the published course just play the part you keep.</p>
            <div className="video-edit-stage">
              <div className="video-edit-frame" style={{ aspectRatio: String(meta?.aspect ?? 16 / 9) }}>
                <video
                  ref={video}
                  src={src}
                  playsInline
                  preload="auto"
                  onLoadedMetadata={onMeta}
                  onError={() => setError('This video could not be opened. If it is linked from another site, add it to the course as a file first.')}
                  style={{ filter: d ? videoFilter(d) : undefined }}
                  aria-label={`Preview of ${name}`}
                />
                {d && (d.l || d.t || d.r || d.b) ? (
                  <>
                    <div className="video-edit-cut" style={{ left: 0, top: 0, bottom: 0, width: `${d.l}%` }} />
                    <div className="video-edit-cut" style={{ right: 0, top: 0, bottom: 0, width: `${d.r}%` }} />
                    <div className="video-edit-cut" style={{ left: `${d.l}%`, right: `${d.r}%`, top: 0, height: `${d.t}%` }} />
                    <div className="video-edit-cut" style={{ left: `${d.l}%`, right: `${d.r}%`, bottom: 0, height: `${d.b}%` }} />
                    <div className="video-edit-keep" style={{ left: `${d.l}%`, right: `${d.r}%`, top: `${d.t}%`, bottom: `${d.b}%` }} />
                  </>
                ) : null}
              </div>
            </div>
            {error && <p className="tr-result err" role="alert">{error}</p>}
            {d && meta && (
              <>
                <div className="video-edit-row">
                  <button type="button" className="btn" onClick={() => (playing ? video.current?.pause() : play())}>{playing ? 'Pause' : 'Play'}</button>
                  <div className="video-edit-scrub">
                    <div className="video-edit-kept" style={{ left: pctOf(d.start), width: `calc(${pctOf(d.end)} - ${pctOf(d.start)})` }} />
                    <input type="range" aria-label="Position in the video" min={0} max={length || 1} step={0.01} value={Math.min(now, length || 1)} aria-valuetext={secs(now)} onChange={(e) => seek(Number(e.target.value))} />
                  </div>
                  <output className="video-edit-time">{secs(now)}</output>
                </div>
                <fieldset className="ai-field">
                  <legend>Trim</legend>
                  <div className="video-edit-row">
                    <label htmlFor="ve-start">Start (s)</label>
                    <input id="ve-start" className="input ai-count" type="number" min={0} max={Math.max(0, d.end - 0.1)} step={0.1} value={d.start} onChange={(e) => setStart(Number(e.target.value) || 0)} />
                    <button type="button" className="btn" title="Start the video at the frame shown above" onClick={() => setStart(now)}>Start here</button>
                    <label htmlFor="ve-end">End (s)</label>
                    <input id="ve-end" className="input ai-count" type="number" min={d.start + 0.1} max={length || undefined} step={0.1} value={d.end} onChange={(e) => setEnd(Number(e.target.value) || 0)} />
                    <button type="button" className="btn" title="End the video at the frame shown above" onClick={() => setEnd(now)}>End here</button>
                  </div>
                </fieldset>
                <fieldset className="ai-field">
                  <legend>Crop (percent cut from each side)</legend>
                  <div className="video-edit-row">
                    {SIDES.map((s) => (
                      <span key={s.key} className="video-edit-side">
                        <label htmlFor={`ve-${s.key}`}>{s.label}</label>
                        <input id={`ve-${s.key}`} className="input ai-count" type="number" min={0} max={MAX_CROP * 100} step={1} value={d[s.key]} onChange={(e) => setSide(s.key, Number(e.target.value) || 0)} />
                      </span>
                    ))}
                  </div>
                </fieldset>
                <div className="video-edit-row">
                  <label htmlFor="ve-vol">Volume</label>
                  <input id="ve-vol" type="range" min={0} max={100} step={5} value={d.volume} aria-valuetext={`${d.volume}%`} onChange={(e) => set({ volume: Number(e.target.value) })} />
                  <output htmlFor="ve-vol">{d.volume}%</output>
                </div>
                <div className="video-edit-row">
                  <label htmlFor="ve-bri">Brightness</label>
                  <input id="ve-bri" type="range" min={LOOK_MIN} max={LOOK_MAX} step={5} value={d.brightness} aria-valuetext={`${d.brightness}%`} onChange={(e) => set({ brightness: Number(e.target.value) })} />
                  <output htmlFor="ve-bri">{d.brightness}%</output>
                </div>
                <div className="video-edit-row">
                  <label htmlFor="ve-con">Contrast</label>
                  <input id="ve-con" type="range" min={LOOK_MIN} max={LOOK_MAX} step={5} value={d.contrast} aria-valuetext={`${d.contrast}%`} onChange={(e) => set({ contrast: Number(e.target.value) })} />
                  <output htmlFor="ve-con">{d.contrast}%</output>
                </div>
                <p className="ai-status" role="status">
                  {length ? `The file is ${secs(length)} long. ` : ''}{isWhole ? 'All of it plays, as filmed.' : `Learners see ${secs(kept)} of it${crop ? `, with ${Math.round((1 - (1 - crop.l - crop.r) * (1 - crop.t - crop.b)) * 100)}% of the picture cropped away` : ''}.`}
                  {crop && block ? ' Saving fits the height of the video on the slide to the cropped picture.' : ''}
                </p>
                {props?.captionsVtt && (d.start > 0.005) && <p className="ai-note">This video has captions. They stay timed to the whole file, so they still match the words after a trim.</p>}
                <p className="ai-note">The whole file still travels with the course. To make the course smaller, trim the file itself before adding it.</p>
              </>
            )}
            {!d && !error && <p className="ai-lead" role="status">Opening the video...</p>}
          </>
        )}
        <div className="modal-actions">
          {d && meta && whole && (
            <>
              <button type="button" className="btn btn-accent" onClick={save}>Save</button>
              <button type="button" className="btn" disabled={isWhole} onClick={() => { setD(whole); seek(0); }}>Reset</button>
            </>
          )}
          <button type="button" className="btn" onClick={close}>{d ? 'Cancel' : 'Close'}</button>
        </div>
      </div>
    </Modal>
  );
}
