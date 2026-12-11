import { useRef, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { applyTranslations, collectText, toCsv, toXliff, translationsFromCsv, translationsFromXliff } from '../publish/courseText';
import { toDocx, translationsFromDocx } from '../publish/wordTranslate';
import { Modal } from './Modal';
import { useAssistantStore } from '../state/assistantStore';
import { aiAsk, aiError, aiName, aiReady } from '../state/aiJobs';
import { translateUnits } from '../assistant/jobs';

const LANGUAGES = ['Arabic', 'Chinese (Simplified)', 'Chinese (Traditional)', 'Dutch', 'French', 'French (Canada)', 'German', 'Hindi', 'Italian', 'Japanese', 'Korean', 'Polish', 'Portuguese (Brazil)', 'Spanish', 'Spanish (Latin America)', 'Swedish', 'Turkish', 'Vietnamese'];

// Translation round trip: export every piece of course text to a file a
// translator fills in (Word, CSV for a spreadsheet, XLIFF for translation tools),
// then import it to swap the text in place. Import is one undo step.
function download(name: string, text: string | Uint8Array, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text as BlobPart], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function TranslateDialog() {
  const open = useUiStore((s) => s.tool === 'translate');
  if (!open) return null;
  return <Inner />;
}

function Inner() {
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const close = () => useUiStore.getState().setTool(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  useAssistantStore((s) => s.settings);
  useAssistantStore((s) => s.apiKey);
  const ready = aiReady();
  const [language, setLanguage] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const abort = useRef<AbortController | null>(null);
  const units = collectText(project);

  // AI translation: the text goes out in batches and comes back in place.
  // The whole translation is one undo step.
  const translate = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setResult(null); setProgress('Starting...');
    try {
      const out = await translateUnits(aiAsk(), collectText(useProjectStore.getState().project), language.trim(), (done, total) => setProgress(`Translated ${done} of ${total} pieces of text...`), controller.signal);
      let res = { applied: 0, missing: [] as string[] };
      mutate((p) => { res = applyTranslations(p, out.translations); });
      setResult({
        ok: true,
        text: `Translated ${res.applied} ${res.applied === 1 ? 'text' : 'texts'} into ${language.trim()}.` +
          (out.skipped.length ? ` ${out.skipped.length} were left as they were because the translation came back with its formatting changed; translate those by hand.` : '') +
          ' Ctrl+Z undoes it. Have someone who speaks the language read it before learners do. Player button labels are set in Course settings.'
      });
    } catch (e) {
      const why = aiError(e);
      setResult({ ok: false, text: why ?? 'Stopped. Nothing in the course was changed.' });
    } finally {
      setBusy(false); setProgress('');
    }
  };
  const words = units.reduce((n, u) => n + u.text.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length, 0);
  const base = (project.title || 'course').replace(/[\\/:*?"<>|]/g, '_');

  const onFile = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      // A .docx is a zip: it starts with "PK".
      const word = bytes[0] === 0x50 && bytes[1] === 0x4b;
      const text = word ? '' : new TextDecoder().decode(bytes);
      const map = word ? await translationsFromDocx(bytes) : /<xliff\b/i.test(text) ? translationsFromXliff(text) : translationsFromCsv(text);
      if (!map.size) { setResult({ ok: false, text: 'No translations found in that file. Fill in the Translation column (Word or CSV) or the target elements (XLIFF) first.' }); return; }
      let res = { applied: 0, missing: [] as string[] };
      mutate((p) => { res = applyTranslations(p, map); });
      setResult({
        ok: true,
        text: `Replaced ${res.applied} ${res.applied === 1 ? 'text' : 'texts'}.` +
          (res.missing.length ? ` ${res.missing.length} could not be placed because the slide or object no longer exists.` : '') +
          ' Ctrl+Z undoes the import. Player button labels are set in Course settings.'
      });
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : 'Could not read that file.' });
    }
  };

  return (
    <Modal title="Translate this course" onClose={close} width="560px">
      <div className="tr">
        <p className="tr-lead">{units.length} pieces of text, about {words.toLocaleString()} words.</p>
        <ol className="tr-steps">
          <li>
            <strong>Export the text.</strong> Word gives a translator a table to fill in, the way Storyline does. CSV opens in Excel or Google Sheets. XLIFF is for translation tools.
            <span className="tr-actions">
              <button type="button" className="btn" onClick={async () => download(`${base}-text.docx`, await toDocx(units, project.title), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')}>Export Word</button>
              <button type="button" className="btn" onClick={() => download(`${base}-text.csv`, toCsv(units), 'text/csv;charset=utf-8')}>Export CSV</button>
              <button type="button" className="btn" onClick={() => download(`${base}-text.xlf`, toXliff(units, project.title), 'application/xliff+xml')}>Export XLIFF</button>
            </span>
          </li>
          <li><strong>Translate it.</strong> Fill in the translation column or the target elements. Keep the id column as it is, and keep any tags such as &lt;b&gt; around the same words.</li>
          <li>
            <strong>Save a copy of this project, then import.</strong> Import replaces the text in the open project, so File &gt; Save As first if you want to keep both languages.
            <span className="tr-actions">
              <button type="button" className="btn btn-accent" onClick={() => fileRef.current?.click()}>Import translated file</button>
            </span>
          </li>
        </ol>
        <section className="tr-ai" aria-labelledby="tr-ai-h">
          <h3 id="tr-ai-h">Or translate it with AI</h3>
          {!ready ? (
            <p className="tr-ai-note">This uses the AI service you choose, with your own account there. Set one up on the AI Assistant tab first.{' '}
              <button type="button" className="btn" onClick={() => { useUiStore.getState().setRightTab('assistant'); close(); }}>Open the AI Assistant tab</button>
            </p>
          ) : (
            <>
              <p className="tr-ai-note">The course text is sent to {aiName()} and comes back translated, in place. Save a copy of the project first if you want to keep both languages.</p>
              <form className="tr-ai-row" onSubmit={(e) => { e.preventDefault(); if (!busy && language.trim()) void translate(); }}>
                <label htmlFor="tr-ai-lang">Translate into</label>
                <input id="tr-ai-lang" className="input" list="tr-ai-langs" value={language} placeholder="A language, such as Spanish" disabled={busy} onChange={(e) => setLanguage(e.target.value)} />
                <datalist id="tr-ai-langs">{LANGUAGES.map((l) => <option key={l} value={l} />)}</datalist>
                {busy
                  ? <button type="button" className="btn" onClick={() => abort.current?.abort()}>Stop</button>
                  : <button type="submit" className="btn btn-accent" disabled={!language.trim() || !units.length}>Translate</button>}
              </form>
              <p className="tr-ai-note" role="status">{progress}</p>
            </>
          )}
        </section>
        {result && <p className={`tr-result ${result.ok ? 'ok' : 'err'}`} role="status">{result.text}</p>}
        <input ref={fileRef} type="file" accept=".docx,.csv,.xlf,.xliff,text/csv" hidden
          aria-label="Translated file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} />
      </div>
    </Modal>
  );
}
