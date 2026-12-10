// Print results: a plain page with the score, the pass mark and each
// question's result, printed from a hidden frame so no popup is needed.
import type { Project } from '../schema/types';
import type { QuestionResult } from '../engine/runtime';
import { passingScoreOf } from '../engine/scoring';
import { blockDisplayName } from '../shared/blockName';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

const RESULT_WORDS: Record<QuestionResult['result'], string> = { correct: 'Correct', incorrect: 'Incorrect', unanswered: 'Not answered' };

// The question's own wording when it has one, otherwise the slide's name.
export function questionLabel(project: Project, q: QuestionResult): string {
  const slide = project.slides.find((s) => s.id === q.slideId);
  const find = (blocks: import('../schema/types').Block[]): import('../schema/types').Block | undefined => {
    for (const b of blocks) {
      if (b.id === q.blockId) return b;
      if (b.type === 'group') { const f = find((b.props as { blocks: import('../schema/types').Block[] }).blocks); if (f) return f; }
    }
    return undefined;
  };
  const block = slide?.layers.map((l) => find(l.blocks)).find(Boolean);
  const words = (block?.props as { question?: string } | undefined)?.question?.trim();
  return words || (block ? blockDisplayName(block) : slide?.name || 'Question');
}

export function resultsPrintHtml(project: Project, score: number | null, results: QuestionResult[], when = new Date()): string {
  const pass = passingScoreOf(project);
  const passed = score !== null && score >= pass;
  const rows = results.map((q, i) => `<tr><td>${i + 1}</td><td>${esc(questionLabel(project, q))}</td><td class="${q.result}">${RESULT_WORDS[q.result]}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(project.title || 'Course')} results</title><style>
body{font:14px/1.5 system-ui,sans-serif;color:#1c211d;margin:32px}
h1{font-size:22px;margin:0 0 4px}p{margin:4px 0}
table{border-collapse:collapse;width:100%;margin-top:16px}
th,td{border-bottom:1px solid #ccd;padding:6px 8px;text-align:left;vertical-align:top}
.correct{color:#1b7f4b}.incorrect{color:#b42318}.unanswered{color:#5b6660}
</style></head><body>
<h1>${esc(project.title || 'Course')} results</h1>
<p>${when.toLocaleString()}</p>
<p><strong>Score: ${score === null ? 'not scored yet' : `${score}%`}</strong> (pass mark ${pass}%)${score === null ? '' : passed ? ' Passed.' : ' Not passed.'}</p>
${results.length ? `<table><thead><tr><th>#</th><th>Question</th><th>Result</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No questions.</p>'}
</body></html>`;
}

// Print the page from a hidden iframe, then take the frame away.
export function printHtml(html: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.title = 'Print results';
  frame.className = 'midline-print-frame';
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) { frame.remove(); return; }
  doc.open(); doc.write(html); doc.close();
  window.setTimeout(() => {
    try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } catch { /* printing blocked */ }
    window.setTimeout(() => frame.remove(), 1000);
  }, 50);
}
