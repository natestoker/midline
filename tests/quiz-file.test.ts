// The result slide of a Quizmaker file, turned into Storyline's form. The rest
// of a .quiz goes through the editor in tests/e2e/quiz-file.e2e.mjs.
import JSZip from 'jszip';
import { isQuizFile, quizToStory } from '../src/publish/quizFile';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const box = (tag: string, align: string, wrap: string, words: string) => `<${tag} g="t" wrap="${wrap}" rtl="false" defHorzAlign="l" horzAlign="${align}"><loc l="100" t="10" r="200" b="40" /><text>${words}</text></${tag}>`;
const result = `<sld g="r1"><shapeLst>${box('textBox', 'not', 'none', 'Q &amp; A')}${box('resltVarTextBox', 'not', 'none', '%Score%')}${box('textBox', 'c', 'none', 'Middle')}${box('textBox', 'not', 'true', 'Wraps')}`
  + '<qm-results-interaction g="i" quizguid="q1" successguid="s" failureguid="f" successtriggerguid="st" failuretriggerguid="ft"></qm-results-interaction></shapeLst>'
  + '<sldLayerLst><resultSldLayer g="s"></resultSldLayer></sldLayerLst></sld>';
const story = '<quizmakerstory><quizMgr type="graded" showResult="true"><quizLst><qm-quiz g="q1" resultSldG="r1" /><qm-quiz g="q2" resultSldG="r2" /></quizLst><bankLst /></quizMgr>'
  + '<sceneLst><qm-result-scene g="c"><sldIdLst><sldId>A</sldId><sldId>B</sldId></sldIdLst></qm-result-scene></sceneLst></quizmakerstory>';
const zip = new JSZip();
zip.file('story/_rels/story.xml.rels', '<Relationships><Relationship Id="A" Target="/story/slides/slide.xml" /><Relationship Id="B" Target="/story/slides/slide2.xml" /></Relationships>');
zip.file('story/slides/slide.xml', result);
zip.file('story/slides/slide2.xml', '<sld g="r2"></sld>');

async function main() {
  eq('a .quiz is told by its root', [isQuizFile(story), isQuizFile('<story g="x">')], [true, false]);
  const out = await quizToStory(zip, story);
  eq('only the result slide of a graded quiz is kept', [...out.matchAll(/<sldId>(\w+)</g)].map((m) => m[1]), ['A']);
  eq('and only its quiz', [...out.matchAll(/<quiz g="(\w+)"/g)].map((m) => m[1]), ['q1']);
  const slide = await zip.file('story/slides/slide.xml')!.async('string');
  eq('its object names the quiz and both layers', [/<rsltsIntr [^>]*quizG="q1"/.test(slide), slide.includes('<success trigG="st" g="s" />'), slide.includes('<failure trigG="ft" g="f" />'), slide.includes('<sldLayer g="s">')], [true, true, true, true]);
  eq('bare words become a text document', slide.includes('Text=&quot;Q &amp;amp; A&quot;'), true);
  eq('a box that never wrapped gets room on its right, unless it is centered', [...slide.matchAll(/<loc l="100" t="10" r="(\d+)"/g)].map((m) => m[1]), ['223', '223', '200', '200']);

  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
}
void main();
