import temml from 'temml';
import { setMathRenderer } from '../shared/mathHook';

// Editor only: LaTeX to MathML with Temml (MIT). The result is a span that
// keeps the LaTeX in data-latex for editing again, and the MathML itself,
// which carries the LaTeX as an annotation for assistive tech. Bad LaTeX
// shows as red source text rather than throwing.
const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function latexToHtml(latex: string, display: boolean): string {
  const mathml = temml.renderToString(latex, { displayMode: display, annotate: true, throwOnError: false });
  return `<span class="ml-math${display ? ' ml-math-display' : ''}" data-latex="${attr(latex)}"${display ? ' data-display="1"' : ''} contenteditable="false">${mathml}</span>`;
}

setMathRenderer(latexToHtml);
