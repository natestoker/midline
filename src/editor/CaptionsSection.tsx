import { useMemo, useState } from 'react';
import type { AudioProps, Slide } from '../schema/types';
import { useProjectStore } from '../state/projectStore';
import { parseVtt, type Cue } from '../runtime/captions';
import { Section } from './Section';
import { Lucide } from './lucide';
import { CaptionMaker, type CaptionSource } from './CaptionMaker';
import { cuesToVtt, srtToVtt } from './transcribe';

// The sounds a slide's captions are made from: the slide narration, and
// audio on the base layer that sits on the timeline (each at its start).
export function slideCaptionSources(slide: Slide): CaptionSource[] {
  const out: CaptionSource[] = [];
  if (slide.timeline?.narrationSrc) out.push({ src: slide.timeline.narrationSrc, offset: 0, name: 'Narration' });
  for (const b of slide.layers[0]?.blocks ?? []) {
    if (b.type !== 'audio' || !b.timing) continue;
    const src = (b.props as AudioProps).src;
    if (src) out.push({ src, offset: b.timing.start ?? 0, name: b.name });
  }
  return out;
}

// Slide inspector: the slide's closed captions. They can be generated from
// the slide's sound, brought in from a .vtt or .srt file, and edited here
// (generated captions always need a read-through).
export function CaptionsSection({ slide }: { slide: Slide }) {
  const mutate = useProjectStore((s) => s.mutate);
  const vtt = slide.timeline?.captionsVtt;
  const cues = useMemo(() => parseVtt(vtt), [vtt]);
  const sources = useMemo(() => slideCaptionSources(slide), [slide]);
  const [draft, setDraft] = useState<{ i: number; text: string } | null>(null);

  const write = (next: Cue[]) => mutate((p) => {
    const s = p.slides.find((x) => x.id === slide.id);
    if (!s) return;
    const text = cuesToVtt(next);
    if (!s.timeline) {
      if (!text) return;
      const end = next.reduce((m, c) => Math.max(m, c.end), 0);
      s.timeline = { duration: Math.max(1, Math.ceil(end)), autoAdvance: false };
    }
    s.timeline.captionsVtt = text || undefined;
  });
  const patch = (i: number, change: Partial<Cue>) => write(cues.map((c, k) => (k === i ? { ...c, ...change } : c)));
  const onFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      let text = String(reader.result);
      if (/\.srt$/i.test(file.name) || !/^WEBVTT/.test(text.trim())) text = srtToVtt(text);
      write(parseVtt(text));
    };
    reader.readAsText(file);
  };
  const add = () => {
    const last = cues[cues.length - 1];
    const start = last ? last.end : 0;
    write([...cues, { start, end: start + 3, text: 'New caption' }]);
  };

  const summary = cues.length ? `${cues.length} caption${cues.length === 1 ? '' : 's'}` : 'None';
  return (
    <Section id="slide.captions" title="Captions" summary={summary} keywords="captions closed cc subtitles transcript speech ai generate vtt srt accessibility">
      <div className="insp-items">
        {sources.length > 0 ? (
          <CaptionMaker sources={sources} hasCaptions={cues.length > 0} onDone={(made) => write(made)} />
        ) : (
          <p className="hint">To generate captions, give the slide narration (Audio, below) or put an audio object on the timeline. You can also bring in a caption file or type captions here.</p>
        )}
        <div className="caption-tools">
          <label className="btn btn-ghost caption-file">
            Open .vtt or .srt
            <input type="file" accept=".vtt,.srt,text/vtt" className="sr-only" aria-label="Open a caption file"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
          </label>
          <button type="button" className="btn btn-ghost" onClick={add}>Add caption</button>
          {cues.length > 0 && <button type="button" className="btn btn-ghost btn-danger" onClick={() => write([])}>Remove all</button>}
        </div>
        {cues.length > 0 && (
          <ol className="caption-list" aria-label="Captions on this slide">
            {cues.map((c, i) => (
              <li key={i} className="caption-row">
                <div className="caption-times">
                  <input className="input input-number" type="number" min={0} step={0.1} aria-label={`Caption ${i + 1} starts at (seconds)`}
                    value={Math.round(c.start * 10) / 10}
                    onChange={(e) => { const v = Math.max(0, Number(e.target.value) || 0); patch(i, { start: v, end: Math.max(c.end, v + 0.1) }); }} />
                  <span aria-hidden="true">to</span>
                  <input className="input input-number" type="number" min={0} step={0.1} aria-label={`Caption ${i + 1} ends at (seconds)`}
                    value={Math.round(c.end * 10) / 10}
                    onChange={(e) => { const v = Number(e.target.value) || 0; patch(i, { end: Math.max(c.start + 0.1, v) }); }} />
                  <button type="button" className="btn btn-ghost btn-icon btn-danger" title="Remove this caption" aria-label={`Remove caption ${i + 1}`}
                    onClick={() => write(cues.filter((_, k) => k !== i))}><Lucide name="trash-2" size={13} /></button>
                </div>
                {/* Typed text is kept here until the field is left, so an
                    emptied caption is not dropped in the middle of a retype. */}
                <textarea className="input textarea" rows={2} aria-label={`Caption ${i + 1} text`}
                  value={draft?.i === i ? draft.text : c.text}
                  onChange={(e) => setDraft({ i, text: e.target.value })}
                  onBlur={() => {
                    if (draft?.i !== i) return;
                    const text = draft.text.replace(/\n\s*\n+/g, '\n').trim();
                    setDraft(null);
                    if (!text) write(cues.filter((_, k) => k !== i));
                    else if (text !== c.text) patch(i, { text });
                  }} />
              </li>
            ))}
          </ol>
        )}
      </div>
    </Section>
  );
}
