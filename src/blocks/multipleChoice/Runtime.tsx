import { FeedbackMark } from '../../shared/FeedbackMark';
import { useId } from 'react';
import { useKept } from '../useKept';
import type { RuntimeRendererProps } from '../blockApi';
import type { MultipleChoiceProps } from '../../schema/types';
import { mcVariableName } from '../../schema/factory';
import { useFocusOnResult } from '../../shared/useFocusOnResult';
import { choicePoints } from '../../engine/scoring';
import { fmt, playerLabels } from '../../runtime/playerLabels';

function MarkIcon({ ok }: { ok?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      {ok ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <><path d="m7 7 10 10" /><path d="m17 7-10 10" /></>}
    </svg>
  );
}

export function MultipleChoiceRuntime({ block, runtime }: RuntimeRendererProps) {
  const props = block.props as MultipleChoiceProps;
  const [selected, setSelected] = useKept<string[]>(runtime, block.id, 'selected', []);
  const [result, setResult] = useKept<null | boolean>(runtime, block.id, 'result', null);
  const locked = runtime.attemptsExhausted(block.id);
  const feedbackRef = useFocusOnResult<HTMLDivElement>(result !== null);
  const qid = useId();
  // Shuffled once per visit (the block mounts again when the slide is
  // entered again). Ids, not texts, so editing a choice can't break it.
  const [order] = useKept<string[]>(runtime, block.id, 'order', () => {
    const ids = props.choices.map((c) => c.id);
    if (!props.shuffle) return ids;
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids;
  });
  const shown = props.shuffle
    ? [...props.choices].sort((a, b) => {
        const ia = order.indexOf(a.id); const ib = order.indexOf(b.id);
        return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
      })
    : props.choices;

  const toggle = (id: string) => {
    if (result !== null) return;
    setSelected((prev) => {
      if (props.allowMultiple) {
        return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      }
      return [id];
    });
  };

  const submit = () => {
    if (selected.length === 0) return;
    if (props.survey) {
      setResult(true);
      runtime.reportSurvey(block.id, props.choices.filter((c) => selected.includes(c.id)).map((c) => c.text).join('; '), {
        kind: 'choice',
        description: props.question,
        choices: props.choices.map((c) => c.text),
        learner: selected.map((id) => props.choices.findIndex((c) => c.id === id)).filter((i) => i >= 0),
        correct: []
      });
      return;
    }
    const correctSet = new Set(props.correctChoiceIds);
    // Score by choice: the picked choices' points decide (partial credit).
    const pts = props.scoreByChoice
      ? choicePoints(props.choices.map((c) => ({ id: c.id, points: props.choicePoints?.[c.id] })), selected, props.allowMultiple)
      : null;
    const correct = pts
      ? pts.correct
      : selected.length === correctSet.size && selected.every((id) => correctSet.has(id));
    setResult(correct);
    // The contract from the brief: submit sets mc_{blockId}_correct, which
    // slide triggers can key off of.
    runtime.setVariableByName(mcVariableName(block.id), correct);
    // Report the answer semantically; SCORM/xAPI adapters translate it.
    const responseText = props.choices
      .filter((c) => selected.includes(c.id))
      .map((c) => c.text)
      .join('; ');
    const idxOf = (ids: string[]) =>
      ids.map((id) => props.choices.findIndex((c) => c.id === id)).filter((i) => i >= 0);
    runtime.reportInteraction(block.id, responseText, correct, {
      kind: 'choice',
      description: props.question,
      choices: props.choices.map((c) => c.text),
      learner: idxOf(selected),
      correct: idxOf(props.correctChoiceIds)
    }, pts?.earned);
  };

  // Feedback by choice, for each choice the learner picked.
  const choiceNotes = result === null ? [] : props.choices
    .filter((c) => selected.includes(c.id) && props.choiceFeedback?.[c.id]?.trim())
    .map((c) => ({ id: c.id, text: c.text, note: props.choiceFeedback![c.id] }));
  const pointsLine = result !== null && props.scoreByChoice
    ? fmt(playerLabels(runtime.project.player).pointsOf, { earned: runtime.earnedFor(block.id), max: runtime.maxPointsFor(block.id) })
    : '';

  const retry = () => {
    setSelected([]);
    setResult(null);
  };

  if (props.survey) {
    return (
      <div className="mc-block live survey" role="group" aria-labelledby={qid} onClick={(e) => e.stopPropagation()}>
        <p className="mc-question" id={qid}>{props.question}</p>
        {props.allowMultiple && <p className="mc-hint">Choose all that apply.</p>}
        <div className="mc-choices">
          {shown.map((c, i) => {
            const isSelected = selected.includes(c.id);
            return (
              <button
                key={c.id}
                className={`mc-choice live ${isSelected ? 'selected' : ''}`}
                role={props.allowMultiple ? 'checkbox' : 'radio'}
                aria-checked={isSelected}
                onClick={() => toggle(c.id)}
                disabled={result !== null}
              >
                <span className={`mc-mark ${props.allowMultiple ? 'square' : 'round'} ${isSelected ? 'filled' : ''}`} aria-hidden="true">{String.fromCharCode(65 + (i % 26))}</span>
                <span className="mc-choice-text">{c.text}</span>
              </button>
            );
          })}
        </div>
        {result === null ? (
          <button className="mc-submit live" onClick={submit} disabled={selected.length === 0}>Submit</button>
        ) : (
          <div className="mc-feedback survey" ref={feedbackRef} tabIndex={-1} role="region" aria-label={props.feedbackCorrect || 'Answer recorded'}>
            <p>{props.feedbackCorrect || 'Thanks, your answer was recorded.'}</p>
            <button className="mc-submit live" onClick={retry}>Change answer</button>
          </div>
        )}
        {result !== null && <div className="sr-only" role="alert">{props.feedbackCorrect || 'Thanks, your answer was recorded.'}</div>}
      </div>
    );
  }

  // The one choice a pick-one question puts in the Tab order.
  const tabId = shown.find((c) => selected.includes(c.id))?.id ?? shown[0]?.id;

  return (
    <div className="mc-block live" role="group" aria-labelledby={qid} onClick={(e) => e.stopPropagation()}>
      <p className="mc-question" id={qid}>{props.question}</p>
      {props.allowMultiple && <p className="mc-hint">Choose all that apply.</p>}
      <div
        className="mc-choices"
        role={props.allowMultiple ? undefined : 'radiogroup'}
        aria-labelledby={props.allowMultiple ? undefined : qid}
        onKeyDown={props.allowMultiple ? undefined : (e) => {
          // One Tab stop for a pick-one question; the arrow keys move and
          // select, as in any radio group.
          const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
          if (!step || result !== null || locked || !shown.length) return;
          e.preventDefault();
          const at = shown.findIndex((c) => c.id === selected[0]);
          const from = at >= 0 ? at : shown.findIndex((c) => (e.target as HTMLElement).dataset.choiceId === c.id);
          const next = shown[((from < 0 ? (step > 0 ? -1 : 0) : from) + step + shown.length) % shown.length];
          toggle(next.id);
          (e.currentTarget.querySelector(`[data-choice-id="${next.id}"]`) as HTMLElement | null)?.focus();
        }}
      >
        {shown.map((c, i) => {
          const isSelected = selected.includes(c.id);
          // After Submit each choice shows how it was marked, with an icon and
          // not colour alone: the right answer, and a wrong pick.
          // The right answer is only revealed once there is nothing left to try.
          const isRight = result !== null && props.correctChoiceIds.includes(c.id) && (result === true || locked);
          const isWrongPick = result !== null && isSelected && !props.correctChoiceIds.includes(c.id);
          return (
            <button
              key={c.id}
              className={`mc-choice live ${isSelected ? 'selected' : ''}${isRight ? ' right' : ''}${isWrongPick ? ' wrong' : ''}`}
              role={props.allowMultiple ? 'checkbox' : 'radio'}
              aria-checked={isSelected}
              data-choice-id={c.id}
              tabIndex={props.allowMultiple ? undefined : c.id === tabId ? 0 : -1}
              onClick={() => toggle(c.id)}
              disabled={result !== null || locked}
            >
              <span className={`mc-mark ${props.allowMultiple ? 'square' : 'round'} ${isSelected ? 'filled' : ''}`} aria-hidden="true">
                {isRight ? <MarkIcon ok /> : isWrongPick ? <MarkIcon /> : String.fromCharCode(65 + (i % 26))}
              </span>
              <span className="mc-choice-text">{c.text}</span>
              {isRight && <span className="sr-only"> (correct answer)</span>}
              {isWrongPick && <span className="sr-only"> (your answer, incorrect)</span>}
            </button>
          );
        })}
      </div>
      {result !== null && <div className="sr-only" role="alert">{[result ? props.feedbackCorrect : props.feedbackIncorrect, ...choiceNotes.map((n) => n.note), pointsLine].filter(Boolean).join(' ')}</div>}
      {result === null && locked ? (
        <p className="attempts-note">No attempts left.</p>
      ) : result === null ? (
        <button className="mc-submit live" onClick={submit} disabled={selected.length === 0}>
          Submit
        </button>
      ) : (
        <div className={`mc-feedback ${result ? 'correct' : 'incorrect'}`} ref={feedbackRef} tabIndex={-1} role="region" aria-label={result ? props.feedbackCorrect : props.feedbackIncorrect}>
          <FeedbackMark correct={result} />
          <p>{result ? props.feedbackCorrect : props.feedbackIncorrect}</p>
          {choiceNotes.length > 0 && (
            <ul className="mc-choice-feedback">
              {choiceNotes.map((n) => <li key={n.id}><b>{n.text}</b> {n.note}</li>)}
            </ul>
          )}
          {pointsLine && <p className="mc-points">{pointsLine}</p>}
          {!result && !locked && (
            <button className="mc-submit live" onClick={retry}>Try again</button>
          )}
          {locked && !result && <p className="attempts-note">No attempts left.</p>}
        </div>
      )}
    </div>
  );
}
