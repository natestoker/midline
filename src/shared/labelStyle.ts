import type { CSSProperties } from 'react';
import type { LabelStyle } from '../schema/types';
import { fontStack } from './fonts';

// One text style for the label of a widget (slider, checklist title, tab
// buttons...). Every field is optional: absent means "keep the block's
// default", so existing courses look exactly as before.
export function labelStyleCss(s?: LabelStyle): CSSProperties {
  if (!s) return {};
  const css: CSSProperties = {};
  if (s.fontFamily) css.fontFamily = fontStack(s.fontFamily);
  if (s.fontSize) css.fontSize = s.fontSize;
  if (s.fontWeight) css.fontWeight = s.fontWeight;
  if (s.italic) css.fontStyle = 'italic';
  if (s.color) css.color = s.color;
  return css;
}
