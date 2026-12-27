// Quizmaker's .quiz files. A .quiz is the same kind of package as a .story,
// down to the slides, so it is rearranged into the .story form here and the
// Storyline import reads it from there. What differs (read from files made in
// Quizmaker, Dec 2026):
// - the course is <quizmakerstory>, its scenes, quizzes and menu entries have
//   names of their own, and a question slide is <exSld>;
// - every question is in a bank (a "question group"), which the course reaches
//   through a draw slide that lists nothing: the order, the shuffle and the
//   count are on the bank, and a question locked to its neighbor says so in
//   its own linkType;
// - it always holds two result slides, for a graded quiz and for a survey, and
//   the quiz's type says which one is used.
import type JSZip from 'jszip';
import { Edits, attrOf, innerOf, kidOf, readSpans, type Span } from './xmlSpans';

const ROOT = /<quizmakerstory[\s>]/;
export const isQuizFile = (storyXml: string) => ROOT.test(storyXml.slice(0, 2000));

const RENAMED: [string, string][] = [
  ['quizmakerstory', 'story'], ['qm-question-draw-scene', 'scene'], ['qm-result-scene', 'scene'], ['qm-quiz', 'quiz'], ['qm-toc-slide-entry', 'tocSlideEntry']
];
const rename = (xml: string, from: string, to: string) => xml.replace(new RegExp(`<(/?)${from}(?=[\\s/>])`, 'g'), `<$1${to}`);

// A result slide: its object names the quiz and the two layers in attributes,
// and the layers and the score's text boxes have names of their own.
function resultSlide(xml: string): string {
  const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
  const tag = /<qm-results-interaction\s[^>]*>/.exec(xml)?.[0] ?? '';
  const layers = `<success trigG="${attr(tag, 'successtriggerguid')}" g="${attr(tag, 'successguid')}" /><failure trigG="${attr(tag, 'failuretriggerguid')}" g="${attr(tag, 'failureguid')}" />`;
  const out = xml.replace(tag, tag.replace(/\squizguid=/, ' quizG=')).replace('</qm-results-interaction>', `${layers}</qm-results-interaction>`);
  // Its texts are bare words where every other slide has a rich text document.
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const rich = out.replace(/<text>((?:(?!&lt;Document)[^<])+)<\/text>/g, (_m, words: string) => `<text>${esc(`<Document><Content><Block><Span Text="${words.replace(/"/g, '&quot;').replace(/\r?\n/g, '&#xA;')}" /></Block></Content></Document>`)}</text>`);
  const named = [['qm-results-interaction', 'rsltsIntr'], ['resultSldLayer', 'sldLayer'], ['resltVarTextBox', 'textBox']].reduce((x, [from, to]) => rename(x, from, to), rich);
  // Each box is exactly as wide as its words, which never wrap there. They do
  // here and in Storyline, so a box gets some room on its empty right side.
  return named.replace(/<textBox\s[^>]*wrap="none"[^>]*horzAlign="(?:not|l)"[^>]*>(?:(?!<\/textBox>)[\s\S])*?<loc l="([-\d.]+)" t="[^"]*" r="([-\d.]+)"/g, (m, l: string, right: string) => `${m.slice(0, m.lastIndexOf(' r="'))} r="${Math.round(Number(right) + (Number(right) - Number(l)) * 0.15 + 8)}"`);
}

// Rearranges the unpacked file in place and returns its story.xml.
export async function quizToStory(zip: JSZip, storyXml: string): Promise<string> {
  let xml = storyXml;
  for (const [from, to] of RENAMED) xml = rename(xml, from, to);

  const rels = (await zip.file('story/_rels/story.xml.rels')?.async('string')) ?? '';
  const pathOf = new Map<string, string>();
  for (const [tag] of rels.matchAll(/<Relationship\s[^>]*>/g)) {
    const of = (name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
    pathOf.set(of('Id'), of('Target').replace(/^\//, ''));
  }
  // Every slide by its id in story.xml: what it is, and its place in the file.
  const slides = new Map<string, { path: string; text: string; g: string; link: string }>();
  for (const [id, path] of pathOf) {
    if (!path.startsWith('story/slides/')) continue;
    let text = await zip.file(path)?.async('string');
    if (!text) continue;
    const told = text;
    if (/<exSld[\s>]/.test(text.slice(0, 1000))) text = rename(text, 'exSld', 'sld');
    if (text.includes('<qm-results-interaction')) text = resultSlide(text);
    if (text !== told) zip.file(path, text);
    const root = /<(?:sld|bankSld)\s[^>]*>/.exec(text)?.[0] ?? '';
    slides.set(id, { path, text, g: /\sg="([^"]*)"/.exec(root)?.[1] ?? '', link: /\slinkType="([^"]*)"/.exec(root)?.[1] ?? 'none' });
  }

  const story = readSpans(xml).kids.find((k) => k.name === 'story');
  const quizMgr = kidOf(story, 'quizMgr');
  const e = new Edits(xml);
  const idsIn = (scene: Span | undefined) => (kidOf(scene, 'sldIdLst')?.kids ?? []).map((k) => innerOf(xml, k).trim());

  // Only one of the two result slides belongs to this quiz.
  const quizLst = kidOf(quizMgr, 'quizLst');
  const quizzes = quizLst?.kids ?? [];
  const survey = attrOf(xml, quizMgr!, 'type') === 'survey';
  const used = quizzes.length > 1 ? quizzes[survey ? 1 : 0] : quizzes[0];
  const shows = attrOf(xml, quizMgr!, 'showResult') !== 'false';
  const unused = new Set(quizzes.filter((q) => q !== used || !shows).map((q) => attrOf(xml, q, 'resultSldG') ?? ''));
  if (quizLst && used && quizzes.length > 1) e.inner(quizLst, xml.slice(used.start, used.end));

  const banks = new Map((kidOf(quizMgr, 'bankLst')?.kids ?? []).map((k) => [attrOf(xml, k, 'g') ?? '', k]));
  for (const scene of kidOf(story, 'sceneLst')?.kids ?? []) {
    const box = kidOf(scene, 'sldIdLst');
    if (!box) continue;
    const next: string[] = [];
    for (const id of idsIn(scene)) {
      const at = slides.get(id);
      if (at && unused.has(at.g)) continue;
      const bank = banks.get(/\sbankG="([^"]*)"/.exec(at?.text.slice(0, 3000) ?? '')?.[1] ?? '');
      if (!at || !bank) { next.push(id); continue; }
      const props = kidOf(bank, 'bankProps');
      const random = !!props && attrOf(xml, props, 'rand') === 'true';
      const count = Number((props && attrOf(xml, props, 'include')) ?? -1);
      const questions = idsIn(bank).filter((q) => slides.has(q));
      if (!random && !(count > 0 && count < questions.length)) {
        // Every question, in order: plain slides, with no draw to speak of.
        next.push(...questions);
        const list = kidOf(bank, 'sldIdLst');
        if (list) e.inner(list, '');
        continue;
      }
      next.push(id);
      const items = questions.map((q) => { const s = slides.get(q)!; return `<bankSld sldG="${s.g}" inc="false" exc="false" link="${s.link}" />`; }).join('');
      zip.file(at.path, at.text
        .replace(/\sincCnt="[^"]*"/, ` incCnt="${count > 0 ? count : -1}"`).replace(/\srnd="[^"]*"/, ` rnd="${random}"`)
        .replace(/<questionLst\s*\/>|<questionLst>[\s\S]*?<\/questionLst>/, `<questionLst>${items}</questionLst>`));
    }
    e.inner(box, next.map((id) => `<sldId>${id}</sldId>`).join(''));
  }
  return e.apply();
}
