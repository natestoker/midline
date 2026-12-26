import type { Project, Slide } from '../schema/types';
import { createLayer, uid } from '../schema/factory';

// Adds a further draw after the last slide the bank has a hand in. It counts in
// the quiz that has the bank's own questions.
export function addRedraw(p: Project, bankId: string): void {
  const bank = p.banks?.find((b) => b.id === bankId);
  if (!bank) return;
  const at = p.slides.reduce((last, s, i) => (bank.slideIds.includes(s.id) || s.drawAgain?.bankId === bankId ? i : last), -1);
  if (at < 0) return;
  const { width, height } = p.slides[at];
  const slide: Slide = { id: uid('sld'), name: `Draw from ${bank.name}`, width, height, layers: [createLayer('Base layer', true)], triggers: [], drawAgain: { bankId, draw: bank.groups?.length ? 0 : bank.draw, shuffle: bank.shuffle } };
  p.slides.splice(at + 1, 0, slide);
  const quiz = p.quizzes?.find((q) => !q.blend && q.slideIds.some((id) => bank.slideIds.includes(id)));
  if (quiz) quiz.slideIds = p.slides.filter((s) => s.id === slide.id || quiz.slideIds.includes(s.id)).map((s) => s.id);
}
