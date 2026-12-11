import type { Block, FillBlankProps, MultipleChoiceProps, NumericRule, Slide, Variable } from '../schema/types';
import { createBlock, createSlide, fillBlankVariableName, mcVariableName, uid } from '../schema/factory';

// Questions from a spreadsheet (Storyline's Import Questions): an Excel
// workbook (.xlsx, first sheet), CSV, or tab-separated text. One question per row, with a
// header row naming the columns (any order, any case):
//   Type      MC (one answer), MR (several), TF (true/false),
//             FIB (typed text), NUM (typed number)
//   Question  the question text
//   Choices   the choices, separated by |  (or columns "Choice 1", "Answer 1"...)
//             A choice starting with * is a right answer when there is no
//             Answer column (Storyline's template marks them that way).
//   Answer    MC: the right choice's text or number. MR: several, split by |.
//             TF: True or False. FIB: accepted answers, split by |.
//             NUM: 5, or a range written 10..20
//   Correct feedback, Incorrect feedback   optional
// Each question becomes its own slide with a question block on it.

export interface ImportedQuestion {
  kind: 'mc' | 'mr' | 'tf' | 'fib' | 'num';
  question: string;
  choices: string[];
  answers: string[];
  numeric?: NumericRule;
  feedbackCorrect?: string;
  feedbackIncorrect?: string;
}

// RFC 4180 CSV (quotes, doubled quotes, newlines inside quotes), or tabs.
export function parseRows(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : firstLine.split('\t').length > firstLine.split(',').length ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const KINDS: Record<string, ImportedQuestion['kind']> = {
  mc: 'mc', 'multiple choice': 'mc', 'pick one': 'mc',
  mr: 'mr', 'multiple response': 'mr', 'pick many': 'mr',
  tf: 'tf', 'true/false': 'tf', 'true false': 'tf', 'true-false': 'tf',
  fib: 'fib', 'fill in the blank': 'fib', 'fill-in-the-blank': 'fib', 'fill in': 'fib',
  num: 'num', numeric: 'num'
};

const split = (s: string) => s.split('|').map((x) => x.trim()).filter(Boolean);

export function parseQuestions(text: string): { questions: ImportedQuestion[]; warnings: string[] } {
  return parseQuestionRows(parseRows(text));
}

export function parseQuestionRows(rows: string[][]): { questions: ImportedQuestion[]; warnings: string[] } {
  rows = rows.filter((r) => r.some((c) => (c ?? '').trim() !== ''));
  const warnings: string[] = [];
  if (rows.length < 2) return { questions: [], warnings: ['The file needs a header row and at least one question.'] };
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const cType = col('type', 'question type');
  const cQ = col('question', 'question text', 'prompt');
  const cA = col('answer', 'answers', 'correct', 'correct answer');
  const cChoices = col('choices', 'options');
  const choiceCols = head.map((h, i) => (/^(choice|option|answer)\s*\d+$/.test(h) ? i : -1)).filter((i) => i >= 0);
  const cFc = col('correct feedback', 'feedback correct', 'feedback (correct)');
  const cFi = col('incorrect feedback', 'feedback incorrect', 'feedback (incorrect)');
  if (cType < 0 || cQ < 0) return { questions: [], warnings: ['The header row needs at least "Type" and "Question" columns.'] };

  const questions: ImportedQuestion[] = [];
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (c: number) => (c >= 0 ? (r[c] ?? '').trim() : '');
    const kind = KINDS[get(cType).toLowerCase()];
    const question = get(cQ);
    if (!kind) { warnings.push(`Row ${line}: unknown type "${get(cType)}", skipped.`); return; }
    if (!question) { warnings.push(`Row ${line}: no question text, skipped.`); return; }
    const q: ImportedQuestion = { kind, question, choices: [], answers: [] };
    if (get(cFc)) q.feedbackCorrect = get(cFc);
    if (get(cFi)) q.feedbackIncorrect = get(cFi);
    const answer = get(cA);
    if (kind === 'mc' || kind === 'mr') {
      q.choices = cChoices >= 0 ? split(get(cChoices)) : choiceCols.map(get).filter(Boolean);
      // Storyline's template: the right choices start with *.
      const starred = q.choices.filter((c) => c.startsWith('*')).map((c) => c.slice(1).trim());
      q.choices = q.choices.map((c) => (c.startsWith('*') ? c.slice(1).trim() : c));
      if (q.choices.length < 2) { warnings.push(`Row ${line}: needs at least two choices, skipped.`); return; }
      if (!answer && starred.length) {
        q.answers = starred;
        if (kind === 'mc' && q.answers.length > 1) { warnings.push(`Row ${line}: a one-answer question marked ${q.answers.length} answers; it was made a multiple-response question.`); q.kind = 'mr'; }
        questions.push(q);
        return;
      }
      // An answer may be the choice's text or its number (1 = first choice).
      const picks = split(answer).map((a) => (/^\d+$/.test(a) && Number(a) >= 1 && Number(a) <= q.choices.length && !q.choices.includes(a) ? q.choices[Number(a) - 1] : a));
      const unknown = picks.filter((a) => !q.choices.some((c) => c.toLowerCase() === a.toLowerCase()));
      // One mistyped answer would quietly change the answer key, so the row is skipped.
      if (unknown.length || !picks.length) { warnings.push(`Row ${line}: the answer "${unknown[0] ?? answer}" isn't one of the choices, skipped.`); return; }
      q.answers = picks.map((a) => q.choices.find((c) => c.toLowerCase() === a.toLowerCase())!);
      if (kind === 'mc' && q.answers.length > 1) { warnings.push(`Row ${line}: a one-answer question listed ${q.answers.length} answers; it was made a multiple-response question.`); q.kind = 'mr'; }
    } else if (kind === 'tf') {
      const a = answer.toLowerCase();
      if (!['true', 'false', 't', 'f', 'yes', 'no'].includes(a)) { warnings.push(`Row ${line}: a true/false answer must be True or False, skipped.`); return; }
      q.choices = ['True', 'False'];
      q.answers = [['true', 't', 'yes'].includes(a) ? 'True' : 'False'];
    } else if (kind === 'fib') {
      q.answers = split(answer);
      if (!q.answers.length) { warnings.push(`Row ${line}: no accepted answers, skipped.`); return; }
    } else {
      const m = /^\s*(-?[\d.]+)\s*(?:\.\.|to)\s*(-?[\d.]+)\s*$/i.exec(answer);
      const one = Number(answer);
      if (m && Number.isFinite(Number(m[1])) && Number.isFinite(Number(m[2]))) q.numeric = { op: 'between', a: Number(m[1]), b: Number(m[2]) };
      else if (answer && Number.isFinite(one)) q.numeric = { op: 'eq', a: one };
      else { warnings.push(`Row ${line}: a numeric answer must be a number or a range like 10..20, skipped.`); return; }
    }
    questions.push(q);
  });
  return { questions, warnings };
}

// One slide per question, sized like the course's first slide.
export function questionSlides(questions: ImportedQuestion[], size: { width: number; height: number }, startNumber: number): { slides: Slide[]; variables: Variable[] } {
  const slides: Slide[] = [];
  const variables: Variable[] = [];
  questions.forEach((q, i) => {
    const slide = createSlide(`Question ${startNumber + i}`);
    slide.width = size.width; slide.height = size.height;
    let b: Block;
    if (q.kind === 'fib' || q.kind === 'num') {
      b = createBlock('fillBlank', 0, 0);
      const p = b.props as FillBlankProps;
      p.question = q.question.includes('___') ? q.question : `${q.question} ___`;
      p.correctAnswers = q.kind === 'fib' ? q.answers : [];
      if (q.numeric) p.numeric = q.numeric;
      if (q.feedbackCorrect) p.feedbackCorrect = q.feedbackCorrect;
      if (q.feedbackIncorrect) p.feedbackIncorrect = q.feedbackIncorrect;
      variables.push({ id: uid('var'), name: fillBlankVariableName(b.id), type: 'boolean', defaultValue: false });
    } else {
      b = createBlock('multipleChoice', 0, 0);
      const p = b.props as MultipleChoiceProps;
      p.question = q.question;
      p.choices = q.choices.map((text) => ({ id: uid('ch'), text }));
      p.correctChoiceIds = p.choices.filter((c) => q.answers.includes(c.text)).map((c) => c.id);
      p.allowMultiple = q.kind === 'mr';
      if (q.feedbackCorrect) p.feedbackCorrect = q.feedbackCorrect;
      if (q.feedbackIncorrect) p.feedbackIncorrect = q.feedbackIncorrect;
      variables.push({ id: uid('var'), name: mcVariableName(b.id), type: 'boolean', defaultValue: false });
    }
    b.name = q.kind === 'tf' ? 'True/False' : `Question ${startNumber + i}`;
    b.w = Math.min(760, size.width - 80);
    b.h = Math.min(q.kind === 'fib' || q.kind === 'num' ? 260 : 520, size.height - 80);
    b.x = Math.round((size.width - b.w) / 2);
    b.y = Math.round((size.height - b.h) / 2);
    slide.layers[0].blocks.push(b);
    slides.push(slide);
  });
  return { slides, variables };
}

// The first sheet of an Excel workbook as rows of text. Reads shared and
// inline strings, numbers and booleans; formulas give their saved value.
export async function xlsxRows(data: ArrayBuffer): Promise<string[][]> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(data);
  const read = async (name: string) => (await zip.file(name)?.async('string')) ?? '';
  const xml = (t: string) => new DOMParser().parseFromString(t, 'application/xml');
  const wb = xml(await read('xl/workbook.xml'));
  const first = wb.getElementsByTagName('sheet')[0];
  if (!first) throw new Error('The workbook has no sheets.');
  const rid = first.getAttribute('r:id') ?? first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const rels = xml(await read('xl/_rels/workbook.xml.rels'));
  let target = Array.from(rels.getElementsByTagName('Relationship')).find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target') ?? 'worksheets/sheet1.xml';
  target = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  const shared = Array.from(xml(await read('xl/sharedStrings.xml')).getElementsByTagName('si')).map((si) =>
    Array.from(si.getElementsByTagName('t')).filter((t) => t.parentElement?.tagName !== 'rPh').map((t) => t.textContent ?? '').join(''));
  const sheet = xml(await read(target));
  const colOf = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
  const rows: string[][] = [];
  for (const row of Array.from(sheet.getElementsByTagName('row'))) {
    const r = Number(row.getAttribute('r')) - 1 || rows.length;
    const out: string[] = [];
    let next = 0;
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const ref = c.getAttribute('r');
      const i = ref ? colOf(ref) : next;
      next = i + 1;
      const type = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      out[i] = type === 's' ? shared[Number(v)] ?? ''
        : type === 'inlineStr' ? Array.from(c.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('')
        : type === 'b' ? (v === '1' ? 'TRUE' : 'FALSE')
        : v;
    }
    rows[r] = Array.from(out, (x) => x ?? '');
  }
  return Array.from(rows, (x) => x ?? []);
}
