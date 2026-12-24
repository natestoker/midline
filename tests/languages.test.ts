// One course in several languages: what each language keeps, what it shares,
// and what happens to translations when the course changes.
import { addLanguage, enterLanguage, inLanguage, languageSlots, languageStatus, leaveLanguage, matchOriginal, ownCounts, removeLanguage, shownLanguage, sourceView, translateInto } from '../src/engine/languages';
import { matchLanguage, seededRandom } from '../src/runtime/startLanguage';
import { collectText } from '../src/publish/courseText';
import { createBlock, createProject } from '../src/schema/factory';
import { useProjectStore } from '../src/state/projectStore';
import type { Block, GroupProps, Project } from '../src/schema/types';

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(ok ? `ok   ${name}` : `FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
};
const bag = (b: Block) => b.props as unknown as Record<string, any>;

function course(): { p: Project; text: string; image: string; quiz: string } {
  const p = createProject('Safety');
  const s = p.slides[0];
  s.name = 'Welcome';
  s.timeline = { duration: 10, autoAdvance: false, narrationSrc: 'data:en', cues: [{ id: 'c1', name: 'Cue', time: 3 }] };
  const text = createBlock('text', 10, 10), image = createBlock('image', 50, 50), quiz = createBlock('multipleChoice', 0, 200);
  bag(text).html = 'Hello'; text.timing = { start: 1 }; bag(image).src = 'data:pic';
  s.layers[0].blocks = [text, image, quiz];
  p.resources = [{ id: 'r1', title: 'Guide', url: 'https://example.com/en' }];
  return { p, text: text.id, image: image.id, quiz: quiz.id };
}
const find = (p: Project, id: string) => p.slides.flatMap((s) => s.layers.flatMap((l) => l.blocks)).find((b) => b.id === id)!;

{
  const { p } = course();
  const ids = languageSlots(p).map((s) => s.id);
  eq('slot ids are unique', new Set(ids).size, ids.length);
  const before = JSON.stringify(p);
  for (const s of languageSlots(p)) s.set(structuredClone(s.get()));
  eq('writing every value back changes nothing', JSON.parse(JSON.stringify(p)), JSON.parse(before));
  eq('a language is added once', [addLanguage(p, 'es'), addLanguage(p, 'es'), addLanguage(p, 'en'), addLanguage(p, 'not a code')], [true, false, false, false]);
  const plain = JSON.stringify({ ...p, languages: undefined });
  enterLanguage(p, 'es');
  eq('the player speaks the language', [p.player?.language, p.player?.next.label], ['es', 'Siguiente']);
  leaveLanguage(p);
  eq('in and out changes nothing', JSON.stringify({ ...p, languages: undefined }), plain);
}
{
  const { p, text, image, quiz } = course();
  addLanguage(p, 'es');
  enterLanguage(p, 'es');
  bag(find(p, text)).html = 'Hola';
  Object.assign(find(p, text), { w: 500, name: 'Greeting' });
  find(p, text).timing!.start = 4;
  bag(find(p, image)).src = 'data:foto';
  bag(find(p, image)).alt = 'Una foto';
  p.slides[0].timeline!.duration = 15;
  p.slides[0].timeline!.narrationSrc = 'data:es';
  p.slides[0].timeline!.cues![0].time = 5;
  p.resources![0].url = 'https://example.com/es';
  const extra = createBlock('shape', 5, 5);
  p.slides[0].layers[0].blocks.push(extra);
  eq('counts what is different on the slide', [ownCounts(p, p.slides[0].id).timing, ownCounts(p, p.slides[0].id).media, ownCounts(p, p.slides[0].id).place], [3, 2, 1]);
  const kept = sourceView(p);
  eq('a save is in the original', [kept.viewing, bag(find(kept, text)).html, find(kept, text).timing?.start], [undefined, 'Hello', 1]);
  eq('the open project is still in Spanish', [p.viewing?.code, bag(find(p, text)).html], ['es', 'Hola']);
  eq('one language on its own', [shownLanguage(p).languages, bag(find(shownLanguage(p), text)).html], [undefined, 'Hola']);
  leaveLanguage(p);
  eq('the original comes back', [bag(find(p, text)).html, find(p, text).timing?.start, bag(find(p, image)).src, p.slides[0].timeline?.duration, p.slides[0].timeline?.narrationSrc, p.slides[0].timeline?.cues?.[0].time, p.resources![0].url], ['Hello', 1, 'data:pic', 10, 'data:en', 3, 'https://example.com/en']);
  eq('a name and a new object are in every language', [find(p, text).name, !!find(p, extra.id)], ['Greeting', true]);
  const es = inLanguage(p, 'es');
  eq('Spanish has its own', [bag(find(es, text)).html, find(es, text).w, find(es, text).timing?.start, bag(find(es, image)).src, es.slides[0].timeline?.duration, es.slides[0].timeline?.narrationSrc, es.slides[0].timeline?.cues?.[0].time, es.resources![0].url], ['Hola', 500, 4, 'data:foto', 15, 'data:es', 5, 'https://example.com/es']);

  // Reordered choices keep their translations.
  const choice = bag(find(p, quiz)).choices[0];
  const key = `${p.slides[0].id}|${quiz}|choices.0.${'text' in choice ? 'text' : 'label'}`;
  translateInto(p, 'es', new Map([[key, 'Primera']]));
  bag(find(p, quiz)).choices.reverse();
  eq('a moved choice keeps its translation', bag(find(inLanguage(p, 'es'), quiz)).choices.at(-1)[key.split('.').pop()!], 'Primera');

  // Changed after it was translated.
  eq('nothing changed yet', languageStatus(p, 'es').changed.length, 0);
  bag(find(p, text)).html = 'Hello there';
  eq('a changed text is listed', languageStatus(p, 'es').changed.map((u) => u.text), ['Hello there']);
  translateInto(p, 'es', new Map([[`${p.slides[0].id}|${text}|html`, 'Hola']]));
  eq('translating it again clears it', languageStatus(p, 'es').changed.length, 0);
  const all = new Map(collectText(p).map((u) => [u.id, u.text]));
  translateInto(p, 'es', all);
  eq('the same words count as translated', [languageStatus(p, 'es').missing.length, languageStatus(p, 'es').units.length > 3], [0, true]);

  enterLanguage(p, 'es');
  matchOriginal(p, p.slides[0].id, 'timing');
  leaveLanguage(p);
  eq('timing matches the original again', [find(inLanguage(p, 'es'), text).timing?.start, inLanguage(p, 'es').slides[0].timeline?.duration, bag(find(inLanguage(p, 'es'), image)).src], [1, 10, 'data:foto']);
  removeLanguage(p, 'es');
  eq('removing the last one leaves a plain course', 'languages' in p, false);
}
{
  const { p, text } = course();
  addLanguage(p, 'ar');
  bag(find(p, text)).align = 'left';
  translateInto(p, 'ar', new Map([[`${p.slides[0].id}|${text}|html`, 'x']]));
  const ar = inLanguage(p, 'ar');
  eq('Arabic reads from the right', [ar.player?.rtl, bag(find(ar, text)).rtl, bag(find(ar, text)).align, bag(find(p, text)).align], [true, true, 'right', 'left']);
}
{
  // Through the editor's store.
  const { p, text, image } = course();
  addLanguage(p, 'es');
  const store = useProjectStore;
  const now = () => store.getState().project;
  store.getState().setProject(p);
  const slide = p.slides[0].id, layer = p.slides[0].layers[0].id;
  store.getState().viewLanguage('es');
  store.getState().mutate((d) => { bag(find(d, text)).html = 'Hola'; find(d, text).x = 100; });
  store.getState().undo();
  eq('undo stays in the language', [now().viewing?.code, bag(find(now(), text)).html], ['es', 'Hello']);
  store.getState().redo();
  store.getState().viewLanguage(null);
  store.getState().undo();
  eq('undo from the original stays in the original', [now().viewing, bag(find(inLanguage(now(), 'es'), text)).html], [undefined, 'Hello']);
  store.getState().redo();
  store.getState().duplicateSlide(slide);
  eq('a copied slide keeps its translations', bag(inLanguage(now(), 'es').slides[1].layers[0].blocks[0]).html, 'Hola');
  store.getState().select({ slideId: slide, layerId: layer, blockId: text, blockIds: [text] });
  store.getState().copyBlocks();
  store.getState().pasteBlocks();
  const pasted = inLanguage(now(), 'es').slides[0].layers[0].blocks.at(-1)!;
  eq('a pasted object keeps its translation', bag(pasted).html, 'Hola');
  store.getState().select({ slideId: slide, layerId: layer, blockId: text, blockIds: [text, image] });
  store.getState().groupBlocks();
  const inGroup = (q: Project) => {
    const g = q.slides[0].layers[0].blocks.find((b) => b.type === 'group')!;
    const c = (g.props as unknown as GroupProps).blocks.find((b) => b.id === text)!;
    return [g.x + c.x, g.y + c.y];
  };
  eq('grouping leaves it where it was in both', [inGroup(now()), inGroup(inLanguage(now(), 'es'))], [[10, 10], [100, 10]]);
  const group = now().slides[0].layers[0].blocks.find((b) => b.type === 'group')!;
  store.getState().duplicateBlocks();
  const copyOf = (q: Project) => q.slides[0].layers[0].blocks.filter((b) => b.type === 'group').at(-1)!;
  const kids = (b: Block) => (b.props as unknown as GroupProps).blocks;
  eq('objects in a copied group have their own ids', kids(copyOf(now())).some((k) => kids(group).some((o) => o.id === k.id)), false);
  eq('and their translations', bag(kids(copyOf(inLanguage(now(), 'es'))).find((k) => k.type === 'text')!).html, 'Hola');
  store.getState().undo();
  store.getState().select({ slideId: slide, layerId: layer, blockId: group.id, blockIds: [group.id] });
  store.getState().ungroupBlocks();
  eq('so does ungrouping', [find(now(), text).x, find(inLanguage(now(), 'es'), text).x], [10, 100]);
}
{
  const { p } = course();
  addLanguage(p, 'es'); addLanguage(p, 'pt-BR');
  eq('finds the closest language', ['es-MX', 'pt', 'EN-us', 'fr', ''].map((w) => matchLanguage(p, w)), ['es', 'pt-BR', null, undefined, undefined]);
  const a = seededRandom(7), b = seededRandom(7);
  eq('one seed, one order', [a(), a()], [b(), b()]);
}
if (failed) { console.log(`${failed} failed`); process.exit(1); }
