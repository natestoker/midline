import { tut } from '../../editor/tutorials/targets';
import type { PropertiesRendererProps } from '../blockApi';
import type { MultipleChoiceProps } from '../../schema/types';
import { CheckboxInput, Field, TextArea, TextInput } from '../../editor/fields';
import { mcVariableName, uid } from '../../schema/factory';
import { AttemptsField } from '../AttemptsField';

export function MultipleChoiceProperties({ block, onUpdateProps }: PropertiesRendererProps) {
  const props = block.props as MultipleChoiceProps;

  return (
    <>
      <div {...tut('quiz-question')}>
        <Field label="Question">
          <TextArea
            value={props.question}
            rows={3}
            onChange={(v) => onUpdateProps((p: MultipleChoiceProps) => { p.question = v; })}
          />
        </Field>
      </div>

      <Field label="Choices">
        <div className="mc-editor-choices" {...tut('quiz-choices')}>
          {props.choices.map((c, i) => (
            <div key={c.id} className="mc-editor-choice">
              <input
                type={props.allowMultiple ? 'checkbox' : 'radio'}
                title="Mark as correct"
                checked={props.correctChoiceIds.includes(c.id)}
                onChange={(e) =>
                  onUpdateProps((p: MultipleChoiceProps) => {
                    if (p.allowMultiple) {
                      p.correctChoiceIds = e.target.checked
                        ? [...p.correctChoiceIds, c.id]
                        : p.correctChoiceIds.filter((id) => id !== c.id);
                    } else {
                      p.correctChoiceIds = [c.id];
                    }
                  })
                }
              />
              <input
                className="input"
                type="text"
                aria-label={`Choice ${i + 1}`}
                value={c.text}
                onChange={(e) =>
                  onUpdateProps((p: MultipleChoiceProps) => {
                    p.choices[i].text = e.target.value;
                  })
                }
              />
              {props.scoreByChoice && (
                <input
                  className="input mc-editor-points"
                  type="number"
                  step={1}
                  aria-label={`Points for choice ${i + 1}`}
                  title="Points (can be negative)"
                  value={props.choicePoints?.[c.id] ?? 0}
                  onChange={(e) => onUpdateProps((p: MultipleChoiceProps) => {
                    const n = Number(e.target.value);
                    p.choicePoints = { ...(p.choicePoints ?? {}), [c.id]: Number.isFinite(n) ? n : 0 };
                  })}
                />
              )}
              <button
                className="btn btn-ghost btn-icon"
                title="Remove choice"
                disabled={props.choices.length <= 2}
                onClick={() =>
                  onUpdateProps((p: MultipleChoiceProps) => {
                    p.choices.splice(i, 1);
                    p.correctChoiceIds = p.correctChoiceIds.filter((id) => id !== c.id);
                    if (p.choicePoints) delete p.choicePoints[c.id];
                    if (p.choiceFeedback) delete p.choiceFeedback[c.id];
                  })
                }
              >
                x
              </button>
            </div>
          ))}
          <button
            className="btn btn-ghost"
            onClick={() =>
              onUpdateProps((p: MultipleChoiceProps) => {
                p.choices.push({ id: uid('ch'), text: `Choice ${p.choices.length + 1}` });
              })
            }
          >
            + Add choice
          </button>
        </div>
      </Field>

      <CheckboxInput
        checked={props.allowMultiple}
        label="Allow multiple answers"
        onChange={(v) =>
          onUpdateProps((p: MultipleChoiceProps) => {
            p.allowMultiple = v;
            if (!v && p.correctChoiceIds.length > 1) {
              p.correctChoiceIds = p.correctChoiceIds.slice(0, 1);
            }
          })
        }
      />

      <CheckboxInput
        checked={props.shuffle ?? false}
        label="Shuffle choices"
        onChange={(v) => onUpdateProps((p: MultipleChoiceProps) => { p.shuffle = v || undefined; })}
      />
      <CheckboxInput
        checked={props.scoreByChoice ?? false}
        label="Score by choice"
        onChange={(v) => onUpdateProps((p: MultipleChoiceProps) => {
          p.scoreByChoice = v || undefined;
          // Start from the answer key: right choices 10 points, the rest 0.
          if (v && !p.choicePoints) p.choicePoints = Object.fromEntries(p.choices.map((c) => [c.id, p.correctChoiceIds.includes(c.id) ? 10 : 0]));
        })}
      />
      {props.scoreByChoice && (
        <p className="hint">Each choice earns its points when picked; use a negative number to take points away. The question counts as right once the learner earns the most it can give, and partial points count toward the score.</p>
      )}
      <CheckboxInput label="Survey question (not scored)" checked={props.survey ?? false} onChange={(v) => onUpdateProps((p: MultipleChoiceProps) => { p.survey = v || undefined; })} />
      {props.survey && <p className="hint">No right answer: the pick is recorded, not scored. The correct feedback is the message after Submit.</p>}
      {!props.survey && <AttemptsField value={props.maxAttempts} onChange={(v) => onUpdateProps((p: MultipleChoiceProps) => { p.maxAttempts = v; })} />}

      <div {...tut('quiz-feedback')}>
      <Field label="Feedback (correct)">
        <TextInput
          value={props.feedbackCorrect}
          onChange={(v) => onUpdateProps((p: MultipleChoiceProps) => { p.feedbackCorrect = v; })}
        />
      </Field>
      <Field label="Feedback (incorrect)">
        <TextInput
          value={props.feedbackIncorrect}
          onChange={(v) => onUpdateProps((p: MultipleChoiceProps) => { p.feedbackIncorrect = v; })}
        />
      </Field>
      </div>

      <details className="mc-editor-choice-feedback">
        <summary>Feedback by choice</summary>
        {props.choices.map((c, i) => (
          <Field key={c.id} label={`When "${c.text || `Choice ${i + 1}`}" is picked`}>
            <TextInput
              value={props.choiceFeedback?.[c.id] ?? ''}
              placeholder="No extra feedback"
              onChange={(v) => onUpdateProps((p: MultipleChoiceProps) => {
                const next = { ...(p.choiceFeedback ?? {}) };
                if (v.trim()) next[c.id] = v; else delete next[c.id];
                p.choiceFeedback = Object.keys(next).length ? next : undefined;
              })}
            />
          </Field>
        ))}
      </details>

      <p className="hint">
        On submit this block sets <code>{mcVariableName(block.id)}</code> (true/false).
        Wire an "on variable change" trigger to it to react.
      </p>
    </>
  );
}
