import { playWithSound, videoMuted, videoStart } from './playback';
import { playbackPrefs } from '../../runtime/TimelineClock';
import type { RuntimeRendererProps } from '../blockApi';
import type { VideoProps } from '../../schema/types';
import { useVttUrl } from './useVttUrl';
import { useEffect, useRef } from 'react';
import { videoEmbed } from './embed';
import { cropStyles, editAttrs, trimOf, videoEdits, videoFilter } from './edit';

export function VideoRuntime({ block, t }: RuntimeRendererProps) {
  const props = block.props as VideoProps;
  const vttUrl = useVttUrl(props.captionsVtt);
  const ref = useRef<HTMLVideoElement>(null);
  const edits = videoEdits(props);
  const { start, end } = edits;
  const loop = props.loop;

  // Trim: the learner only ever sees the part between the trim points. The
  // slide's clock does the same for a video on the timeline; this covers
  // the video's own controls, clicks and play triggers.
  useEffect(() => {
    const v = ref.current;
    if (!v || (start <= 0 && end === null)) return;
    let done = false;
    const toStart = () => { try { v.currentTime = start; } catch { /* not ready */ } };
    const onMeta = () => { if (v.currentTime < start) toStart(); };
    const onPlay = () => {
      const t = trimOf(v);
      if (v.currentTime >= t.end - 0.05 || v.currentTime < t.start - 0.05) toStart();
      done = false;
    };
    const onTime = () => {
      const t = trimOf(v);
      if (v.currentTime < t.start - 0.3) { toStart(); return; }
      if (end === null || v.currentTime < t.end) return;
      if (loop) { toStart(); return; }
      if (!v.paused) v.pause();
      if (!done) {
        done = true;
        // The file has more to play, so the browser never says "ended".
        v.dispatchEvent(new Event('ended'));
      }
    };
    v.addEventListener('loadedmetadata', onMeta);
    v.addEventListener('play', onPlay);
    v.addEventListener('timeupdate', onTime);
    if (v.readyState >= 1) onMeta();
    return () => {
      v.removeEventListener('loadedmetadata', onMeta);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('timeupdate', onTime);
    };
  }, [start, end, loop, props.src]);

  // Autoplay with sound: the browser may hold the sound back until the first
  // click. On a timeline the slide's clock starts it instead.
  const starts = videoStart(block), muted = videoMuted(props);
  const heard = starts === 'auto' && props.autoplay && !muted;
  const clocked = t !== undefined && Boolean(block.timing);
  useEffect(() => {
    if (heard && !clocked && ref.current) playWithSound(ref.current, () => playbackPrefs.muted);
  }, [heard, clocked, props.src]);

  if (!props.src) return null;
  // YouTube and Vimeo play in their own player. Their captions come from the
  // platform, and media triggers can't reach inside the frame.
  const embed = videoEmbed(props.src, { controls: props.controls, autoplay: props.autoplay, loop: props.loop });
  if (embed) {
    return (
      <iframe
        src={embed.url}
        title={block.name || (embed.kind === 'youtube' ? 'YouTube video' : 'Vimeo video')}
        allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
        allowFullScreen
        style={{ width: '100%', height: '100%', border: 0, background: '#000', borderRadius: 8 }}
      />
    );
  }
  const clickToggles = (props.pauseOnClick || (starts === 'click' && props.startOn === 'click')) && !props.controls;
  const toggle = (v: HTMLVideoElement) => { if (v.paused) v.play().catch(() => {}); else v.pause(); };
  const crop = edits.crop ? cropStyles(edits.crop) : null;
  const video = (
    <video
      ref={ref}
      src={props.src}
      poster={props.poster || undefined}
      controls={props.controls}
      autoPlay={props.autoplay && !heard}
      muted={muted}
      data-muted={props.muted || undefined}
      data-sound={heard || undefined}
      data-start-on={starts !== 'auto' ? props.startOn : undefined}
      loop={props.loop && edits.end === null}
      playsInline
      {...editAttrs(edits)}
      onClick={clickToggles ? (e) => toggle(e.currentTarget) : undefined}
      // With no controls to reach, the keyboard needs the video itself.
      tabIndex={clickToggles ? 0 : undefined}
      aria-label={clickToggles ? block.accLabel || block.name || 'Video' : undefined}
      onKeyDown={clickToggles ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(e.currentTarget); } } : undefined}
      style={{
        ...(crop ? crop.video : { width: '100%', height: '100%', objectFit: 'contain', borderRadius: 8 }),
        background: '#000', filter: videoFilter(edits), cursor: clickToggles ? 'pointer' : undefined
      }}
    >
      {vttUrl && (
        <track
          default
          kind="captions"
          src={vttUrl}
          srcLang={props.captionsLang || 'en'}
          label={props.captionsLabel || 'Captions'}
        />
      )}
    </video>
  );
  if (!crop) return video;
  return (
    <div style={{ ...crop.outer, background: '#000', borderRadius: 8 }}>
      <div style={crop.window}>{video}</div>
    </div>
  );
}
