// Symbols: a symbol's objects and triggers show in every linked copy, each
// copy has its own state and words, and nothing past the editor ever sees a
// copy (the player, the checks and Save as Storyline get plain objects).
import { Runtime } from '../src/engine/runtime';
import { realSlides, resolveMasters, slideMasters, masterSlides } from '../src/engine/masters';
import {
  detachInstance, expandInstance, isSymbolSlide, makeSymbol, newInstance, resolveSymbols,
  symbolCopyId, symbolInstances, symbolSlides, syncSymbolSizes
} from '../src/engine/symbols';
import { runChecks } from '../src/publish/checks';
import { runAutopilot } from '../src/engine/autopilot';
import { collectText } from '../src/publish/courseText';
import { useProjectStore } from '../src/state/projectStore';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const button = (id: string, label: string, x = 100, y = 100) => ({ id, type: 'button', name: id, x, y, w: 200, h: 50, props: { label, variant: 'solid', fontSize: 18 } });
const text = (id: string, html: string, x = 100, y = 160) => ({ id, type: 'text', name: id, x, y, w: 200, h: 40, props: { html, fontSize: 18, align: 'left' } });
const slide = (id: string, blocks: any[] = [], over: any = {}) => ({
  id, name: id, width: 960, height: 540, triggers: [],
  layers: [{ id: `l_${id}`, name: 'Base layer', visibleByDefault: true, blocks }], ...over
});
const copy = (id: string, x: number, y: number, extra: any = {}) => ({ id, type: 'symbol', name: 'Help', x, y, w: 200, h: 100, props: { symbolId: 'sym', baseW: 200, baseH: 100, ...extra } });

// A "Help" symbol: a button that shows a tip, and the tip.
const make = (): any => ({
  id: 'p', title: 'Symbols', variables: [{ id: 'v', name: 'clicks', type: 'number', defaultValue: 0 }],
  player: { submit: { show: true, label: 'Submit' }, next: { show: true, label: 'Next' }, back: { show: true, label: 'Back' } },
  slides: [
    slide('one', [copy('c1', 10, 10), copy('c2', 400, 10, { overrides: { tip: { html: '<p>Second tip</p>' } } })]),
    slide('two', [copy('c3', 50, 300)]),
    slide('sym', [button('btn', 'Help', 100, 100), text('tip', '<p>First tip</p>', 100, 160)], {
      master: true, masterKind: 'symbol',
      triggers: [
        { id: 't1', event: 'onClick', sourceBlockId: 'btn', conditions: [], actions: [{ type: 'hideBlock', blockId: 'tip' }, { type: 'adjustVariable', variableId: 'v', delta: 1 }] },
        { id: 't2', event: 'onClick', sourceBlockId: 'btn', conditions: [], actions: [{ type: 'showLayer', layerId: 'l_sym2' }] }
      ],
      layers: [
        { id: 'l_sym', name: 'Base layer', visibleByDefault: true, blocks: [button('btn', 'Help', 100, 100), text('tip', '<p>First tip</p>', 100, 160)] },
        { id: 'l_sym2', name: 'Extra', visibleByDefault: false, blocks: [text('extra', '<p>Not part of it</p>')] }
      ]
    })
  ]
});

// ---- what a copy becomes ----
let p = make();
eq('a symbol is a symbol slide, not a slide master', [isSymbolSlide(p.slides[2]), slideMasters(p).length, masterSlides(p).length, symbolSlides(p).length], [true, 0, 0, 1]);
eq('the symbol is not a slide of the course', realSlides(p).map((s: any) => s.id), ['one', 'two']);
eq('copies are found on every slide', symbolInstances(p, 'sym').map((x) => x.block.id), ['c1', 'c2', 'c3']);
let e = expandInstance(p, p.slides[0].layers[0].blocks[0])!;
eq('a copy is a group in its place', [e.group.id, e.group.type, e.group.x, e.group.y, e.group.w, e.group.h], ['c1', 'group', 10, 10, 200, 100]);
eq('its objects sit inside it as on the symbol', e.group.props && (e.group.props as any).blocks.map((b: any) => [b.id, b.x, b.y]), [[symbolCopyId('c1', 'btn'), 0, 0], [symbolCopyId('c1', 'tip'), 0, 60]]);
eq('the symbol\'s triggers act on this copy\'s objects', e.triggers.map((t) => [t.id, t.sourceBlockId, (t.actions[0] as any).blockId]), [['c1__t1', 'c1__btn', 'c1__tip']]);
eq('a trigger that only shows one of the symbol\'s other layers is left out', e.triggers.some((t) => t.id.endsWith('t2')), false);
e = expandInstance(p, p.slides[0].layers[0].blocks[1])!;
eq('a copy has its own words', ((e.group.props as any).blocks[1].props.html), '<p>Second tip</p>');
eq('words the copy does not change come from the symbol', ((e.group.props as any).blocks[0].props.label), 'Help');

// Scaled copy.
p = make();
p.slides[1].layers[0].blocks[0].w = 400; p.slides[1].layers[0].blocks[0].h = 200;
e = expandInstance(p, p.slides[1].layers[0].blocks[0])!;
eq('a bigger copy scales its objects', (e.group.props as any).blocks.map((b: any) => [b.x, b.y, b.w, b.h]), [[0, 0, 400, 100], [0, 120, 400, 80]]);

// ---- the course as it plays ----
p = make();
const r = resolveMasters(p);
eq('the player gets plain groups and no symbol slide', [r.slides.map((s) => s.id), r.slides[0].layers[0].blocks.map((b) => b.type)], [['one', 'two'], ['group', 'group']]);
eq('each copy brings its own triggers', r.slides[0].triggers.map((t) => t.id), ['c1__t1', 'c2__t1']);
eq('the same resolved course each time', resolveSymbols(p) === resolveSymbols(p), true);
const plain = { ...make(), slides: [slide('a')] };
eq('a course without symbols is untouched', resolveSymbols(plain) === plain, true);

const rt = new Runtime(p);
rt.clickBlock(symbolCopyId('c1', 'btn'));
eq('a click in one copy acts on that copy only', [rt.isBlockVisible('c1__tip'), rt.isBlockVisible('c2__tip')], [false, true]);
eq('and on course variables', rt.getSnapshot().variables.v, 1);
rt.clickBlock(symbolCopyId('c2', 'btn'));
eq('the other copy works on its own', [rt.isBlockVisible('c2__tip'), rt.getSnapshot().variables.v], [false, 2]);

// A trigger on the slide that targets the whole copy.
p = make();
p.slides[0].triggers.push({ id: 'hostT', event: 'onSlideLoad', conditions: [], actions: [{ type: 'hideBlock', blockId: 'c2' }] });
const rt2 = new Runtime(p);
eq('a slide trigger can hide a whole copy', rt2.isBlockVisible('c2'), false);

// ---- checks, Test course, translation ----
p = make();
eq('checks report nothing about the symbol slide', runChecks(p, 'web').filter((c) => c.status !== 'pass' && /sym\b|Symbol/.test(JSON.stringify(c))).map((c) => c.title), []);
eq('Test course plays the two slides', runAutopilot(p, 'web').issues.filter((i) => /stuck|loop/i.test(JSON.stringify(i))).length, 0);
eq('symbol words and a copy\'s own words are both listed for translation', collectText(p).filter((u) => /tip/.test(u.text)).map((u) => u.text).sort(), ['<p>First tip</p>', '<p>Second tip</p>']);

// ---- symbols inside symbols ----
p = make();
p.slides.push(slide('outer', [copy('inner', 0, 0), text('cap', '<p>Caption</p>', 0, 120)], { master: true, masterKind: 'symbol' }));
p.slides[1].layers[0].blocks.push({ id: 'o1', type: 'symbol', x: 500, y: 300, w: 200, h: 160, props: { symbolId: 'outer', baseW: 200, baseH: 160 } });
const r2 = resolveMasters(p);
const o1 = r2.slides[1].layers[0].blocks.find((b) => b.id === 'o1')!;
eq('a copy inside a symbol is expanded too, with ids of its own', (o1.props as any).blocks.map((b: any) => b.id), ['o1__inner', 'o1__cap']);
eq('its triggers come along', r2.slides[1].triggers.map((t) => t.id).sort(), ['c3__t1', 'o1__inner__t1']);
const rt3 = new Runtime(p);
rt3.enterSlide('two');
rt3.clickBlock('o1__inner__btn');
eq('and act inside that copy', [rt3.isBlockVisible('o1__inner__tip'), rt3.isBlockVisible('c3__tip')], [false, true]);
p.slides[2].layers[0].blocks.push(copy('loop', 0, 300, { symbolId: 'outer' }));
p.slides[2].layers[0].blocks.at(-1).props.symbolId = 'outer';
eq('a symbol that contains itself stops instead of looping', !!expandInstance(p, p.slides[1].layers[0].blocks[1]), true);

// ---- size sync ----
p = make();
p.slides[1].layers[0].blocks[0].w = 400; // copy c3 shown at twice the width
p.slides[2].layers[0].blocks[0].w = 300; // the symbol grows 100 px wider (200 -> 300)
syncSymbolSizes(p);
eq('copies grow with the symbol and keep their scale', [p.slides[0].layers[0].blocks[0].w, p.slides[1].layers[0].blocks[0].w, (p.slides[0].layers[0].blocks[0].props as any).baseW], [300, 600, 300]);

// ---- save as symbol ----
p = { ...make(), slides: [slide('host', [button('a', 'Go', 50, 50), text('b', '<p>Hi</p>', 50, 120), text('c', '<p>Stay</p>', 600, 400)])] };
p.slides[0].triggers = [
  { id: 'own', event: 'onClick', sourceBlockId: 'a', conditions: [], actions: [{ type: 'hideBlock', blockId: 'b' }] },
  { id: 'host', event: 'onTimelineStart', conditions: [], actions: [{ type: 'showBlock', blockId: 'b' }] }
];
const sym = slide('S', []) as any;
const id = makeSymbol(p, 'host', 'l_host', ['a', 'b'], 'Pair', sym, 'cp');
eq('the objects become one copy in their place', [id, p.slides[0].layers[0].blocks.map((b: any) => b.id)], ['cp', ['cp', 'c']]);
eq('the copy covers them', [p.slides[0].layers[0].blocks[0].x, p.slides[0].layers[0].blocks[0].y, p.slides[0].layers[0].blocks[0].w, p.slides[0].layers[0].blocks[0].h], [50, 50, 200, 110]);
eq('their own trigger moves into the symbol', [p.slides[1].triggers.map((t: any) => t.id), p.slides[0].triggers.map((t: any) => t.id)], [['own'], ['host']]);
eq('a slide trigger that named one of them now names the copy', (p.slides[0].triggers[0].actions[0] as any).blockId, 'cp');
eq('the symbol is a symbol slide named as asked', [isSymbolSlide(p.slides[1]), p.slides[1].name], [true, 'Pair']);
const rt4 = new Runtime(p);
rt4.clickBlock('cp__a');
eq('the copy still works in the player', rt4.isBlockVisible('cp__b'), false);

// ---- detach ----
p = make();
let n = 0;
const ids = detachInstance(p, 'c2', (pre) => `${pre}_${++n}`);
const g = p.slides[0].layers[0].blocks[1];
eq('a detached copy becomes a plain group with fresh ids', [ids, g.type, (g.props as any).blocks.map((b: any) => b.id)], [['c2'], 'group', ['blk_1', 'blk_2']]);
eq('with its own words kept', (g.props as any).blocks[1].props.html, '<p>Second tip</p>');
eq('and its triggers on the slide, aimed at its objects', p.slides[0].triggers.map((t: any) => [t.id, t.sourceBlockId, t.actions[0].blockId]), [['trg_3', 'blk_1', 'blk_2']]);
eq('other copies are still linked', symbolInstances(p, 'sym').map((x) => x.block.id), ['c1', 'c3']);
p = make();
p.slides.push(slide('one-obj', [button('solo', 'Solo', 30, 30)], { master: true, masterKind: 'symbol' }));
p.slides[1].layers[0].blocks.push(newInstance(p.slides[3], 'nc'));
p.slides[1].layers[0].blocks.at(-1).x = 80;
detachInstance(p, 'nc', (pre) => `${pre}_x`);
eq('a one-object symbol detaches to that object where the copy was', p.slides[1].layers[0].blocks.at(-1)!.type + '@' + p.slides[1].layers[0].blocks.at(-1)!.x, 'button@80');

// ---- the store: delete a symbol, undo ----
const st = useProjectStore;
st.getState().setProject(make());
st.getState().select({ slideId: 'two', layerId: 'l_two', blockId: null });
st.getState().deleteSlide('sym');
let sp = st.getState().project;
eq('deleting a symbol keeps its copies as plain objects', [sp.slides.map((s) => s.id), sp.slides[0].layers[0].blocks.map((b) => b.type)], [['one', 'two'], ['group', 'group']]);
st.getState().undo();
sp = st.getState().project;
eq('undo brings the symbol and its links back', [sp.slides.length, sp.slides[0].layers[0].blocks.map((b) => b.type)], [3, ['symbol', 'symbol']]);
st.getState().select({ slideId: 'two', layerId: 'l_two', blockId: null });
const placed = st.getState().insertSymbol('sym');
sp = st.getState().project;
eq('a copy is placed where the symbol\'s objects sit', [!!placed, sp.slides[1].layers[0].blocks.at(-1)!.x, sp.slides[1].layers[0].blocks.at(-1)!.y], [true, 100, 100]);
eq('a copy cannot go on its own symbol', (() => { st.getState().select({ slideId: 'sym', layerId: 'l_sym', blockId: null }); return st.getState().insertSymbol('sym'); })(), undefined);

// Save as Storyline is checked in the browser suite (symbols.e2e.mjs): the
// exporter needs the browser's DOMParser.
if (fails) { console.error(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
