import { FeedbackMark } from '../../shared/FeedbackMark';
import { useId, useState } from 'react';
import { useKept } from '../useKept';
import { useFocusOnResult } from '../../shared/useFocusOnResult';
import type { RuntimeRendererProps } from '../blockApi';
import type { SequenceProps } from '../../schema/types';
import { sequenceVariableName } from '../../schema/factory';

// Fisher-Yates, re-rolled until the order differs from the answer so the
// exercise never starts solved (except the degenerate 1-item case).
function shuffled(ids: string[]): string[] {
  if (ids.length < 2) return [...ids];
  for (let attempt = 0; attempt < 10; attempt++) {
    const arr = [...ids];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    if (arr.some((id, i) => id !== ids[i])) return arr;
  }
  return [...ids].reverse();
}

export function SequenceRuntime({ block, runtime }: RuntimeRendererProps) {
  const props = block.props as SequenceProps;
  const [order, setOrder] = useKept<string[]>(runtime, block.id, 'order', () => shuffled(props.items.map((i) => i.id)));
  const [result, setResult] = useKept<null | boolean>(runtime, block.id, 'result', null);
  const locked = runtime.attemptsExhausted(block.id);
  const qid = useId();
  const [moved, setMoved] = useState('');
  // Drop-down layout: the position number picked for each item (1-based).
  const [picks, setPicks] = useKept<Record<string, number | undefined>>(runtime, block.id, 'picks', {});
  const dropdown = props.layout === 'dropdown';
  // Rows are listed in a shuffled order so the list isn't the answer.
  const [display] = useKept<string[]>(runtime, block.id, 'display', () => shuffled(props.items.map((i) => i.id)));
  const allPicked = props.items.every((it) => picks[it.id]);
  const feedbackRef = useFocusOnResult<HTMLDivElement>(result === true);

  const moveRow = (idx: number, dir: -1 | 1) => {
    if (result === true || locked) return;
    const to = idx + dir;
    if (to < 0 || to >= order.length) return;
    setOrder((o) => {
      const next = [...o];
      [next[idx], next[to]] = [next[to], next[idx]];
      return next;
    });
    setMoved(`${itemOf(order[idx])?.text ?? 'Item'} moved to position ${to + 1} of ${order.length}`);
    if (result !== null) setResult(null);
  };

  const check = () => {
    if (dropdown) {
      // Rank by the picked numbers; ties keep authored order. A duplicate
      // number can't put every item in its own place, so it grades wrong.
      const ranked = [...props.items].sort((a, b) => (picks[a.id] ?? 99) - (picks[b.id] ?? 99)).map((i) => i.id);
      const unique = new Set(props.items.map((it) => picks[it.id])).size === props.items.length;
      setOrder(ranked);
      return grade(ranked, unique);
    }
    grade(order, true);
  };

  const grade = (order: string[], valid: boolean) => {
    if (props.survey) {
      // Ranking survey: the order is the answer.
      setResult(true);
      runtime.reportSurvey(block.id, order.map((id) => props.items.find((i) => i.id === id)?.text ?? id).join(' > '), {
        kind: 'sequencing',
        description: props.question,
        items: props.items.map((i) => i.text),
        learner: order.map((id) => props.items.findIndex((i) => i.id === id)).filter((i) => i >= 0),
        correct: []
      });
      return;
    }
    const correct = valid && order.every((id, i) => props.items[i]?.id === id);
    setResult(correct);
    runtime.setVariableByName(sequenceVariableName(block.id), correct);
    const answer = order.map((id) => props.items.find((i) => i.id === id)?.text ?? id).join(' > ');
    runtime.reportInteraction(block.id, answer, correct, {
      kind: 'sequencing',
      description: props.question,
      items: props.items.map((i) => i.text),
      learner: order.map((id) => props.items.findIndex((i) => i.id === id)).filter((i) => i >= 0),
      correct: props.items.map((_, i) => i)
    });
  };

  const reset = () => { setOrder(shuffled(props.items.map((i) => i.id))); setPicks({}); setResult(null); };
  const itemOf = (id: string) => props.items.find((i) => i.id === id);

  return (
    <div className="seq-block live" role="group" aria-labelledby={qid} onClick={(e) => e.stopPropagation()}>
      <p className="seq-question" id={qid}>{props.question}</p>
      <div className="sr-only" role="status" aria-live="polite">{result === null ? moved : ''}</div>
      {result !== null && <div className="sr-only" role="alert">{result ? props.feedbackCorrect : props.feedbackIncorrect}</div>}
      {props.layout === 'dropdown' ? (
        // Drop-down layout: items stay where they are and each gets a
        // position number. order[] still holds the learner's ranking.
        display.map((id) => {
          const it = itemOf(id);
          if (!it) return null;
          const graded = result !== null ? (picks[it.id] === props.items.indexOf(it) + 1 ? 'ok' : 'no') : '';
          return (
            <div key={it.id} className={`seq-row live seq-dd-row ${graded}`}>
              <select
                className="seq-dd-select"
                aria-label={`Position of "${it.text}"`}
                value={picks[it.id] ?? ''}
                disabled={result === true || locked}
                onChange={(e) => { setPicks((pk) => ({ ...pk, [it.id]: e.target.value ? Number(e.target.value) : undefined })); if (result !== null) setResult(null); }}
              >
                <option value="">-</option>
                {props.items.map((_, n) => <option key={n} value={n + 1}>{n + 1}</option>)}
              </select>
              <span className="seq-text">{it.text}</span>
            </div>
          );
        })
      ) : order.map((id, i) => {
        const it = itemOf(id);
        if (!it) return null;
        const graded = result !== null && !props.survey ? (props.items[i]?.id === id ? 'ok' : 'no') : '';
        return (
          <div key={id} className={`seq-row live ${graded}`}>
            <span className="seq-num">{i + 1}</span>
            <span className="seq-text">{it.text}</span>
            <span className="seq-arrows">
              <button onClick={() => moveRow(i, -1)} disabled={i === 0 || result === true || locked} aria-label={`Move "${it.text}" up`}>▲</button>
              <button onClick={() => moveRow(i, 1)} disabled={i === order.length - 1 || result === true || locked} aria-label={`Move "${it.text}" down`}>▼</button>
            </span>
          </div>
        );
      })}
      {result !== true && !locked && <button className="seq-check" onClick={check} disabled={dropdown && !allPicked}>{props.survey ? 'Submit' : 'Check'}</button>}
      {result !== null && props.survey && (
        <div className="seq-feedback survey" role="status">
          <span>{props.feedbackCorrect || 'Thanks, your answer was recorded.'}</span>
          <button className="seq-retry" onClick={() => setResult(null)}>Change answer</button>
        </div>
      )}
      {result !== null && !props.survey && (
        <div className={`seq-feedback ${result ? 'correct' : 'incorrect'}`} ref={feedbackRef} tabIndex={-1} role="region" aria-label={result ? props.feedbackCorrect : props.feedbackIncorrect}>
          <FeedbackMark correct={!!result} />
          <span>{result ? props.feedbackCorrect : props.feedbackIncorrect}</span>
          {!result && !locked && <button className="seq-retry" onClick={reset}>{dropdown ? 'Try again' : 'Shuffle & retry'}</button>}
          {locked && !result && <p className="attempts-note">No attempts left.</p>}
        </div>
      )}
    </div>
  );
}
