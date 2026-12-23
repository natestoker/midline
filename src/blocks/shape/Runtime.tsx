import { useContext } from 'react';
import { StoryPage } from '../../shared/storyPage';
import type { RuntimeRendererProps } from '../blockApi';
import type { ShapeProps } from '../../schema/types';
import { asTextBlock, textPropsOf } from '../../shared/shapeText';
import { TextRuntime } from '../text/Runtime';
import { ShapeSvg, ShapeWithWords } from './Canvas';

export function ShapeRuntime(all: RuntimeRendererProps) {
  const { block, stateStyle } = all;
  const base = block.props as ShapeProps;
  const props = stateStyle
    ? { ...base, fill: stateStyle.fill ?? base.fill, borderColor: stateStyle.borderColor ?? base.borderColor }
    : base;
  const text = textPropsOf(block);
  const asPath = useContext(StoryPage);
  if (!text) return <ShapeSvg asPath={asPath} props={props} w={block.w} h={block.h} innerShadow={block.shadow?.inner ? block.shadow : undefined} />;
  return (
    <ShapeWithWords block={block} props={props} asPath={asPath}>
      <TextRuntime {...all} block={asTextBlock(block, stateStyle?.textColor ? { ...text, color: stateStyle.textColor } : text)} />
    </ShapeWithWords>
  );
}
