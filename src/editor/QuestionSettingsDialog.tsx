import { useMemo, useState } from 'react';
import { useProjectStore } from '../state/projectStore';
import { useUiStore } from '../state/uiStore';
import { addsTryAgain, changeQuestions, changesTo, questionPools, questionsIn, settingsLine, type QuestionChange, type QuestionItem, type QuestionSetting } from '../engine/questionSettings';
import { Field, SelectInput } from './fields';
import { Modal } from './Modal';

const AS_IS = { value: '', label: 'Leave as is' };
const ATTEMPTS = [AS_IS, { value: 'course', label: 'Course setting' }, { value: '0', label: 'Unlimited' }, ...Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))];
const SHUFFLE = [AS_IS, { value: 'on', label: 'Shuffle' }, { value: 'off', label: 'Keep in order' }];
const FEEDBACK = [AS_IS, { value: 'on', label: 'Show feedback' }, { value: 'off', label: 'No feedback' }];

// The arrow beside Course > Question settings: pick questions, pick settings, change them all.
// One undo step.
export function QuestionSettingsDialog() {
  const open = useUiStore((s) => s.tool === 'questions');
  if (!open) return null;
  return <Inner />;
}

function Inner() {
  const project = useProjectStore((s) => s.project);
  const mutate = useProjectStore((s) => s.mutate);
  const select = useProjectStore((s) => s.select);
  const close = () => useUiStore.getState().setTool(null);
  const questions = useMemo(() => questionsIn(project), [project]);
  const pools = useMemo(() => questionPools(project).map((p) => ({ ...p, ids: questions.filter((q) => p.slideIds.includes(q.slideId)).map((q) => q.id) })).filter((p) => p.ids.length), [project, questions]);
  const [picked, setPicked] = useState(() => new Set(questions.map((q) => q.id)));
  const [attempts, setAttempts] = useState('');
  const [points, setPoints] = useState('');
  const [shuffle, setShuffle] = useState('');
  const [feedback, setFeedback] = useState('');
  const [tryAgain, setTryAgain] = useState(true);
  const [done, setDone] = useState('');

  const change: QuestionChange = {
    ...(attempts ? { attempts: attempts === 'course' ? 'course' as const : Number(attempts), tryAgain } : {}),
    ...(points.trim() && Number.isFinite(Number(points)) ? { points: Math.max(0, Math.round(Number(points))) } : {}),
    ...(shuffle ? { shuffle: shuffle === 'on' } : {}),
    ...(feedback ? { feedback: feedback === 'on' } : {})
  };
  const chosen = questions.filter((q) => picked.has(q.id));
  const altered = chosen.filter((q) => changesTo(project, q, change).length);
  const lacking = chosen.filter((q) => addsTryAgain(project, q, { ...change, tryAgain: true }));
  const courseTries = project.completion?.maxAttempts ?? 0;
  const pick = (ids: string[], on: boolean) => { setDone(''); setPicked((was) => { const next = new Set(was); for (const id of ids) { if (on) next.add(id); else next.delete(id); } return next; }); };
  const edit = (set: (v: string) => void) => (v: string) => { setDone(''); set(v); };
  // Said when a chosen setting has no place on some of the questions picked.
  const reach = (k: QuestionSetting, on: boolean) => {
    const n = chosen.filter((q) => q.can[k]).length;
    return on && n < chosen.length ? <p className="hint">Works on {n} of the {chosen.length} picked.</p> : null;
  };
  const goTo = (q: QuestionItem) => {
    const slide = project.slides.find((s) => s.id === q.slideId);
    if (slide) select({ slideId: slide.id, layerId: slide.layers[0].id, blockId: null, blockIds: [] });
  };
  const apply = () => {
    let n = 0;
    mutate((p) => { n = changeQuestions(p, picked, change); });
    setDone(`Changed ${n} ${n === 1 ? 'question' : 'questions'}. Ctrl+Z undoes it.`);
  };

  if (!questions.length) {
    return (
      <Modal title="Question settings" onClose={close} width="620px">
        <div className="fr">
          <p className="fr-count">This course has no questions yet. Add one from the Insert tab, or turn a slide into a question in its settings.</p>
          <div className="fr-foot"><button type="button" className="btn" onClick={close}>Close</button></div>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title="Question settings" onClose={close} width="720px">
      <div className="fr qs">
        <div className="qs-grid">
          <div><Field label="Attempts"><SelectInput value={attempts} options={ATTEMPTS} onChange={edit(setAttempts)} /></Field>{reach('attempts', !!attempts)}</div>
          <div><Field label="Points"><input className="input" type="number" min={0} step={1} placeholder="Leave as is" value={points} onChange={(e) => edit(setPoints)(e.target.value)} /></Field>{reach('points', change.points !== undefined)}</div>
          <div><Field label="Answers"><SelectInput value={shuffle} options={SHUFFLE} onChange={edit(setShuffle)} /></Field>{reach('shuffle', !!shuffle)}</div>
          <div><Field label="Feedback"><SelectInput value={feedback} options={FEEDBACK} onChange={edit(setFeedback)} /></Field>{reach('feedback', !!feedback)}</div>
        </div>
        {lacking.length > 0 && (
          <label className="checkbox tiny">
            <input type="checkbox" checked={tryAgain} onChange={(e) => setTryAgain(e.target.checked)} />
            <span>Add a Try again layer to the {lacking.length === 1 ? 'question' : `${lacking.length} questions`} without one</span>
          </label>
        )}
        <div className="qs-bar">
          <label className="checkbox tiny">
            <input type="checkbox" checked={chosen.length === questions.length} ref={(el) => { if (el) el.indeterminate = chosen.length > 0 && chosen.length < questions.length; }} onChange={(e) => pick(questions.map((q) => q.id), e.target.checked)} />
            <span>All questions</span>
          </label>
          {pools.length > 0 && (
            <select className="input qs-pool" aria-label="Pick only the questions in" value="" onChange={(e) => { const pool = pools.find((p) => p.id === e.target.value); if (pool) { setDone(''); setPicked(new Set(pool.ids)); } }}>
              <option value="">Pick only the questions in...</option>
              {pools.map((p) => <option key={p.id} value={p.id}>{p.label} ({p.ids.length})</option>)}
            </select>
          )}
          <span className="rf-count">{chosen.length} of {questions.length} picked</span>
        </div>
        <ul className="fr-list" aria-label="Questions">
          {questions.map((q) => (
            <li key={q.id} className="fr-item">
              <input type="checkbox" aria-label={`Change ${q.title}`} checked={picked.has(q.id)} onChange={(e) => pick([q.id], e.target.checked)} />
              <button type="button" className="fr-go" onClick={() => goTo(q)} title="Show this slide">
                <span className="fr-snippet">{q.title}</span>
                <span className="fr-where">Slide {project.slides.findIndex((s) => s.id === q.slideId) + 1}, {q.kind.toLowerCase()}{settingsLine(q, courseTries) ? `: ${settingsLine(q, courseTries)}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="fr-count" role="status">
          {done || (!Object.keys(change).length ? 'Choose a setting to change. Anything set to "Leave as is" stays the way each question has it.'
            : altered.length ? `${altered.length} of the ${chosen.length} picked will change.` : 'The questions picked already have these settings, or have no place for them.')}
        </p>
        <div className="fr-foot">
          <button type="button" className="btn" onClick={close}>Close</button>
          <button type="button" className="btn btn-accent" disabled={!altered.length} onClick={apply}>Change {altered.length || ''} {altered.length === 1 ? 'question' : 'questions'}</button>
        </div>
      </div>
    </Modal>
  );
}
