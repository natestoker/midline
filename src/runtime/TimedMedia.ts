// Reconciles timed <audio>/<video> elements against the slide clock so an
// audio block on the timeline behaves like a voice-over track: it starts
// at its bar's start, follows seeks, pauses with the clock, and stays
// sample-accurate within a drift tolerance instead of fighting the clock
// every frame.

import { trimOf } from '../blocks/video/edit';
import { playWithSound } from '../blocks/video/playback';
import { playbackPrefs } from './TimelineClock';

interface Entry {
  el: HTMLMediaElement;
  start: number;
}

const DRIFT = 0.3; // seconds of tolerated divergence before a hard resync

export class TimedMedia {
  private entries = new Map<string, Entry>();

  register(blockId: string, el: HTMLMediaElement | null, start: number): void {
    if (!el) {
      this.entries.delete(blockId);
      return;
    }
    this.entries.set(blockId, { el, start });
  }

  sync(t: number, playing: boolean): void {
    for (const { el, start } of this.entries.values()) {
      // It waits for a click or a trigger, so the clock only stops it when the
      // learner goes back to before it appears.
      if (el.dataset.startOn) {
        if (t < start && !el.paused) { el.pause(); el.currentTime = trimOf(el).start; }
        continue;
      }
      // A trimmed video plays from its trim start and stops at its trim end.
      const trim = trimOf(el);
      const local = t - start;
      const at = local + trim.start;
      const inWindow = local >= 0 && at < trim.end;
      if (playing && inWindow) {
        if (Math.abs(el.currentTime - at) > DRIFT) el.currentTime = Math.max(0, at);
        if (el.paused && el.dataset.sound) playWithSound(el, () => playbackPrefs.muted);
        else if (el.paused) el.play().catch(() => { /* gesture policy; controls remain */ });
      } else if (!el.paused) {
        el.pause();
        if (!inWindow && local < 0) el.currentTime = trim.start;
      }
    }
  }

  reset(): void {
    for (const { el } of this.entries.values()) {
      try { el.pause(); el.currentTime = trimOf(el).start; } catch { /* detached */ }
    }
    this.entries.clear();
  }
}
