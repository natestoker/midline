import { SLIDE_TEMPLATES, buildTemplateSlide } from '../src/shared/slideTemplates';
let fails = 0;
const check = (name: string, ok: boolean, detail = '') => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : detail); };

for (const t of SLIDE_TEMPLATES) {
  for (const size of [{ width: 1280, height: 720 }, { width: 960, height: 540 }, { width: 720, height: 1280 }]) {
    const at = `${t.id} at ${size.width}x${size.height}`;
    const made = buildTemplateSlide(t.id, size)!;
    const { slide, variables } = made;
    const blocks = slide.layers.flatMap((l) => l.blocks);
    check(`${at}: everything is on the slide`, blocks.length > 0 && blocks.every((b) => b.w > 0 && b.h > 0 && b.x >= 0 && b.y >= 0 && b.x + b.w <= size.width + 1 && b.y + b.h <= size.height + 1), JSON.stringify(blocks.map((b) => [b.name, b.x, b.y, b.w, b.h])));
    const ids = [slide.id, ...slide.layers.map((l) => l.id), ...blocks.map((b) => b.id), ...slide.triggers.map((x) => x.id)];
    check(`${at}: ids are unique`, new Set(ids).size === ids.length);
    const known = new Set(ids);
    const refs = slide.triggers.flatMap((x) => [x.sourceBlockId, ...x.actions.flatMap((a) => ['layerId' in a ? a.layerId : null, 'blockId' in a ? a.blockId : null])]).filter(Boolean) as string[];
    check(`${at}: triggers name things that exist`, refs.every((r) => known.has(r)), refs.join());
    const conds = slide.triggers.flatMap((x) => x.conditions.map((c) => c.variableId)).filter(Boolean);
    check(`${at}: conditions use its variables`, conds.every((c) => variables.some((v) => v.id === c)));
  }
}
const a = buildTemplateSlide('question')!, b = buildTemplateSlide('question')!;
check('two of the same share no ids', a.slide.id !== b.slide.id && !a.slide.layers[0].blocks.some((x) => b.slide.layers[0].blocks.some((y) => y.id === x.id)));
check('a question brings its variable', a.variables.length > 0);
check('an unknown name gives nothing', buildTemplateSlide('nope') === null);
if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log('ALL PASSED');
