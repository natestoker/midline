// "Add / subtract / multiply / divide by another variable" and the
// "clicks outside an object" trigger.
import { Runtime, variableMath } from '../src/engine/runtime';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const vals: Record<string, unknown> = { score: 10, bonus: 4, none: undefined, word: 'x' };
const read = (id: string) => vals[id] as any;
const m = (op: any, extra: any = {}) => variableMath({ type: 'mathVariable', variableId: 'score', op, ...extra } as any, read);
eq('add a number', m('add', { value: 3 }), 13);
eq('subtract a number', m('subtract', { value: 3 }), 7);
eq('add another variable', m('add', { fromVariableId: 'bonus', value: 99 }), 14);
eq('subtract another variable', m('subtract', { fromVariableId: 'bonus' }), 6);
eq('multiply by another variable', m('multiply', { fromVariableId: 'bonus' }), 40);
eq('divide by another variable', m('divide', { fromVariableId: 'bonus' }), 2.5);
eq('a missing source variable does nothing', m('add', { fromVariableId: 'none' }), undefined);
eq('copy still copies', m('copy', { fromVariableId: 'bonus' }), 4);

const project: any = {
  id: 'p', title: 't',
  variables: [{ id: 'n', name: 'n', type: 'number', defaultValue: 0 }],
  slides: [{
    id: 's1', name: 'One', width: 960, height: 540, timeline: { duration: 5, autoAdvance: false },
    triggers: [
      { id: 'o', event: 'onClickOutside', sourceBlockId: 'menu', conditions: [], actions: [{ type: 'adjustVariable', variableId: 'n', delta: 1 }] },
      { id: 'h', event: 'onClick', sourceBlockId: 'other', conditions: [], actions: [{ type: 'hideBlock', blockId: 'menu' }] }
    ],
    layers: [{ id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
      { id: 'menu', type: 'shape', name: 'Menu', x: 0, y: 0, w: 100, h: 100, props: {} },
      { id: 'other', type: 'shape', name: 'Other', x: 200, y: 0, w: 100, h: 100, props: {} }
    ] }]
  }]
};
const rt = new Runtime(project);

const n = () => rt.getSnapshot().variables.n;
rt.clickedOnSlide(['menu']);
eq('a click on the object is not outside it', n(), 0);
rt.clickedOnSlide(['other']);
eq('a click on another object is outside it', n(), 1);
rt.clickedOnSlide([]);
eq('a click on the empty slide is outside it', n(), 2);
rt.clickedOnSlide([], { x: 50, y: 50 });
eq('a click that lands on the object (one that lets clicks through) is not outside it', n(), 2);
rt.clickBlock('other');
rt.clickedOnSlide([]);
eq('a hidden object does not listen for clicks outside it', n(), 2);

if (fails) { console.log(`${fails} failed`); process.exit(1); }
