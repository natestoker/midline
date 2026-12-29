import { GroupProps } from '../../schema/types';
import { CanvasRendererProps } from '../blockApi';
import { BLOCKS } from '../registry';
import { objectInk } from '../../shared/background';
import { contentHeight } from './Runtime';

export function GroupCanvas({ block, selected }: CanvasRendererProps) {
  const props = block.props as GroupProps;
  const scroll = !!props.scroll;
  const full = scroll ? contentHeight(props.blocks, block.h) : block.h;
  const items = props.blocks.map(child => {
    const def = BLOCKS[child.type];
    if (!def || child.editorHidden) return null;
    return (
      <div
        key={child.id}
        style={{
          position: 'absolute',
          left: child.x,
          top: child.y,
          width: child.w,
          height: child.h,
          ...objectInk(child, props.blocks),
          pointerEvents: 'none'
        }}
      >
        <def.Canvas block={child} selected={false} onUpdateProps={() => {}} />
      </div>
    );
  });
  if (!scroll) {
    return <div style={{ width: '100%', height: '100%', position: 'relative', pointerEvents: 'none' }}>{items}</div>;
  }
  // Scrolling panel: clipped to its box. While selected, what sits past the
  // bottom edge shows faintly under the clipped copy, so it can be found.
  return (
    <div
      className={'scroll-panel-canvas' + (selected ? ' open' : '')}
      style={{ width: '100%', height: '100%', position: 'relative', pointerEvents: 'none' }}
    >
      {selected && full > block.h && (
        <div className="scroll-panel-ghost" aria-hidden="true" style={{ position: 'absolute', inset: 0, opacity: 0.35 }}>{items}</div>
      )}
      <div
        style={{
          position: 'absolute', inset: 0, overflow: 'hidden',
          background: props.panelFill || undefined,
          border: props.panelBorder ? `1px solid ${props.panelBorder}` : undefined,
          borderRadius: 'inherit'
        }}
      >
        {items}
      </div>
      {full > block.h && (
        <div className="scroll-panel-bar" aria-hidden="true">
          <div style={{ height: `${(block.h / full) * 100}%` }} />
        </div>
      )}
    </div>
  );
}
