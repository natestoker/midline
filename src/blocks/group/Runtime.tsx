import { Block, GroupProps, StyledState } from '../../schema/types';
import { useContext } from 'react';
import { StoryPage } from '../../shared/storyPage';
import { RuntimeRendererProps } from '../blockApi';
import { BLOCKS } from '../registry';
import { objectInk } from '../../shared/background';
import { shadowStyle } from '../../shared/shadow';
import { accessibilityFor, takesKeyboard } from '../../runtime/accessibility';
import { blockDisplayName } from '../../shared/blockName';

// Height the children need: the lowest child bottom (at least the box).
export function contentHeight(blocks: Block[], boxH: number): number {
  return blocks.reduce((m, c) => Math.max(m, c.y + c.h), boxH);
}

export function GroupRuntime({ block, runtime }: RuntimeRendererProps) {
  const props = block.props as GroupProps;
  const asStoryline = useContext(StoryPage);
  // As in Storyline, a group that is Selected, Visited or Disabled (a button
  // set member, a question's answer) shows each object's own look for that
  // state, when the object has one and is not in a state of its own.
  const groupState = runtime.getBlockState(block.id);
  const shown = (child: Block): string => {
    const own = runtime.getBlockState(child.id);
    if ((own === 'normal' || !own) && (groupState === 'selected' || groupState === 'visited' || groupState === 'disabled') && child.stateStyles?.[groupState as StyledState]) return groupState;
    return own;
  };
  const children = props.blocks.map(child => {
    const def = BLOCKS[child.type];
    if (!def) return null;

    // Show/hide triggers (setState hidden) still apply to group children.
    const state = runtime.getBlockState(child.id);
    const isVisible = runtime.isBlockVisible(child.id) && state !== 'hidden';
    // A grouped object with its own click trigger takes clicks and keys
    // itself; the click still bubbles to the group, as in Storyline.
    const clickable = isVisible && state !== 'disabled' && runtime.blockHasInteractionTrigger(child.id);
    const acc = accessibilityFor(child);

    return (
      <div
        key={child.id}
        id={`b-${child.id}`}
        data-child-id={child.id}
        data-model-id={child.storyId}
        className={clickable ? 'clickable' : undefined}
        role={clickable ? 'button' : undefined}
        tabIndex={clickable ? 0 : undefined}
        aria-hidden={(!isVisible || (acc.hidden && !clickable && !takesKeyboard(child, (id) => runtime.blockHasInteractionTrigger(id)))) || undefined}
        aria-label={acc.label ?? (clickable ? blockDisplayName(child) : undefined)}
        onClick={clickable ? () => runtime.clickBlock(child.id) : undefined}
        onKeyDown={clickable ? (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          runtime.clickBlock(child.id);
        } : undefined}
        style={{
          position: 'absolute',
          left: asStoryline ? 0 : child.x,
          top: asStoryline ? 0 : child.y,
          transform: asStoryline ? `translate(${child.x}px, ${child.y}px)` : undefined,
          width: child.w,
          height: child.h,
          ...objectInk(child, props.blocks),
          opacity: isVisible ? 1 : 0,
          pointerEvents: isVisible ? 'auto' : 'none',
          cursor: clickable ? 'pointer' : undefined,
          ...shadowStyle(child, child.stateStyles?.[shown(child) as StyledState])
        }}
      >
        <def.Runtime
          block={child}
          runtime={runtime}
          stateStyle={child.stateStyles?.[shown(child) as StyledState]}
        />
      </div>
    );
  });

  if (props.scroll) {
    // A scrolling panel: the box is the viewport. It takes focus so keyboard
    // users can scroll it with the arrow keys (axe: scrollable-region-focusable).
    return (
      <div
        className="scroll-panel"
        role="region"
        aria-label={block.name || 'Scrolling panel'}
        tabIndex={0}
        style={{
          background: props.panelFill || 'transparent',
          border: props.panelBorder ? `1px solid ${props.panelBorder}` : undefined
        }}
      >
        <div style={{ position: 'relative', width: '100%', height: contentHeight(props.blocks, 0) }}>
          {children}
        </div>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      {children}
    </div>
  );
}
