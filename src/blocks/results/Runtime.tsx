import type { RuntimeRendererProps } from '../blockApi';
import type { ResultsProps } from '../../schema/types';
import { labelStyleCss } from '../../shared/labelStyle';

// Live results card. The player re-renders blocks on every runtime change, so
// the score and the pass or fail message follow the learner as they answer.
export function ResultsRuntime({ block, runtime }: RuntimeRendererProps) {
  const props = block.props as ResultsProps;
  // The slide's own text and layers show the result.
  if (props.quiet) return null;
  const quizId = runtime.quizById(props.quizId) ? props.quizId : undefined;
  const score = runtime.scoreOf(quizId);
  const pass = runtime.passMarkOf(quizId);
  const passed = score !== null && score >= pass;
  return (
    <div className="rs-block live" style={{ textAlign: props.align }} role="status" aria-live="polite">
      <div className="rs-heading" style={labelStyleCss(props.labelStyle)}>{props.heading}</div>
      {score === null ? (
        <p className="rs-message">{props.noScoreMessage}</p>
      ) : (
        <>
          <div className={`rs-score ${passed ? 'pass' : 'fail'}`} style={{ fontSize: props.fontSize }}>{score}%</div>
          {props.showPassMark && <div className="rs-passmark">Pass mark: {pass}%</div>}
          <p className={`rs-message ${passed ? 'pass' : 'fail'}`}>{passed ? props.passMessage : props.failMessage}</p>
        </>
      )}
      {(props.showReview || props.showRetry || props.showPrint) && (
        <div className="rs-actions" onClick={(e) => e.stopPropagation()}>
          {props.showReview && score !== null && <button type="button" className="rs-btn" onClick={() => runtime.resultsButton('review', quizId)}>{props.reviewLabel || 'Review'}</button>}
          {props.showRetry && <button type="button" className="rs-btn" onClick={() => runtime.resultsButton('retry', quizId)}>{props.retryLabel || 'Retry'}</button>}
          {props.showPrint && <button type="button" className="rs-btn" onClick={() => runtime.resultsButton('print', quizId)}>{props.printLabel || 'Print'}</button>}
        </div>
      )}
    </div>
  );
}
