import { useMemo, useRef, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { applyTranslations, collectText, toCsv, toXliff, translationsFromCsv, translationsFromXliff } from '../publish/courseText';
import { toDocx, translationsFromDocx } from '../publish/wordTranslate';
import { addLanguage, enterLanguage, languageName, languageStatus, leaveLanguage, removeLanguage, sourceCode, sourceView, translateInto } from '../engine/languages';
import { MORE_LANGUAGES, PLAYER_LANGUAGES } from '../runtime/playerLabels';
import type { Project } from '../schema/types';
import { Modal } from './Modal';
import { useAssistantStore } from '../state/assistantStore';
import { aiAsk, aiError, aiName, aiReady } from '../state/aiJobs';
import { translateUnits } from '../assistant/jobs';

const LANGUAGES = ['Arabic', 'Chinese (Simplified)', 'Chinese (Traditional)', 'Dutch', 'French', 'French (Canada)', 'German', 'Hindi', 'Italian', 'Japanese', 'Korean', 'Polish', 'Portuguese (Brazil)', 'Spanish', 'Spanish (Latin America)', 'Swedish', 'Turkish', 'Vietnamese'];

// The course's languages, and the translation round trip: export every piece of course text to a file a
// translator fills in (Word, CSV for a spreadsheet, XLIFF for translation tools),
// then import it into a language, or in place of the text. One undo step.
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
  const viewLanguage = useProjectStore((s) => s.viewLanguage);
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
  // Where translations go: one of the course's languages, or '' to replace
  // the course's own text.
  const [picked, setPicked] = useState<string | null>(null);
  const [rest, setRest] = useState(true);
  const source = useMemo(() => sourceView(project), [project]);
  const statuses = useMemo(() => new Map((source.languages ?? []).map((l) => [l.code, languageStatus(source, l.code)])), [source]);
  const languages = project.languages ?? [];
  const wanted = picked ?? project.viewing?.code ?? languages[0]?.code ?? '';
  const target = languages.find((l) => l.code === wanted);
  const status = target && statuses.get(target.code);
  const all = useMemo(() => collectText(source), [source]);
  const units = status && rest ? all.filter((u) => status.missing.some((m) => m.id === u.id) || status.changed.some((m) => m.id === u.id)) : all;

  const put = (p: Project, code: string | undefined, map: Map<string, string>) => {
    if (code) return translateInto(p, code, map);
    const back = p.viewing?.code;
    leaveLanguage(p);
    const res = applyTranslations(p, map);
    if (back) enterLanguage(p, back);
    return res;
  };
  const add = (code: string) => {
    let ok = false;
    mutate((p) => { ok = addLanguage(p, code); });
    if (ok) { setPicked(code); setResult(null); }
  };

  // AI translation: the text goes out in batches and comes back in place.
  // The whole translation is one undo step.
  const translate = async () => {
    const code = target?.code;
    const into = target?.name ?? language.trim();
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setResult(null); setProgress('Starting...');
    try {
      const out = await translateUnits(aiAsk(), units, into, (done, total) => setProgress(`Translated ${done} of ${total} pieces of text...`), controller.signal);
      let res = { applied: 0, missing: [] as string[] };
      mutate((p) => { res = put(p, code, out.translations); });
      setResult({
        ok: true,
        text: `Translated ${res.applied} ${res.applied === 1 ? 'text' : 'texts'} into ${into}.` +
          (out.skipped.length ? ` ${out.skipped.length} were left as they were because the translation came back with its formatting changed; translate those by hand.` : '') +
          ' Ctrl+Z undoes it. Have someone who speaks the language read it before learners do.' + (code ? '' : ' Player button labels are set in Course settings.')
      });
    } catch (e) {
      const why = aiError(e);
      setResult({ ok: false, text: why ?? 'Stopped. Nothing in the course was changed.' });
    } finally {
      setBusy(false); setProgress('');
    }
  };
  const words = units.reduce((n, u) => n + u.text.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length, 0);
  const base = `${source.title || 'course'}${target ? `-${target.code}` : ''}`.replace(/[\\/:*?"<>|]/g, '_');
  const free = [...PLAYER_LANGUAGES, ...MORE_LANGUAGES].filter((l) => l.code !== sourceCode(project) && !languages.some((x) => x.code === l.code));

  const onFile = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      // A .docx is a zip: it starts with "PK".
      const word = bytes[0] === 0x50 && bytes[1] === 0x4b;
      const text = word ? '' : new TextDecoder().decode(bytes);
      const map = word ? await translationsFromDocx(bytes) : /<xliff\b/i.test(text) ? translationsFromXliff(text) : translationsFromCsv(text);
      if (!map.size) { setResult({ ok: false, text: 'No translations found in that file. Fill in the Translation column (Word or CSV) or the target elements (XLIFF) first.' }); return; }
      let res = { applied: 0, missing: [] as string[] };
      mutate((p) => { res = put(p, target?.code, map); });
      setResult({
        ok: true,
        text: `${target ? 'Put' : 'Replaced'} ${res.applied} ${res.applied === 1 ? 'text' : 'texts'}${target ? ` into ${target.name}` : ''}.` +
          (res.missing.length ? ` ${res.missing.length} could not be placed because the slide or object no longer exists.` : '') +
          ' Ctrl+Z undoes the import.' + (target ? '' : ' Player button labels are set in Course settings.')
      });
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : 'Could not read that file.' });
    }
  };

  return (
    <Modal title="Languages and translation" onClose={close} width="620px">
      <div className="tr">
        <h3>Languages in this course</h3>
        <p className="tr-ai-note">Learners pick from these in the player. Each one can have its own text, pictures, video, sound, captions, timing, layout and resources.</p>
        <ul className="tr-langs">
          <li>
            <span className="tr-lang-name">{languageName(sourceCode(project))}<small>The original. Its language is set in Course settings, Player.</small></span>
            {project.viewing && <button type="button" className="btn" onClick={() => { viewLanguage(null); close(); }}>Work in it</button>}
          </li>
          {languages.map((l) => {
            const st = statuses.get(l.code)!;
            return (
              <li key={l.code}>
                <span className="tr-lang-name">{l.name}
                  <small>{st.units.length - st.missing.length} of {st.units.length} texts translated{st.changed.length ? `, ${st.changed.length} changed since` : ''}</small>
                </span>
                {project.viewing?.code !== l.code && <button type="button" className="btn" aria-label={`Work in ${l.name}`} onClick={() => { viewLanguage(l.code); close(); }}>Work in it</button>}
                <button type="button" className="btn" aria-label={`Remove ${l.name}`} onClick={() => { mutate((p) => removeLanguage(p, l.code)); setPicked(null); setResult({ ok: true, text: `Removed ${l.name} and everything that was only in it. Ctrl+Z brings it back.` }); }}>Remove</button>
              </li>
            );
          })}
        </ul>
        <div className="tr-row">
          <label htmlFor="tr-add">Add a language</label>
          <select id="tr-add" className="input" value="" onChange={(e) => { if (e.target.value) add(e.target.value); }}>
            <option value="">Choose one...</option>
            {free.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </div>
        {languages.length > 0 && (
          <div className="tr-row">
            <label htmlFor="tr-start">Learners start in</label>
            <select id="tr-start" className="input" value={project.startLanguage ?? ''} onChange={(e) => { const v = e.target.value; mutate((p) => { if (v) p.startLanguage = 'browser'; else delete p.startLanguage; }); }}>
              <option value="">The original language</option>
              <option value="browser">Their browser's language, if the course has it</option>
            </select>
          </div>
        )}
        <h3>Translate the text</h3>
        {languages.length > 0 && (
          <div className="tr-row">
            <label htmlFor="tr-target">Put translations in</label>
            <select id="tr-target" className="input" value={target?.code ?? ''} disabled={busy} onChange={(e) => { setPicked(e.target.value); setResult(null); }}>
              {languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              <option value="">The original, replacing its text</option>
            </select>
            {target && <label><input type="checkbox" checked={rest} disabled={busy} onChange={(e) => setRest(e.target.checked)} /> Only what still needs translating</label>}
          </div>
        )}
        <p className="tr-lead">{units.length} {units.length === 1 ? 'piece' : 'pieces'} of text, about {words.toLocaleString()} words.</p>
        <ol className="tr-steps">
          <li>
            <strong>Export the text.</strong> Word gives a translator a table to fill in, the way Storyline does. CSV opens in Excel or Google Sheets. XLIFF is for translation tools.
            <span className="tr-actions">
              <button type="button" className="btn" onClick={async () => download(`${base}-text.docx`, await toDocx(units, source.title), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')}>Export Word</button>
              <button type="button" className="btn" onClick={() => download(`${base}-text.csv`, toCsv(units), 'text/csv;charset=utf-8')}>Export CSV</button>
              <button type="button" className="btn" onClick={() => download(`${base}-text.xlf`, toXliff(units, source.title), 'application/xliff+xml')}>Export XLIFF</button>
            </span>
          </li>
          <li><strong>Translate it.</strong> Fill in the translation column or the target elements. Keep the id column as it is, and keep any tags such as &lt;b&gt; around the same words.</li>
          <li>
            {target
              ? <><strong>Import it.</strong> The text goes into {target.name}. The original stays as it is.</>
              : <><strong>Import it.</strong> Import replaces the text in the open project. To keep both languages, add a language above first.</>}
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
              <p className="tr-ai-note">The course text is sent to {aiName()} and comes back translated{target ? ` into ${target.name}. The original stays as it is.` : ', in place. To keep both languages, add a language above first.'}</p>
              <form className="tr-ai-row" onSubmit={(e) => { e.preventDefault(); if (!busy && (target || language.trim())) void translate(); }}>
                {!target && <>
                <label htmlFor="tr-ai-lang">Translate into</label>
                <input id="tr-ai-lang" className="input" list="tr-ai-langs" value={language} placeholder="A language, such as Spanish" disabled={busy} onChange={(e) => setLanguage(e.target.value)} />
                <datalist id="tr-ai-langs">{LANGUAGES.map((l) => <option key={l} value={l} />)}</datalist>
                </>}
                {busy
                  ? <button type="button" className="btn" onClick={() => abort.current?.abort()}>Stop</button>
                  : <button type="submit" className="btn btn-accent" disabled={(!target && !language.trim()) || !units.length}>Translate</button>}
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
