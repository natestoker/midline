// Course-wide tools from the Storyline gap map: replace fonts, remove unused
// variables, and importing questions from a spreadsheet.
import { fontsInCourse, replaceFont } from '../src/publish/fonts';
import { unusedVariables } from '../src/engine/unusedVariables';
import { parseQuestions, parseRows, questionSlides } from '../src/publish/questionImport';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const blk = (id: string, type: string, props: any) => ({ id, type, x: 0, y: 0, w: 1, h: 1, props }) as any;
const mk = () => ({
  id: 'p', title: 't', fonts: ['Open Sans', 'Lato'],
  embeddedFonts: [{ family: 'Open Sans', dataUrl: 'data:font/woff2;base64,AAA' }],
  textStyles: [{ id: 'ts', name: 'Body', fontFamily: 'Open Sans', fontSize: 16, align: 'left' }],
  variables: [
    { id: 'v_used_id', name: 'Score2', type: 'number', defaultValue: 0 },
    { id: 'v_text', name: 'LearnerName', type: 'string', defaultValue: '' },
    { id: 'v_js', name: 'Secret', type: 'boolean', defaultValue: false },
    { id: 'v_none', name: 'Leftover', type: 'boolean', defaultValue: false },
    { id: 'v_auto', name: 'mc_blk_abc123_correct', type: 'boolean', defaultValue: false }
  ],
  slides: [{ id: 's', name: 's', width: 1280, height: 720, layers: [{ id: 'l', name: 'b', visibleByDefault: true, blocks: [
    blk('t1', 'text', { html: '<p style="font-family: \'Open Sans\', sans-serif">Hi %LearnerName%</p><p><font face="Lato">x</font></p>' }),
    blk('b1', 'button', { label: 'Go', fontFamily: 'Open Sans' }),
    blk('blk_abc123', 'multipleChoice', { question: 'q', choices: [], correctChoiceIds: [] })
  ] }], triggers: [
    { id: 'tr', event: 'onClick', conditions: [{ variableId: 'v_used_id', op: 'gt', value: 1 }], actions: [{ type: 'executeJs', code: 'GetPlayer().GetVar("Secret")' }] }
  ] }]
}) as any;

// Fonts.
const p = mk();
eq('fonts in use, most used first', fontsInCourse(p).map((f) => [f.family, f.count]), [['Open Sans', 3], ['Lato', 1]]);
eq('replacing counts every place', replaceFont(p, 'Open Sans', 'Roboto Slab'), 3);
eq('inline CSS keeps its fallback', p.slides[0].layers[0].blocks[0].props.html.includes("font-family: 'Roboto Slab', sans-serif"), true);
eq('props and text styles change', [p.slides[0].layers[0].blocks[1].props.fontFamily, p.textStyles[0].fontFamily], ['Roboto Slab', 'Roboto Slab']);
eq('the published font list follows', p.fonts, ['Roboto Slab', 'Lato']);
eq('embedded font files are left alone', p.embeddedFonts[0].family, 'Open Sans');
eq('<font face> works too', (replaceFont(p, 'lato', 'Inter'), p.slides[0].layers[0].blocks[0].props.html.includes('face="Inter"')), true);
eq('nothing to replace returns 0', replaceFont(p, 'Comic Sans MS', 'Inter'), 0);
// Codex on #34: a font only in a saved template is replaced there too.
const pt = mk();
pt.templates = [{ id: 'tp', name: 'T', slide: { id: 'ts', name: 'ts', width: 1, height: 1, triggers: [], layers: [{ id: 'tl', name: 'b', visibleByDefault: true, blocks: [blk('tb', 'button', { label: 'x', fontFamily: 'Pacifico' })] }] } }];
eq('a template-only font is listed', fontsInCourse(pt).some((f) => f.family === 'Pacifico'), true);
eq('and replaced in the template', [replaceFont(pt, 'Pacifico', 'Inter'), pt.templates[0].slide.layers[0].blocks[0].props.fontFamily], [1, 'Inter']);

// Unused variables: only Leftover. Used by id, by %name%, by name in JS; the
// block's own variable is never offered.
eq('only the variable nothing uses', unusedVariables(mk()).map((v) => v.name), ['Leftover']);

// Spreadsheet rows.
eq('quoted cells, commas and newlines', parseRows('a,b\n"x, y","line1\nline2"\n'), [['a', 'b'], ['x, y', 'line1\nline2']]);
eq('tab-separated text pasted from a sheet', parseRows('Type\tQuestion\nTF\tSky is blue'), [['Type', 'Question'], ['TF', 'Sky is blue']]);
const csv = [
  'Type,Question,Choices,Answer,Correct feedback',
  'MC,Pick red,Red|Blue|Green,Red,Yes',
  'MC,Pick by number,One|Two|Three,2,',
  'MR,Pick two,A|B|C,A|C,',
  'TF,Water is wet,,true,',
  'FIB,Capital of France is ___,,Paris|paris,',
  'NUM,How many legs?,,10..20,',
  'NUM,Exactly five,,5,',
  'XX,Bad type,,,',
  'MC,Wrong answer,A|B,C,',
  'MR,One mistyped,A|B,A|D,'
].join('\n');
const { questions, warnings } = parseQuestions(csv);
eq('good rows become questions', questions.map((q) => q.kind), ['mc', 'mc', 'mr', 'tf', 'fib', 'num', 'num']);
eq('answers by text or number', [questions[0].answers, questions[1].answers, questions[2].answers, questions[3].answers], [['Red'], ['Two'], ['A', 'C'], ['True']]);
eq('numeric ranges and exact numbers', [questions[5].numeric, questions[6].numeric], [{ op: 'between', a: 10, b: 20 }, { op: 'eq', a: 5 }]);
eq('bad rows are reported by row number', warnings.map((w) => w.slice(0, 6)), ['Row 9:', 'Row 10', 'Row 11']);
eq('a list with one mistyped answer is skipped, naming it', warnings[2].includes('"D"'), true);
const out = questionSlides(questions, { width: 1280, height: 720 }, 4);
eq('one slide per question, numbered on from the course', [out.slides.length, out.slides[0].name, out.slides[6].name], [7, 'Question 4', 'Question 10']);
const mc = out.slides[0].layers[0].blocks[0];
eq('a multiple choice block with the right answer marked', [mc.type, (mc.props as any).correctChoiceIds.length, (mc.props as any).feedbackCorrect], ['multipleChoice', 1, 'Yes']);
eq('fill-in gets its blank and answers', [(out.slides[4].layers[0].blocks[0].props as any).question, (out.slides[4].layers[0].blocks[0].props as any).correctAnswers], ['Capital of France is ___', ['Paris', 'paris']]);
eq('each question has its result variable', out.variables.length, 7);
eq('header without Type is refused', parseQuestions('Question,Answer\nx,y').warnings[0].includes('"Type"'), true);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
