// Button sets, check boxes and radio buttons: the runtime rules and the
// Storyline export form.
import { Runtime } from '../src/engine/runtime';
import { withButtonSets } from '../src/publish/storyExport';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const btn = (id: string, extra: any = {}, props: any = {}) => ({ id, name: id, type: 'button', x: 0, y: 0, w: 100, h: 40, props: { label: id, variant: 'solid', fontSize: 16, ...props }, ...extra });
const project: any = {
  id: 'p', title: 'Sets', variables: [],
  slides: [{
    id: 's1', name: 'Pick', width: 960, height: 540,
    layers: [
      { id: 'base', name: 'Base layer', visibleByDefault: true, blocks: [
        btn('a', { buttonSet: 'Size' }), btn('b', { buttonSet: 'Size' }),
        btn('r1', { buttonSet: 'Colour' }, { control: 'radio' }), btn('r2', { buttonSet: 'Colour' }, { control: 'radio' }),
        btn('cb', {}, { control: 'checkbox' }),
        btn('lonely', {}, { control: 'radio' }),
        btn('pickB', {})
      ] },
      { id: 'pop', name: 'Pop', visibleByDefault: true, blocks: [btn('c', { buttonSet: 'Size' })] }
    ],
    triggers: [{ id: 't', event: 'onClick', sourceBlockId: 'pickB', conditions: [], actions: [{ type: 'setState', blockId: 'b', state: 'selected' }] }]
  }]
};

const rt = new Runtime(project);
const st = (...ids: string[]) => ids.map((id) => rt.getBlockState(id));
rt.clickBlock('a');
eq('clicking a set member selects it', st('a', 'b', 'c'), ['selected', 'normal', 'normal']);
rt.clickBlock('c');
eq('another member, even on another layer, takes over', st('a', 'b', 'c'), ['normal', 'normal', 'selected']);
rt.clickBlock('c');
eq('clicking the selected member again keeps it selected', st('c'), ['selected']);
rt.clickBlock('pickB');
eq('a Set state trigger selecting a member clears the others too', st('a', 'b', 'c'), ['normal', 'selected', 'normal']);
rt.clickBlock('r1'); rt.clickBlock('r2');
eq('radio buttons in a set: only the last one stays on', st('r1', 'r2'), ['normal', 'selected']);
eq('and the Size set is left alone', st('b'), ['selected']);
rt.clickBlock('cb');
eq('a check box turns on', st('cb'), ['selected']);
rt.clickBlock('cb');
eq('and off again', st('cb'), ['normal']);
rt.clickBlock('lonely'); rt.clickBlock('lonely');
eq('a radio button with no set stays on when clicked again', st('lonely'), ['selected']);

// Storyline export form.
const { project: out, notes } = withButtonSets(project);
const blocks = out.slides[0].layers.flatMap((l: any) => l.blocks);
// Check boxes and radio buttons are saved as Storyline's own controls, which
// bring their own Selected state.
eq('every set member gets a Selected state, controls keep their own', blocks.filter((b: any) => b.stateStyles?.selected).map((b: any) => b.id).sort(), ['a', 'b', 'c']);
eq('sets are saved as Storyline button sets, with no extra triggers', out.slides[0].triggers.map((t: any) => t.id), project.slides[0].triggers.map((t: any) => t.id));
eq('members keep their set names for grpId', blocks.filter((b: any) => b.buttonSet).map((b: any) => `${b.id}:${b.buttonSet}`).sort(), project.slides[0].layers.flatMap((l: any) => l.blocks).filter((b: any) => b.buttonSet).map((b: any) => `${b.id}:${b.buttonSet}`).sort());
eq('the report has nothing to say about sets or controls', notes.length, 0);

// A freeform Pick one question's answers become Storyline's "Pick One" set.
const shapeB = (id: string, extra: any = {}) => ({ id, type: 'shape', name: id, x: 0, y: 0, w: 100, h: 40, props: { kind: 'rectangle', fill: '#eeeeee', borderColor: '#333333', borderWidth: 2 }, ...extra });
const quiz = (kind: string) => ({ ...project, slides: [{ id: 's', name: 'Q', width: 960, height: 540, triggers: [], layers: [{ id: 'base', name: 'Base', visibleByDefault: true, blocks: [shapeB('x'), shapeB('y'), shapeB('z', { stateStyles: { selected: { fill: '#000000' } } })] }], question: { kind, choices: [{ blockId: 'x', correct: true }, { blockId: 'y' }, { blockId: 'z' }] } }] });
const one = withButtonSets(quiz('pickOne') as any).project.slides[0].layers[0].blocks as any[];
eq('Pick one answers join the Pick One set', one.map((b) => b.buttonSet), ['Pick One', 'Pick One', 'Pick One']);
eq('answers with no Selected look get one filled with the accent', one.map((b) => b.stateStyles?.selected?.fill), ['#2f9e6e', '#2f9e6e', '#000000']);
const many = withButtonSets(quiz('pickMany') as any).project.slides[0].layers[0].blocks as any[];
eq('Pick many answers stay out of any set', many.map((b) => b.buttonSet), [undefined, undefined, undefined]);
eq('but still get a Selected look', many.map((b) => Boolean(b.stateStyles?.selected)), [true, true, true]);
eq('a course with no sets is passed through as it is', withButtonSets({ ...project, slides: [{ ...project.slides[0], layers: [{ id: 'x', name: 'x', visibleByDefault: true, blocks: [btn('z')] }] }] }).notes, []);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
