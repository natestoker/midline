import type { AltToolProps } from '../blocks/image/altTool';
import { useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useAssistantStore } from '../state/assistantStore';
import { aiAsk, aiError, aiReady, altContextFor, modelImage } from '../state/aiJobs';
import { writeAltText } from '../assistant/jobs';

// "Write with AI" under the alt text field: the picture goes to the
// author's own AI service and a description comes back into the field.
export function AltWithAi({ blockId, src, onAlt }: AltToolProps) {
  useAssistantStore((s) => s.settings);
  useAssistantStore((s) => s.apiKey);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { setNote(''); }, [blockId]);
  const run = async () => {
    if (!aiReady()) { setNote('Set up an AI service on the AI Assistant tab first. It uses your own account there.'); return; }
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setNote('');
    try {
      const out = await writeAltText(aiAsk(), await modelImage(src), altContextFor(useProjectStore.getState().project, blockId), controller.signal);
      if (out.decorative) setNote('This looks like decoration. If it is, leave the alt text empty and hide it from screen readers under Accessibility.');
      else { onAlt(out.alt); setNote('Written by AI. Read it and fix anything that is off.'); }
    } catch (e) {
      setNote(aiError(e) ?? (e instanceof Error ? e.message : ''));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="alt-ai">
      {busy
        ? <button type="button" className="btn" onClick={() => abort.current?.abort()}>Stop</button>
        : <button type="button" className="btn" disabled={!src} onClick={() => { void run(); }}>Write with AI</button>}
      <span className="alt-ai-note" role="status">{busy ? 'Looking at the picture...' : note}</span>
    </div>
  );
}
