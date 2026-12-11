// Print results: a plain page with the score, the pass mark and each
// question's result, printed from a hidden frame so no popup is needed.
import type { Project, Quiz } from '../schema/types';
import type { QuestionResult } from '../engine/runtime';
import { passingScoreOf, quizPassingScore } from '../engine/scoring';
import { blockDisplayName } from '../shared/blockName';
import { fmt, playerLabels, isRtlPlayer } from './playerLabels';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));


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

export function resultsPrintHtml(project: Project, score: number | null, results: QuestionResult[], when = new Date(), quiz?: Quiz): string {
  const L = playerLabels(project.player);
  const words: Record<QuestionResult['result'], string> = { correct: L.correct, incorrect: L.incorrect, unanswered: L.notAnswered };
  const lang = project.player?.language || 'en';
  const title = esc(fmt(L.results, { title: quiz ? `${project.title || 'Course'}: ${quiz.name}` : project.title || 'Course' }));
  const pass = quiz ? quizPassingScore(project, quiz) : passingScoreOf(project);
  const passed = score !== null && score >= pass;
  const rows = results.map((q, i) => `<tr><td>${i + 1}</td><td>${esc(questionLabel(project, q))}</td><td class="${q.result}">${words[q.result]}${q.points ? ` (${esc(fmt(L.pointsOf, q.points))})` : ''}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="${esc(lang)}"${isRtlPlayer(project.player) ? ' dir="rtl"' : ''}><head><meta charset="utf-8"><title>${title}</title><style>
body{font:14px/1.5 system-ui,sans-serif;color:#1c211d;margin:32px}
h1{font-size:22px;margin:0 0 4px}p{margin:4px 0}
table{border-collapse:collapse;width:100%;margin-top:16px}
th,td{border-bottom:1px solid #ccd;padding:6px 8px;text-align:start;vertical-align:top}
.correct{color:#1b7f4b}.incorrect{color:#b42318}.unanswered{color:#5b6660}
</style></head><body>
<h1>${title}</h1>
<p>${when.toLocaleString()}</p>
<p><strong>${esc(fmt(L.score, { score: score === null ? L.notScored : `${score}%` }))}</strong> ${esc(fmt(L.passMark, { pass }))}${score === null ? '' : ` ${esc(passed ? L.passed : L.notPassed)}`}</p>
${results.length ? `<table><thead><tr><th>#</th><th>${esc(L.question)}</th><th>${esc(L.result)}</th></tr></thead><tbody>${rows}</tbody></table>` : `<p>${esc(L.noQuestions)}</p>`}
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
