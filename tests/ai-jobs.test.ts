// The AI jobs outside the chat: alt text, quiz questions and translation.
// No service is called: `ask` is answered here.
import { acceptTranslation, cleanAltText, readQuestions, translateUnits, translationBatches, writeAltText, writeQuestions, ALT_MAX } from '../src/assistant/jobs';
import { AskError, readJson, type AskRequest } from '../src/assistant/ask';
import { claudeAsk } from '../src/assistant/claude';
import { applyTranslations, collectText } from '../src/publish/courseText';
import { questionSlides } from '../src/publish/questionImport';
import { explainError } from '../src/assistant/client';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const fails2 = async (name: string, fn: () => Promise<unknown> | unknown, kind: string) => {
  let got = '';
  try { await fn(); } catch (e) { got = e instanceof AskError ? e.kind : `other: ${(e as Error).message}`; }
  eq(name, got, kind);
};

async function main() {
  // ---- reading JSON out of a reply --------------------------------------------
  eq('plain JSON is read', readJson('{"a":1}'), { a: 1 });
  eq('JSON in a code fence with a line before it is read', readJson('Here you go:\n```json\n{"a":[1,2,{"b":"}"}]}\n```\nAnything else?'), { a: [1, 2, { b: '}' }] });
  eq('a bracket inside a string does not end it early', readJson('{"t":"a \\"quoted\\" } word"}'), { t: 'a "quoted" } word' });
  await fails2('words with no JSON are refused', () => readJson('I could not do that.'), 'unreadable');
  eq('an unreadable answer is explained plainly', explainError(new AskError('unreadable', 'The AI answered in a form Midline could not read. Try again.'), 'claude'), 'The AI answered in a form Midline could not read. Try again.');

  // ---- alt text ---------------------------------------------------------------
  eq('quotes and a label are taken off', cleanAltText('Alt text: "A forklift lifting a pallet."'), { alt: 'A forklift lifting a pallet.', decorative: false });
  eq('"Image of" is taken off and the first letter put right', cleanAltText('Image of a worker wearing a hard hat.'), { alt: 'A worker wearing a hard hat.', decorative: false });
  eq('DECORATIVE means no alt text', cleanAltText(' decorative. '), { alt: '', decorative: true });
  const long = cleanAltText(`${'A very long description of the picture that goes on. '.repeat(6)}`);
  eq('a long answer is cut at a sentence end', [long.alt.length <= ALT_MAX, long.alt.endsWith('.')], [true, true]);
  const sent: AskRequest[] = [];
  const alt = await writeAltText(async (r) => { sent.push(r); return 'A chart of sales by month.'; }, { mediaType: 'image/jpeg', data: 'AAAA' }, { courseTitle: 'Sales 101', slideName: 'Results', nearby: ['Sales rose in spring.', ' '] });
  eq('the answer comes back cleaned', alt, { alt: 'A chart of sales by month.', decorative: false });
  eq('the picture, the slide and its words go along', [sent[0].images?.length, sent[0].text.includes('Slide: Results'), sent[0].text.includes('Sales rose in spring.'), sent[0].effort], [1, true, true, 'low']);

  // ---- quiz questions ---------------------------------------------------------
  const reply = JSON.stringify({ questions: [
    { type: 'mc', question: 'What do you check first?', choices: ['The brakes', 'The radio', 'The paint'], answers: ['the brakes'], correctFeedback: 'Yes.', incorrectFeedback: 'Look at the checklist again.' },
    { type: 'mc', question: 'Bad key?', choices: ['A', 'B'], answers: ['C'] },
    { type: 'mr', question: 'Pick the PPE.', choices: ['Hard hat', 'Gloves', 'Scarf', 'Sandals'], answers: ['Hard hat', 'Gloves'] },
    { type: 'tf', question: 'Forklifts may carry passengers.', answers: ['false'] },
    { type: 'tf', question: 'No answer given.' },
    { type: 'fib', question: 'Sound the ___ at corners.', answers: ['horn', 'hooter'] },
    { type: 'essay', question: 'Describe a safe lift.' },
    { type: 'mc', question: 'All right?', choices: ['A', 'B'], answers: ['A', 'B'] },
    { type: 'mc', question: 'Two right', choices: ['A', 'B', 'C'], answers: ['A', 'B'] }
  ] });
  const read = readQuestions(reply, ['mc', 'mr', 'tf', 'fib']);
  eq('good questions are kept, in order', read.questions.map((q) => [q.kind, q.question]), [['mc', 'What do you check first?'], ['mr', 'Pick the PPE.'], ['tf', 'Forklifts may carry passengers.'], ['fib', 'Sound the ___ at corners.'], ['mr', 'Two right']]);
  eq('the answer is the choice as written, whatever its case', read.questions[0].answers, ['The brakes']);
  eq('true or false gets its two choices', [read.questions[2].choices, read.questions[2].answers], [['True', 'False'], ['False']]);
  eq('feedback comes along', [read.questions[0].feedbackCorrect, read.questions[0].feedbackIncorrect], ['Yes.', 'Look at the checklist again.']);
  eq('each dropped question says why', read.warnings.length, 4);
  eq('a wrong answer key is named', read.warnings[0], 'Question 2 named a right answer that is not one of its choices and was left out.');
  eq('a kind that was not asked for is left out', readQuestions(reply, ['tf']).questions.map((q) => q.kind), ['tf']);
  await fails2('an answer with no question list is refused', () => readQuestions('{"items":[]}', ['mc']), 'unreadable');
  const asked: AskRequest[] = [];
  const wrote = await writeQuestions(async (r) => { asked.push(r); return `\`\`\`json\n${reply}\n\`\`\``; }, { source: 'Check the brakes first.', count: 2, kinds: ['mc', 'tf'] });
  eq('no more questions than asked for', wrote.questions.length, 2);
  eq('the request names the count, the types and the text', [asked[0].text.includes('Write 2 questions'), asked[0].text.includes('"mc", "tf"'), asked[0].text.includes('Check the brakes first.')], [true, true, true]);
  const built = questionSlides(read.questions, { width: 960, height: 540 }, 4);
  const mc = built.slides[0].layers[0].blocks[0].props as any;
  eq('a question becomes a slide with the right answer marked', [built.slides.length, built.slides[0].name, mc.choices.find((c: any) => c.id === mc.correctChoiceIds[0]).text, mc.feedbackCorrect], [5, 'Question 4', 'The brakes', 'Yes.']);

  // ---- translation ------------------------------------------------------------
  const project: any = {
    id: 'p', title: 'Forklift safety', variables: [],
    slides: [{ id: 's1', name: 'Welcome', width: 960, height: 540, triggers: [], layers: [{ id: 'l', name: 'Base layer', visibleByDefault: true, blocks: [
      { id: 'b1', type: 'text', name: 'Intro', x: 0, y: 0, w: 10, h: 10, props: { html: '<p>Hello <strong>driver</strong>.</p>' } },
      { id: 'b2', type: 'button', name: 'Go', x: 0, y: 0, w: 10, h: 10, props: { label: 'Start' } },
      { id: 'b3', type: 'text', name: 'Score', x: 0, y: 0, w: 10, h: 10, props: { html: '<p>You scored %Score%.</p>' } }
    ] }] }]
  };
  const units = collectText(project);
  const u = (blockId: string) => units.find((x) => x.blockId === blockId)!;
  eq('a translation with the same tags is taken', acceptTranslation(u('b1'), '<p>Hola <strong>conductor</strong>.</p>'), '<p>Hola <strong>conductor</strong>.</p>');
  eq('one that lost a tag is not', acceptTranslation(u('b1'), '<p>Hola conductor.</p>'), null);
  eq('one that changed a variable is not', acceptTranslation(u('b3'), '<p>Tu puntaje es %Puntaje%.</p>'), null);
  eq('tags added to plain text are not', acceptTranslation(u('b2'), '<b>Iniciar</b>'), null);
  eq('an empty answer is not', acceptTranslation(u('b2'), ' '), null);
  eq('batches keep to the size limits', translationBatches(units, 30, 2).map((b) => b.length).every((n) => n >= 1 && n <= 2), true);
  eq('and cover every piece of text once', translationBatches(units, 30, 2).flat().map((x) => x.id), units.map((x) => x.id));

  const table: Record<string, string> = { 'Forklift safety': 'Seguridad con montacargas', Welcome: 'Bienvenida', '<p>Hello <strong>driver</strong>.</p>': '<p>Hola <strong>conductor</strong>.</p>', Start: 'Iniciar', '<p>You scored %Score%.</p>': '<p>Obtuviste Score.</p>' };
  const steps: number[] = [];
  const calls: AskRequest[] = [];
  const out = await translateUnits(async (r) => {
    calls.push(r);
    const payload = readJson(r.text) as Record<string, string>;
    return JSON.stringify(Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, table[v] ?? v])));
  }, units, 'Spanish', (done) => steps.push(done));
  eq('the language is named in the request', calls[0].text.startsWith('Translate into Spanish.'), true);
  eq('short keys go out, not the long ids', Object.keys(readJson(calls[0].text) as object).slice(0, 2), ['t1', 't2']);
  eq('progress is reported', [steps[0], steps[steps.length - 1]], [0, units.length]);
  eq('the text whose variable was lost is skipped', out.skipped, [u('b3').id]);
  const res = applyTranslations(project, out.translations);
  eq('the rest is put in place', [res.applied, project.title, project.slides[0].name, project.slides[0].layers[0].blocks[0].props.html, project.slides[0].layers[0].blocks[1].props.label, project.slides[0].layers[0].blocks[2].props.html], [4, 'Seguridad con montacargas', 'Bienvenida', '<p>Hola <strong>conductor</strong>.</p>', 'Iniciar', '<p>You scored %Score%.</p>']);
  const stop = new AbortController();
  stop.abort();
  let stopped = '';
  try { await translateUnits(async () => '{}', units, 'Spanish', undefined, stop.signal); } catch (e) { stopped = (e as Error).name; }
  eq('a stopped translation throws before sending anything', stopped, 'AbortError');

  // ---- Claude's request for a one-shot question (through the stand-in) --------
  const seen: any[] = [];
  (globalThis as any).window = { __midlineAssistant: async (request: any) => { seen.push(request); return { stop_reason: seen.length === 1 ? 'end_turn' : seen.length === 2 ? 'refusal' : 'max_tokens', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'A dog.' }] }; } };
  const text = await claudeAsk('', 'claude-opus-5-5', { system: 'SYS', text: 'Describe it', images: [{ mediaType: 'image/jpeg', data: 'QUJD' }] }, new AbortController().signal);
  eq('the text of the reply comes back', text, 'A dog.');
  eq('the picture goes first as base64, then the words; no tools', [seen[0].system, seen[0].tools, seen[0].messages[0].content.map((b: any) => b.type), seen[0].messages[0].content[0].source], ['SYS', [], ['image', 'text'], { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' }]);
  await fails2('a refusal is an error', () => claudeAsk('', 'm', { system: '', text: 'x' }, new AbortController().signal), 'refused');
  await fails2('a cut-off answer is an error', () => claudeAsk('', 'm', { system: '', text: 'x' }, new AbortController().signal), 'cut');
  delete (globalThis as any).window;

  if (fails) { console.error(`\n${fails} failed`); process.exit(1); }
  console.log('\nall passed');
}
void main();
