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
eq('every set member and control gets a Selected state', blocks.filter((b: any) => b.stateStyles?.selected).map((b: any) => b.id).sort(), ['a', 'b', 'c', 'cb', 'lonely', 'r1', 'r2']);
const clears = out.slides[0].triggers.filter((t: any) => t.id !== 't').map((t: any) => [t.sourceBlockId, t.actions.map((a: any) => `${a.blockId}:${a.state}`)]);
eq('each member clears the rest of its set when clicked', clears, [['a', ['b:normal', 'c:normal']], ['b', ['a:normal', 'c:normal']], ['c', ['a:normal', 'b:normal']], ['r1', ['r2:normal']], ['r2', ['r1:normal']]]);
eq('the report says how they were saved', notes.length, 2);
eq('a course with no sets is passed through as it is', withButtonSets({ ...project, slides: [{ ...project.slides[0], layers: [{ id: 'x', name: 'x', visibleByDefault: true, blocks: [btn('z')] }] }] }).notes, []);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
