import { FeedbackMark } from '../../shared/FeedbackMark';
import { useKept } from '../useKept';
import { useFocusOnResult } from '../../shared/useFocusOnResult';
import type { RuntimeRendererProps } from '../blockApi';
import type { FillBlankProps } from '../../schema/types';
import { fillBlankVariableName } from '../../schema/factory';
import { checkNumeric, numericRange, parseNumber } from '../../engine/numeric';
import { bankWords } from './wordBank';

export function FillBlankRuntime({ block, runtime }: RuntimeRendererProps) {
  const props = block.props as FillBlankProps;
  const [value, setValue] = useKept(runtime, block.id, 'value', '');
  const [result, setResult] = useKept<null | boolean>(runtime, block.id, 'result', null);
  const locked = runtime.attemptsExhausted(block.id);
  const feedbackRef = useFocusOnResult<HTMLParagraphElement>(result === true);
  const parts = props.question.split('___');
  const bank = props.wordBank && !props.numeric ? bankWords(props) : null;
  // Shuffled once per visit, like the other question blocks.
  const [bankOrder] = useKept<string[]>(runtime, block.id, 'bankOrder', () => {
    const words = bank ? [...bank] : [];
    for (let i = words.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [words[i], words[j]] = [words[j], words[i]];
    }
    return words;
  });
  const shownBank = bank ? [...bankOrder.filter((w) => bank.includes(w)), ...bank.filter((w) => !bankOrder.includes(w))] : [];
  const done = result === true || locked;
  const place = (w: string) => { if (done) return; setValue(w); if (result !== null) setResult(null); };

  const check = () => {
    if (!value.trim()) return;
    if (props.survey) {
      setResult(true);
      const n = parseNumber(value);
      if (props.essay && !props.numeric) {
        runtime.reportSurvey(block.id, value.trim(), { kind: 'long-fill-in', description: props.question, learner: value.trim() });
        return;
      }
      runtime.reportSurvey(block.id, value.trim(), props.numeric && Number.isFinite(n)
        ? { kind: 'numeric', description: props.question, learner: String(n), min: null, max: null }
        : { kind: 'fill-in', description: props.question, learner: value.trim(), correct: [] });
      return;
    }
    if (props.numeric) {
      const rule = props.numeric;
      const correct = checkNumeric(rule, value);
      setResult(correct);
      runtime.setVariableByName(fillBlankVariableName(block.id), correct);
      const n = parseNumber(value);
      const range = numericRange(rule);
      runtime.reportInteraction(block.id, value, correct, Number.isFinite(n)
        ? { kind: 'numeric', description: props.question, learner: String(n), min: range ? range[0] : null, max: range ? range[1] : null }
        : { kind: 'other', description: props.question });
      return;
    }
    const norm = (s: string) => (props.caseSensitive ? s.trim() : s.trim().toLowerCase());
    const correct = props.correctAnswers.some((a) => norm(a) === norm(value));
    setResult(correct);
    runtime.setVariableByName(fillBlankVariableName(block.id), correct);
    runtime.reportInteraction(block.id, value, correct, bank ? {
      kind: 'choice',
      description: props.question,
      choices: shownBank,
      learner: [shownBank.indexOf(value)].filter((i) => i >= 0),
      correct: shownBank.map((w, i) => (props.correctAnswers.some((a) => norm(a) === norm(w)) ? i : -1)).filter((i) => i >= 0)
    } : {
      kind: 'fill-in',
      description: props.question,
      learner: value,
      correct: props.correctAnswers,
      caseSensitive: !!props.caseSensitive
    });
  };

  if (bank) {
    const slot = (
      <button
        type="button"
        className={`fb-bank-slot${value ? ' filled' : ''}`}
        aria-label={value ? `Blank: ${value}. Press to clear.` : 'Blank: empty. Pick a word below.'}
        disabled={done}
        onClick={() => place('')}
        onDragOver={(e) => { if (!done) e.preventDefault(); }}
        onDrop={(e) => { e.preventDefault(); const w = e.dataTransfer.getData('text/plain'); if (bank.includes(w)) place(w); }}
      >
        {value || '\u00a0'}
      </button>
    );
    return (
      <div className="fb-block live word-bank" style={{ fontSize: props.fontSize }} onClick={(e) => e.stopPropagation()}>
        <p className="fb-question">
          {parts.length > 1
            ? parts.map((p, i) => <span key={i}>{p}{i === 0 && slot}</span>)
            : <>{props.question} {slot}</>}
        </p>
        <div className="fb-bank" role="group" aria-label="Word bank">
          {shownBank.map((w) => (
            <button
              key={w}
              type="button"
              className={`fb-bank-word${value === w ? ' used' : ''}`}
              aria-pressed={value === w}
              draggable={!done}
              disabled={done}
              onDragStart={(e) => { e.dataTransfer.setData('text/plain', w); e.dataTransfer.effectAllowed = 'move'; }}
              onClick={() => place(value === w ? '' : w)}
            >
              {w}
            </button>
          ))}
        </div>
        {!done && <div className="fb-row"><button className="fb-check" onClick={check} disabled={!value}>Check</button></div>}
        {result !== null && (
          <p className={`fb-feedback ${result ? 'correct' : 'incorrect'}`} ref={feedbackRef} tabIndex={-1} role="region" aria-label={result ? props.feedbackCorrect : props.feedbackIncorrect}>
            <FeedbackMark correct={!!result} />
            {result ? props.feedbackCorrect : props.feedbackIncorrect}
          </p>
        )}
        {result !== null && <div className="sr-only" role="alert">{result ? props.feedbackCorrect : props.feedbackIncorrect}</div>}
        {locked && !result && <p className="attempts-note">No attempts left.</p>}
      </div>
    );
  }

  return (
    <div className="fb-block live" style={{ fontSize: props.fontSize }} onClick={(e) => e.stopPropagation()}>
      <p className="fb-question">
        {parts.map((p, i) => (
          <span key={i}>
            {p}
            {i < parts.length - 1 && <span className="fb-blank-slot" />}
          </span>
        ))}
      </p>
      {props.essay && props.survey && !props.numeric ? (
        <div className="fb-essay">
          <textarea
            className="fb-input fb-essay-input"
            aria-label="Your answer"
            value={value}
            rows={5}
            maxLength={4000}
            placeholder="Type your answer"
            disabled={locked}
            onChange={(e) => { setValue(e.target.value); if (result !== null) setResult(null); }}
          />
          <div className="fb-row">
            <span className="fb-essay-count" aria-hidden="true">{value.length} / 4000</span>
            <button className="fb-check" onClick={check} disabled={!value.trim() || result === true}>Submit</button>
          </div>
        </div>
      ) : (
      <div className="fb-row">
        <input
          className="fb-input"
          aria-label="Your answer"
          value={value}
          placeholder={props.numeric ? 'Type a number' : 'Type your answer'}
          inputMode={props.numeric ? 'decimal' : undefined}
          disabled={(result === true && !props.survey) || locked}
          onChange={(e) => { setValue(e.target.value); if (result !== null) setResult(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') check(); }}
        />
        {(result !== true || props.survey) && !locked && <button className="fb-check" onClick={check} disabled={!value.trim() || (props.survey && result === true)}>{props.survey ? 'Submit' : 'Check'}</button>}
      </div>
      )}
      {result !== null && props.survey && <p className="fb-feedback survey" role="status">{props.feedbackCorrect || 'Thanks, your answer was recorded.'}</p>}
      {result !== null && !props.survey && (
        <p className={`fb-feedback ${result ? 'correct' : 'incorrect'}`} ref={feedbackRef} tabIndex={-1} role="region" aria-label={result ? props.feedbackCorrect : props.feedbackIncorrect}>
          <FeedbackMark correct={!!result} />
          {result ? props.feedbackCorrect : props.feedbackIncorrect}
        </p>
      )}
      {result !== null && !props.survey && <div className="sr-only" role="alert">{result ? props.feedbackCorrect : props.feedbackIncorrect}</div>}
      {locked && !result && <p className="attempts-note">No attempts left.</p>}
    </div>
  );
}
