import type { Ask } from './ask';
import { AskError, readJson, type ModelImage } from './ask';
import type { ImportedQuestion } from '../publish/questionImport';
import type { TextUnit } from '../publish/courseText';

// The three jobs that are a single question to the AI and not a chat: alt
// text for a picture, quiz questions from the course's own words, and a
// translation of the course text. Each takes the `ask` to use, so the
// prompts and the checking of what comes back can be tested without a
// service.

// ---- alt text ----------------------------------------------------------------

export interface AltContext {
  courseTitle: string;
  slideName: string;
  // Other words on the slide, so the description fits what the slide says.
  nearby: string[];
}

export interface AltResult {
  alt: string;
  // The model judged the picture to be decoration (a divider, a texture).
  decorative: boolean;
}

export const ALT_MAX = 150;

const ALT_SYSTEM = `You write alt text for pictures in eLearning courses, for learners who use a screen reader.
Rules:
- One or two plain sentences, at most ${ALT_MAX} characters.
- Say what the picture shows that matters for the lesson. Read out any words in the picture that a learner needs.
- Do not start with "Image of", "Picture of" or "Photo of".
- Do not repeat the text that is already on the slide.
- If the picture is only decoration (a border, a background texture, a divider), answer with the single word DECORATIVE.
Answer with the alt text only: no quotes, no labels, no explanation.`;

export function cleanAltText(reply: string): AltResult {
  let alt = reply.trim().replace(/^alt(ernative)? text\s*:\s*/i, '').replace(/^["'“‘]+|["'”’]+$/g, '').replace(/\s+/g, ' ').trim();
  if (/^decorative\.?$/i.test(alt)) return { alt: '', decorative: true };
  alt = alt.replace(/^(an? )?(image|picture|photo|photograph|graphic) (of|showing) /i, '');
  if (alt) alt = alt[0].toUpperCase() + alt.slice(1);
  if (alt.length > ALT_MAX) {
    // Cut at the last sentence end or word that fits.
    const cut = alt.slice(0, ALT_MAX);
    const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
    alt = stop > 60 ? cut.slice(0, stop + 1) : `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '')}.`;
  }
  return { alt, decorative: false };
}

export async function writeAltText(ask: Ask, image: ModelImage, ctx: AltContext, signal?: AbortSignal): Promise<AltResult> {
  const nearby = ctx.nearby.map((t) => t.trim()).filter(Boolean).slice(0, 12).join('\n').slice(0, 1500);
  const text = `Course: ${ctx.courseTitle || 'Untitled'}\nSlide: ${ctx.slideName || 'Untitled'}\n${nearby ? `Text already on the slide:\n${nearby}\n` : ''}\nWrite the alt text for this picture.`;
  return cleanAltText(await ask({ system: ALT_SYSTEM, text, images: [image], effort: 'low' }, signal));
}

// ---- quiz questions ----------------------------------------------------------

export type QuizKind = 'mc' | 'mr' | 'tf' | 'fib';

export interface QuizRequest {
  source: string;
  count: number;
  kinds: QuizKind[];
}

export const QUIZ_KIND_LABELS: Record<QuizKind, string> = {
  mc: 'Multiple choice (one answer)',
  mr: 'Multiple response (several answers)',
  tf: 'True or false',
  fib: 'Fill in the blank'
};

export const QUIZ_SOURCE_MAX = 40000;

const QUIZ_SYSTEM = `You write quiz questions for eLearning courses. You are given the course's own text and write questions that check whether a learner understood it.
Rules:
- Every question must be answerable from the text given. Do not test anything the text does not say.
- Test understanding and use of the ideas, not recall of exact wording.
- Wrong choices must be plausible to someone who did not learn the material, and clearly wrong to someone who did. No "All of the above" or "None of the above". No joke choices.
- Keep the right answer about the same length as the wrong ones, and vary its position.
- Write in the same language as the text.
- Feedback is one short sentence: for a right answer, why it is right; for a wrong one, a pointer to the idea to look at again without giving the answer away.
Answer with JSON only, in this shape:
{"questions":[{"type":"mc","question":"...","choices":["...","...","...","..."],"answers":["the right choice, exactly as written in choices"],"correctFeedback":"...","incorrectFeedback":"..."}]}
Types: "mc" has 3 or 4 choices and one answer. "mr" has 4 or 5 choices and two or more answers. "tf" is a statement; answers is ["True"] or ["False"] and choices is left out. "fib" is a sentence with ___ where one word or short phrase is missing; answers lists every wording to accept and choices is left out.`;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

// What came back, checked: a question that would give a wrong answer key is
// dropped, with a line saying why.
export function readQuestions(reply: string, kinds: QuizKind[]): { questions: ImportedQuestion[]; warnings: string[] } {
  const body = readJson(reply) as { questions?: unknown } | unknown[];
  const raw = Array.isArray(body) ? body : Array.isArray(body?.questions) ? body.questions as unknown[] : null;
  if (!raw) throw new AskError('unreadable', 'The AI answered in a form Midline could not read. Try again.');
  const questions: ImportedQuestion[] = [];
  const warnings: string[] = [];
  raw.forEach((item, i) => {
    const r = (item ?? {}) as Record<string, unknown>;
    const n = i + 1;
    const kind = str(r.type).toLowerCase() as QuizKind;
    const question = str(r.question);
    if (!question) { warnings.push(`Question ${n} had no text and was left out.`); return; }
    if (!(['mc', 'mr', 'tf', 'fib'] as string[]).includes(kind)) { warnings.push(`Question ${n} was a kind Midline did not ask for and was left out.`); return; }
    if (kinds.length && !kinds.includes(kind)) { warnings.push(`Question ${n} was a kind you did not ask for and was left out.`); return; }
    const q: ImportedQuestion = { kind, question, choices: [], answers: [] };
    const fc = str(r.correctFeedback), fi = str(r.incorrectFeedback);
    if (fc) q.feedbackCorrect = fc;
    if (fi) q.feedbackIncorrect = fi;
    const answers = list(r.answers ?? r.answer);
    if (kind === 'mc' || kind === 'mr') {
      const choices = [...new Set(list(r.choices))];
      if (choices.length < 2) { warnings.push(`Question ${n} had fewer than two choices and was left out.`); return; }
      const find = (a: string) => choices.find((c) => c.toLowerCase() === a.toLowerCase());
      const right = [...new Set(answers.map(find))];
      if (!right.length || right.some((a) => !a)) { warnings.push(`Question ${n} named a right answer that is not one of its choices and was left out.`); return; }
      if (right.length === choices.length) { warnings.push(`Question ${n} marked every choice as right and was left out.`); return; }
      q.choices = choices;
      q.answers = right as string[];
      q.kind = right.length > 1 ? 'mr' : kind === 'mr' && right.length === 1 ? 'mc' : kind;
    } else if (kind === 'tf') {
      const a = (answers[0] ?? '').toLowerCase();
      if (a !== 'true' && a !== 'false') { warnings.push(`Question ${n} is true or false but did not say which, and was left out.`); return; }
      q.choices = ['True', 'False'];
      q.answers = [a === 'true' ? 'True' : 'False'];
    } else {
      if (!answers.length) { warnings.push(`Question ${n} is a fill in the blank with no answer and was left out.`); return; }
      q.answers = answers;
    }
    questions.push(q);
  });
  return { questions, warnings };
}

export async function writeQuestions(ask: Ask, r: QuizRequest, signal?: AbortSignal): Promise<{ questions: ImportedQuestion[]; warnings: string[] }> {
  const kinds = r.kinds.length ? r.kinds : (['mc'] as QuizKind[]);
  const count = Math.max(1, Math.min(20, Math.round(r.count) || 5));
  const source = r.source.trim().slice(0, QUIZ_SOURCE_MAX);
  const text = `Write ${count} ${count === 1 ? 'question' : 'questions'}. Use only these types: ${kinds.map((k) => `"${k}"`).join(', ')}${kinds.length > 1 ? ', mixed' : ''}.\n\nThe course text:\n\n${source}`;
  const out = readQuestions(await ask({ system: QUIZ_SYSTEM, text, effort: 'medium' }, signal), kinds);
  if (out.questions.length > count) out.questions = out.questions.slice(0, count);
  return out;
}

// ---- translation -------------------------------------------------------------

const TRANSLATE_SYSTEM = `You translate the text of eLearning courses. You are given a JSON object whose keys are ids and whose values are pieces of course text, and the language to translate into.
Rules:
- Answer with JSON only: an object with the same keys, each value translated.
- Keep every HTML tag exactly as it is, in the same order, around the matching words. Translate only the words between tags.
- Keep anything between percent signs (such as %Score%) or curly braces exactly as it is: those are variables.
- Keep line breaks, numbers, web addresses and email addresses.
- Use the natural, plain register of workplace training in the target language. Translate meaning, not word for word.
- A value that needs no translation (a name, a code) comes back unchanged.`;

const tagsOf = (s: string) => (s.match(/<[^>]+>/g) ?? []).map((t) => t.replace(/\s+/g, ' ').toLowerCase());
const varsOf = (s: string) => (s.match(/%[A-Za-z_][\w.]*%/g) ?? []).sort();
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

// A translation is used only when its tags and variables match the
// original's; one that lost a tag would break the slide's formatting.
export function acceptTranslation(unit: TextUnit, translated: unknown): string | null {
  if (typeof translated !== 'string' || !translated.trim()) return null;
  if (!same(varsOf(unit.text), varsOf(translated))) return null;
  if (unit.format === 'html' ? !same(tagsOf(unit.text), tagsOf(translated)) : /<[a-z/][^>]*>/i.test(translated) && !/<[a-z/][^>]*>/i.test(unit.text)) return null;
  return translated;
}

export function translationBatches(units: TextUnit[], maxChars = 6000, maxUnits = 40): TextUnit[][] {
  const out: TextUnit[][] = [];
  let cur: TextUnit[] = [];
  let size = 0;
  for (const u of units) {
    if (!u.text.trim()) continue;
    if (cur.length && (size + u.text.length > maxChars || cur.length >= maxUnits)) { out.push(cur); cur = []; size = 0; }
    cur.push(u);
    size += u.text.length;
  }
  if (cur.length) out.push(cur);
  return out;
}

export interface TranslateResult {
  translations: Map<string, string>;
  // Ids whose translation came back missing or with its tags changed.
  skipped: string[];
}

export async function translateUnits(ask: Ask, units: TextUnit[], language: string, onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<TranslateResult> {
  const batches = translationBatches(units);
  const total = batches.reduce((n, b) => n + b.length, 0);
  const translations = new Map<string, string>();
  const skipped: string[] = [];
  let done = 0;
  onProgress?.(0, total);
  for (const batch of batches) {
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    // Short keys: the real ids are long, and a model can mistype them.
    const keys = batch.map((_, i) => `t${i + 1}`);
    const payload = Object.fromEntries(batch.map((u, i) => [keys[i], u.text]));
    const reply = await ask({ system: TRANSLATE_SYSTEM, text: `Translate into ${language}.\n\n${JSON.stringify(payload, null, 1)}`, effort: 'low' }, signal);
    const body = readJson(reply) as Record<string, unknown>;
    batch.forEach((u, i) => {
      const t = acceptTranslation(u, body?.[keys[i]]);
      if (t === null) skipped.push(u.id); else translations.set(u.id, t);
    });
    done += batch.length;
    onProgress?.(done, total);
  }
  return { translations, skipped };
}
