import type { CanvasRendererProps } from '../blockApi';
import type { ResultsProps } from '../../schema/types';
import { labelStyleCss } from '../../shared/labelStyle';
import { useProjectStore } from '../../state/projectStore';
import { passingScoreOf, quizPassingScore } from '../../engine/scoring';

// Authoring preview with a sample passing score so the layout is visible.
export function ResultsCanvas({ block }: CanvasRendererProps) {
  const props = block.props as ResultsProps;
  const project = useProjectStore((s) => s.project);
  const quiz = project.quizzes?.find((q) => q.id === props.quizId);
  const pass = quiz ? quizPassingScore(project, quiz) : passingScoreOf(project);
  const sample = Math.max(pass, 85);
  return (
    <div className="rs-block" style={{ textAlign: props.align }}>
      <div className="rs-heading" style={labelStyleCss(props.labelStyle)}>{props.heading}</div>
      <div className="rs-score pass" style={{ fontSize: props.fontSize }}>{sample}%</div>
      {props.showPassMark && <div className="rs-passmark">Pass mark: {pass}%</div>}
      <p className="rs-message pass">{props.passMessage}</p>
      {(props.showReview || props.showRetry || props.showPrint) && (
        <div className="rs-actions">
          {props.showReview && <span className="rs-btn">{props.reviewLabel || 'Review'}</span>}
          {props.showRetry && <span className="rs-btn">{props.retryLabel || 'Retry'}</span>}
          {props.showPrint && <span className="rs-btn">{props.printLabel || 'Print'}</span>}
        </div>
      )}
    </div>
  );
}
