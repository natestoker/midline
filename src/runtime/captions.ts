import type { AudioProps, Block } from '../schema/types';

// Minimal WebVTT parser: enough to drive an in-stage caption overlay synced
// to the slide clock. Handles the WEBVTT header, optional cue ids, and
// `HH:MM:SS.mmm` / `MM:SS.mmm` timestamps. Styling tags are stripped.

export interface Cue { start: number; end: number; text: string; }

function parseTime(s: string): number {
  const parts = s.trim().split(':');
  let sec = 0;
  for (const p of parts) sec = sec * 60 + parseFloat(p);
  return sec;
}

export function parseVtt(vtt: string | undefined): Cue[] {
  if (!vtt) return [];
  const cues: Cue[] = [];
  const blocks = vtt.replace(/\r/g, '').split(/\n\n+/);
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) continue;
    // Find the timing line (contains "-->"); text follows it.
    const idx = lines.findIndex((l) => l.includes('-->'));
    if (idx < 0) continue;
    const m = lines[idx].match(/([\d:.]+)\s*-->\s*([\d:.]+)/);
    if (!m) continue;
    const text = lines.slice(idx + 1).join('\n').replace(/<[^>]+>/g, '').trim();
    if (!text) continue;
    cues.push({ start: parseTime(m[1]), end: parseTime(m[2]), text });
  }
  return cues;
}

// The cue active at time t (seconds), or null. Linear scan is fine for the
// handful of cues a slide carries.
export function cueAt(cues: Cue[], t: number): Cue | null {
  for (const c of cues) if (t >= c.start && t < c.end) return c;
  return null;
}

// Inline style for the caption box from the course's caption settings.
// Only what the author changed is set; the rest comes from .player-captions.
export function captionCss(st: import('../schema/types').CaptionStyle | undefined): Record<string, string | number> {
  if (!st) return {};
  const css: Record<string, string | number> = {};
  if (st.position === 'top') { css.top = '18px'; css.bottom = 'auto'; }
  if (st.size) css.fontSize = `${st.size}px`;
  if (st.color) css.color = st.color;
  if (st.background || st.opacity !== undefined) {
    const hex = /^#[0-9a-fA-F]{6}$/.test(st.background ?? '') ? st.background! : '#000000';
    const a = Math.max(0, Math.min(1, st.opacity ?? 0.78));
    const n = parseInt(hex.slice(1), 16);
    css.background = `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }
  return css;
}

// "0:08", for the times beside a transcript.
export const cueTime = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// The transcripts of a slide's audio clips, in the order they are stacked.
export function audioTranscripts(blocks: Block[]): { id: string; name: string; text: string }[] {
  return blocks.flatMap((b) => {
    if (b.type === 'group') return audioTranscripts((b.props as { blocks: Block[] }).blocks);
    const p = b.props as AudioProps;
    return b.type === 'audio' && p.src && p.transcript?.trim() ? [{ id: b.id, name: p.label?.trim() || b.name?.trim() || 'Audio', text: p.transcript }] : [];
  });
}
