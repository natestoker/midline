import type { RuntimeRendererProps } from '../blockApi';
import type { VideoProps } from '../../schema/types';
import { useVttUrl } from './useVttUrl';
import { videoEmbed } from './embed';

export function VideoRuntime({ block }: RuntimeRendererProps) {
  const props = block.props as VideoProps;
  const vttUrl = useVttUrl(props.captionsVtt);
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
  const clickToggles = props.pauseOnClick && !props.controls;
  return (
    <video
      src={props.src}
      poster={props.poster || undefined}
      controls={props.controls}
      autoPlay={props.autoplay}
      muted={props.autoplay}
      loop={props.loop}
      playsInline
      onClick={clickToggles ? (e) => { const v = e.currentTarget; if (v.paused) v.play().catch(() => {}); else v.pause(); } : undefined}
      style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000', borderRadius: 8, cursor: clickToggles ? 'pointer' : undefined }}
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
}
