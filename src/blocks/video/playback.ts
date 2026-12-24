// How a video starts and whether it is heard. The block, the player's clock
// and its volume control all go through these helpers.
import type { Block, VideoProps } from '../../schema/types';

export type VideoStart = 'auto' | 'click' | 'trigger';

// A video put on the timeline before the Start setting existed plays when its
// bar is reached, so it counts as automatic until the author picks otherwise.
export function videoStart(b: Pick<Block, 'props' | 'timing'>): VideoStart {
  const p = b.props as VideoProps;
  return p.autoplay || (b.timing && !p.startOn) ? 'auto' : p.startOn ?? 'click';
}

// Autoplay has always meant muted here, unless the author says otherwise.
export const videoMuted = (p: VideoProps): boolean => p.muted ?? p.autoplay;

const waiting = new WeakSet<HTMLMediaElement>();
export const waitsForSound = (el: HTMLMediaElement): boolean => waiting.has(el);

// Plays a video with its sound. Browsers refuse that until the learner has
// clicked or pressed a key on the page; then it starts muted, and the sound
// comes on with the first click or key. `learnerMuted` is asked at that point.
export function playWithSound(el: HTMLMediaElement, learnerMuted: () => boolean): void {
  el.play().catch((err: unknown) => {
    if ((err as { name?: string })?.name !== 'NotAllowedError' || waiting.has(el)) return;
    waiting.add(el);
    el.muted = true;
    el.play().catch(() => { /* not even muted: the controls remain */ });
    const doc = el.ownerDocument;
    const on = () => {
      doc.removeEventListener('pointerup', on, true);
      doc.removeEventListener('keyup', on, true);
      waiting.delete(el);
      if (el.isConnected) el.muted = learnerMuted();
    };
    doc.addEventListener('pointerup', on, true);
    doc.addEventListener('keyup', on, true);
  });
}
