import type { TextProps } from '../schema/types';
import type { Measure } from '../shared/slideDesigns';
import { textContentStyle } from '../blocks/text/Canvas';

// Measures words the way a text box draws them, off screen. Call done() when
// finished. Colors and fonts must be resolved already.
export function textMeasurer(): { measure: Measure; done: () => void } {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;contain:layout';
  const box = document.createElement('div');
  box.className = 'text-block';
  box.style.cssText = 'padding:0;height:auto;overflow:visible;display:block';
  const inner = document.createElement('div');
  inner.className = 'text-content';
  box.append(inner);
  host.append(box);
  document.body.append(host);
  const seen = new Map<string, number>();
  const measure: Measure = (html, props: TextProps, width) => {
    const key = `${width}|${props.fontSize}|${props.fontWeight}|${props.fontFamily}|${props.lineHeight}|${html}`;
    let h = seen.get(key);
    if (h === undefined) {
      const st = textContentStyle(props);
      box.style.width = `${width}px`;
      Object.assign(inner.style, { fontSize: `${props.fontSize}px`, fontWeight: String(st.fontWeight ?? ''), fontFamily: st.fontFamily ?? '', lineHeight: String(st.lineHeight), width: '100%' });
      if (inner.innerHTML !== html) inner.innerHTML = html;
      h = inner.offsetHeight;
      // A word too long for the box counts as not fitting.
      if (inner.scrollWidth > Math.ceil(width) + 1) h += 10000;
      seen.set(key, h);
    }
    return h;
  };
  return { measure, done: () => host.remove() };
}
