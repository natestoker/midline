// Word bank: a fill-in-the-blank where learners drag or pick a word into the
// blank. Player (mouse, keyboard, drag), the properties, and a Storyline
// Word Bank question coming in.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, eq, finish, launch, editorPage, playerPage, axeViolations } from './harness.mjs';

const browser = await launch();
const project = {
  id: 'wb', title: 'Word bank', variables: [], completion: { mode: 'allSlides', autoScore: true, passingScore: 80 },
  player: { submit: { show: false, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' }, menu: { show: false } },
  slides: [{ id: 's1', name: 'Bank', width: 960, height: 540, triggers: [], layers: [{ id: 'b1', name: 'Base layer', visibleByDefault: true, blocks: [
    { id: 'fb', type: 'fillBlank', name: 'Word bank', x: 40, y: 40, w: 700, h: 320, props: {
      question: 'Water boils at ___ degrees Celsius.', correctAnswers: ['100'], wordBank: ['90', '212', ''], fontSize: 20,
      feedbackCorrect: 'Right.', feedbackIncorrect: 'Not that one.', maxAttempts: 3
    } }
  ] }] }]
};

const pl = await playerPage(browser, project);
const words = pl.locator('[data-block-id="fb"] .fb-bank-word');
eq('the bank holds the answer and the other words, blanks dropped', (await words.allInnerTexts()).sort(), ['100', '212', '90']);
check('no typing box in word bank mode', (await pl.locator('[data-block-id="fb"] .fb-input').count()) === 0);
const slot = pl.locator('[data-block-id="fb"] .fb-bank-slot');
await words.filter({ hasText: '212' }).click();
eq('pressing a word puts it in the blank', (await slot.innerText()).trim(), '212');
eq('the used word is marked pressed', await words.filter({ hasText: '212' }).getAttribute('aria-pressed'), 'true');
await pl.locator('[data-block-id="fb"] .fb-check').click();
check('a wrong word is marked wrong', await pl.locator('.fb-feedback.incorrect').isVisible());
// Keyboard: Tab to a word and press Enter.
await words.filter({ hasText: '90' }).focus();
await pl.keyboard.press('Enter');
eq('the keyboard can place a word', (await slot.innerText()).trim(), '90');
await slot.click();
eq('pressing the blank empties it', (await slot.innerText()).trim(), '');
// Drag the right word into the blank.
await words.filter({ hasText: '100' }).dragTo(slot);
eq('dragging a word into the blank places it', (await slot.innerText()).trim(), '100');
await pl.locator('[data-block-id="fb"] .fb-check').click();
check('the right word is right', await pl.locator('.fb-feedback.correct').isVisible());
check('a finished bank is locked', await words.first().isDisabled());
eq('axe: word bank', await axeViolations(pl, '[data-block-id="fb"]'), []);
await pl.context().close();

// Properties.
const ed = await editorPage(browser);
await ed.evaluate((p) => { const s = window.__forgeStore.getState(); const c = JSON.parse(JSON.stringify(p)); delete c.slides[0].layers[0].blocks[0].props.wordBank; s.setProject(c); s.select({ slideId: 's1', layerId: 'b1', blockId: 'fb' }); }, project);
await ed.waitForTimeout(400);
await ed.getByLabel('Word bank (learners drag a word into the blank)').check();
await ed.getByLabel('Other words in the bank (one per line)').fill('50\n75');
const props = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks[0].props);
eq('the other words are saved', props.wordBank, ['50', '75']);
eq('the canvas shows the bank', (await ed.locator('.stage [data-block-id="fb"] .fb-bank-word').allInnerTexts()), ['100', '50', '75']);

// A Storyline Word Bank question.
const JSZip = createRequire(import.meta.url)('jszip');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const doc = (text) => esc(`<Document><Content><Block><Style Justification="Left" LineSpacingRule="Single" /><Span Text="${text}"><Style FontFamily="Arial" FontSize="14" ForegroundColor="#112233" /></Span></Block></Content></Document>`);
const tm = '<tmCtxLst version="2"><tmCtx start="0" dur="5000" untilEnd="true" /></tmCtxLst>';
const Z = '00000000-0000-0000-0000-000000000000';
const box = (tag, g, name, [l, t, r, b], inner = '', attrs = '') => `<${tag} g="${g}" name="${name}" rot="-1" ${attrs}>${tm}<trigLst /><stateLst /><bG><noFill /></bG><loc l="${l}" t="${t}" r="${r}" b="${b}" /><animEffect />${inner}</${tag}>`;
const textBox = (g, name, loc, text) => box('textBox', g, name, loc, `<text>${doc(text)}</text><plain>${text}</plain>`);
const item = (g, text, left) => `<wordBankItem g="${g}" name="Word" parentG="q-wb" rot="-1">${tm}<trigLst /><stateLst /><bG /><loc l="${left}" t="300" r="${left + 120}" b="340" /><animEffect /><plain>${text}</plain></wordBankItem>`;
const slide = `<?xml version="1.0" encoding="utf-8"?><sld g="sld-wb" name="Word bank" layoutG="lay-1" layoutType="Quiz Questions"><tmProps min="5000" /><bg /><shapeLst>${box('whichWordIntr', 'q-wb', 'Question', [80, 120, 880, 500], `<intrProps corPts="10" attempts="one" titleBoxG="wb-title" corFbG="${Z}" incFbG="${Z}" tryFbG="${Z}" />`)}${item('w1', 'Paris', 80)}${item('w2', 'Lyon', 240)}${item('w3', 'Nice', 400)}${textBox('wb-title', 'Question', [80, 40, 880, 100], 'The capital of France is ___.')}</shapeLst><trigLst /><sldLayerLst /></sld>`;
const story = `<?xml version="1.0" encoding="utf-8"?><story><varLst /><mediaLst><mediaLst /></mediaLst><sceneLst><scene g="sc1" name="Main" sceneType="scene"><sldIdLst><sldId>RA</sldId></sldIdLst></scene></sceneLst><propLst><prop id="1"><sz w="960" h="540" /></prop></propLst></story>`;
const rels = (items) => `<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) => `<Relationship Type="${type}" Target="${target}" Id="${id}" />`).join('')}</Relationships>`;
const zip = new JSZip();
zip.file('story/story.xml', story);
zip.file('story/_rels/story.xml.rels', rels([['RA', 'slide', '/story/slides/slide.xml']]));
zip.file('story/slides/slide.xml', slide);
zip.file('story/slideMasters/slideMaster.xml', '<?xml version="1.0" encoding="utf-8"?><master g="m1" name="Clean"><bg /><shapeLst /></master>');
zip.file('story/slideLayouts/slideLayout.xml', '<?xml version="1.0" encoding="utf-8"?><layout g="lay-file" internalG="lay-1" showMasterSp="false"><bg /><shapeLst /></layout>');
const path = join(mkdtempSync(join(tmpdir(), 'ef-wordbank-')), 'Word bank.story');
writeFileSync(path, await zip.generateAsync({ type: 'nodebuffer' }));
await ed.locator('input[aria-label="Storyline file"]').setInputFiles(path);
await ed.waitForSelector('.story-report');
await ed.locator('.story-report .btn-accent').click();
const imported = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.find((b) => b.type === 'fillBlank')?.props ?? null);
eq('a Storyline Word Bank comes in as a word bank blank', imported && { q: imported.question, right: imported.correctAnswers, bank: imported.wordBank }, { q: 'The capital of France is ___.', right: ['Paris'], bank: ['Lyon', 'Nice'] });

// Storyline's surveys: the same slide with other question objects.
const survey = async (tag, kid) => {
  zip.file('story/slides/slide.xml', slide.replaceAll('whichWordIntr', tag).replaceAll('wordBankItem', kid).replace(/(<plain>\w+<\/plain>)(<\/\w+>)/g, tag === 'whichWordIntr' ? '$1<scoreData correct="false" />$2' : '$1$2'));
  await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Survey.story', mimeType: 'application/octet-stream', buffer: await zip.generateAsync({ type: 'nodebuffer' }) });
  await ed.waitForSelector('.story-report');
  await ed.locator('.story-report .btn-accent').click();
  const bs = await ed.evaluate(() => window.__forgeStore.getState().project.slides[0].layers[0].blocks.map((b) => ({ type: b.type, p: b.props })));
  const q = bs.find((b) => b.p.survey);
  return q && [bs.length, q.type, q.p.question, (q.p.choices ?? q.p.items).map((c) => c.text), !!q.p.allowMultiple];
};
const cities = ['Paris', 'Lyon', 'Nice'], asked = 'The capital of France is ___.';
eq('a pick one survey can be answered', await survey('pickOneIntr', 'radio'), [1, 'multipleChoice', asked, cities, false]);
eq('a which word survey too', await survey('whichWordIntr', 'wordBankItem'), [1, 'multipleChoice', asked, cities, false]);
eq('a ranking is put in order', await survey('rankingDrapDropIntr', 'rankingItem'), [1, 'sequence', asked, cities, false]);
eq('a pick many survey takes several answers', await survey('pickManyIntr', 'checkBox'), [1, 'multipleChoice', asked, cities, true]);

// Saved in a new file, a survey is worth no points and any answer is thanked.
await ed.evaluate(() => { const { project, setProject } = window.__forgeStore.getState(); setProject({ ...project, storySource: undefined }); });
await ed.getByRole('button', { name: /^File/ }).click();
const [dl] = await Promise.all([ed.waitForEvent('download'), ed.locator('.menu-item', { hasText: 'Save as Storyline' }).click()]);
const saved = await (await JSZip.loadAsync(readFileSync(await dl.path()))).file('story/slides/slide.xml').async('string');
eq('no points, and every choice is right', [/ corPts="(\d+)"/.exec(saved)[1], [...saved.matchAll(/<scoringData correct="(\w+)"/g)].map((m) => m[1])], ['0', ['true', 'true', 'true']]);
check('both feedback layers say thanks', saved.split('Thanks, your answer was recorded.').length > 2 && !/Not quite/.test(saved) && !/adjustVar/.test(saved));

await browser.close();
finish();
