import { useRef, useState } from 'react';
import type { Cue } from '../runtime/captions';
import { CAPTION_LANGUAGES, transcribe, type TranscribeProgress } from './transcribe';

// "Generate captions": listens to one or more sounds and hands back caption
// cues. Each source has an offset (seconds), where its sound starts on the
// clock the captions follow.
export interface CaptionSource { src: string; offset: number; name?: string }

const LANG_KEY = 'midline.captionLanguage';

export function CaptionMaker({ sources, hasCaptions, onDone }: {
  sources: CaptionSource[];
  hasCaptions: boolean;
  onDone: (cues: Cue[], language: { id: string; label: string }) => void;
}) {
  const [language, setLanguage] = useState(() => {
    try { return localStorage.getItem(LANG_KEY) || 'en'; } catch { return 'en'; }
  });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const runId = useRef(0);

  const describe = (p: TranscribeProgress, i: number) => {
    const which = sources.length > 1 ? `Sound ${i + 1} of ${sources.length}: ` : '';
    if (p.stage === 'read') return `${which}reading the sound`;
    if (p.stage === 'model') return `${which}getting the speech model, ${p.percent}%`;
    return `${which}listening, ${p.percent}%`;
  };

  const run = async () => {
    const id = ++runId.current;
    setBusy(true);
    setError('');
    setStatus('Starting');
    try {
      const all: Cue[] = [];
      for (let i = 0; i < sources.length; i++) {
        const cues = await transcribe(sources[i].src, { language, onProgress: (p) => { if (runId.current === id) setStatus(describe(p, i)); } });
        for (const c of cues) all.push({ start: c.start + sources[i].offset, end: c.end + sources[i].offset, text: c.text });
      }
      if (runId.current !== id) return;
      all.sort((a, b) => a.start - b.start);
      const lang = CAPTION_LANGUAGES.find((l) => l.id === language) ?? CAPTION_LANGUAGES[0];
      onDone(all, { id: lang.id, label: lang.label });
      setStatus(all.length ? `${all.length} caption${all.length === 1 ? '' : 's'} written. Read them through: names and special terms are often wrong.` : 'No speech was found in the sound.');
    } catch (e) {
      if (runId.current !== id) return;
      setStatus('');
      setError(e instanceof Error ? e.message : 'Captions could not be made.');
    } finally {
      if (runId.current === id) setBusy(false);
    }
  };

  return (
    <div className="caption-maker">
      <div className="caption-maker-row">
        <select className="input" aria-label="Language spoken" value={language} disabled={busy}
          onChange={(e) => { setLanguage(e.target.value); try { localStorage.setItem(LANG_KEY, e.target.value); } catch { /* private mode */ } }}>
          {CAPTION_LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
        <button type="button" className="btn btn-accent" disabled={busy || !sources.length} onClick={run}
          title={hasCaptions ? 'Listens again and replaces the captions that are here' : 'Listens to the sound and writes the captions'}>
          {busy ? 'Working' : hasCaptions ? 'Generate again' : 'Generate captions'}
        </button>
      </div>
      <p className="caption-maker-status" role="status">{status}</p>
      {error && <p className="hint publish-warning" role="alert">{error}</p>}
      {!status && !error && (
        <p className="hint">Runs on this computer; the sound is not sent anywhere. The first time, it downloads a speech model (roughly 80 MB).{hasCaptions ? ' Generating again replaces the captions here.' : ''}</p>
      )}
    </div>
  );
}
