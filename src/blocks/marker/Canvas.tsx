import type { CanvasRendererProps } from '../blockApi';
import type { MarkerProps } from '../../schema/types';
import { MarkerGlyph } from './glyph';

export function MarkerCanvas({ block }: CanvasRendererProps) {
  const p = block.props as MarkerProps;
  return (
    <div className="mk-block" title={p.title}>
      <span
        className="mk-icon"
        style={{ background: p.icon === 'image' && p.iconSrc ? `center / cover no-repeat url("${p.iconSrc}")` : p.color, color: p.iconColor }}
      >
        {p.icon !== 'image' && <MarkerGlyph icon={p.icon} number={p.iconNumber} />}
      </span>
    </div>
  );
}
