import { useId } from 'react';
import { useKept } from '../useKept';
import type { RuntimeRendererProps } from '../blockApi';
import type { LikertProps } from '../../schema/types';

// Likert scale survey: one radio group per statement, in a table so the
// scale labels head every column. Submit reports each statement as its own
// neutral likert interaction (id <block>_<n>).
export function LikertRuntime({ block, runtime }: RuntimeRendererProps) {
  const props = block.props as LikertProps;
  const [picks, setPicks] = useKept<Record<string, number>>(runtime, block.id, 'picks', {});
  const [sent, setSent] = useKept<boolean>(runtime, block.id, 'sent', false);
  const qid = useId();
  const ready = props.statements.length > 0 && props.statements.every((s) => typeof picks[s.id] === 'number');

  const submit = () => {
    if (!ready) return;
    props.statements.forEach((st, n) => {
      const i = picks[st.id];
      runtime.reportSurvey(`${block.id}_${n + 1}`, `${st.text}: ${props.scale[i] ?? ''}`, {
        kind: 'likert', description: `${props.question} ${st.text}`.trim(), scale: props.scale, learner: i
      });
    });
    setSent(true);
  };

  return (
    <div className="lk-block live" role="group" aria-labelledby={qid} onClick={(e) => e.stopPropagation()}>
      <p className="lk-question" id={qid}>{props.question}</p>
      <table className="lk-table">
        <thead><tr><td />{props.scale.map((s, i) => <th key={i} scope="col">{s}</th>)}</tr></thead>
        <tbody>
          {props.statements.map((st) => (
            <tr key={st.id} role="radiogroup" aria-label={st.text}>
              <th scope="row">{st.text}</th>
              {props.scale.map((s, i) => (
                <td key={i}>
                  <input
                    type="radio"
                    name={`${block.id}-${st.id}`}
                    aria-label={`${st.text}: ${s}`}
                    checked={picks[st.id] === i}
                    disabled={sent}
                    onChange={() => setPicks((p) => ({ ...p, [st.id]: i }))}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!sent ? (
        <button className="mc-submit live lk-submit" onClick={submit} disabled={!ready}>Submit</button>
      ) : (
        <div className="lk-done" role="status">
          <span>{props.message || 'Thanks, your answers were recorded.'}</span>
          <button className="mc-submit live" onClick={() => setSent(false)}>Change answers</button>
        </div>
      )}
    </div>
  );
}
