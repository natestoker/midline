// A freeform drag and drop question in a .story file stays on its own objects:
// the slide keeps its design, its options, its feedback layers and the words
// Storyline puts on feedback nobody has edited.
import { createRequire } from 'node:module';
import { check, eq, finish, launch, editorPage, playerPage } from './harness.mjs';

const JSZip = createRequire(import.meta.url)('jszip');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const doc = (text) => esc(`<Document><Content><Block><Style Justification="Left" LineSpacingRule="Single" /><Span Text="${text}"><Style FontFamily="Arial" FontSize="14" ForegroundColor="#112233" /></Span></Block></Content></Document>`);
const tm = '<tmCtxLst version="2"><tmCtx start="0" dur="5000" untilEnd="true" /></tmCtxLst>';
const Z = '00000000-0000-0000-0000-000000000000';
const box = (tag, g, name, [l, t, r, b], inner = '', attrs = '') => `<${tag} g="${g}" name="${name}" rot="-1" ${attrs}>${tm}<trigLst /><stateLst /><bG><noFill /></bG><loc l="${l}" t="${t}" r="${r}" b="${b}" /><animEffect />${inner}</${tag}>`;
const textBox = (g, name, loc, text) => box('textBox', g, name, loc, `<text>${doc(text)}</text><plain>${text}</plain>`);
const sld = (g, name, shapes, layers = '', trigs = '') => `<?xml version="1.0" encoding="utf-8"?><sld g="${g}" name="${name}" layoutG="lay-1" layoutType="Quiz Questions"><tmProps min="5000" /><bg /><shapeLst>${shapes}</shapeLst><trigLst>${trigs}</trigLst><sldLayerLst>${layers}</sldLayerLst></sld>`;
const rels = (items) => `<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) => `<Relationship Type="${type}" Target="${target}" Id="${id}" />`).join('')}</Relationships>`;
const said = (g, words, type, loc) => `<feedbackTextBox g="${g}" name="Feedback" rot="-1" textSet="false">${tm}<trigLst /><stateLst /><bG><noFill /></bG><loc l="${loc[0]}" t="${loc[1]}" r="${loc[2]}" b="${loc[3]}" /><animEffect /><ph type="${type}" /><text>${words}</text><plain>${words}</plain></feedbackTextBox>`;
const fbLayer = (g, head, body) => `<feedBackLayer g="${g}" name="" modal="false"><tmProps min="5000" /><bg /><shapeLst>${said(`${g}-h`, head, 'title', [300, 300, 700, 340])}${said(`${g}-t`, body, 'body', [300, 360, 700, 420])}</shapeLst><trigLst /></feedBackLayer>`;
const words = (t) => `<text>${doc(t)}</text><plain>${t}</plain>`;
const fillOf = (x) => x.replace('<noFill />', '<solidFill><clr><srgbClr val="336699" /></clr></solidFill>');
const item = (g, name, loc, text) => fillOf(box('rect', g, name, loc, words(text), 'parentG="pack"'));
const choice = (from, to) => `<intrFreeChoice shpG="${from}" matchShpG="${to}"><scoringData correct="false" /></intrFreeChoice>`;
const slide = sld('sld-drag', 'Sort',
  box('group', 'pack', 'Pack', [60, 60, 300, 200], '<childLst><g>i1</g><g>i2</g></childLst>') +
  item('i1', 'Item one', [60, 60, 300, 100], 'Apple') + item('i2', 'Item two', [60, 160, 300, 200], 'Carrot') +
  fillOf(box('rect', 't1', 'Fruit', [600, 40, 900, 220])) + fillOf(box('rect', 't2', 'Vegetables', [600, 300, 900, 480])) +
  box('dragDropIntr', 'q-drag', '', [0, 0, 10, 10], `<intrProps corPts="10" attempts="two" titleBoxG="${Z}" corFbG="ok" incFbG="no" tryFbG="${Z}" /><choices>${choice('i1', 't1')}${choice('i2', 't2')}</choices><dragDrop snapTarget="true" returnStart="true" revealDrag="false" snapLoc="tile" onlyOne="true" delay="true" returnMode="any" />`),
  fbLayer('ok', 'Correct', 'That is right.') + fbLayer('no', 'Incorrect', 'That is not right.'));

const zip = new JSZip();
zip.file('story/story.xml', `<?xml version="1.0" encoding="utf-8"?><story><varLst /><mediaLst><mediaLst /></mediaLst><sceneLst><scene g="sc1" name="Main" sceneType="scene"><sldIdLst><sldId>RA</sldId></sldIdLst></scene></sceneLst><propLst><prop id="1"><sz w="960" h="540" /></prop></propLst></story>`);
zip.file('story/_rels/story.xml.rels', rels([['RA', 'slide', '/story/slides/slide.xml']]));
zip.file('story/slides/slide.xml', slide);
zip.file('story/slideMasters/slideMaster.xml', '<?xml version="1.0" encoding="utf-8"?><master g="m1" name="Clean"><bg /><shapeLst /></master>');
zip.file('story/slideLayouts/slideLayout.xml', '<?xml version="1.0" encoding="utf-8"?><layout g="lay-file" internalG="lay-1" showMasterSp="false"><bg /><shapeLst /></layout>');

const browser = await launch();
const ed = await editorPage(browser);
await ed.locator('input[aria-label="Storyline file"]').setInputFiles({ name: 'Sort.story', mimeType: 'application/octet-stream', buffer: await zip.generateAsync({ type: 'nodebuffer' }) });
await ed.waitForSelector('.story-report', { timeout: 60000 });
await ed.locator('.story-report .btn-accent').click();
const project = await ed.evaluate(() => window.__forgeStore.getState().project);
const s = project.slides[0], q = s.question;
const named = (n) => s.layers[0].blocks.find((b) => b.name === n)?.id;
eq('it is the slide\'s own question', q?.kind, 'dragDrop');
eq('each item keeps its target', q?.choices, [{ blockId: named('Item one'), targetId: named('Fruit') }, { blockId: named('Item two'), targetId: named('Vegetables') }]);
eq('the drag options come in', q?.drag, { snap: 'tile', onePerTarget: true });
eq('so do the attempts', q?.maxAttempts, 2);
check('an item that sat in a group can be dragged by itself', !!named('Item one') && !s.layers[0].blocks.some((b) => b.type === 'group'));
const wordsIn = (id) => JSON.stringify(s.layers.find((l) => l.id === id)?.blocks ?? []);
check('feedback nobody edited keeps its words', wordsIn(q?.correctLayerId).includes('That is right.') && wordsIn(q?.incorrectLayerId).includes('Incorrect'), wordsIn(q?.correctLayerId).slice(0, 300));

const page = await playerPage(browser, project);
const drag = async (from, to) => {
  const a = await page.locator(`[data-block-id="${named(from)}"]`).boundingBox(), b = await page.locator(`[data-block-id="${named(to)}"]`).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200);
};
await drag('Item one', 'Fruit'); await drag('Item two', 'Vegetables');
const submit = page.getByRole('button', { name: /^submit$/i });
eq('the player shows its Submit button', await submit.count(), 1);
await submit.click(); await page.waitForTimeout(400);
check('the right answer opens the Correct layer', (await page.locator('.player-stage').innerText()).includes('That is right.'));
await browser.close();
finish();
