// Import questions from an Excel workbook: shared and inline strings,
// numbers, Storyline-style starred answers in "Answer 1.." columns, and a
// broken file.
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const browser = await launch();
const ed = await editorPage(browser);
const state = () => ed.evaluate(() => window.__forgeStore.getState().project);

// A small workbook built by hand, the way Excel writes one.
const strings = ['Question Type', 'Question', 'Answer 1', 'Answer 2', 'Answer 3', 'Correct feedback', 'MC', 'Which planet is red?', '*Mars', 'Venus', 'Earth', 'Yes, Mars.', 'MR', 'Pick the primes', '*2', '*3', '4', 'NUM', 'How many legs does a spider have?', 'Answer'];
const si = strings.map((t) => `<si><t>${t}</t></si>`).join('');
const S = (ref, i) => `<c r="${ref}" t="s"><v>${i}</v></c>`;
const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
<row r="1">${S('A1', 0)}${S('B1', 1)}${S('C1', 2)}${S('D1', 3)}${S('E1', 4)}${S('F1', 5)}${S('G1', 19)}</row>
<row r="2">${S('A2', 6)}${S('B2', 7)}${S('C2', 8)}${S('D2', 9)}${S('E2', 10)}${S('F2', 11)}</row>
<row r="4">${S('A4', 12)}${S('B4', 13)}${S('C4', 14)}${S('D4', 15)}${S('E4', 16)}</row>
<row r="5">${S('A5', 17)}<c r="B5" t="inlineStr"><is><t>How many legs does a spider have?</t></is></c><c r="G5"><v>8</v></c></row>
</sheetData></worksheet>`;
const zip = new JSZip();
zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
zip.file('xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Questions" sheetId="1" r:id="rId1"/></sheets></workbook>');
zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>');
zip.file('xl/sharedStrings.xml', `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${si}</sst>`);
zip.file('xl/worksheets/sheet1.xml', sheet);
const buffer = await zip.generateAsync({ type: 'nodebuffer' });

const before = (await state()).slides.length;
const input = ed.locator('input[aria-label="Questions file"]');
check('the file picker takes Excel files', /\.xlsx/.test(await input.getAttribute('accept')));
await input.setInputFiles({ name: 'questions.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
await ed.waitForTimeout(700);
const added = (await state()).slides.slice(before);
eq('three question slides from the workbook', added.length, 3);
const blocks = added.map((s) => s.layers[0].blocks.find((b) => b.type === 'multipleChoice' || b.type === 'fillBlank'));
const mc = blocks[0].props;
eq('starred choices are the answers, without the star', [mc.choices.map((c) => c.text), mc.correctChoiceIds.map((id) => mc.choices.find((c) => c.id === id).text)], [['Mars', 'Venus', 'Earth'], ['Mars']]);
eq('the feedback comes along', mc.feedbackCorrect, 'Yes, Mars.');
const mr = blocks[1].props;
eq('several stars make a pick-many question', [mr.allowMultiple, mr.correctChoiceIds.length], [true, 2]);
eq('a number cell answers the numeric question', [blocks[2].type, blocks[2].props.numeric], ['fillBlank', { op: 'eq', a: 8 }]);

// A file that isn't a workbook.
let alertText = '';
ed.once('dialog', async (d) => { alertText = d.message(); await d.dismiss(); });
await input.setInputFiles({ name: 'broken.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('not a zip') });
await ed.waitForTimeout(600);
check('a broken workbook says it could not be read', /broken\.xlsx could not be read/.test(alertText), alertText);
eq('and adds nothing', (await state()).slides.length - before, 3);

await browser.close();
finish();
