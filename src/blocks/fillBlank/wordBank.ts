// Word bank: the words a learner picks from. The first accepted answer and
// the author's other words, blanks and repeats dropped.
import type { FillBlankProps } from '../../schema/types';

export function bankWords(props: FillBlankProps): string[] {
  const out: string[] = [];
  for (const w of [props.correctAnswers[0] ?? '', ...(props.wordBank ?? [])]) {
    const t = w.trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}
