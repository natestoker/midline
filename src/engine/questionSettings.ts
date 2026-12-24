// One change to the settings of many questions (Question settings in the File
// menu). A question is a quiz block, or a slide that asks with its own objects.
import type { Block, MultipleChoiceProps, Project, Slide } from '../schema/types';
import { addFeedbackLayers } from './feedbackLayers';
import { GRADED_BLOCK_TYPES, slideQuestionId } from './scoring';
import { QUESTION_KINDS } from './slideQuestion';

const BLOCK_KINDS: Record<string, string> = { multipleChoice: 'Multiple choice', matching: 'Matching', dragDrop: 'Drag and drop', sequence: 'Sequence', fillBlank: 'Fill in the blank' };

export type QuestionSetting = 'attempts' | 'points' | 'shuffle' | 'feedback';

export interface QuestionItem {
  id: string;
  slideId: string;
  blockId?: string;
  title: string; // the question's words, or the slide's name
  kind: string;
  can: Record<QuestionSetting, boolean>;
  attempts?: number;   // absent = the course setting, 0 = unlimited
  points: number;
  shuffle: boolean;
  feedback: boolean;
  noTryAgain: boolean; // a question of the slide's own with no Try again layer
}

// Only the settings that are here change.
export interface QuestionChange {
  attempts?: number | 'course';
  points?: number;
  shuffle?: boolean;
  feedback?: boolean;
  tryAgain?: boolean; // with more than one attempt, add a Try again layer where there is none
}

const walk = (blocks: Block[]): Block[] => blocks.flatMap((b) => (b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]));
const plain = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const coursePoints = (p: Project) => Math.max(0, p.completion?.pointsPerQuestion ?? 10);

export function questionsIn(project: Project): QuestionItem[] {
  const out: QuestionItem[] = [];
  for (const slide of project.slides) {
    if (slide.master) continue;
    for (const b of slide.layers.flatMap((l) => walk(l.blocks))) {
      if (!(GRADED_BLOCK_TYPES as readonly string[]).includes(b.type)) continue;
      const p = b.props as MultipleChoiceProps;
      out.push({
        id: b.id, slideId: slide.id, blockId: b.id, title: plain(p.question ?? '') || slide.name, kind: `${BLOCK_KINDS[b.type] ?? 'Question'}${p.survey ? ' (survey)' : ''}`,
        can: { attempts: !p.survey, points: false, shuffle: b.type === 'multipleChoice', feedback: false },
        attempts: p.maxAttempts, points: coursePoints(project), shuffle: b.type === 'multipleChoice' && !!p.shuffle, feedback: true, noTryAgain: false
      });
    }
    const q = slide.question;
    if (q) {
      out.push({
        id: slideQuestionId(slide.id), slideId: slide.id, title: slide.name, kind: QUESTION_KINDS.find((k) => k.value === q.kind)?.label ?? 'Question',
        can: { attempts: true, points: !q.scoreByChoice, shuffle: ['pickOne', 'pickMany', 'dragDrop'].includes(q.kind), feedback: true },
        attempts: q.maxAttempts, points: q.points ?? coursePoints(project), shuffle: !!q.shuffle, feedback: !q.noFeedback,
        noTryAgain: !slide.layers.some((l) => l.id === q.tryAgainLayerId)
      });
    } else if (slide.answerShuffle) {
      // Its own triggers do the grading, so only its answers can move.
      out.push({
        id: slideQuestionId(slide.id), slideId: slide.id, title: slide.name, kind: 'Graded by triggers',
        can: { attempts: false, points: false, shuffle: true, feedback: false },
        points: coursePoints(project), shuffle: slide.answerShuffle.on, feedback: true, noTryAgain: false
      });
    }
  }
  return out;
}

// Would the change give this question a Try again layer?
export function addsTryAgain(project: Project, q: QuestionItem, c: QuestionChange): boolean {
  if (!c.tryAgain || c.attempts === undefined || q.blockId || !q.can.attempts || !q.noTryAgain || !(c.feedback ?? q.feedback)) return false;
  return (c.attempts === 'course' ? project.completion?.maxAttempts ?? 0 : c.attempts) !== 1;
}

// The settings of this question that the change would alter.
export function changesTo(project: Project, q: QuestionItem, c: QuestionChange): QuestionSetting[] {
  const out: QuestionSetting[] = [];
  if (c.attempts !== undefined && q.can.attempts && ((c.attempts === 'course' ? undefined : c.attempts) !== q.attempts || addsTryAgain(project, q, c))) out.push('attempts');
  if (c.points !== undefined && q.can.points && c.points !== q.points) out.push('points');
  if (c.shuffle !== undefined && q.can.shuffle && c.shuffle !== q.shuffle) out.push('shuffle');
  if (c.feedback !== undefined && q.can.feedback && c.feedback !== q.feedback) out.push('feedback');
  return out;
}

// Makes the change on the questions named; returns how many it altered.
export function changeQuestions(project: Project, ids: Set<string>, c: QuestionChange): number {
  let n = 0;
  for (const item of questionsIn(project)) {
    if (!ids.has(item.id)) continue;
    const todo = changesTo(project, item, c);
    if (!todo.length) continue;
    n++;
    const slide = project.slides.find((s) => s.id === item.slideId)!;
    const tries = (to: { maxAttempts?: number }) => { if (c.attempts === 'course') delete to.maxAttempts; else to.maxAttempts = c.attempts; };
    if (item.blockId) {
      const p = slide.layers.flatMap((l) => walk(l.blocks)).find((b) => b.id === item.blockId)!.props as MultipleChoiceProps;
      if (todo.includes('attempts')) tries(p);
      if (todo.includes('shuffle')) { if (c.shuffle) p.shuffle = true; else delete p.shuffle; }
      continue;
    }
    const q = slide.question;
    if (!q) { if (slide.answerShuffle) slide.answerShuffle.on = !!c.shuffle; continue; }
    if (todo.includes('attempts')) tries(q);
    if (todo.includes('points')) { if (c.points === coursePoints(project)) delete q.points; else q.points = c.points; }
    if (todo.includes('shuffle')) { if (c.shuffle) q.shuffle = true; else delete q.shuffle; }
    if (todo.includes('feedback')) {
      if (c.feedback) { delete q.noFeedback; addFeedbackLayers(project, slide); } else q.noFeedback = true;
    }
    if (addsTryAgain(project, item, c)) addFeedbackLayers(project, slide, { tryAgain: true });
  }
  return n;
}

// A question's settings in a few words, for the list.
export function settingsLine(q: QuestionItem, courseTries: number): string {
  const n = q.attempts ?? courseTries;
  return [
    ...(q.can.attempts ? [`${n ? `${n} ${n === 1 ? 'attempt' : 'attempts'}` : 'unlimited attempts'}${q.attempts === undefined ? ' (course setting)' : ''}`] : []),
    ...(q.can.points ? [`${q.points} ${q.points === 1 ? 'point' : 'points'}`] : []),
    ...(q.shuffle ? ['shuffled'] : []),
    ...(q.feedback ? [] : ['no feedback'])
  ].join(', ');
}

// Slides that go together, to pick their questions in one go.
export function questionPools(project: Project): { id: string; label: string; slideIds: string[] }[] {
  const out: { id: string; label: string; slideIds: string[] }[] = [];
  if ((project.scenes?.length ?? 0) > 1) {
    // A slide without a scene is in the scene of the slide before it.
    let at = project.scenes![0].id;
    const by = new Map<string, string[]>();
    for (const s of project.slides as Slide[]) {
      if (s.master) continue;
      at = s.sceneId ?? at;
      by.set(at, [...(by.get(at) ?? []), s.id]);
    }
    for (const sc of project.scenes!) out.push({ id: `scene:${sc.id}`, label: `Scene: ${sc.name}`, slideIds: by.get(sc.id) ?? [] });
  }
  for (const b of project.banks ?? []) out.push({ id: `bank:${b.id}`, label: `Question bank: ${b.name}`, slideIds: b.slideIds });
  for (const q of project.quizzes ?? []) out.push({ id: `quiz:${q.id}`, label: `Quiz: ${q.name}`, slideIds: q.slideIds });
  return out;
}
