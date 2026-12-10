import type { CanvasRendererProps } from '../blockApi';
import type { LikertProps } from '../../schema/types';

export function LikertCanvas({ block }: CanvasRendererProps) {
  const props = block.props as LikertProps;
  return (
    <div className="lk-block">
      <p className="lk-question">{props.question}</p>
      <table className="lk-table">
        <thead><tr><th />{props.scale.map((s, i) => <th key={i}>{s}</th>)}</tr></thead>
        <tbody>
          {props.statements.map((st) => (
            <tr key={st.id}><th scope="row">{st.text}</th>{props.scale.map((_, i) => <td key={i}><span className="lk-dot" /></td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
