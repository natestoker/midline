import type { CanvasRendererProps } from '../blockApi';
import type { VideoProps } from '../../schema/types';
import { useEffect, useRef } from 'react';
import { videoEmbed } from './embed';
import { cropStyles, videoEdits, videoFilter } from './edit';

export function VideoCanvas({ block }: CanvasRendererProps) {
  const props = block.props as VideoProps;
  const ref = useRef<HTMLVideoElement>(null);
  const edits = videoEdits(props);
  const start = edits.start;
  // A trimmed video shows the frame it will start on.
  useEffect(() => {
    const v = ref.current;
    if (!v || props.poster) return;
    const seek = () => { try { if (Math.abs(v.currentTime - start) > 0.01) v.currentTime = start; } catch { /* not ready */ } };
    if (v.readyState >= 1) seek(); else v.addEventListener('loadedmetadata', seek, { once: true });
    return () => v.removeEventListener('loadedmetadata', seek);
  }, [start, props.src, props.poster]);
  if (!props.src) {
    return <div className="media-placeholder"><span>No video yet</span><span className="image-placeholder-sub">Double-click or drop a video</span></div>;
  }
  // A YouTube or Vimeo address: the editor stays offline, so it shows a
  // labelled box instead of loading the platform's player.
  const embed = videoEmbed(props.src);
  if (embed) return <div className="media-placeholder">{embed.kind === 'youtube' ? 'YouTube' : 'Vimeo'} video · plays in Preview</div>;
  // Muted, no controls on the canvas: authors position it, learners play it.
  // Show the poster still if set, so the canvas matches the player's first frame.
  const crop = edits.crop ? cropStyles(edits.crop) : null;
  const video = (
    <video
      ref={ref}
      src={props.src}
      poster={props.poster || undefined}
      muted
      style={{ ...(crop ? crop.video : { width: '100%', height: '100%', objectFit: 'contain' }), filter: videoFilter(edits), pointerEvents: 'none' }}
    />
  );
  if (!crop) return video;
  return <div style={{ ...crop.outer, pointerEvents: 'none' }}><div style={crop.window}>{video}</div></div>;
}
