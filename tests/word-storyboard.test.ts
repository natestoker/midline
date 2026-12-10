import JSZip from 'jszip';
import { storyboardDocx, plain } from '../src/publish/wordStoryboard';
import { createDemoProject } from '../src/schema/factory';

// File > Word storyboard: every slide's text, answers, notes and triggers.
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const docText = async (p: any) => {
  const zip = await JSZip.loadAsync(await storyboardDocx(p));
  const xml = await zip.file('word/document.xml')!.async('string');
  return { xml, text: xml.replace(/<w:br\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') , zip };
};

eq('plain text from rich text', plain('<p>One &amp; <b>two</b></p><ul><li>three</li></ul>'), 'One & two\n- three');

const p: any = {
  id: 'p', title: 'Safety 101', variables: [{ id: 'v', name: 'Score', type: 'number', defaultValue: 0 }],
  scenes: [{ id: 'sc1', name: 'Intro' }],
  slides: [
    { id: 's1', name: 'Welcome', sceneId: 'sc1', width: 960, height: 540, notes: 'Say hello.\nThen <wave>.', layers: [{ id: 'b', name: 'Base', visibleByDefault: true, blocks: [
      { id: 't1', name: 'Title', type: 'text', x: 0, y: 0, w: 100, h: 40, props: { html: '<p>Welcome to <b>safety</b></p>', fontSize: 20, align: 'left' } },
      { id: 'go', name: 'Start', type: 'button', x: 0, y: 0, w: 100, h: 40, props: { label: 'Start', variant: 'solid', fontSize: 16 } }
    ] }], triggers: [{ id: 'tr', event: 'onClick', sourceBlockId: 'go', conditions: [], actions: [{ type: 'nextSlide' }] }] },
    { id: 's2', name: 'Quiz', width: 960, height: 540, layers: [{ id: 'b2', name: 'Base', visibleByDefault: true, blocks: [
      { id: 'q', type: 'multipleChoice', x: 0, y: 0, w: 400, h: 300, props: { question: 'Where do gloves go?', choices: [{ id: 'a', text: 'On hands' }, { id: 'b', text: 'On feet' }], correctChoiceIds: ['a'], allowMultiple: false, feedbackCorrect: 'Yes', feedbackIncorrect: 'No' } }
    ] }], triggers: [] },
    { id: 's3', name: 'Pick', width: 960, height: 540, question: { kind: 'pickOne', choices: [{ blockId: 'c1', correct: true }, { blockId: 'c2' }] }, layers: [{ id: 'b3', name: 'Base', visibleByDefault: true, blocks: [
      { id: 'c1', name: 'Hard hat', type: 'shape', x: 0, y: 0, w: 10, h: 10, props: { kind: 'rectangle', fill: '#000' } },
      { id: 'c2', name: 'Cap', type: 'shape', x: 0, y: 0, w: 10, h: 10, props: { kind: 'rectangle', fill: '#000' } }
    ] }], triggers: [] }
  ]
};
(async () => {
const { text, zip } = await docText(p);
eq('a real Word package', ['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/styles.xml'].map((n) => !!zip.file(n)), [true, true, true, true, true]);
const has = (s: string) => text.includes(s);
eq('course title and slide count', [has('Safety 101'), has('Storyboard, 3 slides')], [true, true]);
eq('the scene and each slide get a heading', [has('Intro'), has('Slide 1: Welcome'), has('Slide 2: Quiz'), has('Slide 3: Pick')], [true, true, true, true]);
eq('text on screen, as plain text', has('Welcome to safety'), true);
eq('no tags leak into the text', /<b>|&lt;b&gt;/.test(text), false);
eq('notes keep their lines and their own < characters', has('Say hello.\nThen <wave>.'), true);
eq('a trigger reads as a sentence', has('Go to the next slide when Start is clicked.'), true);
eq('a quiz question lists its right answer', has('Where do gloves go?: On hands'), true);
eq('a freeform question lists its right choice', has('Pick one: Hard hat'), true);
eq('ids are left out', /\|\|/.test(text), false);

const demo = await docText(createDemoProject() as any);
eq('the demo course builds', demo.text.includes('Slide 1:'), true);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
})();
