import { randomRange, startValue } from '../shared/randomVariable';
import type { MultipleChoiceProps,
  Action, Block, BlockState, Condition, Project, QuestionBank, Quiz, Slide, SlideDragOptions, SlideQuestion, SwipeDir, Trigger, VariableValue
} from '../schema/types';
import { resolveMasters } from './masters';
import { expandDraws } from './redraws';
import { drawBank } from './banks';
import { shuffleAnswers, type Random } from './shuffleAnswers';
import { groupByScene, sceneGroups, sceneOf } from './scenes';
import { builtInDef } from './builtins';
import { mailtoHref } from './mailto';
import { SELF_TARGET } from '../schema/types';
import type { CompactResume, InteractionDetail, ResumeData, TrackingEvent } from '../tracking/adapter';
import { isCompact } from '../tracking/adapter';
import { idsForKeys, keyOf, keySizeFor, keysOf, layoutMark } from './resumeKeys';
import { blendParts, choicePoints, completionNeedsPass, gradedBlockIds, isBlended, passingScoreOf, quizPassingScore, quizRefName, quizSlideIds, reportedQuiz, scorePercentOf, slideQuestionId } from './scoring';
import { isAnswerKey, questionOf, questionTargets, sameKey, textMatches } from './slideQuestion';
import { textEntryVariableName } from '../schema/factory';
import { normalKey } from '../shared/keyCombo';
import type { SlideLink } from '../shared/links';
import { blockContains } from './hotspotShape';

// Trigger engine v1: deliberately thin per the brief.
// Events: onClick / onSlideLoad / onVariableChange.
// Conditions: variable equality (AND of all conditions).
// Actions: show/hide layer, show/hide block, go to slide, set variable.
// v2 additions: comparison operators, adjustVariable / completeCourse /
// setScore actions, semantic tracking events (the runtime does not know
// what SCORM is - adapters translate), completion model, resume state.
// Still no compound logic and no JS-execute. Depth guard stops loops.

const MAX_DEPTH = 25;
const NO_IDS: Set<string> = new Set();
// Storyline's names for a drag item's built-in states, lower case.
const DRAG_STATES = ['drag over', 'drop correct', 'drop incorrect'];
const TILE_GAP = 6;
function hashOf(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

// Blocks including group children (groups nest their blocks in props).
function walk(blocks: Block[]): Block[] {
  return blocks.flatMap((b) =>
    b.type === 'group' ? [b, ...walk((b.props as { blocks: Block[] }).blocks)] : [b]
  );
}

// One graded question and how the learner did, for review and print.
// A box on the slide (or on screen) for intersect checks.
export interface IntersectRect { x: number; y: number; w: number; h: number }

// One key per unordered pair, so A meets B and B meets A are the same event.
// The slide's visible area, watched by "enters the slide" triggers.
export const SLIDE_AREA_ID = '__slide_area__';
const SLIDE_AREA = SLIDE_AREA_ID;
function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export interface QuestionResult { blockId: string; slideId: string; result: 'correct' | 'incorrect' | 'unanswered'; points?: { earned: number; max: number } }

export interface RuntimeSnapshot {
  slideId: string;
  layerVisible: Record<string, boolean>;
  blockVisible: Record<string, boolean>; // absent = default (visible)
  variables: Record<string, VariableValue>; // by variable id
  // Where the learner dragged blocks to, as offsets from their slide
  // position. Absent = not moved.
  dragOffset?: Record<string, { x: number; y: number }>;
}

// The "Why?" log (Preview only). For each learner action, which triggers
// were looked at and what happened to each: ran, switched off, or held back
// by a condition (with the index of every condition that failed and the
// value it saw). Off unless enableWhy() is called, so published courses pay
// nothing for it.
export interface WhyStep {
  triggerId: string;
  // 'left': never looked at, because an earlier action in the same event
  // left the slide (or exited the course).
  result: 'ran' | 'off' | 'conditions' | 'left';
  failed?: { index: number; saw: VariableValue | BlockState | null }[];
}
export interface WhyEvent {
  id: number;
  what: 'click' | 'doubleClick' | 'rightClick' | 'swipe' | 'key' | 'submit' | 'next' | 'back' | 'drop' | 'intersect';
  targetId?: string;
  swipeDir?: SwipeDir;
  slideId: string;
  blockId?: string;
  key?: string;
  // Why nothing could run: the block is disabled, a layer above it takes
  // the clicks, or the object has no trigger for this.
  blocked?: { reason: 'disabled' | 'layer' | 'noTrigger'; layerId?: string };
  steps: WhyStep[];
}
const WHY_KEEP = 20;

export interface ResumeState {
  slideId: string;
  variables: Record<string, VariableValue>; // by variable NAME (stable across edits)
  viewedSlideIds: string[];
  score?: number;
  answers?: Record<string, boolean>;
  attempts?: Record<string, number>;
  // Points earned on questions scored by choice.
  points?: Record<string, number>;
  // Quiz clocks and which quizzes are finished, by quiz id.
  quizzes?: Record<string, { ms: number; done?: boolean; expired?: boolean; submitted?: boolean }>;
}

// One quiz's score as it stands.
export interface QuizScore { percent: number | null; points: number; max: number; pass: number; passed: boolean }
// A timed quiz's clock, for the player.
export interface QuizTimer { quizId: string; name: string; limitMs: number; elapsedMs: number; leftMs: number }
interface QuizClock { ms: number; since: number | null; done: boolean; expired: boolean }

// Open a Resources file in a new tab. Browsers refuse to navigate a tab to a
// data: URL, so a packed file goes through a blob URL first; files a browser
// can't show (zip, docx) download under their own name instead.
export function openResourceFile(url: string, title: string): void {
  if (!url.startsWith('data:')) { window.open(url, '_blank', 'noopener'); return; }
  try {
    const comma = url.indexOf(',');
    const meta = url.slice(5, comma);
    const mime = meta.split(';')[0] || 'application/octet-stream';
    const raw = meta.includes(';base64') ? atob(url.slice(comma + 1)) : decodeURIComponent(url.slice(comma + 1));
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const href = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const viewable = /^(application\/pdf|image\/|text\/|audio\/|video\/)/.test(mime);
    // No 'noopener' here: Chromium can't load a blob URL in a tab opened
    // that way (it stays blank), so cut the link by hand instead.
    if (viewable) { const w = window.open(href, '_blank'); if (w) w.opener = null; }
    else {
      const a = document.createElement('a');
      a.href = href; a.download = title || 'file';
      document.body.appendChild(a); a.click(); a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  } catch (err) {
    console.warn('[Midline] could not open file', err);
  }
}

export class Runtime {
  readonly project: Project;
  private snapshot: RuntimeSnapshot;
  private listeners = new Set<() => void>();
  private version = 0;
  private trackers = new Set<(e: TrackingEvent) => void>();
  // Events fired before any tracker subscribes (the constructor enters the
  // first slide, which can even complete a one-slide course) are buffered
  // and flushed to the first subscriber so nothing is lost.
  private pendingEvents: TrackingEvent[] = [];
  private viewedSlideIds = new Set<string>();
  // For the built-in elapsed-time variables: time banked per slide and per
  // scene on leaving, plus when the course started.
  private readonly startedAt = Date.now();
  private slideSpent: Record<string, number> = {};
  private sceneSpent: Record<string, number> = {};
  private lastCorrect = false;
  private captionsOn = true;
  private blockStates: Record<string, BlockState> = {};
  // Slide revisit (Storyline's "When revisiting"). What a slide looked like
  // when the learner left it, kept for this session only, so a slide set to
  // resume comes back the same way. Blocks keep their own learner state
  // (answers picked, items placed, shuffled order) in `kept`, which the
  // useKept hook reads and writes.
  private slideMemory: Record<string, { blockStates: Record<string, BlockState>; blockVisible: Record<string, boolean>; layerVisible: Record<string, boolean>; time: number; dragOffset?: Record<string, { x: number; y: number }> }> = {};
  private dragOverId: Record<string, string | null> = {};
  // Object pairs ("a|b") that overlap now, for intersect triggers.
  private touching = new Set<string>();
  // Where the player measures objects (on screen, motion paths included).
  // Without one, rects come from the slide model plus drag offsets.
  private rectSource: ((blockId: string) => IntersectRect | null) | null = null;
  private kept: Record<string, Record<string, unknown>> = {};
  // Freeform questions (Slide.question). Where each drag item sits on the
  // current slide, the answer last submitted per slide (so review and a
  // locked question can show it again), and a prompt for a Submit with no
  // answer given.
  private droppedOn: Record<string, string> = {};
  private questionAnswers: Record<string, { selected: string[]; dropped: Record<string, string>; offsets: Record<string, { x: number; y: number }>; point?: { x: number; y: number } | null }> = {};
  // A hotspot question: where the learner clicked (slide coordinates), or
  // null. A click outside every area is a miss.
  private hotspotPoint: { x: number; y: number } | null = null;
  private notice = '';
  private slideDrops: Record<string, Record<string, string>> = {};
  // Review results: the question slides to walk and where review started,
  // plus each answered question's learner state (what `kept` held), so a
  // slide shows the answer again even when it would normally start fresh.
  private review: { slides: string[]; from: string } | null = null;
  private answerKept: Record<string, Record<string, unknown>> = {};
  private resumedAt: number | null = null;
  private playerButtons = { next: true, back: true, submit: true };
  private playerButtonsHidden = { next: false, back: false, submit: false };
  private completed = false;
  private lastScore = 0;
  // True once any score has been recorded (0 is a legitimate score, so
  // lastScore alone can't say whether one exists).
  private scoreSet = false;
  // Latest result per graded block: a retry replaces the earlier answer.
  private answers: Record<string, boolean> = {};
  // Points earned on questions scored by choice, by question id.
  private earned: Record<string, number> = {};
  // Survey questions answered this session.
  private surveyAnswered = new Set<string>();
  private gradedIds: string[] | null = null;
  // Timed quizzes: time used so far, and when the clock last started.
  private quizClock: Record<string, QuizClock> = {};
  private quizSubmitted = new Set<string>();
  private quizIdCache: Record<string, string[]> = {};
  private timeUpQuiz: string | null = null;
  private attempts: Record<string, number> = {};
  private slideEnteredAt = Date.now();
  // The slides a learner steps through, in order: question banks drawn and
  // shuffled, lightbox slides left out. Everything that counts or moves
  // through slides (Next/Back, menu, progress, completion, score) uses this.
  private lightboxId: string | null = null;
  private order: string[] = [];
  private bankDraw: string[][] = [];

  // Storyline-style built-in references, readable from text as %Name%
  // (alongside project variables by their names). Kept as a method so text
  // re-renders pick up live values on every runtime change.
  resolveReference(name: string): string | null {
    const slide = this.currentSlide();
    const idx = this.slidePosition(slide.id);
    switch (name) {
      case 'CurrentSlide':
      case 'SlideNumber': return String(idx + 1);
      case 'TotalSlides': return String(this.order.length);
      case 'SlideName': return slide.name;
      case 'CourseName':
      case 'ProjectName': return this.project.title;
      case 'ProgressPercent': return String(Math.round(((idx + 1) / Math.max(1, this.order.length)) * 100));
      case 'ViewedSlides': return String(this.viewedSlideIds.size);
      case 'Score':
      case 'ScorePercent': return String(this.lastScore);
      case 'PassPercent':
      case 'PassScore': return String(passingScoreOf(this.project));
      // Points: each correct graded question is worth the same amount.
      case 'ScorePoints': return String(this.points().score);
      case 'MaxPoints': return String(this.points().max);
      case 'PassPoints': return String(this.points().pass);
      case 'Date': return new Date().toLocaleDateString();
      case 'Time': return new Date().toLocaleTimeString();
      case 'RandomNumber': return String(1 + Math.floor(Math.random() * 100));
      default: {
        if (builtInDef(name)) return String(this.builtInValue(name));
        // One quiz's numbers: %Quiz1.ScorePercent% and so on.
        const dot = name.indexOf('.');
        const quiz = dot > 0 ? this.project.quizzes?.find((q) => quizRefName(q) === name.slice(0, dot)) : undefined;
        if (quiz) {
          const sc = this.quizScore(quiz.id)!;
          switch (name.slice(dot + 1)) {
            case 'ScorePercent': return String(sc.percent ?? 0);
            case 'PassPercent': return String(quizPassingScore(this.project, quiz));
            case 'ScorePoints': return String(sc.points);
            case 'PassPoints': return String(sc.pass);
            case 'MaxPoints': return String(sc.max);
            default: return null;
          }
        }
        const v = this.project.variables.find((vr) => vr.name === name);
        if (!v) return null;
        return String(this.snapshot.variables[v.id] ?? v.defaultValue);
      }
    }
  }

  // Storyline built-in variables (see builtins.ts). Progress counts viewed
  // slides, like Storyline, not the position in the course.
  builtInValue(name: string): VariableValue {
    const slide = this.currentSlide();
    const order = this.order;
    const viewed = order.filter((id) => this.viewedSlideIds.has(id));
    const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
    const groups = groupByScene(this.project, order, (id) => id);
    const here = groups.find((g) => g.items.includes(slide.id)) ?? { scene: null, items: order };
    const sceneIds = [...new Set(groups.map((g) => g.scene?.id ?? ''))];
    const sceneSlides = groups.filter((g) => g.scene === here.scene).flatMap((g) => g.items);
    const now = Date.now();
    const sceneKey = here.scene?.id ?? '';
    switch (name) {
      case 'Project.Progress': case 'Menu.Progress': return pct(viewed.length, order.length);
      case 'Project.SlidesViewed': case 'Menu.SlidesViewed': return viewed.length;
      case 'Project.TotalSlides': case 'Menu.TotalSlides': return order.length;
      case 'Project.SlideNumber': case 'Menu.SlideNumber': return Math.max(0, this.slidePosition(slide.id)) + 1;
      case 'Project.SlideTitle': case 'Menu.SlideTitle': return slide.name;
      case 'Project.SceneNumber': return sceneIds.indexOf(sceneKey) + 1;
      case 'Project.TotalScenes': return sceneIds.length;
      case 'Project.ScenesViewed': return new Set(groups.filter((g) => g.items.some((id) => this.viewedSlideIds.has(id))).map((g) => g.scene?.id ?? '')).size;
      case 'Project.ElapsedTime': return now - this.startedAt;
      case 'Scene.Progress': return pct(sceneSlides.filter((id) => this.viewedSlideIds.has(id)).length, sceneSlides.length);
      case 'Scene.SlidesViewed': return sceneSlides.filter((id) => this.viewedSlideIds.has(id)).length;
      case 'Scene.TotalSlides': return sceneSlides.length;
      case 'Scene.SlideNumber': return sceneSlides.indexOf(slide.id) + 1;
      case 'Scene.ElapsedTime': return (this.sceneSpent[sceneKey] ?? 0) + (now - this.slideEnteredAt);
      case 'Slide.ElapsedTime': return (this.slideSpent[slide.id] ?? 0) + (now - this.slideEnteredAt);
      case 'Question.Correct': return this.lastCorrect;
      case 'Player.DisplayCaptions': return this.captionsOn;
      default: return 0;
    }
  }

  // The player tells the runtime when the learner turns captions on or off.
  setCaptionsOn(on: boolean): void { this.captionsOn = on; }

  // Bank the time spent on the slide being left (or restarted).
  private bankTime(): void {
    const id = this.snapshot?.slideId;
    if (!id) return;
    const spent = Math.max(0, Date.now() - this.slideEnteredAt);
    this.slideSpent[id] = (this.slideSpent[id] ?? 0) + spent;
    const sc = sceneOf(this.project, id)?.id ?? '';
    this.sceneSpent[sc] = (this.sceneSpent[sc] ?? 0) + spent;
  }

  private points(): { score: number; max: number; pass: number } {
    const ids = this.scoredIds();
    const max = ids.reduce((n, id) => n + this.maxPointsFor(id), 0);
    const score = Math.max(0, ids.reduce((n, id) => n + this.earnedFor(id), 0));
    return { score, max, pass: Math.round((max * passingScoreOf(this.project)) / 100) };
  }

  // The questions the course score counts: the reported quiz's, or all.
  private scoredIds(): string[] {
    const quiz = reportedQuiz(this.project);
    if (quiz) return this.quizQuestionIds(quiz);
    if (!this.gradedIds) this.gradedIds = gradedBlockIds(this.project, new Set(this.order));
    return this.gradedIds;
  }

  // ---- quizzes (Project.quizzes) ----

  quizById(id: string | undefined): Quiz | undefined {
    return id ? this.project.quizzes?.find((q) => q.id === id) : undefined;
  }

  // A quiz's graded questions, on the slides this learner gets.
  private quizQuestionIds(quiz: Quiz): string[] {
    return (this.quizIdCache[quiz.id] ??= gradedBlockIds(this.project, new Set(quizSlideIds(this.project, quiz).filter((id) => this.order.includes(id)))));
  }

  // True when the course score counts a quiz's questions: no quiz is
  // reported, it is the reported quiz, or the reported quiz blends it.
  private reportedCounts(quiz: Quiz): boolean {
    const reported = reportedQuiz(this.project);
    if (!reported || reported.id === quiz.id) return true;
    const mine = new Set(quizSlideIds(this.project, reported));
    return quizSlideIds(this.project, quiz).some((id) => mine.has(id));
  }

  // One quiz's score. percent is null until one of its questions has an
  // answer or the quiz is finished (submitted, or out of time).
  quizScore(quizId: string): QuizScore | null {
    const quiz = this.quizById(quizId);
    if (!quiz) return null;
    const ids = this.quizQuestionIds(quiz);
    const max = ids.reduce((n, id) => n + this.maxPointsFor(id), 0);
    const points = Math.max(0, ids.reduce((n, id) => n + this.earnedFor(id), 0));
    const passMark = quizPassingScore(this.project, quiz);
    const parts = blendParts(this.project, quiz);
    const started = this.quizSubmitted.has(quiz.id) || ids.some((id) => id in this.answers)
      || (parts.length > 0 && parts.every((q) => this.quizSubmitted.has(q.id)));
    const percent = started && max > 0 ? scorePercentOf(this.project, points, max) : null;
    return { percent, points, max, pass: Math.round((max * passMark) / 100), passed: percent !== null && percent >= passMark };
  }

  // The score a results card, a condition or a text reference reads: one
  // quiz's, or the course's.
  scoreOf(quizId?: string): number | null {
    return this.quizById(quizId) ? this.quizScore(quizId!)!.percent : this.getScore();
  }

  passMarkOf(quizId?: string): number {
    const quiz = this.quizById(quizId);
    return quiz ? quizPassingScore(this.project, quiz) : passingScoreOf(this.project);
  }

  // The clock of the timed quiz in play: the one this slide belongs to, or
  // any other still running. Null when none is.
  quizTimer(now = Date.now()): QuizTimer | null {
    const running = (this.project.quizzes ?? []).filter((q) => this.quizClock[q.id]?.since != null && (q.timeLimit ?? 0) > 0);
    const quiz = running.find((q) => q.slideIds.includes(this.snapshot.slideId)) ?? running[0];
    if (!quiz) return null;
    const c = this.quizClock[quiz.id];
    const limitMs = quiz.timeLimit! * 1000;
    const elapsedMs = Math.min(limitMs, c.ms + Math.max(0, now - c.since!));
    return { quizId: quiz.id, name: quiz.name, limitMs, elapsedMs, leftMs: limitMs - elapsedMs };
  }

  hasTimedQuiz(): boolean {
    return (this.project.quizzes ?? []).some((q) => (q.timeLimit ?? 0) > 0 && !isBlended(q));
  }

  // The quiz that just ran out of time, until the learner moves on.
  timeUp(): Quiz | undefined {
    return this.quizById(this.timeUpQuiz ?? undefined);
  }

  quizExpired(quizId: string): boolean {
    return Boolean(this.quizClock[quizId]?.expired);
  }

  // Called by the player a few times a second: ends any quiz whose time is
  // up. Its questions lock, what was not answered counts as wrong, the
  // score is worked out and the learner goes to the quiz's result slide.
  tickQuizTimers(now = Date.now()): void {
    for (const quiz of this.project.quizzes ?? []) {
      const c = this.quizClock[quiz.id];
      const limit = (quiz.timeLimit ?? 0) * 1000;
      if (!c || c.since == null || limit <= 0 || c.ms + (now - c.since) < limit) continue;
      this.quizClock[quiz.id] = { ms: limit, since: null, done: true, expired: true };
      this.quizSubmitted.add(quiz.id);
      this.timeUpQuiz = quiz.id;
      if (this.reportedCounts(quiz)) this.recomputeAutoScore();
      const to = quiz.resultSlideId;
      if (to && to !== this.snapshot.slideId && this.project.slides.some((s) => s.id === to)) {
        this.review = null;
        this.enterSlide(to);
        this.timeUpQuiz = quiz.id;
      }
      this.emit();
    }
  }

  private stopQuizClock(quizId: string, now = Date.now()): void {
    const c = this.quizClock[quizId];
    if (!c || c.done) return;
    this.quizClock[quizId] = { ms: c.ms + (c.since != null ? Math.max(0, now - c.since) : 0), since: null, done: true, expired: false };
  }

  // Coming onto a slide: a timed quiz starts with the first of its slides
  // and stops at its result slide.
  private quizClocksOnEnter(slideId: string): void {
    for (const quiz of this.project.quizzes ?? []) {
      if (quiz.resultSlideId === slideId) { this.stopQuizClock(quiz.id); continue; }
      if (!((quiz.timeLimit ?? 0) > 0) || isBlended(quiz) || this.review || this.quizClock[quiz.id] || this.quizSubmitted.has(quiz.id)) continue;
      if (quiz.slideIds.includes(slideId)) this.quizClock[quiz.id] = { ms: 0, since: Date.now(), done: false, expired: false };
    }
  }

  // True for a question in a quiz that ran out of time.
  private inExpiredQuiz(blockId: string): boolean {
    for (const quiz of this.project.quizzes ?? []) {
      if (this.quizClock[quiz.id]?.expired && this.quizQuestionIds(quiz).includes(blockId)) return true;
    }
    return false;
  }

  // The choices of a question scored by choice, with their points, or null
  // when the question is scored right or wrong.
  choiceScoring(id: string): { choices: { id: string; points?: number }[]; multiple: boolean } | null {
    if (id.startsWith('q_')) {
      const q = this.project.slides.find((s) => slideQuestionId(s.id) === id)?.question;
      if (!q?.scoreByChoice || !['pickOne', 'pickMany', 'hotspot'].includes(q.kind)) return null;
      return { choices: q.choices.map((c) => ({ id: c.blockId, points: c.points })), multiple: q.kind === 'pickMany' };
    }
    const b = this.findBlock(id);
    if (b?.type !== 'multipleChoice') return null;
    const p = b.props as MultipleChoiceProps;
    if (!p.scoreByChoice) return null;
    return { choices: p.choices.map((c) => ({ id: c.id, points: p.choicePoints?.[c.id] })), multiple: p.allowMultiple };
  }

  // What one question is worth: its best possible points when scored by
  // choice, otherwise the course's points per question.
  maxPointsFor(id: string): number {
    const cs = this.choiceScoring(id);
    if (cs) return choicePoints(cs.choices, [], cs.multiple).max;
    if (id.startsWith('q_')) {
      const own = this.project.slides.find((s) => slideQuestionId(s.id) === id)?.question?.points;
      if (own !== undefined) return Math.max(0, own);
    }
    return Math.max(0, this.project.completion?.pointsPerQuestion ?? 10);
  }

  // Points the learner holds on one question now.
  earnedFor(id: string): number {
    if (id in this.earned) return this.earned[id];
    return this.answers[id] ? this.maxPointsFor(id) : 0;
  }

  // Replace %Reference% tokens in author text with live values. Unknown
  // names pass through untouched so stray percent signs stay harmless.
  substituteReferences(html: string): string {
    if (!html.includes('%')) return html;
    return html.replace(/%([A-Za-z_][\w.]*)%/g, (m, name: string) => this.resolveReference(name) ?? m);
  }

  // What each variable started this launch with (a random one draws its own).
  private starts: Record<string, VariableValue> = {};

  // `random` shuffles answers; the same one shuffles them the same way when
  // the learner changes language.
  constructor(authored: Project, random?: Random) {
    // Masters are folded into their slides first (a no-op without masters),
    // and further draws from a question bank are written out.
    const project = shuffleAnswers(expandDraws(resolveMasters(authored)), random);
    this.project = project;
    const variables: Record<string, VariableValue> = {};
    for (const v of project.variables) variables[v.id] = this.starts[v.id] = startValue(v, random);
    this.rebuildOrder();
    const first = this.order[0] ?? project.slides[0].id;
    this.snapshot = {
      slideId: first,
      layerVisible: {},
      blockVisible: {},
      variables
    };
    this.enterSlide(first, 0);
  }

  // Lightbox slides ------------------------------------------------------------

  // Triggers that can fire right now: the slide's own, plus those of an open
  // lightbox slide.
  // Why? log ---------------------------------------------------------------
  // Bumped whenever the learner leaves the slide (a jump to another slide,
  // or exit). Running triggers compare it to the value they started with:
  // once the slide has been left, the rest of the event is dropped, the way
  // Storyline (and CourseCraft's runtime spec) work. Restarting the same
  // slide does not bump it, so actions after "Restart slide" still run.
  private leaveEpoch = 0;

  private whyOn = false;
  private whyLog: WhyEvent[] = [];
  private whyNow: WhyEvent | null = null;
  private whySeq = 0;

  enableWhy(): void { this.whyOn = true; }
  getWhy(): WhyEvent[] { return this.whyLog; }
  clearWhy(): void { this.whyLog = []; this.emit(); }

  // Start an event; steps recorded until whyEnd() belong to it. Nested
  // triggers (a layer's "when shown", a variable's "when changed") land in
  // the same event, so the panel shows the whole chain.
  private whyBegin(what: WhyEvent['what'], extra: Partial<WhyEvent> = {}): void {
    if (!this.whyOn || this.whyNow) return;
    this.whyNow = { id: ++this.whySeq, what, slideId: this.snapshot.slideId, steps: [], ...extra };
  }
  private whyEnd(): void {
    const e = this.whyNow;
    if (!e) return;
    this.whyNow = null;
    this.whyLog = [e, ...this.whyLog].slice(0, WHY_KEEP);
  }
  // The Player reports clicks that never reach a trigger: on a disabled
  // block, or on one under a layer that blocks the slide.
  noteBlockedClick(blockId: string, reason: 'disabled' | 'layer', layerId?: string): void {
    if (!this.whyOn) return;
    this.whyBegin('click', { blockId, blocked: { reason, layerId } });
    this.whyEnd();
    this.emit();
  }
  private whyStep(t: Trigger): void {
    const e = this.whyNow;
    if (!e) return;
    if (t.enabled === false) { e.steps.push({ triggerId: t.id, result: 'off' }); return; }
    if (this.conditionsPass(t.conditions, t.conditionLogic ?? 'and')) { e.steps.push({ triggerId: t.id, result: 'ran' }); return; }
    const failed = t.conditions.map((c, index) => ({ c, index })).filter(({ c }) => !this.conditionsPass([c])).map(({ c, index }) => ({
      index,
      saw: c.blockId ? this.getBlockState(c.blockId) : c.score ? (this.scoreOf(c.quizId) ?? 0) : (this.snapshot.variables[c.variableId] ?? null)
    }));
    e.steps.push({ triggerId: t.id, result: 'conditions', failed });
  }

  private liveTriggers(): Trigger[] {
    const lb = this.getLightbox();
    return lb ? [...this.currentSlide().triggers, ...lb.triggers] : this.currentSlide().triggers;
  }

  getLightbox(): Slide | null {
    return this.lightboxId ? this.project.slides.find((s) => s.id === this.lightboxId) ?? null : null;
  }

  // Shows a lightbox slide over the current one. Its layers and blocks start
  // from their authored state each time it opens.
  openLightbox(slideId: string, depth = 0): void {
    const lb = this.project.slides.find((s) => s.id === slideId);
    if (!lb || !lb.lightbox) return;
    const layerVisible = { ...this.snapshot.layerVisible };
    for (const layer of lb.layers) {
      layerVisible[layer.id] = layer.visibleByDefault;
      for (const b of walk(layer.blocks)) {
        if (b.initialState && b.initialState !== 'normal') this.blockStates[b.id] = b.initialState;
        else delete this.blockStates[b.id];
      }
    }
    const blockVisible = { ...this.snapshot.blockVisible };
    for (const layer of lb.layers) for (const b of walk(layer.blocks)) delete blockVisible[b.id];
    this.snapshot = { ...this.snapshot, layerVisible, blockVisible };
    this.lightboxId = slideId;
    this.runTriggers(lb.triggers.filter((t) => t.event === 'onSlideLoad'), depth);
    this.emit();
  }

  closeLightbox(): void {
    if (!this.lightboxId) return;
    this.lightboxId = null;
    this.emit();
  }

  // Slide order and question banks ---------------------------------------------

  // Works out the order learners see. With no draw given, each bank draws at
  // random; a saved draw (from resume) is reused exactly. Bank members keep to
  // the positions the bank's slides occupy in the course: the drawn slides fill
  // the first of those positions, in order or shuffled, and the rest drop out.
  private rebuildOrder(saved?: (string[] | undefined)[]): void {
    const project = this.project;
    const exists = new Set(project.slides.map((s) => s.id));
    const lightboxes = new Set(project.slides.filter((s) => s.lightbox).map((s) => s.id));
    const slots: (string | null)[] = project.slides.filter((s) => !s.lightbox).map((s) => s.id);
    const claimed = new Set<string>();
    const draws: string[][] = [];
    (project.banks ?? []).forEach((bank, bi) => {
      const members = bank.slideIds.filter((id) => exists.has(id) && !lightboxes.has(id) && !claimed.has(id));
      members.forEach((id) => claimed.add(id));
      let chosen: string[];
      const before = saved?.[bi];
      if (before && before.every((id) => members.includes(id))) {
        chosen = before;
      } else {
        chosen = drawBank(bank, members);
      }
      draws.push(chosen);
      const positions = members.map((id) => slots.indexOf(id)).filter((p) => p >= 0).sort((a, b) => a - b);
      positions.forEach((p, k) => { slots[p] = chosen[k] ?? null; });
    });
    this.order = slots.filter((id): id is string => id !== null);
    if (!this.order.length) this.order = [project.slides[0].id];
    this.bankDraw = draws;
    this.gradedIds = null;
    this.quizIdCache = {};
  }

  // Where a jump to a slide lands. A jump from outside a question bank to its
  // first question, or to one this learner did not get, starts the questions
  // the learner did get (Storyline jumps to the draw).
  private jumpTarget(slideId: string): string {
    const bi = (this.project.banks ?? []).findIndex((b) => b.slideIds.includes(slideId));
    const drawn = this.bankDraw[bi];
    if (!drawn?.length) return slideId;
    const members = new Set(this.project.banks![bi].slideIds);
    const first = this.project.slides.find((s) => members.has(s.id))?.id;
    return !drawn.includes(slideId) || (slideId === first && !members.has(this.snapshot.slideId)) ? drawn[0] : slideId;
  }

  // Slides in the order a learner sees them.
  effectiveSlides(): Slide[] {
    const byId = new Map(this.project.slides.map((s) => [s.id, s]));
    return this.order.map((id) => byId.get(id)!).filter(Boolean);
  }

  // Position (0-based) of a slide in the learner's order; -1 when it isn't in it
  // (a slide left out of a bank draw, or a lightbox).
  slidePosition(slideId: string): number {
    return this.order.indexOf(slideId);
  }

  // The slide before or after one, in the learner's order. For a slide that is
  // not in the order, the nearest one by position in the course.
  neighborSlideId(slideId: string, delta: 1 | -1): string | null {
    if (this.review) {
      // Review walks the question slides; Next after the last goes back to
      // where review started.
      const i = this.review.slides.indexOf(slideId);
      if (i >= 0) return this.review.slides[i + delta] ?? (delta === 1 ? this.review.from : null);
    }
    const at = this.order.indexOf(slideId);
    if (at >= 0) return this.order[at + delta] ?? null;
    const pos = (id: string) => this.project.slides.findIndex((s) => s.id === id);
    const here = pos(slideId);
    const ids = delta === 1 ? this.order.filter((id) => pos(id) > here) : this.order.filter((id) => pos(id) < here).reverse();
    return ids[0] ?? null;
  }

  // Tracking ------------------------------------------------------------------
  // Adapters subscribe here. Events are semantic; the engine never speaks
  // SCORM, xAPI, or postMessage itself.

  onTrack = (fn: (e: TrackingEvent) => void): (() => void) => {
    this.trackers.add(fn);
    if (this.pendingEvents.length) {
      const buffered = this.pendingEvents;
      this.pendingEvents = [];
      for (const e of buffered) {
        try { fn(e); } catch (err) { console.warn('Midline tracking listener failed', err); }
      }
    }
    return () => this.trackers.delete(fn);
  };

  private track(e: TrackingEvent): void {
    if (this.trackers.size === 0) {
      this.pendingEvents.push(e);
      return;
    }
    this.trackers.forEach((fn) => {
      try { fn(e); } catch (err) { console.warn('Midline tracking listener failed', err); }
    });
  }

  reportInteraction(blockId: string, response: string, correct: boolean, detail?: InteractionDetail, points?: number): void {
    // No attempts left (say, after leaving the slide and coming back): the
    // answer doesn't count. The question blocks also stop offering Submit.
    if (this.attemptsExhausted(blockId)) return;
    const attempt = (this.attempts[blockId] = (this.attempts[blockId] ?? 0) + 1);
    this.lastCorrect = correct;
    this.track({
      type: 'interaction',
      blockId,
      response,
      correct,
      attempt,
      latencyMs: Math.max(0, Date.now() - this.slideEnteredAt),
      ...(detail ? { detail } : {})
    });
    // Question blocks read attemptsExhausted on render, so tell them.
    this.answers[blockId] = correct;
    if (typeof points === 'number') this.earned[blockId] = points; else delete this.earned[blockId];
    this.emit();
    // A question outside the quiz the course reports leaves its score alone.
    if (this.project.completion?.autoScore && (!reportedQuiz(this.project) || this.scoredIds().includes(blockId))) this.recomputeAutoScore();
  }

  // A survey answer: sent to the LMS as a neutral interaction. Not scored,
  // never locked, and it counts no attempts.
  reportSurvey(id: string, response: string, detail?: InteractionDetail): void {
    this.surveyAnswered.add(id);
    this.track({
      type: 'interaction',
      blockId: id,
      response,
      correct: false,
      neutral: true,
      attempt: 1,
      latencyMs: Math.max(0, Date.now() - this.slideEnteredAt),
      ...(detail ? { detail } : {})
    });
    this.emit();
  }

  surveyDone(id: string): boolean {
    return this.surveyAnswered.has(id);
  }

  // How many slides the learner has seen. The player uses this to decide
  // whether late-arriving resume data is still safe to apply.
  viewedCount(): number {
    return this.viewedSlideIds.size;
  }

  // Attempt limit from Publish > Max attempts. 0 / absent = unlimited.
  maxAttempts(): number {
    const n = this.project.completion?.maxAttempts;
    return typeof n === 'number' && n > 0 ? Math.floor(n) : 0;
  }

  // Attempts allowed for one question: its own maxAttempts when set
  // (0 = unlimited), otherwise the course setting.
  maxAttemptsFor(blockId: string): number {
    if (blockId.startsWith('q_')) {
      const q = this.project.slides.find((s) => slideQuestionId(s.id) === blockId)?.question;
      if (typeof q?.maxAttempts === 'number' && q.maxAttempts >= 0) return Math.floor(q.maxAttempts);
      return this.maxAttempts();
    }
    const own = (this.findBlock(blockId)?.props as { maxAttempts?: number } | undefined)?.maxAttempts;
    if (typeof own === 'number' && own >= 0) return Math.floor(own);
    return this.maxAttempts();
  }

  // True once a question has been answered as many times as allowed.
  attemptsExhausted(blockId: string): boolean {
    // In review every question is read only and shows its right answer.
    if (this.reviewInfo()) return true;
    if (this.inExpiredQuiz(blockId)) return true;
    const max = this.maxAttemptsFor(blockId);
    return max > 0 && (this.attempts[blockId] ?? 0) >= max;
  }

  // Score = percent of graded questions whose latest answer is correct.
  // Unanswered questions count against the learner, so the score climbs as
  // they work through the course rather than starting at 100.
  // Submit results: score the quiz now from the latest answers, whether or
  // not the course scores as the learner goes.
  submitResults(quizId?: string): void {
    const quiz = this.quizById(quizId);
    if (quiz) {
      // One quiz: it is finished and its clock stops. A blended quiz
      // finishes the quizzes it is made of too. The course score follows
      // only when the course counts these questions.
      for (const q of [quiz, ...blendParts(this.project, quiz)]) {
        this.quizSubmitted.add(q.id);
        this.stopQuizClock(q.id);
      }
      if (this.reportedCounts(quiz)) this.recomputeAutoScore();
      this.emit();
      return;
    }
    const reported = reportedQuiz(this.project);
    if (reported) for (const q of [reported, ...blendParts(this.project, reported)]) { this.quizSubmitted.add(q.id); this.stopQuizClock(q.id); }
    this.recomputeAutoScore();
  }

  // The learner's result on each graded question, in the learner's slide
  // order, for review and print. Slides a bank draw left out are not listed.
  questionResults(quizId?: string): QuestionResult[] {
    const quiz = this.quizById(quizId);
    const ids = new Set(quiz ? this.quizQuestionIds(quiz) : gradedBlockIds(this.project, new Set(this.order)));
    const out: QuestionResult[] = [];
    for (const slideId of this.order) {
      const slide = this.project.slides.find((s) => s.id === slideId);
      if (!slide) continue;
      const here = [...slide.layers.flatMap((l) => walk(l.blocks)).map((b) => b.id), slideQuestionId(slide.id)].filter((id) => ids.has(id));
      for (const blockId of here) {
        const result = blockId in this.answers ? (this.answers[blockId] ? 'correct' : 'incorrect') : 'unanswered';
        out.push(this.choiceScoring(blockId) ? { blockId, slideId, result, points: { earned: this.earnedFor(blockId), max: this.maxPointsFor(blockId) } } : { blockId, slideId, result });
      }
    }
    return out;
  }

  // Review results: walk the question slides read only, then come back.
  startReview(depth = 0, quizId?: string): void {
    const slides = [...new Set(this.questionResults(quizId).map((q) => q.slideId))];
    if (!slides.length) return;
    // Hold on to every answered question's learner state, the slide being
    // left included, so the questions show their answers.
    for (const id of Object.keys(this.answers)) if (this.kept[id]) this.answerKept[id] = this.kept[id];
    this.review = { slides, from: this.snapshot.slideId };
    this.enterSlide(slides[0], depth);
  }

  // Where review is: this slide's place in the walk and its questions'
  // results, or null when not reviewing this slide.
  reviewInfo(): { index: number; total: number; results: QuestionResult[] } | null {
    if (!this.review) return null;
    const slideId = this.snapshot.slideId;
    const index = this.review.slides.indexOf(slideId);
    if (index < 0) return null;
    return { index, total: this.review.slides.length, results: this.questionResults().filter((q) => q.slideId === slideId) };
  }

  private recomputeAutoScore(): void {
    if (this.scoredIds().length === 0) return;
    // Points earned over points possible. With no questions scored by choice
    // every question is worth the same, so this is the share answered right.
    const { score, max } = this.points();
    if (max <= 0) return;
    this.applyScore(scorePercentOf(this.project, score, max));
    this.emit();
  }

  private applyScore(raw: number): void {
    const score = Math.max(0, Math.min(100, raw));
    this.lastScore = score;
    this.scoreSet = true;
    this.track({
      type: 'scored',
      score,
      passed: score >= passingScoreOf(this.project),
      gated: completionNeedsPass(this.project)
    });
    this.checkCompletion();
  }

  // Applies the course's completion rule. Safe to call repeatedly.
  private checkCompletion(): void {
    if (this.completed) return;
    const mode = this.project.completion?.mode ?? 'allSlides';
    const allViewed = this.order.every((id) => this.viewedSlideIds.has(id));
    const passed = this.scoreSet && this.lastScore >= passingScoreOf(this.project);
    if (mode === 'allSlides' && allViewed) this.completeCourse();
    else if (mode === 'slideCount' && this.order.filter((id) => this.viewedSlideIds.has(id)).length >= Math.max(1, Math.min(this.order.length, this.project.completion?.slidesToView ?? this.order.length))) this.completeCourse();
    else if (mode === 'passed' && passed) this.completeCourse();
    else if (mode === 'viewedAndPassed' && allViewed && passed) this.completeCourse();
  }

  completeCourse(): void {
    if (this.completed) return;
    this.completed = true;
    const gated = completionNeedsPass(this.project);
    this.track(gated
      ? { type: 'completed', passed: this.scoreSet && this.lastScore >= passingScoreOf(this.project) }
      : { type: 'completed' });
  }

  getScore(): number | null {
    return this.scoreSet ? this.lastScore : null;
  }

  isCompleted(): boolean {
    return this.completed;
  }

  getResumeState(): ResumeState {
    const byName: Record<string, VariableValue> = {};
    for (const v of this.project.variables) {
      const val = this.snapshot.variables[v.id];
      // A random one is always kept: the next launch would draw another number.
      if (val !== undefined && (val !== v.defaultValue || randomRange(v))) byName[v.name] = val;
    }
    return {
      slideId: this.snapshot.slideId,
      variables: byName,
      viewedSlideIds: [...this.viewedSlideIds],
      ...(this.scoreSet ? { score: this.lastScore } : {}),
      ...(Object.keys(this.answers).length ? { answers: { ...this.answers } } : {}),
      ...(Object.keys(this.attempts).length ? { attempts: { ...this.attempts } } : {}),
      ...(Object.keys(this.earned).length ? { points: { ...this.earned } } : {}),
      ...this.quizResume()
    };
  }

  private quizResume(): { quizzes?: ResumeState['quizzes'] } {
    const out: NonNullable<ResumeState['quizzes']> = {};
    const now = Date.now();
    for (const quiz of this.project.quizzes ?? []) {
      const c = this.quizClock[quiz.id];
      const submitted = this.quizSubmitted.has(quiz.id);
      if (!c && !submitted) continue;
      out[quiz.id] = {
        ms: c ? Math.round(c.ms + (c.since != null ? Math.max(0, now - c.since) : 0)) : 0,
        ...(c?.done ? { done: true } : {}), ...(c?.expired ? { expired: true } : {}), ...(submitted ? { submitted: true } : {})
      };
    }
    return Object.keys(out).length ? { quizzes: out } : {};
  }

  // The small, position-based form the player stores (see CompactResume).
  exportResume(): CompactResume {
    if (!this.gradedIds) this.gradedIds = gradedBlockIds(this.project, new Set(this.order));
    const slides = this.project.slides;
    const idx = slides.findIndex((s) => s.id === this.snapshot.slideId);
    const rich = this.getResumeState();
    const out: CompactResume = {
      v: 2,
      si: Math.max(0, idx),
      n: [slides.length, this.gradedIds.length],
      vw: slides.map((s) => (this.viewedSlideIds.has(s.id) ? '1' : '0')).join('')
    };
    if (this.gradedIds.length && (Object.keys(this.answers).length || Object.keys(this.attempts).length)) {
      out.an = this.gradedIds.map((id) => (id in this.answers ? (this.answers[id] ? '1' : '0') : '-')).join('');
      out.at = this.gradedIds.map((id) => String(Math.min(9, this.attempts[id] ?? 0))).join('');
      const pt: Record<string, number> = {};
      this.gradedIds.forEach((id, i) => { if (id in this.earned) pt[i] = this.earned[id]; });
      if (Object.keys(pt).length) out.pt = pt;
    }
    if (this.scoreSet) out.sc = this.lastScore;
    if (this.bankDraw.length) out.bk = this.bankDraw.map((ids) => ids.map((id) => slides.findIndex((s) => s.id === id)));
    if (Object.keys(rich.variables).length) out.vr = rich.variables;
    // Quiz clocks by quiz position: [ms used, 1 done + 2 expired + 4 submitted + 8 clock started].
    if (rich.quizzes) {
      out.qz = (this.project.quizzes ?? []).map((q) => {
        const z = rich.quizzes![q.id];
        return z ? [z.ms, (z.done ? 1 : 0) + (z.expired ? 2 : 0) + (z.submitted ? 4 : 0) + (this.quizClock[q.id] ? 8 : 0)] : [0, 0];
      });
      out.zk = keysOf((this.project.quizzes ?? []).map((q) => q.id));
    }
    out.fp = layoutMark(this.project);
    out.ck = keyOf(slides[out.si].id, keySizeFor(slides.map((s) => s.id)));
    out.sk = keysOf(slides.map((s) => s.id));
    if (out.an) out.qk = keysOf(this.gradedIds);
    if (out.bk) out.bi = keysOf((this.project.banks ?? []).map((b) => b.id));
    return out;
  }

  // Which slides, questions, banks and quizzes the saved positions mean in the
  // course as it is now (null = gone). `questions` waits for the bank draw.
  private savedLayout(input: CompactResume): { slides: (string | null)[]; banks: (string | null)[]; quizzes: (string | null)[]; questions: () => (string | null)[] } {
    const p = this.project;
    const [slideCount, questionCount] = input.n;
    const slideIds = p.slides.map((s) => s.id);
    const bankIds = (p.banks ?? []).map((b) => b.id);
    const quizIds = (p.quizzes ?? []).map((q) => q.id);
    const mine = () => gradedBlockIds(p, new Set(this.order));
    const ifCount = (ids: string[], n: number) => (ids.length === n ? ids : []);
    const banks = ifCount(bankIds, input.bk?.length ?? 0);
    const quizzes = ifCount(quizIds, input.qz?.length ?? 0);
    if (input.fp && input.fp === layoutMark(p)) {
      return { slides: slideIds, banks, quizzes, questions: () => ifCount(mine(), questionCount) };
    }
    if (input.fp) {
      // The course has changed since. Without the keys (dropped for space)
      // only the current slide is known.
      const slides = input.sk ? idsForKeys(input.sk, slideCount, slideIds) : [];
      if (!input.sk && input.ck) slides[input.si] = idsForKeys(input.ck, 1, slideIds)[0];
      return {
        slides,
        banks: idsForKeys(input.bi ?? '', input.bk?.length ?? 0, bankIds),
        quizzes: idsForKeys(input.zk ?? '', input.qz?.length ?? 0, quizIds),
        questions: () => idsForKeys(input.qk ?? '', questionCount, gradedBlockIds(p, new Set(this.order)))
      };
    }
    // Saved before the keys existed: by the layout remembered from then, or
    // else by position where the counts still agree.
    const base = p.resumeBase?.length === slideCount ? p.resumeBase : undefined;
    if (!base) return { slides: ifCount(slideIds, slideCount), banks, quizzes, questions: () => ifCount(mine(), questionCount) };
    const live = new Set(slideIds);
    const drawn = new Set((input.bk ?? []).flat().map((i) => base[i]?.[0]));
    const banked = new Set((p.banks ?? []).flatMap((b) => b.slideIds));
    const lightbox = new Set(p.slides.filter((s) => s.lightbox).map((s) => s.id));
    return {
      slides: base.map(([id]) => (live.has(id) ? id : null)),
      banks, quizzes,
      questions: () => {
        const now = new Set(mine());
        const then = base.filter(([id]) => !lightbox.has(id) && (!banked.has(id) || drawn.has(id))).flatMap(([, ...ids]) => ids);
        return then.length === questionCount ? then.map((id) => (now.has(id) ? id : null)) : ifCount([...now], questionCount);
      }
    };
  }

  // Accepts either stored shape. Progress saved by another version of the
  // course keeps everything whose slide or question is still there.
  restoreState(input: ResumeData): void {
    let state: ResumeState;
    if (isCompact(input)) {
      const saved = this.savedLayout(input);
      // The same questions as last time, before anything is counted.
      let drawn: (string[] | undefined)[] = [];
      if (input.bk) {
        drawn = (this.project.banks ?? []).map((bank) => {
          const list = input.bk![saved.banks.indexOf(bank.id)];
          return list?.length ? this.sameDraw(bank, list.map((i) => saved.slides[i] ?? null)) : undefined;
        });
        if (drawn.some(Boolean)) this.rebuildOrder(drawn);
      }
      // With no room for the draw, only the question they were on is known: it
      // takes a place in the new draw, so they come back inside it. A draw that
      // was saved stays as it was, even if a jump had taken them outside it.
      const here = saved.slides[input.si];
      const bi = here && !this.order.includes(here) ? (this.project.banks ?? []).findIndex((b) => b.slideIds.includes(here)) : -1;
      if (here && !drawn[bi] && this.bankDraw[bi]?.length) this.rebuildOrder(this.bankDraw.map((ids, i) => (i === bi ? [here, ...ids.slice(1)] : ids)));
      const answers: Record<string, boolean> = {};
      const attempts: Record<string, number> = {};
      const points: Record<string, number> = {};
      saved.questions().forEach((id, i) => {
        if (!id) return;
        const a = input.an?.[i];
        if (a === '1' || a === '0') answers[id] = a === '1';
        const n = Number(input.at?.[i] ?? 0);
        if (n > 0) attempts[id] = n;
        const p = input.pt?.[i];
        if (typeof p === 'number' && Number.isFinite(p)) points[id] = p;
      });
      state = {
        slideId: this.nearestSaved(saved.slides, input.si),
        variables: input.vr ?? {},
        viewedSlideIds: saved.slides.filter((id, i): id is string => !!id && input.vw[i] === '1'),
        ...(typeof input.sc === 'number' ? { score: input.sc } : {}),
        answers,
        attempts,
        points,
        quizzes: Object.fromEntries((input.qz ?? []).flatMap((z, i) => {
          const id = saved.quizzes[i];
          return id && z[1] > 0 ? [[id, { ms: z[0], done: Boolean(z[1] & 1), expired: Boolean(z[1] & 2), submitted: Boolean(z[1] & 4), clock: Boolean(z[1] & 8) }]] : [];
        }))
      };
    } else {
      state = input;
    }
    for (const [name, value] of Object.entries(state.variables ?? {})) {
      const v = this.project.variables.find((vr) => vr.name === name);
      if (v) this.snapshot.variables[v.id] = value;
    }
    // Opening the course went to its first slide, which may be a new one the
    // learner has yet to see.
    if (this.project.slides.some((s) => s.id === state.slideId)) this.viewedSlideIds.clear();
    for (const id of state.viewedSlideIds ?? []) this.viewedSlideIds.add(id);
    // Restore quietly: the LMS already holds the score it was sent.
    if (typeof state.score === 'number') { this.lastScore = state.score; this.scoreSet = true; }
    if (state.answers) this.answers = { ...state.answers };
    if (state.attempts) this.attempts = { ...state.attempts };
    if (state.points) this.earned = { ...state.points };
    // A clock that was running picks up where it stopped, from now.
    for (const [id, z] of Object.entries(state.quizzes ?? {})) {
      if (!this.quizById(id)) continue;
      if (z.submitted) this.quizSubmitted.add(id);
      const hadClock = (z as { clock?: boolean }).clock ?? (z.ms > 0 || z.done || z.expired);
      if (hadClock) this.quizClock[id] = { ms: z.ms, since: z.done || z.expired ? null : Date.now(), done: Boolean(z.done || z.expired), expired: Boolean(z.expired) };
    }
    if (state.slideId && this.project.slides.some((s) => s.id === state.slideId)) {
      this.enterSlide(state.slideId);
    } else {
      this.emit();
    }
  }

  // The slide the learner left. When it was deleted, the closest one before it
  // that is still in their course, or else the closest one after.
  private nearestSaved(slides: (string | null)[], at: number): string {
    if (slides[at]) return slides[at]!;
    const playable = (id: string | null | undefined): id is string => !!id && this.order.includes(id);
    for (let i = at - 1; i >= 0; i--) if (playable(slides[i])) return slides[i]!;
    return slides.slice(at + 1).find(playable) ?? '';
  }

  // A saved draw in the bank as it is now. Questions that left the bank are
  // made up for with others the learner has not had.
  private sameDraw(bank: QuestionBank, saved: (string | null)[]): string[] | undefined {
    const lightboxes = new Set(this.project.slides.filter((s) => s.lightbox).map((s) => s.id));
    const members = bank.slideIds.filter((id) => !lightboxes.has(id) && this.project.slides.some((s) => s.id === id));
    const kept = saved.filter((id): id is string => !!id && members.includes(id));
    if (!kept.length) return undefined;
    const missing = saved.length - kept.length;
    const others = missing ? drawBank({ ...bank, draw: 0, groups: undefined, linked: undefined, shuffle: true }, members).filter((id) => !kept.includes(id)) : [];
    return [...kept, ...others.slice(0, missing)];
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getVersion = (): number => this.version;
  getSnapshot = (): RuntimeSnapshot => this.snapshot;

  private emit(): void {
    this.version++;
    this.listeners.forEach((fn) => fn());
  }

  currentSlide(): Slide {
    return this.project.slides.find((s) => s.id === this.snapshot.slideId) ?? this.project.slides[0];
  }

  isLayerVisible(layerId: string): boolean {
    return this.snapshot.layerVisible[layerId] ?? false;
  }

  isBlockVisible(blockId: string): boolean {
    if (this.dragWaiting().has(blockId)) return false;
    return this.snapshot.blockVisible[blockId] ?? true;
  }

  variableById(id: string): VariableValue | undefined {
    return this.snapshot.variables[id];
  }

  // Public entry points -----------------------------------------------------

  enterSlide(slideId: string, depth = 0): void {
    const slide = this.project.slides.find((s) => s.id === slideId);
    if (!slide) return;
    const moving = slideId !== this.snapshot.slideId;
    // Leaving the question slides (Next past the last, or a jump) ends review.
    if (this.review && !this.review.slides.includes(slideId)) this.review = null;
    if (moving) {
      this.leaveEpoch++;
      this.rememberSlide(this.snapshot.slideId);
      this.slideDrops[this.snapshot.slideId] = { ...this.droppedOn };
    }
    this.bankTime();
    this.lightboxId = null;
    // Coming back to a slide set to resume puts it back the way it was left.
    // Restart slide (the same slide again) always starts it fresh.
    const saved = moving && this.revisitMode(slide) === 'resume' ? this.slideMemory[slideId] : undefined;
    this.resumedAt = saved ? saved.time : null;
    const layerVisible: Record<string, boolean> = {};
    for (const layer of slide.layers) layerVisible[layer.id] = saved?.layerVisible[layer.id] ?? layer.visibleByDefault;
    this.snapshot = { ...this.snapshot, slideId, layerVisible, blockVisible: saved ? { ...saved.blockVisible } : {}, dragOffset: saved?.dragOffset ? { ...saved.dragOffset } : undefined };
    this.dragOverId = {};
    this.touching = new Set();
    // Otherwise block states reset on every visit (like layer visibility and
    // button gating); triggers then set them (setState / show / hide actions).
    for (const layer of slide.layers) {
      for (const b of walk(layer.blocks)) {
        if (saved?.blockStates[b.id]) this.blockStates[b.id] = saved.blockStates[b.id];
        else if (b.initialState && b.initialState !== 'normal') this.blockStates[b.id] = b.initialState;
        else delete this.blockStates[b.id];
        if (!saved) {
          if (this.kept[b.id] && b.id in this.answers) this.answerKept[b.id] = this.kept[b.id];
          if (this.review && this.answerKept[b.id]) this.kept[b.id] = { ...this.answerKept[b.id] };
          else delete this.kept[b.id];
        }
      }
    }
    if (!saved) delete this.slideMemory[slideId];
    // A freeform question: a resumed slide keeps its drops; otherwise they
    // start over, unless the question is finished or under review, which
    // shows the answer that was submitted.
    this.notice = '';
    if (!saved) this.droppedOn = {};
    else this.droppedOn = { ...(this.slideDrops[slideId] ?? {}) };
    if (moving || !saved) this.hotspotPoint = null;
    const given = this.questionAnswers[slideId];
    if (given && !saved && slide.question && this.questionLocked()) {
      for (const id of given.selected) this.blockStates[id] = 'selected';
      this.droppedOn = { ...given.dropped };
      if (Object.keys(given.offsets).length) this.snapshot = { ...this.snapshot, dragOffset: { ...given.offsets } };
      if (given.point) this.hotspotPoint = { ...given.point };
      // The submitted answer shows with its Drop Correct / Incorrect states.
      if (slide.question.kind === 'dragDrop') {
        for (const c of slide.question.choices) {
          const on = given.dropped[c.blockId];
          const st = on ? this.namedState(c.blockId, on === (c.targetId ?? null) ? 'drop correct' : 'drop incorrect') : null;
          if (st) this.blockStates[c.blockId] = st;
        }
      }
    }
    this.viewedSlideIds.add(slideId);
    this.slideEnteredAt = Date.now();
    this.timeUpQuiz = null;
    this.quizClocksOnEnter(slideId);
    // Player button gating resets on each slide visit.
    this.playerButtons = { next: true, back: true, submit: true };
    this.playerButtonsHidden = { next: false, back: false, submit: false };
    const index = Math.max(0, this.slidePosition(slideId));
    this.track({ type: 'slideViewed', slideId, index, total: this.order.length });
    this.runTriggers(slide.triggers.filter((t) => t.event === 'onSlideLoad'), depth);
    // Completion rule: allSlides (default), explicit (trigger only), or one
    // of the pass-gated modes. See checkCompletion.
    this.checkCompletion();
    this.emit();
  }

  // 'reset' (the default) or 'resume'. 'auto' resumes a slide the learner
  // works on (a question or other interactive block, or an object with a
  // click, hover or drag trigger) and resets the rest, as Storyline does.
  revisitMode(slide: Slide): 'reset' | 'resume' {
    const mode = slide.revisit ?? 'reset';
    if (mode !== 'auto') return mode;
    const interactive = new Set(['multipleChoice', 'matching', 'dragDrop', 'sequence', 'fillBlank', 'textEntry', 'slider', 'checklist', 'flashcards', 'tabs', 'labeledGraphic', 'scenario', 'hotspot', 'likert', 'marker', 'panorama']);
    const blocks = slide.layers.flatMap((l) => walk(l.blocks));
    if (slide.question || blocks.some((b) => interactive.has(b.type))) return 'resume';
    const ids = new Set(blocks.map((b) => b.id));
    return slide.triggers.some((t) => t.sourceBlockId && ids.has(t.sourceBlockId) && ['onClick', 'onDoubleClick', 'onHover', 'onMouseLeave', 'onDragOver', 'onDropOn'].includes(t.event)) ? 'resume' : 'reset';
  }

  private rememberSlide(slideId: string): void {
    const slide = this.project.slides.find((s) => s.id === slideId);
    if (!slide || slide.lightbox) return;
    const blockStates: Record<string, BlockState> = {};
    const blockVisible: Record<string, boolean> = {};
    const layerVisible: Record<string, boolean> = {};
    for (const layer of slide.layers) {
      layerVisible[layer.id] = this.snapshot.layerVisible[layer.id] ?? layer.visibleByDefault;
      for (const b of walk(layer.blocks)) {
        if (this.blockStates[b.id]) blockStates[b.id] = this.blockStates[b.id];
        if (b.id in this.snapshot.blockVisible) blockVisible[b.id] = this.snapshot.blockVisible[b.id];
      }
    }
    this.slideMemory[slideId] = { blockStates, blockVisible, layerVisible, time: this.slideMemory[slideId]?.time ?? 0, ...(this.snapshot.dragOffset ? { dragOffset: { ...this.snapshot.dragOffset } } : {}) };
  }

  // The Player reports where a slide's timeline was when the learner left it.
  noteSlideTime(slideId: string, time: number): void {
    const m = this.slideMemory[slideId];
    if (m) m.time = time;
    else this.slideTimes[slideId] = time;
  }
  private slideTimes: Record<string, number> = {};

  // Where the current slide's timeline should pick up, when it is resuming;
  // null for a fresh start.
  resumeTime(): number | null {
    if (this.resumedAt === null) return null;
    return this.resumedAt || this.slideTimes[this.snapshot.slideId] || 0;
  }

  // Learner state a block keeps across a resumed revisit.
  keptValue(blockId: string, key: string): unknown {
    return this.kept[blockId]?.[key];
  }
  keepValue(blockId: string, key: string, value: unknown): void {
    (this.kept[blockId] ??= {})[key] = value;
  }

  // A learner opened one hotspot of a 3D model: runs the onClick triggers
  // that name that hotspot (Trigger.hotspotId).
  clickHotspot(blockId: string, hotspotId: string): void {
    const st = this.getBlockState(blockId);
    if (st === 'disabled' || st === 'hidden') {
      if (this.whyOn && st === 'disabled') this.noteBlockedClick(blockId, 'disabled');
      return;
    }
    this.whyBegin('click', { blockId });
    const matches = this.liveTriggers().filter(
      (t) => t.event === 'onClick' && t.sourceBlockId === blockId && t.hotspotId === hotspotId
    );
    if (this.whyNow && !matches.length) this.whyNow.blocked = { reason: 'noTrigger' };
    this.runTriggers(matches, 0);
    this.whyEnd();
    this.emit();
  }

  clickBlock(blockId: string): void {
    const st = this.getBlockState(blockId);
    if (st === 'disabled' || st === 'hidden') {
      if (this.whyOn && st === 'disabled') this.noteBlockedClick(blockId, 'disabled');
      return;
    }
    this.whyBegin('click', { blockId });
    // Storyline-style automatics: a defined 'selected' style makes clicks
    // toggle selection; otherwise a defined 'visited' style marks it.
    const block = this.findBlock(blockId);
    const control = block?.type === 'button' ? (block.props as { control?: string }).control : undefined;
    const role = this.choiceRole(blockId);
    if (role) {
      // An answer to this slide's freeform question: pick one selects it
      // and clears the rest, pick many toggles it. A finished question
      // stays as it was answered.
      if (!this.questionLocked()) {
        this.notice = '';
        if (role === 'radio') {
          for (const c of this.slideQuestion()?.choices ?? []) if (c.blockId !== blockId && this.getBlockState(c.blockId) === 'selected') this.setBlockState(c.blockId, 'normal');
          if (st !== 'selected') this.setBlockState(blockId, 'selected');
          // A hotspot marks where the learner clicked: the player passes the
          // spot first; a keyboard pick marks the area's middle.
          if (this.slideQuestion()?.kind === 'hotspot' && block) {
            const p = this.pendingPoint;
            this.hotspotPoint = p && p.x >= block.x && p.x <= block.x + block.w && p.y >= block.y && p.y <= block.y + block.h ? p : { x: block.x + block.w / 2, y: block.y + block.h / 2 };
          }
        } else this.setBlockState(blockId, st === 'selected' ? 'normal' : 'selected');
      }
    } else if (block?.buttonSet || control === 'radio') {
      // A button set member or a radio button selects (setBlockState turns
      // the rest of its set off). Clicking it again leaves it selected, as
      // in Storyline.
      if (st !== 'selected') this.setBlockState(blockId, 'selected');
    } else if (block?.stateStyles?.selected || control === 'checkbox') {
      this.setBlockState(blockId, st === 'selected' ? 'normal' : 'selected');
    } else if (block?.stateStyles?.visited && st === 'normal') {
      this.setBlockState(blockId, 'visited');
    }
    const matches = this.liveTriggers().filter(
      (t) => t.event === 'onClick' && t.sourceBlockId === blockId && !t.hotspotId
    );
    if (this.whyNow && !matches.length) this.whyNow.blocked = { reason: 'noTrigger' };
    this.runTriggers(matches, 0);
    this.whyEnd();
    this.emit();
  }

  // ---- freeform drag (Storyline's drag over / drop on triggers) ----

  // Can the learner drag this block? Yes when a drag over or drop on
  // trigger on this slide names it as the dragged object.
  isDragSource(blockId: string): boolean {
    const st = this.getBlockState(blockId);
    if (st === 'disabled' || st === 'hidden') return false;
    if (this.isQuestionDrag(blockId)) return !this.questionLocked();
    return this.liveTriggers().some((t) => (t.event === 'onDragOver' || t.event === 'onDropOn') && t.sourceBlockId === blockId);
  }

  // The objects this block's drag triggers name as targets, in slide order.
  dragTargets(blockId: string): string[] {
    const ids = new Set(this.liveTriggers().filter((t) => (t.event === 'onDragOver' || t.event === 'onDropOn') && t.sourceBlockId === blockId && t.targetBlockId).map((t) => t.targetBlockId!));
    const slide = this.currentSlide();
    // A question's drag item can go on any of the question's targets.
    const q = this.isQuestionDrag(blockId) ? this.slideQuestion() : undefined;
    if (q) for (const id of questionTargets(slide, q)) ids.add(id);
    return slide.layers.flatMap((l) => walk(l.blocks)).map((b) => b.id).filter((id) => ids.has(id));
  }

  // The offset that puts blockId's centre on targetId's centre.
  centreOffset(blockId: string, targetId: string): { x: number; y: number } {
    const block = this.findBlock(blockId);
    const target = this.findBlock(targetId);
    if (!block || !target) return { x: 0, y: 0 };
    const tOff = this.snapshot.dragOffset?.[target.id] ?? { x: 0, y: 0 };
    return { x: target.x + tOff.x + target.w / 2 - (block.x + block.w / 2), y: target.y + tOff.y + target.h / 2 - (block.y + block.h / 2) };
  }

  dragOffsetOf(blockId: string): { x: number; y: number } | null {
    return this.snapshot.dragOffset?.[blockId] ?? null;
  }

  // ---- drag and drop options (Slide.question.drag) ----

  private dragOptions(): SlideDragOptions {
    const q = this.slideQuestion();
    return q?.kind === 'dragDrop' ? q.drag ?? {} : {};
  }

  // One at a time: the drag items still waiting their turn. The items
  // already on a target show, and so does the first one that is not.
  private dragWaiting(): Set<string> {
    const raw = this.currentSlide()?.question;
    if (raw?.kind !== 'dragDrop' || !raw.drag?.oneAtATime) return NO_IDS;
    const q = this.slideQuestion()!;
    const open = q.choices.filter((c) => !this.droppedOn[c.blockId]).map((c) => c.blockId);
    return new Set(open.slice(1));
  }

  // A block's custom state by Storyline's name for it, whatever the case.
  private namedState(blockId: string, name: string): BlockState | null {
    const key = Object.keys(this.findBlock(blockId)?.customStates ?? {}).find((k) => k.toLowerCase() === name);
    return key ? `custom:${key}` : null;
  }

  private isDragState(blockId: string, st: BlockState): boolean {
    return DRAG_STATES.some((n) => this.namedState(blockId, n) === st);
  }

  // Put a drag item in one of its drag states (or back to normal). A state
  // the author set by hand is left alone.
  private showDragState(blockId: string, name: string | null): void {
    const now = this.getBlockState(blockId);
    const want = name ? this.namedState(blockId, name) : null;
    if (want) { if (now !== want && (now === 'normal' || this.isDragState(blockId, now))) this.setBlockState(blockId, want); }
    else if (this.isDragState(blockId, now)) this.setBlockState(blockId, 'normal');
  }

  // Drop Correct or Drop Incorrect on every placed item; the rest go back
  // to normal.
  private showDropStates(): void {
    const q = this.slideQuestion();
    if (q?.kind !== 'dragDrop') return;
    for (const c of q.choices) {
      const on = this.droppedOn[c.blockId];
      this.showDragState(c.blockId, on ? (on === (c.targetId ?? null) ? 'drop correct' : 'drop incorrect') : null);
    }
  }

  private sendHome(blockId: string): void {
    delete this.droppedOn[blockId];
    const rest = { ...this.snapshot.dragOffset };
    delete rest[blockId];
    this.snapshot = { ...this.snapshot, dragOffset: rest };
    this.showDragState(blockId, null);
  }

  // Lay out the question's items on a target, in the order they landed.
  private layoutTarget(targetId: string): void {
    const snap = this.dragOptions().snap ?? 'stackOffset';
    const target = this.findBlock(targetId);
    if (snap === 'free' || !target) return;
    const ids = Object.keys(this.droppedOn).filter((id) => this.droppedOn[id] === targetId);
    const offsets = { ...this.snapshot.dragOffset };
    const tOff = offsets[targetId] ?? { x: 0, y: 0 };
    // Tile: rows across the target from its top left, wrapping at its width.
    let tx = TILE_GAP, ty = TILE_GAP, rowH = 0;
    ids.forEach((id, i) => {
      const b = this.findBlock(id);
      if (!b) return;
      const at = this.centreOffset(id, targetId);
      if (snap === 'center') offsets[id] = at;
      else if (snap === 'stackOffset') offsets[id] = { x: at.x + i * 14, y: at.y + i * 14 };
      else if (snap === 'stackRandom') {
        // The same pile every time, so a resumed slide looks as it was left.
        const h = hashOf(id);
        offsets[id] = { x: at.x + ((h % 41) - 20), y: at.y + (((h >> 8) % 31) - 15) };
      } else {
        if (tx > TILE_GAP && tx + b.w > target.w - TILE_GAP) { tx = TILE_GAP; ty += rowH + TILE_GAP; rowH = 0; }
        offsets[id] = { x: target.x + tOff.x + tx - b.x, y: target.y + tOff.y + ty - b.y };
        tx += b.w + TILE_GAP;
        rowH = Math.max(rowH, b.h);
      }
    });
    this.snapshot = { ...this.snapshot, dragOffset: offsets };
  }

  // The learner moved a dragged block (offset from its slide position) and
  // the pointer is over overId (or nothing). Drag over triggers run when the
  // block comes over a new target.
  dragMove(blockId: string, offset: { x: number; y: number }, overId: string | null): void {
    this.snapshot = { ...this.snapshot, dragOffset: { ...this.snapshot.dragOffset, [blockId]: offset } };
    const was = this.dragOverId[blockId] ?? null;
    this.dragOverId[blockId] = overId;
    if (overId !== was && this.isQuestionDrag(blockId)) {
      // Storyline's Drag Over state, on the item and on the target under it.
      const named = overId ? this.dragTargets(blockId).includes(overId) : false;
      this.showDragState(blockId, named ? 'drag over' : null);
      if (was) this.showDragState(was, null);
      if (named && overId) this.showDragState(overId, 'drag over');
    }
    if (overId && overId !== was) {
      const matches = this.liveTriggers().filter((t) => t.event === 'onDragOver' && t.sourceBlockId === blockId && t.targetBlockId === overId);
      this.runTriggers(matches, 0);
    }
    this.updateIntersections();
    this.emit();
  }

  // The learner let go over targetId (or nothing). Drop on triggers for that
  // target run; a block set to return goes back when no trigger names the
  // target, and a snapping block centers on a named target.
  dropBlock(blockId: string, targetId: string | null): void {
    const over = this.dragOverId[blockId];
    this.dragOverId[blockId] = null;
    this.whyBegin('drop', { blockId, ...(targetId ? { targetId } : {}) });
    const block = this.findBlock(blockId);
    const named = targetId ? this.dragTargets(blockId).includes(targetId) : false;
    const target = targetId ? this.findBlock(targetId) : undefined;
    if (this.isQuestionDrag(blockId)) {
      // A question's drag item: where it sits says what the answer is.
      const opt = this.dragOptions();
      const q = this.slideQuestion()!;
      const own = q.choices.find((c) => c.blockId === blockId)?.targetId ?? null;
      this.notice = '';
      if (over) this.showDragState(over, null);
      for (const t of new Set([over, targetId])) if (t) this.showDragState(t, null);
      const from = this.droppedOn[blockId] ?? null;
      const lands = named && !!targetId && (opt.returnTo !== 'correct' || targetId === own);
      delete this.droppedOn[blockId];
      if (lands && targetId) {
        // One per target: whatever was there goes back to its start.
        if (opt.onePerTarget) for (const id of Object.keys(this.droppedOn)) if (this.droppedOn[id] === targetId) this.sendHome(id);
        this.droppedOn[blockId] = targetId;
        this.layoutTarget(targetId);
        this.showDragState(blockId, null);
      } else if (named || (opt.returnTo ?? 'any') !== 'never') this.sendHome(blockId);
      else this.showDragState(blockId, null);
      if (from && from !== targetId) this.layoutTarget(from);
      if (opt.dropStates === 'drop') this.showDropStates();
    } else if (block && !named && block.drag?.returnIfMissed) {
      const rest = { ...this.snapshot.dragOffset };
      delete rest[blockId];
      this.snapshot = { ...this.snapshot, dragOffset: rest };
    } else if (block && named && target && block.drag?.snap) {
      this.snapshot = { ...this.snapshot, dragOffset: { ...this.snapshot.dragOffset, [blockId]: this.centreOffset(blockId, target.id) } };
    }
    const matches = targetId ? this.liveTriggers().filter((t) => t.event === 'onDropOn' && t.sourceBlockId === blockId && t.targetBlockId === targetId) : [];
    if (this.whyNow && !matches.length) this.whyNow.blocked = { reason: 'noTrigger' };
    this.runTriggers(matches, 0);
    this.whyEnd();
    this.updateIntersections();
    this.emit();
  }

  // ---- intersect triggers (Storyline's object intersects / stops) ----

  // The object pairs this slide's intersect triggers watch.
  private intersectPairs(): [string, string][] {
    const seen = new Set<string>();
    const out: [string, string][] = [];
    for (const t of this.liveTriggers()) {
      // "Enters the slide" watches the block against the slide's own area.
      const target = t.event === 'onEntersSlide' ? SLIDE_AREA : t.targetBlockId;
      if ((t.event !== 'onIntersect' && t.event !== 'onIntersectEnd' && t.event !== 'onEntersSlide') || !t.sourceBlockId || !target) continue;
      const key = pairKey(t.sourceBlockId, target);
      if (!seen.has(key)) { seen.add(key); out.push([t.sourceBlockId, target]); }
    }
    return out;
  }

  hasIntersectTriggers(): boolean {
    return this.intersectPairs().length > 0;
  }

  // The player hands over a measuring function (or null to stop).
  setRectSource(fn: ((blockId: string) => IntersectRect | null) | null): void {
    this.rectSource = fn;
  }

  // Where a block sits on the slide from the model: its box plus any drag
  // offset. Null when it is hidden or its layer is.
  private modelRect(blockId: string): IntersectRect | null {
    const slide = this.currentSlide();
    const layer = slide.layers.find((l) => walk(l.blocks).some((b) => b.id === blockId));
    const b = layer && walk(layer.blocks).find((x) => x.id === blockId);
    if (!layer || !b) return null;
    if (!(this.snapshot.layerVisible[layer.id] ?? true) || !this.isBlockVisible(blockId) || this.getBlockState(blockId) === 'hidden') return null;
    const off = this.snapshot.dragOffset?.[blockId] ?? { x: 0, y: 0 };
    return { x: b.x + off.x, y: b.y + off.y, w: b.w, h: b.h };
  }

  // Compare every watched pair with how it stood last time and run the
  // intersect triggers of each pair that started or stopped overlapping.
  // Objects that already overlap when the slide starts count as starting
  // to overlap then. Touching edges do not count.
  updateIntersections(): void {
    const pairs = this.intersectPairs();
    if (!pairs.length) return;
    const measure = this.rectSource ?? ((id: string) => this.modelRect(id));
    const slide = this.currentSlide();
    // The player measures on screen (the slide area included); the model
    // measures in slide units.
    const rect = (id: string): IntersectRect | null => (id === SLIDE_AREA && !this.rectSource ? { x: 0, y: 0, w: slide.width, h: slide.height } : measure(id));
    const started: string[] = [];
    const stopped: string[] = [];
    for (const [a, b] of pairs) {
      const ra = rect(a);
      const rb = rect(b);
      const now = !!ra && !!rb && ra.w > 0 && ra.h > 0 && rb.w > 0 && rb.h > 0 &&
        ra.x < rb.x + rb.w && rb.x < ra.x + ra.w && ra.y < rb.y + rb.h && rb.y < ra.y + ra.h;
      const key = pairKey(a, b);
      if (now === this.touching.has(key)) continue;
      if (now) { this.touching.add(key); started.push(key); } else { this.touching.delete(key); stopped.push(key); }
    }
    if (!started.length && !stopped.length) return;
    const fire = (ev: 'onIntersect' | 'onIntersectEnd', keys: string[]) =>
      this.liveTriggers().filter((t) => t.event === ev && t.sourceBlockId && t.targetBlockId && keys.includes(pairKey(t.sourceBlockId, t.targetBlockId)));
    const entered = this.liveTriggers().filter((t) => t.event === 'onEntersSlide' && t.sourceBlockId && started.includes(pairKey(t.sourceBlockId, SLIDE_AREA)));
    const matches = [...fire('onIntersect', started), ...fire('onIntersectEnd', stopped), ...entered];
    if (!matches.length) return;
    const nested = !!this.whyNow;
    if (!nested) this.whyBegin('intersect', { blockId: matches[0].sourceBlockId, targetId: matches[0].targetBlockId });
    this.runTriggers(matches, 0);
    if (!nested) this.whyEnd();
    this.emit();
  }

  // ---- freeform questions (Slide.question) ----

  // The current slide's question, cleaned of deleted objects.
  slideQuestion(): SlideQuestion | undefined {
    return questionOf(this.currentSlide());
  }

  // True once the question takes no more answers: answered right, out of
  // attempts, or shown in review.
  questionLocked(): boolean {
    const slide = this.currentSlide();
    if (!slide.question) return false;
    const id = slideQuestionId(slide.id);
    return this.answers[id] === true || this.attemptsExhausted(id);
  }

  // How a block answers the question: a pick one choice acts as a radio
  // button, a pick many choice as a check box. Null for anything else.
  choiceRole(blockId: string): 'radio' | 'checkbox' | null {
    const q = this.slideQuestion();
    if (!q || (q.kind !== 'pickOne' && q.kind !== 'pickMany' && q.kind !== 'hotspot')) return null;
    if (!q.choices.some((c) => c.blockId === blockId)) return null;
    return q.kind === 'pickMany' ? 'checkbox' : 'radio';
  }

  isQuestionDrag(blockId: string): boolean {
    const q = this.slideQuestion();
    return q?.kind === 'dragDrop' && q.choices.some((c) => c.blockId === blockId);
  }

  // Where a question's drag item sits (a target id), or null.
  droppedTarget(blockId: string): string | null {
    return this.droppedOn[blockId] ?? null;
  }

  // In review, or once the question is finished: is this choice part of the
  // right answer? Null while the question is still open (no giving it away).
  choiceIsRight(blockId: string): boolean | null {
    const q = this.slideQuestion();
    if (!q || !this.reviewInfo()) return null;
    const c = q.choices.find((x) => x.blockId === blockId);
    if (!c) return null;
    if (q.kind === 'pickOne' || q.kind === 'pickMany' || q.kind === 'hotspot') return !!c.correct;
    if (q.kind === 'dragDrop') return (this.droppedOn[blockId] ?? null) === (c.targetId ?? null);
    return null;
  }

  // ---- hotspot questions ----

  // The spot of the click that is about to reach clickBlock.
  private pendingPoint: { x: number; y: number } | null = null;

  hotspotOpen(): boolean {
    return this.slideQuestion()?.kind === 'hotspot' && !this.questionLocked();
  }

  // Where the learner clicked for this slide's hotspot question, or null.
  hotspotMark(): { x: number; y: number } | null {
    return this.slideQuestion()?.kind === 'hotspot' ? this.hotspotPoint : null;
  }

  // The learner clicked the slide at (x, y), in slide coordinates. Inside a
  // choice area that area is picked (topmost first); outside every area
  // the click is a miss and clears any pick.
  hotspotClick(x: number, y: number): void {
    const slide = this.currentSlide();
    const q = questionOf(slide);
    if (!q || q.kind !== 'hotspot' || this.questionLocked()) return;
    const ids = new Set(q.choices.map((c) => c.blockId));
    const visibleLayer = (id: string) => slide.layers.some((l) => (this.snapshot.layerVisible[l.id] ?? true) && walk(l.blocks).some((b) => b.id === id));
    const hits = slide.layers.flatMap((l) => walk(l.blocks)).filter((b) => ids.has(b.id) && visibleLayer(b.id) && this.getBlockState(b.id) !== 'hidden' && this.isBlockVisible(b.id)
      && blockContains(b, x, y));
    const hit = hits[hits.length - 1];
    if (hit) {
      this.pendingPoint = { x, y };
      this.clickBlock(hit.id);
      this.pendingPoint = null;
      return;
    }
    this.notice = '';
    for (const c of q.choices) if (this.getBlockState(c.blockId) === 'selected') this.setBlockState(c.blockId, 'normal');
    this.hotspotPoint = { x, y };
    this.emit();
  }

  // A prompt for the learner ("Choose an answer first"), or ''.
  questionNotice(): string {
    return this.notice;
  }

  private entryText(q: SlideQuestion): string {
    const block = q.entryBlockId ? this.findBlock(q.entryBlockId) : undefined;
    if (!block) return '';
    const bound = (block.props as { variableId?: string }).variableId;
    const v = bound ? this.project.variables.find((x) => x.id === bound) : this.project.variables.find((x) => x.name === textEntryVariableName(block.id));
    const value = v ? this.snapshot.variables[v.id] : undefined;
    return value === undefined || value === null ? '' : String(value);
  }

  // Grade the slide's question from what the learner has done. keyRight is
  // set for a shortcut key question (graded on the key, never on Submit).
  private gradeQuestion(depth: number, keyRight?: boolean, key?: string): void {
    const slide = this.currentSlide();
    const q = questionOf(slide);
    if (!q || this.questionLocked()) return;
    const id = slideQuestionId(slide.id);
    const nameOf = (blockId: string) => { const b = this.findBlock(blockId); return b?.name || b?.type || blockId; };
    let correct = false;
    let response = '';
    const selected = q.choices.filter((c) => this.getBlockState(c.blockId) === 'selected').map((c) => c.blockId);
    if (q.kind === 'shortcutKey') {
      if (keyRight === undefined) return;
      correct = keyRight;
      response = key === ' ' ? 'Space' : key ?? '';
    } else if (q.kind === 'hotspot') {
      if (!selected.length && !this.hotspotPoint) { this.notice = 'Click your answer first.'; this.emit(); return; }
      correct = selected.length === 1 && !!q.choices.find((c) => c.blockId === selected[0])?.correct;
      response = selected.length ? nameOf(selected[0]) : 'outside every area';
    } else if (q.kind === 'pickOne' || q.kind === 'pickMany') {
      if (!selected.length) { this.notice = 'Choose an answer first.'; this.emit(); return; }
      correct = q.choices.every((c) => !!c.correct === selected.includes(c.blockId));
      response = selected.map(nameOf).join(', ');
    } else if (q.kind === 'dragDrop') {
      if (!q.choices.some((c) => this.droppedOn[c.blockId])) { this.notice = 'Drag an item onto a target first.'; this.emit(); return; }
      correct = q.choices.every((c) => (this.droppedOn[c.blockId] ?? null) === (c.targetId ?? null));
      response = q.choices.filter((c) => this.droppedOn[c.blockId]).map((c) => `${nameOf(c.blockId)} on ${nameOf(this.droppedOn[c.blockId])}`).join(', ');
    } else {
      const typed = this.entryText(q);
      if (!typed.trim()) { this.notice = 'Type an answer first.'; this.emit(); return; }
      correct = textMatches(q, typed);
      response = typed.trim();
    }
    this.notice = '';
    // Score by choice: the picked choices' points decide, and partial credit
    // counts toward the score.
    const cs = this.choiceScoring(id);
    const pts = cs ? choicePoints(cs.choices, selected, cs.multiple) : null;
    if (pts) correct = pts.correct;
    const offsets: Record<string, { x: number; y: number }> = {};
    for (const c of q.choices) { const o = this.snapshot.dragOffset?.[c.blockId]; if (o) offsets[c.blockId] = o; }
    this.questionAnswers[slide.id] = { selected, dropped: { ...this.droppedOn }, offsets, point: this.hotspotPoint ? { ...this.hotspotPoint } : null };
    if (q.kind === 'dragDrop') this.showDropStates();
    this.reportInteraction(id, response, correct, undefined, pts?.earned);
    // No feedback: graded, then on to the next slide, as in Storyline.
    if (q.noFeedback) { this.applyAction({ type: 'nextSlide' }, depth); return; }
    const layers = new Set(slide.layers.slice(1).map((l) => l.id));
    const more = !this.attemptsExhausted(id);
    const layerId = correct ? q.correctLayerId : (more && q.tryAgainLayerId && layers.has(q.tryAgainLayerId) ? q.tryAgainLayerId : q.incorrectLayerId);
    // The question's other feedback layer goes away, as Storyline's
    // feedback layers hide the other slide layers by default.
    for (const other of [q.correctLayerId, q.incorrectLayerId, q.tryAgainLayerId]) {
      if (other && other !== layerId && layers.has(other) && this.isLayerVisible(other)) this.applyAction({ type: 'hideLayer', layerId: other }, depth);
    }
    if (layerId && layers.has(layerId)) this.applyAction({ type: 'showLayer', layerId }, depth);
    // Feedback by choice: each picked choice's own layer as well.
    const choiceLayers = new Set(q.choices.filter((c) => c.feedbackLayerId && selected.includes(c.blockId)).map((c) => c.feedbackLayerId!));
    for (const c of q.choices) {
      const l = c.feedbackLayerId;
      if (l && !choiceLayers.has(l) && l !== layerId && layers.has(l) && this.isLayerVisible(l)) this.applyAction({ type: 'hideLayer', layerId: l }, depth);
    }
    for (const l of choiceLayers) if (layers.has(l)) this.applyAction({ type: 'showLayer', layerId: l }, depth);
  }

  // Test course: give the question a right or a wrong answer, the way a
  // learner would, ready for Submit. A shortcut key question is answered
  // outright. False when no such answer can be given.
  answerQuestion(right: boolean): boolean {
    const slide = this.currentSlide();
    const raw = questionOf(slide);
    if (!raw || this.questionLocked()) return false;
    // Scored by choice: the right picks are the ones that earn the most.
    const best = Math.max(...raw.choices.map((c) => c.points ?? 0));
    const q: SlideQuestion = raw.scoreByChoice && ['pickOne', 'pickMany', 'hotspot'].includes(raw.kind)
      ? { ...raw, choices: raw.choices.map((c) => ({ ...c, correct: raw.kind === 'pickMany' ? (c.points ?? 0) > 0 : (c.points ?? 0) === best && best > 0 })) }
      : raw;
    if (q.kind === 'shortcutKey') {
      if (!q.key) return false;
      return this.keyPress(right ? q.key : sameKey(q.key, 'z') ? 'x' : 'z');
    }
    if (q.kind === 'hotspot') {
      const area = q.choices.find((c) => !!c.correct === right);
      const b = area && this.findBlock(area.blockId);
      if (b) { this.hotspotClick(b.x + b.w / 2, b.y + b.h / 2); return true; }
      if (right) return false;
      // Every area is right: a wrong answer clicks outside them all.
      const areas = q.choices.map((c) => this.findBlock(c.blockId)).filter((x): x is Block => !!x);
      const inside = (x: number, y: number) => areas.some((a) => x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h);
      const w = slide.width ?? 960, h = slide.height ?? 540;
      const spot = [[2, 2], [w - 2, 2], [2, h - 2], [w - 2, h - 2], [w / 2, h / 2]].find(([x, y]) => !inside(x, y));
      if (!spot) return false;
      this.hotspotClick(spot[0], spot[1]);
      return true;
    }
    if (q.kind === 'pickOne' || q.kind === 'pickMany') {
      const want = q.kind === 'pickOne'
        ? [q.choices.find((c) => !!c.correct === right)?.blockId].filter((x): x is string => !!x)
        : right ? q.choices.filter((c) => c.correct).map((c) => c.blockId) : q.choices.filter((c) => !c.correct).slice(0, 1).map((c) => c.blockId);
      if (!want.length && !right && q.kind === 'pickMany') {
        // Every choice is right: a wrong answer leaves one out.
        want.push(...q.choices.slice(1).map((c) => c.blockId));
      }
      if (!want.length) return false;
      for (const c of q.choices) {
        const on = this.getBlockState(c.blockId) === 'selected';
        if (on !== want.includes(c.blockId)) this.clickBlock(c.blockId);
      }
      return true;
    }
    if (q.kind === 'dragDrop') {
      const targets = questionTargets(slide, q);
      if (!targets.length) return false;
      let moved = false;
      for (const c of q.choices) {
        const to = right ? c.targetId ?? null : targets.find((t) => t !== c.targetId) ?? (c.targetId ? null : targets[0]);
        this.dropBlock(c.blockId, to);
      }
      moved = q.choices.some((c) => this.droppedOn[c.blockId]);
      // Items that only stay on their own target: a wrong answer is one
      // item placed and the others left out.
      const owned = q.choices.filter((c) => c.targetId);
      if (!moved && !right && owned.length > 1) { this.dropBlock(owned[0].blockId, owned[0].targetId!); moved = Boolean(this.droppedOn[owned[0].blockId]); }
      // A wrong answer still has to put something somewhere.
      if (!moved && !right) return false;
      return moved || right;
    }
    const block = q.entryBlockId ? this.findBlock(q.entryBlockId) : undefined;
    const answer = (q.answers ?? []).find((a) => a.trim());
    if (!block || !answer) return false;
    const value = right ? answer : `${answer} (not this)`;
    const bound = (block.props as { variableId?: string }).variableId;
    if (bound) this.setVariable(bound, value); else this.setVariableByName(textEntryVariableName(block.id), value);
    return true;
  }

  blockHasClickTrigger(blockId: string): boolean {
    return this.liveTriggers().some(
      (t) => t.event === 'onClick' && t.sourceBlockId === blockId && !t.hotspotId
    );
  }

  slideVisited(slideId: string): boolean {
    return this.viewedSlideIds.has(slideId);
  }

  // Fire hover / double-click triggers for a source block.
  hoverBlock(blockId: string): void {
    const matches = this.liveTriggers().filter(
      (t) => t.event === 'onHover' && t.sourceBlockId === blockId
    );
    if (matches.length) { this.runTriggers(matches, 0); this.emit(); }
  }

  leaveBlock(blockId: string): void {
    const matches = this.liveTriggers().filter(
      (t) => t.event === 'onMouseLeave' && t.sourceBlockId === blockId
    );
    if (matches.length) { this.runTriggers(matches, 0); this.emit(); }
  }

  // The Player reports an audio or video block that played to its end, and
  // focus leaving a block (a text field losing focus, say).
  mediaEnded(blockId: string): void {
    const matches = this.liveTriggers().filter((t) => t.event === 'onMediaEnd' && t.sourceBlockId === blockId);
    if (matches.length) { this.runTriggers(matches, 0); this.emit(); }
  }

  blockLostFocus(blockId: string): void {
    const matches = this.liveTriggers().filter((t) => t.event === 'onLoseFocus' && t.sourceBlockId === blockId);
    if (matches.length) { this.runTriggers(matches, 0); this.emit(); }
  }

  doubleClickBlock(blockId: string): void {
    const matches = this.liveTriggers().filter(
      (t) => t.event === 'onDoubleClick' && t.sourceBlockId === blockId
    );
    if (matches.length) { this.whyBegin('doubleClick', { blockId }); this.runTriggers(matches, 0); this.whyEnd(); this.emit(); }
  }

  // Right-click (or long press) on a block. Returns true when a trigger
  // listens for it, so the Player only swallows the browser's own menu then.
  rightClickBlock(blockId: string): boolean {
    const matches = this.liveTriggers().filter((t) => t.enabled !== false && t.event === 'onRightClick' && t.sourceBlockId === blockId);
    if (!matches.length) return false;
    this.whyBegin('rightClick', { blockId }); this.runTriggers(matches, 0); this.whyEnd(); this.emit();
    return true;
  }

  hasRightClickTrigger(blockId: string): boolean {
    // Disabled triggers don't count, so the browser menu stays for them.
    return this.liveTriggers().some((t) => t.enabled !== false && t.event === 'onRightClick' && t.sourceBlockId === blockId);
  }

  // A click on the slide, with every block it landed in (innermost first).
  // "Clicks outside" triggers fire for each source block it missed.
  // Called before the click's own triggers run, so a layer that this
  // click opens does not hear the click that opened it.
  // `at` is the click in slide coordinates (a pointer click); an object
  // with no triggers of its own lets clicks through to the slide, so the
  // point decides whether the click landed on it.
  clickedOnSlide(hitIds: string[], at?: { x: number; y: number }): void {
    // Only while the object is showing: in Storyline the trigger belongs to
    // the object's layer, so a hidden layer does not listen.
    const shown = (id: string) => {
      const slides = [this.currentSlide(), this.getLightbox()].filter((x): x is Slide => !!x);
      const layer = slides.flatMap((sl) => sl.layers).find((l) => walk(l.blocks).some((b) => b.id === id));
      return !!layer && (this.snapshot.layerVisible[layer.id] ?? true) && this.isBlockVisible(id) && this.getBlockState(id) !== 'hidden';
    };
    const inside = (id: string) => {
      if (!at) return false;
      const r = this.modelRect(id);
      return !!r && at.x >= r.x && at.x <= r.x + r.w && at.y >= r.y && at.y <= r.y + r.h;
    };
    const matches = this.liveTriggers().filter((t) => t.enabled !== false && t.event === 'onClickOutside' && !!t.sourceBlockId && !hitIds.includes(t.sourceBlockId) && shown(t.sourceBlockId) && !inside(t.sourceBlockId));
    if (matches.length) { this.runTriggers(matches, 0); this.emit(); }
  }

  mouseLeftSlide(): void {
    const matches = this.liveTriggers().filter((t) => t.event === 'onMouseLeaveSlide');
    if (matches.length) { this.runTriggers(matches, 0); this.emit(); }
  }

  // Any swipe trigger on this slide, in any direction. When there is one the
  // Player listens for swipes even if swipe navigation is off.
  hasSwipeTriggers(dirs?: SwipeDir[]): boolean {
    return this.liveTriggers().some((t) => t.enabled !== false && t.event === 'onSwipe' && (!dirs || dirs.includes(t.swipeDir ?? 'left')));
  }

  // A touch swipe. Returns true when a trigger for that direction ran its
  // conditions and passed, which replaces the default swipe navigation (the
  // same rule as onNext / onBack).
  swipe(dir: SwipeDir): boolean {
    const matches = this.liveTriggers().filter((t) => t.event === 'onSwipe' && (t.swipeDir ?? 'left') === dir);
    if (!matches.length) return false;
    const handled = matches.some((t) => t.enabled !== false && this.conditionsPass(t.conditions, t.conditionLogic ?? 'and'));
    this.whyBegin('swipe', { swipeDir: dir }); this.runTriggers(matches, 0); this.whyEnd(); this.emit();
    return handled;
  }

  blockHasInteractionTrigger(blockId: string): boolean {
    return this.liveTriggers().some(
      (t) => (t.event === 'onClick' || t.event === 'onHover' || t.event === 'onMouseLeave' || t.event === 'onDoubleClick') && t.sourceBlockId === blockId && !t.hotspotId
    );
  }

  setVariable(variableId: string, value: VariableValue, depth = 0): void {
    this.snapshot = {
      ...this.snapshot,
      variables: { ...this.snapshot.variables, [variableId]: value }
    };
    const slide = this.currentSlide();
    const matches = slide.triggers.filter(
      (t) => t.event === 'onVariableChange' &&
        (t.watchVariableId === undefined || t.watchVariableId === '' || t.watchVariableId === variableId)
    );
    this.runTriggers(matches, depth);
    this.emit();
  }

  // The player's clock calls this when a slide's timeline starts playing
  // (including after a restart); onTimelineStart triggers fire.
  timelineStarted(): void {
    const slide = this.currentSlide();
    const matches = slide.triggers.filter((t) => t.event === 'onTimelineStart');
    if (!matches.length) return;
    this.runTriggers(matches, 0);
    this.emit();
  }

  // The player's clock calls this once when a slide's timeline reaches its
  // end; onTimelineEnd triggers on the current slide fire.
  // `exited` are the blocks that stay to the end, whose own timeline ends
  // with the slide's (Storyline's OnEnd on an object).
  timelineEnded(exited: string[] = []): void {
    const slide = this.currentSlide();
    const epoch = this.leaveEpoch;
    if (exited.length) this.runTriggers(slide.triggers.filter((t) => t.event === 'onBlockExits' && t.sourceBlockId && exited.includes(t.sourceBlockId)), 0);
    if (this.leaveEpoch !== epoch) { this.emit(); return; }
    this.runTriggers(slide.triggers.filter((t) => t.event === 'onTimelineEnd' && !t.layerId), 0);
    this.emit();
  }

  // A layer's own timeline reached its end (Storyline's OnEnd on a layer).
  layerTimelineEnded(layerId: string): void {
    if (!this.isLayerVisible(layerId)) return;
    this.runTriggers(this.currentSlide().triggers.filter((t) => t.event === 'onTimelineEnd' && t.layerId === layerId), 0);
    this.emit();
  }

  getBlockState(blockId: string): BlockState {
    return this.blockStates[blockId] ?? 'normal';
  }

  setBlockState(blockId: string, state: BlockState, depth = 0): void {
    if (this.blockStates[blockId] === state) return;
    this.blockStates[blockId] = state;
    // Selecting one member of a button set returns the others to Normal.
    const set = state === 'selected' ? this.findBlock(blockId)?.buttonSet : undefined;
    if (set) {
      for (const other of this.currentSlide().layers.flatMap((l) => walk(l.blocks))) {
        if (other.id !== blockId && other.buttonSet === set && this.getBlockState(other.id) === 'selected') this.setBlockState(other.id, 'normal', depth);
      }
    }
    // onStateAll triggers on the current slide. As in Storyline's published
    // player, every state change of a watched block checks the trigger again:
    // all of them in the state, any of them, or none of them.
    const matches = this.liveTriggers().filter((t) => {
      if (t.event !== 'onStateAll' || !t.watchBlockIds?.length || !t.watchState) return false;
      if (t.watchMode === 'any') return t.watchBlockIds.includes(blockId) && t.watchBlockIds.some((id) => this.getBlockState(id) === t.watchState);
      if (t.watchMode === 'none') return t.watchBlockIds.includes(blockId) && t.watchBlockIds.every((id) => this.getBlockState(id) !== t.watchState);
      return t.watchBlockIds.includes(blockId) && t.watchBlockIds.every((id) => this.getBlockState(id) === t.watchState);
    });
    this.runTriggers(matches, depth + 1);
    this.emit();
  }

  isPlayerButtonHidden(button: 'next' | 'back' | 'submit'): boolean {
    return this.playerButtonsHidden[button];
  }

  isPlayerButtonEnabled(button: 'next' | 'back' | 'submit'): boolean {
    return this.playerButtons[button];
  }

  // Move relative to the current slide. Stops at either end rather than
  // wrapping. Used by the next/prev trigger actions and by forge.nextSlide().
  stepSlide(delta: 1 | -1, depth = 0): void {
    const target = this.neighborSlideId(this.snapshot.slideId, delta);
    if (target) this.enterSlide(target, depth);
  }

  // A learner follows a link in text that leads to a slide. A link to the
  // slide it is on starts that slide over, as Storyline's does.
  followSlideLink(to: SlideLink): void {
    if (to === 'next' || to === 'previous') this.stepSlide(to === 'next' ? 1 : -1);
    else {
      const id = this.jumpTarget(to.slideId);
      const again = id === this.snapshot.slideId;
      this.enterSlide(id);
      if (again) this.emitEffect({ type: 'restartTimeline' });
    }
    this.emit();
  }

  // The player reports a keydown. Returns true when a trigger on this slide
  // handled it, so the player can stop the browser scrolling on Space/arrows.
  // combo: the same press with its modifiers ('Shift+a'). A trigger on the
  // combination wins over one on the plain key. key is '' when Ctrl or Alt
  // is held, since the plain key was not what the learner pressed.
  keyPress(key: string, combo = ''): boolean {
    const on = (k: string) => (k ? this.liveTriggers().filter((t) => t.event === 'onKeyPress' && t.key !== undefined && normalKey(t.key) === normalKey(k)) : []);
    const exact = on(combo);
    const matches = exact.length ? exact : on(key);
    // A shortcut key question takes the key as the answer.
    const q = this.slideQuestion();
    const answers = key !== '' && q?.kind === 'shortcutKey' && !!q.key && isAnswerKey(key) && !this.questionLocked();
    if (!matches.length && !answers) return false;
    this.whyBegin('key', { key: exact.length ? combo : key });
    if (answers) this.gradeQuestion(0, sameKey(key, q!.key!), key);
    this.runTriggers(matches, 0);
    this.whyEnd();
    this.emit();
    return true;
  }

  // The player's Next (1) or Back (-1) was pressed. A slide can take the
  // button over with an onNext / onBack trigger whose conditions pass; then
  // those run and the default move is skipped. Returns true when handled.
  pressNav(dir: 1 | -1): boolean {
    // Review owns Next and Back (the walk between question slides).
    if (this.reviewInfo()) return false;
    const all = this.navTriggers(dir);
    const matches = all.filter((t) => this.conditionsPass(t.conditions, t.conditionLogic ?? 'and'));
    if (all.length) {
      // Triggers held back here never reach runTriggers; log them now.
      this.whyBegin(dir === 1 ? 'next' : 'back');
      for (const t of all) if (!matches.includes(t)) this.whyStep(t);
    }
    if (!matches.length) { this.whyEnd(); if (all.length && this.whyOn) this.emit(); return false; }
    this.runTriggers(matches, 0);
    this.whyEnd();
    this.emit();
    return true;
  }

  hasNavTrigger(dir: 1 | -1): boolean {
    return this.navTriggers(dir).length > 0;
  }

  private navTriggers(dir: 1 | -1): Trigger[] {
    const event = dir === 1 ? 'onNext' : 'onBack';
    return this.currentSlide().triggers.filter((t) => t.event === event && t.enabled !== false);
  }

  submit(): void {
    const slide = this.currentSlide();
    this.whyBegin('submit');
    const epoch = this.leaveEpoch;
    this.gradeQuestion(0);
    if (this.leaveEpoch === epoch) this.runTriggers(slide.triggers.filter((t) => t.event === 'onSubmit'), 0);
    this.whyEnd();
    this.emit();
  }

  // The player's clock reports timeline threshold crossings each tick.
  // `span` is the [previous, current] playhead of a forward tick; a
  // "timeline reaches N seconds" trigger fires when N falls inside it (0 s
  // fires on the first tick from the start, like a cue at 0).
  timelineCrossings(entered: string[], animDone: string[], cues: string[] = [], span?: [number, number], exited: string[] = []): void {
    const slide = this.currentSlide();
    const crossed = (at: number) => !!span && (span[0] < at || (at <= 0 && span[0] <= 0)) && span[1] >= at;
    const timed = span ? slide.triggers.some((t) => t.event === 'onTimelineTime') : false;
    if (!entered.length && !animDone.length && !cues.length && !exited.length && !timed) return;
    const fired = slide.triggers.filter(
      (t) =>
        (t.event === 'onTimelineTime' && crossed(t.time ?? 0)) ||
        (t.event === 'onBlockEnters' && t.sourceBlockId && entered.includes(t.sourceBlockId)) ||
        (t.event === 'onBlockExits' && t.sourceBlockId && exited.includes(t.sourceBlockId)) ||
        (t.event === 'onAnimationComplete' && t.sourceBlockId && animDone.includes(t.sourceBlockId)) ||
        (t.event === 'onCuePoint' && t.cueId && cues.includes(t.cueId))
    );
    if (fired.length) {
      this.runTriggers(fired, 0);
      this.emit();
    }
  }

  // Public single-condition check, shared with UI that needs to react to a
  // variable outside the trigger system (e.g. conditional player-button
  // emphasis).
  checkCondition(c: Condition): boolean {
    return this.conditionsPass([c]);
  }

  setVariableByName(name: string, value: VariableValue): void {
    const v = this.project.variables.find((vr) => vr.name === name);
    if (v) this.setVariable(v.id, value);
  }

  // Internals ----------------------------------------------------------------

  private findBlock(blockId: string) {
    for (const s of this.project.slides) {
      for (const l of s.layers) {
        const b = walk(l.blocks).find((bl) => bl.id === blockId);
        if (b) return b;
      }
    }
    return undefined;
  }

  private conditionsPass(conditions: Condition[], logic: 'and' | 'or' = 'and'): boolean {
    if (conditions.length === 0) return true;
    const test = (c: Condition): boolean => {
      // Block-state condition: "block X is (not) in state S".
      if (c.blockId) {
        const match = this.getBlockState(c.blockId) === (c.blockState ?? 'visited');
        return (c.operator ?? 'eq') === 'ne' ? !match : match;
      }
      const actual = c.builtIn ? this.builtInValue(c.builtIn) : c.score ? (this.scoreOf(c.quizId) ?? 0) : this.snapshot.variables[c.variableId];
      const expected = c.compareVariableId ? this.snapshot.variables[c.compareVariableId] : c.value !== undefined ? c.value : c.equals;
      const s = (v: unknown) => String(v ?? '').toLowerCase();
      switch (c.operator ?? 'eq') {
        case 'eq': return actual === expected;
        case 'ne': return actual !== expected;
        case 'gt': return Number(actual) > Number(expected);
        case 'lt': return Number(actual) < Number(expected);
        case 'gte': return Number(actual) >= Number(expected);
        case 'lte': return Number(actual) <= Number(expected);
        case 'eqIgnoreCase': return s(actual) === s(expected);
        case 'neIgnoreCase': return s(actual) !== s(expected);
        case 'contains': return s(actual).includes(s(expected));
        case 'notContains': return !s(actual).includes(s(expected));
        case 'startsWith': return s(actual).startsWith(s(expected));
        case 'endsWith': return s(actual).endsWith(s(expected));
        case 'between': return Number(actual) >= Number(expected) && Number(actual) <= Number(c.value2);
        case 'isEmpty': return actual === undefined || actual === '' || actual === false;
        case 'notEmpty': return !(actual === undefined || actual === '' || actual === false);
        default: return false;
      }
    };
    return logic === 'or' ? conditions.some(test) : conditions.every(test);
  }

  private runTriggers(triggers: Trigger[], depth: number): void {
    if (depth > MAX_DEPTH) {
      console.warn('Midline runtime: trigger depth cap reached, stopping.');
      return;
    }
    const epoch = this.leaveEpoch;
    for (const trigger of triggers) {
      if (this.leaveEpoch !== epoch) {
        // An earlier trigger left the slide: the rest of this event is dropped.
        if (this.whyNow) this.whyNow.steps.push({ triggerId: trigger.id, result: 'left' });
        continue;
      }
      this.whyStep(trigger);
      if (trigger.enabled === false) continue;
      if (!this.conditionsPass(trigger.conditions, trigger.conditionLogic ?? 'and')) continue;
      for (const action of trigger.actions) {
        this.applyAction(action, depth + 1, trigger.sourceBlockId);
        if (this.leaveEpoch !== epoch) break;
      }
    }
  }

  // Start one quiz over and leave the others as they are.
  private resetOneQuiz(quiz: Quiz): void {
    const ids = this.quizQuestionIds(quiz);
    for (const id of ids) {
      delete this.answers[id]; delete this.earned[id]; delete this.attempts[id];
      delete this.kept[id]; delete this.answerKept[id];
    }
    for (const slideId of quizSlideIds(this.project, quiz)) {
      delete this.questionAnswers[slideId]; delete this.slideDrops[slideId]; delete this.slideMemory[slideId];
    }
    // Starting a blended quiz over starts the quizzes in it over too.
    for (const q of [quiz, ...blendParts(this.project, quiz)]) {
      delete this.quizClock[q.id];
      this.quizSubmitted.delete(q.id);
      if (this.timeUpQuiz === q.id) this.timeUpQuiz = null;
    }
    this.review = null;
    this.hotspotPoint = null;
    this.lastCorrect = false;
    // The course score: gone when nothing it counts is answered any more.
    if (!this.scoredIds().some((id) => id in this.answers)) { this.lastScore = 0; this.scoreSet = false; }
    else if (this.project.completion?.autoScore) this.recomputeAutoScore();
    this.emit();
  }

  // A results block's buttons: Review, Retry (reset results, then the first
  // question) and Print, run as one learner event.
  resultsButton(kind: 'review' | 'retry' | 'print', quizId?: string): void {
    const q = this.quizById(quizId) ? { quizId } : {};
    if (kind === 'review') this.applyAction({ type: 'reviewResults', ...q }, 0);
    else if (kind === 'print') this.applyAction({ type: 'printResults', ...q }, 0);
    else {
      const first = this.questionResults(quizId)[0]?.slideId;
      this.applyAction({ type: 'resetQuiz', ...q }, 0);
      if (first) this.enterSlide(first, 0);
    }
    this.emit();
  }

  // One action from author JavaScript (Storyline's showLayer(), jumpToSlide()
  // and so on), run as its own event.
  runAction(action: Action): void {
    this.applyAction(action, 0);
    this.emit();
  }

  private applyAction(action: Action, depth: number, sourceBlockId?: string): void {
    // Resolve the "this object" (self) target to the trigger's source block.
    // If there is no source (e.g. onSlideLoad), a self target is a harmless
    // no-op rather than an error.
    const self = (blockId: string) => (blockId === SELF_TARGET ? (sourceBlockId ?? '') : blockId);
    switch (action.type) {
      case 'showLayer': {
        const wasShown = this.snapshot.layerVisible[action.layerId] === true;
        const layers = this.currentSlide().layers;
        const shown = layers.find((l) => l.id === action.layerId);
        // "Hide other slide layers": every other layer except the base goes.
        const others = shown?.hideOthers
          ? Object.fromEntries(layers.slice(1).filter((l) => l.id !== action.layerId).map((l) => [l.id, false]))
          : {};
        this.snapshot = {
          ...this.snapshot,
          layerVisible: { ...this.snapshot.layerVisible, ...others, [action.layerId]: true }
        };
        // "When this layer is shown" triggers (Storyline: when the layer's
        // timeline starts). Only on the hidden -> shown edge.
        if (!wasShown) {
          this.runTriggers(this.liveTriggers().filter((t) => t.event === 'onLayerShown' && t.layerId === action.layerId), depth);
        }
        break;
      }
      case 'hideLayer':
        this.snapshot = {
          ...this.snapshot,
          layerVisible: { ...this.snapshot.layerVisible, [action.layerId]: false }
        };
        break;
      case 'showBlock':
        this.snapshot = {
          ...this.snapshot,
          blockVisible: { ...this.snapshot.blockVisible, [self(action.blockId)]: true }
        };
        break;
      case 'hideBlock':
        this.snapshot = {
          ...this.snapshot,
          blockVisible: { ...this.snapshot.blockVisible, [self(action.blockId)]: false }
        };
        break;
      case 'goToSlide':
        // A jump even when it lands on the slide it started from: the slide
        // is entered afresh, so the rest of the event is dropped. Restart
        // slide is the one re-entry that keeps going.
        {
          const to = this.jumpTarget(action.slideId);
          if (to === this.snapshot.slideId && this.project.slides.some((sl) => sl.id === to)) this.leaveEpoch++;
          this.enterSlide(to, depth);
        }
        break;
      case 'goToScene': {
        // The scene's first slide the learner can reach (a bank's draw can
        // leave some out).
        const group = sceneGroups(this.project).find((g) => g.scene?.id === action.sceneId);
        const first = group?.slides.find((sl) => this.order.includes(sl.id));
        if (!first) break;
        if (first.id === this.snapshot.slideId) this.leaveEpoch++;
        this.enterSlide(first.id, depth);
        break;
      }
      case 'setVariable':
        this.setVariable(action.variableId, action.value, depth);
        break;
      case 'adjustVariable': {
        const current = Number(this.snapshot.variables[action.variableId] ?? 0);
        this.setVariable(action.variableId, current + action.delta, depth);
        break;
      }
      case 'completeCourse':
        this.completeCourse();
        break;
      case 'setScore': {
        this.applyScore(action.score);
        break;
      }
      case 'openUrl':
        if (typeof window !== 'undefined') window.open(action.url, '_blank', 'noopener');
        break;
      case 'openFile': {
        const res = this.project.resources?.find((r) => r.id === action.resourceId);
        if (res?.url && typeof window !== 'undefined') openResourceFile(res.url, res.title);
        break;
      }
      case 'sendEmail': {
        const href = mailtoHref(action);
        if (href && typeof window !== 'undefined') window.open(href, '_blank', 'noopener');
        break;
      }
      case 'toggleBlock': {
        const id = self(action.blockId);
        const visible = this.snapshot.blockVisible[id] ?? true;
        this.snapshot = {
          ...this.snapshot,
          blockVisible: { ...this.snapshot.blockVisible, [id]: !visible }
        };
        break;
      }
      case 'setState':
        this.setBlockState(self(action.blockId), action.state, depth);
        break;
      case 'setPlayerButton':
        this.playerButtons[action.button] = action.enabled;
        this.playerButtonsHidden[action.button] = !action.enabled && Boolean(action.hidden);
        break;
      case 'playAudio':
      case 'pauseAudio':
      case 'stopMedia':
      case 'setFocus':
      case 'pulseBlock':
      case 'playMotion':
      case 'model3d':
        // Carry a blockId; resolve "self" before handing to the Player so the
        // live-effect handler always sees a concrete id.
        this.emitEffect({ ...action, blockId: self(action.blockId) });
        break;
      case 'nextSlide':
        this.stepSlide(1, depth);
        break;
      case 'prevSlide':
        this.stepSlide(-1, depth);
        break;
      case 'restartSlide':
        // enterSlide resets layers, block states and player buttons; the
        // Player owns the clock, so it is told to rewind separately.
        this.enterSlide(this.snapshot.slideId, depth);
        this.emitEffect({ type: 'restartTimeline' });
        break;
      case 'resetBlock': {
        const id = self(action.blockId);
        const { [id]: _state, ...states } = this.blockStates;
        this.blockStates = states;
        delete this.kept[id];
        const { [id]: _vis, ...visible } = this.snapshot.blockVisible;
        this.snapshot = { ...this.snapshot, blockVisible: visible };
        break;
      }
      case 'resetVariable': {
        const v = this.project.variables.find((vr) => vr.id === action.variableId);
        if (v) this.setVariable(v.id, this.starts[v.id] ?? v.defaultValue, depth);
        break;
      }
      case 'mathVariable': {
        const next = variableMath(action, (id) => this.snapshot.variables[id] ?? this.project.variables.find((vr) => vr.id === id)?.defaultValue);
        if (next !== undefined) this.setVariable(action.variableId, next, depth);
        break;
      }
      case 'openLightbox':
        this.openLightbox(action.slideId, depth);
        break;
      case 'closeLightbox':
        this.closeLightbox();
        break;
      case 'markCorrect':
      case 'markIncorrect':
        this.reportInteraction(slideQuestionId(this.currentSlide().id), action.type === 'markCorrect' ? 'correct' : 'incorrect', action.type === 'markCorrect');
        break;
      case 'submitQuestion':
        this.gradeQuestion(depth + 1);
        break;
      case 'resetQuiz':
        if (this.quizById(action.quizId)) { this.resetOneQuiz(this.quizById(action.quizId)!); break; }
        // Start the quiz over: no answers, no attempts used, no score yet.
        this.quizClock = {};
        this.quizSubmitted = new Set();
        this.timeUpQuiz = null;
        this.answers = {};
        this.earned = {};
        this.attempts = {};
        this.lastScore = 0;
        this.scoreSet = false;
        this.review = null;
        this.questionAnswers = {};
        this.hotspotPoint = null;
        this.slideDrops = {};
        // The questions start fresh too, even on a slide set to resume.
        for (const id of gradedBlockIds(this.project)) { delete this.kept[id]; delete this.answerKept[id]; }
        this.lastCorrect = false;
        this.slideMemory = {};
        this.emit();
        break;
      case 'submitResults':
        this.submitResults(action.quizId);
        break;
      case 'reviewResults':
        this.startReview(depth, action.quizId);
        break;
      case 'printResults':
      case 'backgroundAudio':
      case 'printSlide':
        // The music and the page to print belong to the Player.
        this.emitEffect(action);
        break;
      case 'executeJs':
      case 'exitCourse':
        if (action.type === 'exitCourse') this.leaveEpoch++;
        // Both need the live page (script scope with gsap, the tracking
        // adapter, the window), which the Player owns. A script also learns
        // which object's trigger ran it (Storyline's triggerObject).
        this.emitEffect(action.type === 'executeJs' && sourceBlockId ? { ...action, sourceBlockId } : action);
        break;
      case 'pauseTimeline':
      case 'resumeTimeline':
      case 'seekTimeline':
      case 'restartTimeline':
        // These touch the live player (the clock), which the runtime doesn't
        // own - hand them to the Player.
        this.emitEffect(action);
        break;
    }
  }

  // The Player registers a handler for actions that manipulate live player
  // objects (audio playback, the timeline clock, one-shot emphasis). The
  // first slide's onSlideLoad runs inside the constructor, before the Player
  // has mounted and registered - buffer those effects and flush on register
  // so slide-1 playMotion/playAudio aren't lost.
  private effectHandler: ((action: Action) => void) | null = null;
  private pendingEffects: Action[] = [];
  private emitEffect(action: Action): void {
    if (this.effectHandler) this.effectHandler(action);
    else this.pendingEffects.push(action);
  }
  onEffect(fn: (action: Action) => void): () => void {
    this.effectHandler = fn;
    const queued = this.pendingEffects.splice(0);
    queued.forEach((a) => fn(a));
    return () => { if (this.effectHandler === fn) this.effectHandler = null; };
  }
}

// The value a mathVariable action leaves in its variable, or undefined when
// there is nothing sensible to do (dividing by zero, a missing source).
// Numbers stay numbers; a result that isn't finite is dropped.
export function variableMath(
  action: Extract<Action, { type: 'mathVariable' }>,
  read: (variableId: string) => VariableValue | undefined,
  random: () => number = Math.random
): VariableValue | undefined {
  const current = read(action.variableId);
  // Each operation keeps the variable's own type: number math only on
  // numbers, toggle only on true / false. Anything else does nothing.
  if (action.op === 'toggle' ? typeof current !== 'boolean' : action.op !== 'copy' && typeof current !== 'number') return undefined;
  const n = Number(current ?? 0) || 0;
  let by = Number(action.value ?? 0);
  // "By the value of another variable" for the arithmetic operations.
  if (action.fromVariableId && action.op !== 'copy' && action.op !== 'random' && action.op !== 'toggle') {
    const v = read(action.fromVariableId);
    if (v === undefined) return undefined;
    by = Number(v) || 0;
  }
  let out: number;
  switch (action.op) {
    case 'add': out = n + by; break;
    case 'subtract': out = n - by; break;
    case 'toggle': return !(current === true || current === 'true');
    case 'copy': {
      if (!action.fromVariableId) return undefined;
      const v = read(action.fromVariableId);
      if (v === undefined) return undefined;
      // Keep the target's own type: a number copied into text becomes text.
      if (typeof current === 'number') return Number(v) || 0;
      if (typeof current === 'boolean') return v === true || v === 'true';
      return String(v);
    }
    case 'multiply': out = n * by; break;
    case 'divide': if (by === 0) return undefined; out = n / by; break;
    case 'modulus': if (by === 0) return undefined; out = n % by; break;
    case 'random': {
      const lo = Math.ceil(Math.min(by, Number(action.max ?? by)));
      const hi = Math.floor(Math.max(by, Number(action.max ?? by)));
      // No whole number between the bounds (1.2 to 1.8): nothing to draw,
      // the same as the Storyline export.
      if (hi < lo) return undefined;
      out = lo + Math.floor(random() * (hi - lo + 1));
      break;
    }
    default: return undefined;
  }
  return Number.isFinite(out) ? out : undefined;
}
