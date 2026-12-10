import { logicFindings } from '../src/engine/logicGuard';
import { runChecks } from '../src/publish/checks';
import { createDemoProject } from '../src/schema/factory';
let fails = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fails++;
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};
const blk = (id: string, type = 'text', props: any = {}) => ({ id, type, props, x: 0, y: 0, w: 10, h: 10 }) as any;
const mk = (slides: any[], variables: any[] = []) => ({ id: 'p', title: 't', variables, slides }) as any;
const slide = (id: string, blocks: any[], triggers: any[] = [], layers: any[] = []) => ({ id, name: id, width: 1, height: 1, triggers,
  layers: [{ id: 'base_' + id, name: 'base', visibleByDefault: true, blocks }, ...layers] });
let n = 0;
const trig = (event: string, actions: any[], extra: any = {}) => ({ id: 'T' + n++, event, conditions: [], actions, ...extra });
const kinds = (p: any) => logicFindings(p).map((f) => f.kind);

// 1. after a jump
eq('layer shown after a jump is flagged',
  kinds(mk([slide('a', [blk('b1')], [trig('onClick', [{ type: 'nextSlide' }, { type: 'showLayer', layerId: 'L' }], { sourceBlockId: 'b1' })],
    [{ id: 'L', name: 'Pop', visibleByDefault: false, blocks: [] }]), slide('b', [])])),
  ['afterJump']);
eq('a variable set after a jump is flagged too (it never runs)',
  kinds(mk([slide('a', [blk('b1')], [trig('onClick', [{ type: 'nextSlide' }, { type: 'setVariable', variableId: 'v', value: 1 }], { sourceBlockId: 'b1' })]), slide('b', [])],
    [{ id: 'v', name: 'Count', type: 'number', defaultValue: 0 }])),
  ['afterJump']);
eq('actions after Restart slide are fine (it re-enters the same slide)',
  kinds(mk([slide('a', [blk('b1')], [trig('onClick', [{ type: 'restartSlide' }, { type: 'showLayer', layerId: 'L' }], { sourceBlockId: 'b1' })],
    [{ id: 'L', name: 'Pop', visibleByDefault: false, blocks: [] }])])),
  []);
eq('Next on the last slide goes nowhere, so later actions are fine (Codex, #10)',
  kinds(mk([slide('a', []), slide('b', [blk('b1')], [trig('onClick', [{ type: 'nextSlide' }, { type: 'showLayer', layerId: 'L' }], { sourceBlockId: 'b1' })],
    [{ id: 'L', name: 'Pop', visibleByDefault: false, blocks: [] }])])),
  []);
const bankLast = (bank: any) => kinds({ ...mk(['a', 'b', 'c', 'd', 'e'].map((id) => id === 'e'
  ? slide('e', [blk('b1')], [trig('onClick', [{ type: 'nextSlide' }, { type: 'showLayer', layerId: 'L' }], { sourceBlockId: 'b1' })], [{ id: 'L', name: 'Pop', visibleByDefault: false, blocks: [] }])
  : slide(id, []))), banks: [bank] });
eq('a last slide a bank can move earlier is still flagged (Codex, #14)',
  bankLast({ id: 'k', name: 'Bank', slideIds: ['b', 'e'], draw: 1, shuffle: false }), ['afterJump']);
eq('a shuffled bank can move it too', bankLast({ id: 'k', name: 'Bank', slideIds: ['b', 'e'], draw: 0, shuffle: true }), ['afterJump']);
eq('a bank that draws all, in order, keeps it last', bankLast({ id: 'k', name: 'Bank', slideIds: ['b', 'e'], draw: 0, shuffle: false }), []);
eq('a shuffled bank of one slide can\'t move it (Codex, #16)', bankLast({ id: 'k', name: 'Bank', slideIds: ['e'], draw: 0, shuffle: true }), []);
eq('Previous on the first slide goes nowhere too',
  kinds(mk([slide('a', [blk('b1')], [trig('onClick', [{ type: 'prevSlide' }, { type: 'showLayer', layerId: 'L' }], { sourceBlockId: 'b1' })],
    [{ id: 'L', name: 'Pop', visibleByDefault: false, blocks: [] }]), slide('b', [])])),
  []);
eq('a disabled trigger is ignored',
  kinds(mk([slide('a', [blk('b1')], [trig('onClick', [{ type: 'nextSlide' }, { type: 'hideBlock', blockId: 'b1' }], { sourceBlockId: 'b1', enabled: false })])])),
  []);

// 2. layer never shown
const pop = { id: 'L', name: 'Pop', visibleByDefault: false, blocks: [blk('close')] };
eq('hidden layer with no show trigger', kinds(mk([slide('a', [], [], [pop])])), ['layerNeverShown']);
eq('a show trigger clears it',
  kinds(mk([slide('a', [blk('b1')], [trig('onClick', [{ type: 'showLayer', layerId: 'L' }], { sourceBlockId: 'b1' })], [pop])])), []);
eq('author code naming the layer clears it',
  kinds(mk([slide('a', [], [trig('onSlideLoad', [{ type: 'executeJs', code: "forge.showLayer('Pop')" }])], [pop])])), []);

// 3. modal layer with no way out
const modal = { ...pop, modal: true };
const opener = trig('onClick', [{ type: 'showLayer', layerId: 'L' }], { sourceBlockId: 'b1' });
eq('modal layer nobody hides', kinds(mk([slide('a', [blk('b1')], [opener], [modal])])), ['layerNoClose']);
eq('a hide trigger clears it',
  kinds(mk([slide('a', [blk('b1')], [opener, trig('onClick', [{ type: 'hideLayer', layerId: 'L' }], { sourceBlockId: 'close' })], [modal])])), []);
eq('a jump from a block on the layer clears it',
  kinds(mk([slide('a', [blk('b1')], [opener, trig('onClick', [{ type: 'nextSlide' }], { sourceBlockId: 'close' })], [modal]), slide('b', [])])), []);
eq('a plain layer with no hide is fine', kinds(mk([slide('a', [blk('b1')], [opener], [pop])])), []);
eq('a block-base layer nobody hides is flagged too', kinds(mk([slide('a', [blk('b1')], [opener], [{ ...pop, blockBase: true }])])), ['layerNoClose']);
eq('showing a hide-others layer counts as hiding it',
  kinds(mk([slide('a', [blk('b1')], [opener, trig('onClick', [{ type: 'showLayer', layerId: 'M' }], { sourceBlockId: 'x' })],
    [modal, { id: 'M', name: 'Other', visibleByDefault: false, blocks: [], hideOthers: true }])])), []);

// 4. variable never changes
const v = { id: 'v', name: 'Unlocked', type: 'boolean', defaultValue: false };
const gated = trig('onClick', [{ type: 'nextSlide' }], { sourceBlockId: 'b1', conditions: [{ variableId: 'v', operator: 'eq', value: true }] });
eq('a condition on a variable nobody sets', kinds(mk([slide('a', [blk('b1')], [gated]), slide('b', [])], [v])), ['varNeverChanges']);
eq('a set trigger clears it',
  kinds(mk([slide('a', [blk('b1'), blk('b2')], [gated, trig('onClick', [{ type: 'setVariable', variableId: 'v', value: true }], { sourceBlockId: 'b2' })]), slide('b', [])], [v])), []);
eq('a block-written variable is fine',
  kinds(mk([slide('a', [blk('b1'), blk('q1', 'multipleChoice')], [{ ...gated, conditions: [{ variableId: 'mc', operator: 'eq', value: true }] }]), slide('b', [])],
    [{ id: 'mc', name: 'mc_q1_correct', type: 'boolean', defaultValue: false }])), []);
eq('a variable a slider or text field is bound to counts as set',
  kinds(mk([slide('a', [blk('b1'), blk('d1', 'slider', { kind: 'dial', variableId: 'v' })], [gated]), slide('b', [])], [v])), []);
eq('an unused variable is not flagged', kinds(mk([slide('a', [])], [v])), []);

// 5 and 6. keys
eq('two plain triggers on one key',
  kinds(mk([slide('a', [], [trig('onKeyPress', [{ type: 'setScore', score: 1 }], { key: 'a' }), trig('onKeyPress', [{ type: 'setScore', score: 2 }], { key: 'A' })])])),
  ['keyTwice']);
eq('Enter on a slide with a button',
  kinds(mk([slide('a', [blk('b1', 'button')], [trig('onKeyPress', [{ type: 'nextSlide' }], { key: 'Enter' })]), slide('b', [])])),
  ['keyOnButton']);
eq('Enter on a slide with nothing to click',
  kinds(mk([slide('a', [], [trig('onKeyPress', [{ type: 'nextSlide' }], { key: 'Enter' })]), slide('b', [])])), []);

// wiring
const checks = runChecks(mk([slide('a', [], [], [pop])]), 'web');
eq('findings reach the issues list', checks.some((c) => c.title === 'Layer "Pop" is never shown' && c.sev === 'warn'), true);
eq('the demo course is clean', logicFindings(createDemoProject()).map((f) => f.title), []);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
