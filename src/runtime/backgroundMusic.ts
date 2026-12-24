import type { BackgroundAudio, BackgroundAudioOp } from '../schema/types';

// Course-wide background audio. It belongs to the whole course, not to a
// slide, so one of these lives as long as the player does and keeps playing
// through slide changes and a change of language.
//
// The player calls tick() a few times a second with what is going on: slide
// audio playing (music gets quieter), a video with sound playing (music
// waits), and the learner's own volume, mute and on/off choices.
export interface MusicScene {
  slideAudio: boolean;
  slideVideo: boolean;
  volume: number;
  muted: boolean;
  allowed: boolean; // the learner has not switched background audio off
}

// How far the music drops while slide audio plays.
export const DUCKED = 0.3;
export const FADE_SECONDS = 1;
const DUCK_SECONDS = 0.4;

export class BackgroundMusic {
  private el: HTMLAudioElement | null = null;
  private set: BackgroundAudio | undefined;
  private at = 0;
  private wanted = false;   // the author's settings and triggers
  private level = 0;        // 0..1, before the learner's volume
  private blocked = false;  // the browser wants a click first
  private last = 0;

  load(set: BackgroundAudio | undefined): void {
    const tracks = (s: BackgroundAudio | undefined) => (s && !s.off ? s.tracks.map((t) => t.src).join('\n') : '');
    const same = tracks(set) === tracks(this.set);
    this.set = set;
    if (same) return;
    this.drop();
    this.at = 0;
    this.wanted = Boolean(set && !set.off && set.tracks.length && set.autoplay);
  }

  act(op: BackgroundAudioOp): void {
    if (!this.set || this.set.off || !this.set.tracks.length) return;
    this.wanted = op === 'play';
    if (op === 'stop') { this.drop(); this.at = 0; }
  }

  // A click or key press lets a browser that held the sound back play it.
  gesture = (): void => { this.blocked = false; };

  // The course is over or the player is closing.
  end(): void {
    this.wanted = false;
    this.drop();
  }

  tick(scene: MusicScene, now = performance.now()): void {
    const dt = Math.min(0.5, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    const set = this.set;
    if (!set) return;
    const held = set.pauseForVideo && scene.slideVideo;
    const run = this.wanted && scene.allowed && !held;
    if (run && !this.blocked) this.start();
    const el = this.el;
    if (!el) return;
    // Near the end of a track it fades out, so the next one can fade in.
    const left = isFinite(el.duration) ? el.duration - el.currentTime : Infinity;
    const ending = set.fade && left < FADE_SECONDS;
    const base = set.volume * (set.duck && scene.slideAudio ? DUCKED : 1);
    const target = run && !ending ? base : 0;
    const fading = target === 0 || this.level === 0 || this.starting;
    const step = dt / (fading ? FADE_SECONDS : DUCK_SECONDS) * Math.max(set.volume, 0.01);
    if (!set.fade && fading) this.level = target;
    else this.level = target > this.level ? Math.min(target, this.level + step) : Math.max(target, this.level - step);
    if (this.level >= base) this.starting = false;
    el.volume = Math.max(0, Math.min(1, this.level * scene.volume));
    el.muted = scene.muted;
    if (!run && !el.paused && this.level === 0) el.pause();
  }
  private starting = false;

  private start(): void {
    const track = this.set?.tracks[this.at];
    if (!track) return;
    if (!this.el) {
      const el = new Audio(track.src);
      el.preload = 'auto';
      el.addEventListener('ended', () => { if (this.el === el) this.next(); });
      // A track that can't be read must not stop the ones after it.
      el.addEventListener('error', () => { if (this.el === el && (this.set?.tracks.length ?? 0) > 1 && this.failed++ < this.set!.tracks.length) this.next(); });
      this.el = el;
      this.level = 0;
    }
    if (this.el.paused && !this.el.error) {
      this.starting = true;
      const el = this.el;
      el.volume = 0; // the next tick sets it
      el.play().then(() => { this.failed = 0; }).catch((e: unknown) => { if ((e as DOMException)?.name === 'NotAllowedError') this.blocked = true; });
    }
  }
  private failed = 0;

  private next(): void {
    const n = this.set?.tracks.length ?? 0;
    this.drop();
    this.at++;
    if (this.at >= n) {
      this.at = 0;
      if (!this.set?.loop) this.wanted = false;
    }
  }

  private drop(): void {
    this.el?.pause();
    this.el = null;
    this.level = 0;
  }
}
