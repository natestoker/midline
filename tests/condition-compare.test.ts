// A condition compared with another variable (Storyline's "Score >= PassMark",
// dataType="var"), plus the "not equal" and "between" comparisons that
// Storyline files use.
import { Runtime } from '../src/engine/runtime';
import { describeCondition } from '../src/engine/describeTrigger';

let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

const btn = { id: 'go', type: 'shape', name: 'Go', x: 0, y: 0, w: 100, h: 40, props: {} };
const project: any = {
  id: 'p', title: 'Compare',
  variables: [
    { id: 'score', name: 'Score', type: 'number', defaultValue: 5 },
    { id: 'pass', name: 'PassMark', type: 'number', defaultValue: 8 },
    { id: 'hits', name: 'Hits', type: 'number', defaultValue: 0 },
    { id: 'odd', name: 'Odd', type: 'number', defaultValue: 0 }
  ],
  slides: [{
    id: 's', name: 's', width: 960, height: 540,
    layers: [{ id: 'l', name: 'Base layer', visibleByDefault: true, blocks: [btn] }],
    triggers: [
      { id: 't', event: 'onClick', sourceBlockId: 'go', conditions: [{ variableId: 'score', operator: 'gte', compareVariableId: 'pass' }], actions: [{ type: 'adjustVariable', variableId: 'hits', delta: 1 }] },
      { id: 'u', event: 'onClick', sourceBlockId: 'go', conditions: [{ variableId: 'score', operator: 'ne', value: 9 }, { variableId: 'score', operator: 'between', value: 2, value2: 8 }], actions: [{ type: 'adjustVariable', variableId: 'odd', delta: 1 }] }
    ]
  }]
};

const rt = new Runtime(project);
rt.enterSlide('s');
const v = (id: string) => rt.snapshot.variables[id];
rt.clickBlock('go');
eq('5 is not at least PassMark 8: no hit; 5 is not 9 and between 2 and 8: counted', [v('hits'), v('odd')], [0, 1]);
rt.setVariable('pass', 4);
rt.clickBlock('go');
eq('PassMark lowered to 4: the same click now counts', [v('hits'), v('odd')], [1, 2]);
rt.setVariable('score', 9);
rt.clickBlock('go');
eq('Score 9: still at least PassMark, but it is 9 and above 8', [v('hits'), v('odd')], [2, 2]);
eq('described with the other variable name', describeCondition(project.slides[0].triggers[0].conditions[0], project.slides[0], project), 'Score is at least PassMark');

if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log('ALL PASSED');
