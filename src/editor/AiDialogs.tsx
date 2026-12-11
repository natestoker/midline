import { useEffect, useRef, useState } from 'react';
import { useProjectStore, walkBlocks } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { useAssistantStore } from '../state/assistantStore';
import { aiAsk, aiError, aiName, aiReady, altContextFor, imagesMissingAlt, modelImage, PictureError, quizSource, type MissingAlt } from '../state/aiJobs';
import { ALT_MAX, QUIZ_KIND_LABELS, QUIZ_SOURCE_MAX, writeAltText, writeQuestions, type QuizKind } from '../assistant/jobs';
import { questionSlides, type ImportedQuestion } from '../publish/questionImport';
import { realSlides } from '../engine/masters';
import { blockDisplayName } from '../shared/blockName';
import { Modal } from './Modal';

// The AI jobs that are not a chat: alt text for every picture that has
// none, and quiz questions written from the course's own words. Both show
// what the AI wrote before anything in the course changes.

const close = () => useUiStore.getState().setTool(null);

// Shown in place of a job when no AI service is set up yet.
export function AiNeedsSetup({ onGo }: { onGo?: () => void }) {
  return (
    <div className="ai-setup" role="status">
      <p>This uses the AI service you choose, with your own account there. Set one up on the AI Assistant tab first.</p>
      <button type="button" className="btn btn-accent" onClick={() => { useUiStore.getState().setRightTab('assistant'); close(); onGo?.(); }}>Open the AI Assistant tab</button>
    </div>
  );
}

function useAiReady(): boolean {
  // Re-read when the setup changes.
  useAssistantStore((s) => s.settings);
  useAssistantStore((s) => s.apiKey);
  return aiReady();
}

// ---- alt text ------------------------------------------------------------------

export function AiAltDialog() {
  const open = useUiStore((s) => s.tool === 'aiAlt');
  if (!open) return null;
  return <AltInner />;
}

interface AltRow { item: MissingAlt; text: string; state: 'todo' | 'busy' | 'done' | 'decor' | 'failed'; note?: string }

function AltInner() {
  const ready = useAiReady();
  const [rows, setRows] = useState<AltRow[]>(() => imagesMissingAlt(useProjectStore.getState().project).map((item) => ({ item, text: '', state: 'todo' })));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const patch = (id: string, next: Partial<AltRow>) => setRows((list) => list.map((r) => (r.item.block.id === id ? { ...r, ...next } : r)));

  const run = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setError('');
    const ask = aiAsk();
    const todo = rows.filter((r) => r.state !== 'done' && r.state !== 'decor');
    let n = 0;
    try {
      for (const r of todo) {
        if (controller.signal.aborted) break;
        setStatus(`Writing ${n + 1} of ${todo.length}...`);
        patch(r.item.block.id, { state: 'busy', note: undefined });
        try {
          const image = await modelImage(String((r.item.block.props as { src?: string }).src));
          const out = await writeAltText(ask, image, altContextFor(useProjectStore.getState().project, r.item.block.id), controller.signal);
          patch(r.item.block.id, out.decorative ? { state: 'decor', text: '', note: 'Looks like decoration. Leave it empty and hide it from screen readers, or write a description.' } : { state: 'done', text: out.alt });
        } catch (e) {
          const why = aiError(e);
          if (why === null) { patch(r.item.block.id, { state: 'todo' }); break; }
          if (e instanceof PictureError) { patch(r.item.block.id, { state: 'failed', note: e.message }); n++; continue; }
          // A key or connection problem will fail every picture: stop here.
          patch(r.item.block.id, { state: 'failed', note: 'Not written.' });
          setError(why);
          break;
        }
        n++;
      }
    } finally {
      setBusy(false);
      setStatus(controller.signal.aborted ? 'Stopped.' : n ? `Wrote ${n}. Read each one, change what is off, then apply.` : '');
    }
  };

  const filled = rows.filter((r) => r.text.trim());
  const hide = rows.filter((r) => r.state === 'decor' && !r.text.trim());
  const apply = () => {
    const texts = new Map(filled.map((r) => [r.item.block.id, r.text.trim()]));
    const hidden = new Set(hide.map((r) => r.item.block.id));
    useProjectStore.getState().mutate((p) => {
      for (const s of p.slides) for (const l of s.layers) for (const b of walkBlocks(l.blocks)) {
        if (texts.has(b.id)) (b.props as { alt?: string }).alt = texts.get(b.id);
        else if (hidden.has(b.id)) b.aria = 'exclude';
      }
    });
    const parts = [filled.length ? `Alt text added to ${filled.length} ${filled.length === 1 ? 'picture' : 'pictures'}` : '', hide.length ? `${hide.length} decorative ${hide.length === 1 ? 'picture' : 'pictures'} hidden from screen readers` : ''].filter(Boolean);
    useUiStore.getState().setToast({ message: `${parts.join(', ')}.` });
    close();
  };

  return (
    <Modal title="Write alt text with AI" onClose={close} width="680px">
      <div className="ai-job">
        {!ready ? <AiNeedsSetup /> : rows.length === 0 ? (
          <p className="ai-lead" role="status">Every picture in this course already has alt text, or is hidden from screen readers.</p>
        ) : (
          <>
            <p className="ai-lead">{rows.length} {rows.length === 1 ? 'picture has' : 'pictures have'} no alt text. Each one is sent to {aiName()} with the words on its slide, and the description comes back here for you to check. Nothing changes in the course until you apply.</p>
            <ul className="ai-alt-list">
              {rows.map((r) => (
                <li key={r.item.block.id} className={`ai-alt-row ${r.state}`}>
                  <img src={String((r.item.block.props as { src?: string }).src)} alt="" />
                  <div className="ai-alt-main">
                    <label htmlFor={`alt-${r.item.block.id}`}>{r.item.number ? `Slide ${r.item.number}` : `Master "${r.item.slide.name}"`}, {blockDisplayName(r.item.block)}</label>
                    <textarea id={`alt-${r.item.block.id}`} className="input" rows={2} maxLength={ALT_MAX * 2} value={r.text} disabled={r.state === 'busy'}
                      placeholder={r.state === 'busy' ? 'Writing...' : 'Alt text'}
                      onChange={(e) => patch(r.item.block.id, { text: e.target.value })} />
                    {r.note && <span className={`ai-note${r.state === 'failed' ? ' bad' : ''}`}>{r.note}</span>}
                  </div>
                </li>
              ))}
            </ul>
            {error && <p className="tr-result err" role="alert">{error}</p>}
            <p className="ai-status" role="status">{status}</p>
            <div className="modal-actions">
              {busy
                ? <button type="button" className="btn" onClick={() => abort.current?.abort()}>Stop</button>
                : <button type="button" className={`btn${filled.length ? '' : ' btn-accent'}`} onClick={() => { void run(); }}>{rows.some((r) => r.state === 'done' || r.state === 'decor') ? 'Write the rest' : `Write alt text for ${rows.length === 1 ? 'it' : `all ${rows.length}`}`}</button>}
              <button type="button" className="btn btn-accent" disabled={busy || (!filled.length && !hide.length)} onClick={apply}>Apply to the course</button>
              <button type="button" className="btn" onClick={close}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

// ---- quiz questions --------------------------------------------------------------

export function AiQuizDialog() {
  const open = useUiStore((s) => s.tool === 'aiQuiz');
  if (!open) return null;
  return <QuizInner />;
}

const KINDS: QuizKind[] = ['mc', 'mr', 'tf', 'fib'];

function QuizInner() {
  const ready = useAiReady();
  const project = useProjectStore((s) => s.project);
  const slideId = useProjectStore((s) => s.selection.slideId);
  const [from, setFrom] = useState<'course' | 'slide' | 'paste'>('course');
  const [pasted, setPasted] = useState('');
  const [count, setCount] = useState(5);
  const [kinds, setKinds] = useState<QuizKind[]>(['mc']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [found, setFound] = useState<{ q: ImportedQuestion; on: boolean }[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const source = from === 'paste' ? pasted : quizSource(project, from === 'slide' ? slideId : undefined);
  const words = source.split(/\s+/).filter(Boolean).length;
  const tooLong = source.length > QUIZ_SOURCE_MAX;

  const run = async () => {
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setError(''); setWarnings([]);
    try {
      const out = await writeQuestions(aiAsk(), { source, count, kinds }, controller.signal);
      setFound(out.questions.map((q) => ({ q, on: true })));
      setWarnings(out.warnings);
      if (!out.questions.length) setError('No usable questions came back. Try again, or give it more text to work from.');
    } catch (e) {
      const why = aiError(e);
      if (why) setError(why);
    } finally {
      setBusy(false);
    }
  };

  const picked = (found ?? []).filter((x) => x.on).map((x) => x.q);
  const add = () => {
    const ps = useProjectStore.getState();
    const first = realSlides(ps.project)[0];
    const { slides, variables } = questionSlides(picked, { width: first?.width ?? 1280, height: first?.height ?? 720 }, realSlides(ps.project).length + 1);
    ps.mutate((p) => { p.slides.push(...slides); p.variables.push(...variables); });
    ps.select({ slideId: slides[0].id, layerId: slides[0].layers[0].id, blockId: null, blockIds: [] });
    useUiStore.getState().setToast({ message: `Added ${slides.length} question ${slides.length === 1 ? 'slide' : 'slides'} at the end of the course.` });
    close();
  };

  return (
    <Modal title="Write quiz questions with AI" onClose={close} width="680px">
      <div className="ai-job">
        {!ready ? <AiNeedsSetup /> : found && found.length ? (
          <>
            <p className="ai-lead">Read each question and its answer key. Untick any you do not want. Each ticked question becomes its own slide at the end of the course, where you can change it like any other.</p>
            <ul className="ai-quiz-list">
              {found.map((x, i) => (
                <li key={i} className="ai-quiz-row">
                  <label className="ai-quiz-pick">
                    <input type="checkbox" checked={x.on} onChange={(e) => setFound((list) => (list ?? []).map((y, j) => (j === i ? { ...y, on: e.target.checked } : y)))} />
                    <span><strong>{i + 1}. {x.q.question}</strong> <em>{QUIZ_KIND_LABELS[x.q.kind as QuizKind]?.split(' (')[0] ?? x.q.kind}</em></span>
                  </label>
                  {x.q.kind === 'fib'
                    ? <p className="ai-quiz-answer">Accepted: {x.q.answers.join(', ')}</p>
                    : <ul className="ai-quiz-choices">{x.q.choices.map((c) => <li key={c} className={x.q.answers.includes(c) ? 'right' : ''}>{c}{x.q.answers.includes(c) && <span className="ai-right"> (right answer)</span>}</li>)}</ul>}
                </li>
              ))}
            </ul>
            {warnings.length > 0 && <p className="ai-note">{warnings.join(' ')}</p>}
            <div className="modal-actions">
              <button type="button" className="btn btn-accent" disabled={!picked.length} onClick={add}>Add {picked.length} question {picked.length === 1 ? 'slide' : 'slides'}</button>
              <button type="button" className="btn" onClick={() => setFound(null)}>Back</button>
              <button type="button" className="btn" onClick={close}>Cancel</button>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); if (!busy) void run(); }}>
            <p className="ai-lead">The AI reads the text you choose and writes questions that check it. The text is sent to {aiName()}. You see every question before it is added.</p>
            <fieldset className="ai-field">
              <legend>Write questions from</legend>
              <label className="as-check"><input type="radio" name="ai-from" checked={from === 'course'} onChange={() => setFrom('course')} /><span>The whole course</span></label>
              <label className="as-check"><input type="radio" name="ai-from" checked={from === 'slide'} onChange={() => setFrom('slide')} /><span>The slide that is open</span></label>
              <label className="as-check"><input type="radio" name="ai-from" checked={from === 'paste'} onChange={() => setFrom('paste')} /><span>Text I paste in</span></label>
            </fieldset>
            {from === 'paste' && (
              <div className="ai-field">
                <label htmlFor="ai-paste">Text to write questions from</label>
                <textarea id="ai-paste" className="input" rows={6} value={pasted} onChange={(e) => setPasted(e.target.value)} />
              </div>
            )}
            <p className="ai-note">{words ? `About ${words.toLocaleString()} words to work from.` : from === 'paste' ? 'Paste the text above.' : 'There is no text here to write questions from.'}{tooLong ? ' That is more than fits in one request, so only the first part will be read.' : ''}</p>
            <div className="ai-field">
              <label htmlFor="ai-count">How many questions</label>
              <input id="ai-count" className="input ai-count" type="number" min={1} max={20} value={count} onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
            </div>
            <fieldset className="ai-field">
              <legend>Question types</legend>
              {KINDS.map((k) => (
                <label key={k} className="as-check">
                  <input type="checkbox" checked={kinds.includes(k)} onChange={(e) => setKinds((list) => (e.target.checked ? KINDS.filter((x) => x === k || list.includes(x)) : list.filter((x) => x !== k)))} />
                  <span>{QUIZ_KIND_LABELS[k]}</span>
                </label>
              ))}
            </fieldset>
            {error && <p className="tr-result err" role="alert">{error}</p>}
            <p className="ai-status" role="status">{busy ? 'Writing the questions. This can take a minute.' : ''}</p>
            <div className="modal-actions">
              {busy
                ? <button type="button" className="btn" onClick={() => abort.current?.abort()}>Stop</button>
                : <button type="submit" className="btn btn-accent" disabled={!words || !kinds.length}>Write the questions</button>}
              <button type="button" className="btn" onClick={close}>Cancel</button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
