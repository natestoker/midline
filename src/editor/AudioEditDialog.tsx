import { useEffect, useMemo, useRef, useState } from 'react';
import { useCurrentSlide, useProjectStore, walkBlocks } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import type { AudioProps } from '../schema/types';
import { encodeMp3 } from './audioBake';
import { isEdit, loudestGain, outline, processAudio, NO_EDIT, type AudioEditOptions } from './audioEdit';
import { CheckboxInput } from './fields';
import { Modal } from './Modal';

// The audio editor: volume and cleanup for a sound on the slide or the
// slide's narration. The changes are heard before they are saved, and
// saving replaces the audio (as an MP3) in one undo step.

const close = () => useUiStore.getState().setTool(null);
const RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
const secs = (t: number) => `${t.toFixed(1)} s`;
const AC = (): typeof AudioContext => window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

// Decoded, mixed to one channel, at a rate the MP3 encoder takes.
async function decode(src: string): Promise<{ mono: Float32Array; rate: number; channels: number }> {
  const bytes = await (await fetch(src)).arrayBuffer();
  const ctx = new (AC())();
  let buf: AudioBuffer;
  try { buf = await ctx.decodeAudioData(bytes); } finally { void ctx.close(); }
  if (RATES.includes(buf.sampleRate)) {
    const mono = new Float32Array(buf.length);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < ch.length; i++) mono[i] += ch[i] / buf.numberOfChannels;
    }
    return { mono, rate: buf.sampleRate, channels: buf.numberOfChannels };
  }
  const rate = 44100;
  const off = new OfflineAudioContext(1, Math.ceil(buf.duration * rate), rate);
  const node = off.createBufferSource();
  node.buffer = buf;
  node.connect(off.destination);
  node.start();
  return { mono: (await off.startRendering()).getChannelData(0).slice(), rate, channels: buf.numberOfChannels };
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('The audio could not be saved.'));
    r.readAsDataURL(blob);
  });
}

export function AudioEditDialog() {
  const tool = useUiStore((s) => s.tool);
  if (tool !== 'audioEdit' && tool !== 'audioEditNarration') return null;
  return <Inner narration={tool === 'audioEditNarration'} />;
}

function Inner({ narration }: { narration: boolean }) {
  const slide = useCurrentSlide();
  const blockId = useProjectStore((s) => s.selection.blockId);
  const block = narration ? undefined : slide.layers.flatMap((l) => walkBlocks(l.blocks)).find((b) => b.id === blockId && b.type === 'audio');
  const src = narration ? slide.timeline?.narrationSrc ?? '' : (block?.props as AudioProps | undefined)?.src ?? '';
  const name = narration ? 'the narration of this slide' : `"${(block?.props as AudioProps | undefined)?.label || block?.name || 'Audio'}"`;

  const [audio, setAudio] = useState<{ mono: Float32Array; rate: number; channels: number } | null>(null);
  const [error, setError] = useState('');
  const [o, setO] = useState<AudioEditOptions>(NO_EDIT);
  const [playing, setPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<{ ctx: AudioContext; node: AudioBufferSourceNode } | null>(null);
  const set = (patch: Partial<AudioEditOptions>) => setO((x) => ({ ...x, ...patch }));

  useEffect(() => {
    let live = true;
    if (!src) return;
    decode(src).then((a) => { if (live) setAudio(a); }).catch(() => { if (live) setError('This audio could not be opened for editing. If it is linked from another site, add it to the course as a file first.'); });
    return () => { live = false; };
  }, [src]);

  const stop = () => {
    const p = player.current;
    player.current = null;
    if (p) { try { p.node.stop(); } catch { /* already stopped */ } void p.ctx.close(); }
    setPlaying(false);
  };
  useEffect(() => stop, []);

  const result = useMemo(() => (audio ? processAudio(audio.mono, audio.rate, o) : null), [audio, o]);
  const best = useMemo(() => (audio ? loudestGain(audio.mono) : 1), [audio]);

  // The recording as it was (behind) and as it will be (in front).
  useEffect(() => {
    const c = canvas.current;
    if (!c || !audio || !result) return;
    const g = c.getContext('2d');
    if (!g) return;
    const W = c.width, H = c.height, mid = H / 2;
    const css = getComputedStyle(c);
    g.clearRect(0, 0, W, H);
    const draw = (heights: number[], x0: number, color: string) => {
      g.fillStyle = color;
      heights.forEach((h, i) => { const y = Math.max(1, Math.min(1, h) * (mid - 2)); g.fillRect(x0 + i, mid - y, 1, y * 2); });
    };
    draw(outline(audio.mono, W), 0, css.getPropertyValue('--border-hover').trim() || '#888');
    const x0 = Math.round(result.cutStart / (audio.mono.length / audio.rate) * W);
    const w = Math.max(1, Math.round(result.samples.length / audio.mono.length * W));
    draw(outline(result.samples, w), x0, css.getPropertyValue('--accent').trim() || '#3b82f6');
  }, [audio, result]);

  const play = () => {
    if (!audio || !result) return;
    stop();
    const ctx = new (AC())();
    const buf = ctx.createBuffer(1, Math.max(1, result.samples.length), audio.rate);
    buf.getChannelData(0).set(result.samples);
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.connect(ctx.destination);
    node.onended = () => { if (player.current?.node === node) stop(); };
    node.start();
    player.current = { ctx, node };
    setPlaying(true);
  };

  const save = async () => {
    if (!audio || !result) return;
    stop();
    setSaving(true);
    try {
      const url = await toDataUrl(encodeMp3(result.samples, audio.rate, 128));
      const cut = result.cutStart;
      useProjectStore.getState().mutate((p) => {
        const s = p.slides.find((x) => x.id === slide.id);
        if (!s) return;
        if (narration) { if (s.timeline) s.timeline.narrationSrc = url; return; }
        const b = s.layers.flatMap((l) => walkBlocks(l.blocks)).find((x) => x.id === block?.id);
        if (!b) return;
        (b.props as AudioProps).src = url;
        delete (b.props as AudioProps).spoken;
        // Silence cut from the start: start the bar that much later, so
        // every word is heard at the moment it was before.
        if (b.timing && cut > 0.01) b.timing = { ...b.timing, start: Math.round((b.timing.start + cut) * 100) / 100 };
      });
      useUiStore.getState().setToast({ message: 'Audio saved. Ctrl+Z brings the old audio back.' });
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The audio could not be saved.');
      setSaving(false);
    }
  };

  const before = audio ? audio.mono.length / audio.rate : 0;
  const after = audio && result ? result.samples.length / audio.rate : 0;
  const pct = Math.round(o.gain * 100);

  return (
    <Modal title="Edit audio" onClose={close} width="640px">
      <div className="ai-job audio-edit">
        {!src ? (
          <p className="ai-lead" role="status">{narration ? 'This slide has no narration to edit.' : 'Select an audio object that has a sound in it first.'}</p>
        ) : error && !audio ? (
          <p className="tr-result err" role="alert">{error}</p>
        ) : !audio || !result ? (
          <p className="ai-lead" role="status">Opening the audio...</p>
        ) : (
          <>
            <p className="ai-lead">Changes to {name}. Listen first; nothing is saved until you choose Save.</p>
            <canvas ref={canvas} className="audio-edit-wave" width={592} height={96} role="img" aria-label={`The recording, ${secs(before)} long. The colored part is what will be kept.`} />
            <div className="audio-edit-row">
              <label htmlFor="ae-vol">Volume</label>
              <input id="ae-vol" type="range" min={0} max={400} step={5} value={Math.min(400, pct)} aria-valuetext={`${pct}%`} onChange={(e) => set({ gain: Number(e.target.value) / 100 })} />
              <output htmlFor="ae-vol">{pct}%</output>
              <button type="button" className="btn" title="As loud as this recording can go without distorting" onClick={() => set({ gain: Math.round(best * 100) / 100 })}>Loudest without distortion</button>
            </div>
            <fieldset className="ai-field">
              <legend>Clean up</legend>
              {narration
                ? <CheckboxInput label="Trim silence from the end" checked={o.trimEnd} onChange={(v) => set({ trimEnd: v })} />
                : <CheckboxInput label="Trim silence from the start and end" checked={o.trimStart && o.trimEnd} onChange={(v) => set({ trimStart: v, trimEnd: v })} />}
              <CheckboxInput label="Cut low rumble (hum, desk bumps, air conditioning)" checked={o.rumble} onChange={(v) => set({ rumble: v })} />
              <CheckboxInput label="Quiet the background between words" checked={o.quiet} onChange={(v) => set({ quiet: v })} />
            </fieldset>
            <div className="audio-edit-row">
              <label htmlFor="ae-in">Fade in (s)</label>
              <input id="ae-in" className="input ai-count" type="number" min={0} max={10} step={0.1} value={o.fadeIn} onChange={(e) => set({ fadeIn: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} />
              <label htmlFor="ae-out">Fade out (s)</label>
              <input id="ae-out" className="input ai-count" type="number" min={0} max={10} step={0.1} value={o.fadeOut} onChange={(e) => set({ fadeOut: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} />
            </div>
            <p className="ai-status" role="status">
              {secs(before)} long{Math.abs(after - before) > 0.05 ? `, ${secs(after)} after trimming` : ''}. Loudest point: {Math.round(result.peakAfter * 100)}% of full level.
              {result.limited ? ' That volume is more than the recording can take: the loudest parts are held at full level and may sound harsh.' : ''}
              {!narration && result.cutStart > 0.05 && block?.timing ? ` ${secs(result.cutStart)} of silence comes off the start, so its bar on the timeline will start that much later and every word stays where it was.` : ''}
            </p>
            {narration && <p className="ai-note">Silence at the start of narration is kept, so captions and timed objects stay in step with it.</p>}
            <p className="ai-note">{audio.channels > 1 ? 'This is a stereo recording. It will be saved as one channel (mono).' : ''} Saved as an MP3.</p>
            {error && <p className="tr-result err" role="alert">{error}</p>}
          </>
        )}
        <div className="modal-actions">
          {audio && result && (
            <>
              {playing
                ? <button type="button" className="btn" onClick={stop}>Stop</button>
                : <button type="button" className="btn" onClick={play}>Listen</button>}
              <button type="button" className="btn btn-accent" disabled={saving || !isEdit(o)} onClick={() => { void save(); }}>{saving ? 'Saving...' : 'Save'}</button>
              <button type="button" className="btn" disabled={!isEdit(o)} onClick={() => setO(NO_EDIT)}>Reset</button>
            </>
          )}
          <button type="button" className="btn" onClick={close}>{audio ? 'Cancel' : 'Close'}</button>
        </div>
      </div>
    </Modal>
  );
}
