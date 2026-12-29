import type { Block, Project, Quiz } from '../schema/types';

// Scoring helpers shared by the runtime and the Publish dialog.
//
// "Graded" blocks are the ones that have a single right/wrong outcome and
// report it through runtime.reportInteraction. Scenario is left out on
// purpose: it reports on reaching an ending, not on a correct answer.

export const GRADED_BLOCK_TYPES = [
  'multipleChoice', 'fillBlank', 'dragDrop', 'sequence', 'matching'
] as const;

export const DEFAULT_PASSING_SCORE = 80;

// The id a trigger-graded slide reports its answer under.
export const slideQuestionId = (slideId: string) => `q_${slideId}`;

function walk(blocks: Block[]): Block[] {
  return blocks.flatMap((b) =>
    b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]
  );
}

export function gradedBlockIds(project: Project, onlySlides?: Set<string>): string[] {
  const ids: string[] = [];
  for (const slide of project.slides) {
    if (onlySlides && !onlySlides.has(slide.id)) continue;
    for (const layer of slide.layers) {
      for (const b of walk(layer.blocks)) {
        // A survey question has no right answer and is not scored.
        if ((GRADED_BLOCK_TYPES as readonly string[]).includes(b.type) && !(b.props as { survey?: boolean }).survey) ids.push(b.id);
      }
    }
    // A slide graded by its own triggers counts as one question.
    // So does a slide with a freeform question (Slide.question).
    if (slide.question || slide.triggers.some((t) => t.enabled !== false && t.actions.some((a) => a.type === 'markCorrect' || a.type === 'markIncorrect'))) {
      ids.push(slideQuestionId(slide.id));
    }
  }
  return ids;
}

// A course with questions whose author has not said whether passing them
// completes it. Any other completion rule, or a score worked out from the
// answers or by a trigger, is an answer already.
export function asksAboutPass(project: Project): boolean {
  const c = project.completion;
  if (c?.passAsked || c?.autoScore || (c && c.mode !== 'allSlides')) return false;
  if (!gradedBlockIds(project).length) return false;
  return !project.slides.some((s) => s.triggers.some((t) => t.actions.some((a) => a.type === 'setScore')));
}
export function answerPass(project: Project, mustPass: boolean): void {
  const c = project.completion;
  project.completion = mustPass
    ? { ...c, mode: 'viewedAndPassed', autoScore: true, passingScore: c?.passingScore ?? 80, passAsked: true }
    : { ...c, mode: 'allSlides', passAsked: true };
}

// The quiz the course reports, when Publish names one that still exists.
export function reportedQuiz(project: Project): Quiz | undefined {
  const id = project.completion?.quizId;
  return id ? project.quizzes?.find((q) => q.id === id) : undefined;
}

// The slides a quiz scores: its own, or for a blended quiz the slides of
// every quiz it blends (and theirs, when one of those is blended too). A
// quiz that blends itself, directly or through another, is counted once.
export function quizSlideIds(project: Project, quiz: Quiz, seen = new Set<string>()): string[] {
  if (seen.has(quiz.id)) return [];
  seen.add(quiz.id);
  if (!isBlended(quiz)) return quiz.slideIds;
  const out = new Set<string>();
  for (const id of quiz.blend!) {
    const part = project.quizzes?.find((q) => q.id === id);
    if (part) for (const s of quizSlideIds(project, part, seen)) out.add(s);
  }
  return project.slides.filter((s) => out.has(s.id)).map((s) => s.id);
}

export const isBlended = (quiz: Quiz): boolean => Array.isArray(quiz.blend) && quiz.blend.length > 0;

// The quizzes a blended quiz is made of that still exist.
export function blendParts(project: Project, quiz: Quiz): Quiz[] {
  return (quiz.blend ?? []).map((id) => project.quizzes?.find((q) => q.id === id)).filter((q): q is Quiz => !!q && q.id !== quiz.id);
}

// A quiz's name as text references spell it: "Quiz 1" is %Quiz1.ScorePercent%.
export const quizRefName = (quiz: Quiz): string => quiz.name.replace(/[^A-Za-z0-9_]/g, '') || 'Quiz';

// The pass mark of one quiz: its own, or the course's.
export function quizPassingScore(project: Project, quiz: Quiz | undefined): number {
  const own = quiz?.passingScore;
  const n = typeof own === 'number' && isFinite(own) ? own : project.completion?.passingScore;
  return typeof n === 'number' && isFinite(n) ? Math.max(0, Math.min(100, n)) : DEFAULT_PASSING_SCORE;
}

// The score percent for points out of max, as Storyline's player works it
// out: rounded to a whole percent, or with exactScore cut (not rounded) to
// two decimals, Math.floor(100 * percent) / 100.
export function scorePercentOf(project: Project, points: number, max: number): number {
  const pct = max > 0 ? (points / max) * 100 : 0;
  return project.completion?.exactScore ? Math.floor(100 * pct) / 100 : Math.round(pct);
}

export function passingScoreOf(project: Project): number {
  const quiz = reportedQuiz(project);
  if (quiz) return quizPassingScore(project, quiz);
  const n = project.completion?.passingScore;
  return typeof n === 'number' && isFinite(n) ? Math.max(0, Math.min(100, n)) : DEFAULT_PASSING_SCORE;
}

// True when finishing the course depends on the score.
export function completionNeedsPass(project: Project): boolean {
  const m = project.completion?.mode;
  return m === 'passed' || m === 'viewedAndPassed';
}

// Score by choice (Storyline's "by choice" scoring): each choice carries its
// own points, which can be negative. The question is worth the most a
// learner can earn: the best single choice for pick one, every positive
// choice for pick many. It counts as right only when all of that is earned.
export interface ChoicePoints { earned: number; max: number; correct: boolean }
export function choicePoints(points: { id: string; points?: number }[], selected: string[], multiple: boolean): ChoicePoints {
  const val = (p?: number) => (typeof p === 'number' && Number.isFinite(p) ? p : 0);
  const max = multiple
    ? points.reduce((n, c) => n + Math.max(0, val(c.points)), 0)
    : Math.max(0, ...points.map((c) => val(c.points)));
  const earned = points.filter((c) => selected.includes(c.id)).reduce((n, c) => n + val(c.points), 0);
  return { earned, max, correct: max > 0 && earned >= max };
}
