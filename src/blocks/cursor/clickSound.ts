// A short mouse click, made on the spot so a course carries no sound file.
let ctx: AudioContext | null = null;

export function playCursorClick(twice: boolean): void {
  try {
    const AC = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    const at = ctx.currentTime;
    for (const delay of twice ? [0, 0.22] : [0]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1800, at + delay);
      osc.frequency.exponentialRampToValueAtTime(600, at + delay + 0.03);
      gain.gain.setValueAtTime(0.0001, at + delay);
      gain.gain.exponentialRampToValueAtTime(0.12 * volume(), at + delay + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + delay + 0.05);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at + delay);
      osc.stop(at + delay + 0.06);
    }
    (window as unknown as { __midlineCursorClicks?: number }).__midlineCursorClicks = ((window as unknown as { __midlineCursorClicks?: number }).__midlineCursorClicks ?? 0) + (twice ? 2 : 1);
  } catch { /* no sound is fine */ }
}

// The player's own volume, read from its volume slider when there is one,
// so a muted course stays silent.
function volume(): number {
  const el = document.querySelector<HTMLInputElement>('.player-volume');
  const v = el ? Number(el.value) : 1;
  return Number.isFinite(v) ? Math.max(0.0001, Math.min(1, v)) : 1;
}
